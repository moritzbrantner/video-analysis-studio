//! Serves local media files, limited to paths a run report references and images
//! inside registered folder data sources.

use std::collections::HashSet;
use std::path::{Path as FsPath, PathBuf};

use axum::body::Body;
use axum::extract::{Path, Query, State};
use axum::http::StatusCode;
use axum::response::{IntoResponse, Response};
use axum::Json;
use serde::Deserialize;
use studio_core::{
    DataSourceRecord, RunId, RunRecord, StudioError, StudioReport, YoutubeVideoReport,
};
use tower::ServiceExt;
use tower_http::services::ServeFile;

use crate::error::{ApiError, ErrorResponse};
use crate::routes::AppState;

#[derive(Debug, Deserialize)]
pub(crate) struct MediaQuery {
    path: String,
}

pub(crate) async fn get_run_media(
    State(state): State<AppState>,
    Path(run_id): Path<RunId>,
    Query(query): Query<MediaQuery>,
    request: axum::http::Request<Body>,
) -> Result<Response, MediaRouteError> {
    let run = state.manager.get_run(run_id).await?;
    let report = state.manager.get_report(run_id).await?;
    let allowed_paths = allowed_media_paths_for_report(&run, &report);
    let requested = canonical_report_path(&run, &query.path).ok_or(MediaRouteError::NotFound)?;

    if !allowed_paths.contains(&requested) {
        return Err(MediaRouteError::Forbidden);
    }
    if !requested.exists() {
        return Err(MediaRouteError::NotFound);
    }

    let response = match ServeFile::new(requested).oneshot(request).await {
        Ok(response) => response,
        Err(error) => match error {},
    };
    Ok(response.into_response())
}

pub(crate) async fn get_data_source_media(
    State(state): State<AppState>,
    Query(query): Query<MediaQuery>,
    request: axum::http::Request<Body>,
) -> Result<Response, MediaRouteError> {
    let requested = canonical_local_path(&query.path).ok_or(MediaRouteError::NotFound)?;
    let data_sources = state.manager.list_data_sources().await?;

    if !data_sources
        .iter()
        .any(|record| data_source_allows_media_path(record, &requested))
    {
        return Err(MediaRouteError::Forbidden);
    }
    if !requested.exists() || !is_supported_image_path(&requested) {
        return Err(MediaRouteError::NotFound);
    }

    let response = match ServeFile::new(requested).oneshot(request).await {
        Ok(response) => response,
        Err(error) => match error {},
    };
    Ok(response.into_response())
}

pub(crate) enum MediaRouteError {
    Api(StudioError),
    Forbidden,
    NotFound,
}

impl From<StudioError> for MediaRouteError {
    fn from(value: StudioError) -> Self {
        Self::Api(value)
    }
}

impl IntoResponse for MediaRouteError {
    fn into_response(self) -> Response {
        match self {
            MediaRouteError::Api(error) => ApiError(error).into_response(),
            MediaRouteError::Forbidden => (
                StatusCode::FORBIDDEN,
                Json(ErrorResponse {
                    error: "media path is not allowed".to_string(),
                }),
            )
                .into_response(),
            MediaRouteError::NotFound => (
                StatusCode::NOT_FOUND,
                Json(ErrorResponse {
                    error: "media path not found".to_string(),
                }),
            )
                .into_response(),
        }
    }
}

fn allowed_media_paths_for_report(run: &RunRecord, report: &StudioReport) -> HashSet<PathBuf> {
    let mut paths = HashSet::new();
    match report {
        StudioReport::YoutubeVideo(report) => add_video_report_paths(run, report, &mut paths),
        StudioReport::VideoRedCars(report) => {
            add_report_path(run, &mut paths, Some(&report.source.local_video));
        }
        StudioReport::YoutubeCollection(report) => {
            for item in &report.items {
                add_report_path(run, &mut paths, item.local_video.as_deref());
                if let Some(report) = &item.report {
                    add_video_report_paths(run, report, &mut paths);
                }
            }
        }
        StudioReport::SongAnalysis(report) => {
            add_report_path(run, &mut paths, Some(&report.source.local_media));
            add_report_path(run, &mut paths, report.assets.transcription_wav.as_deref());
            add_report_path(run, &mut paths, report.assets.music_analysis_wav.as_deref());
        }
        StudioReport::SubtitleGeneration(report) => {
            add_report_path(run, &mut paths, Some(&report.source.local_video));
            add_report_path(run, &mut paths, report.assets.audio_wav.as_deref());
            add_report_path(run, &mut paths, Some(&report.assets.subtitle_path));
            add_report_path(run, &mut paths, Some(&report.subtitle.path));
        }
    }
    paths
}

fn add_video_report_paths(
    run: &RunRecord,
    report: &YoutubeVideoReport,
    paths: &mut HashSet<PathBuf>,
) {
    add_report_path(run, paths, Some(&report.source.local_video));
    add_report_path(run, paths, report.assets.audio_wav.as_deref());
}

fn add_report_path(run: &RunRecord, paths: &mut HashSet<PathBuf>, value: Option<&str>) {
    if let Some(value) = value.and_then(|value| canonical_report_path(run, value)) {
        paths.insert(value);
    }
}

fn canonical_report_path(run: &RunRecord, value: &str) -> Option<PathBuf> {
    let path = FsPath::new(value);
    if path.as_os_str().is_empty() {
        return None;
    }
    let mut candidates = Vec::new();
    candidates.push(PathBuf::from(path));
    if !path.is_absolute() {
        if let Some(parent) = run.report_path.parent() {
            candidates.push(parent.join(path));
        }
        candidates.push(run.work_dir.join(path));
    }
    candidates
        .into_iter()
        .find_map(|candidate| candidate.canonicalize().ok())
}

fn data_source_allows_media_path(record: &DataSourceRecord, requested: &PathBuf) -> bool {
    if record.kind != studio_core::DataSourceKind::Folder {
        return false;
    }
    let Some(root) = canonical_local_path(&record.location) else {
        return false;
    };
    requested.starts_with(root) && is_supported_image_path(requested)
}

fn canonical_local_path(value: &str) -> Option<PathBuf> {
    let path = expand_home_path(FsPath::new(value.trim()));
    if path.as_os_str().is_empty() {
        return None;
    }
    path.canonicalize().ok()
}

fn expand_home_path(path: &FsPath) -> PathBuf {
    let value = path.to_string_lossy();
    if value == "~" {
        return std::env::var_os("HOME")
            .map(PathBuf::from)
            .unwrap_or_else(|| path.to_path_buf());
    }
    if let Some(rest) = value.strip_prefix("~/") {
        if let Some(home) = std::env::var_os("HOME") {
            return PathBuf::from(home).join(rest);
        }
    }
    path.to_path_buf()
}

fn is_supported_image_path(path: &FsPath) -> bool {
    path.extension()
        .and_then(|extension| extension.to_str())
        .map(|extension| {
            matches!(
                extension.to_ascii_lowercase().as_str(),
                "png" | "jpg" | "jpeg" | "webp" | "gif" | "bmp" | "avif" | "svg"
            )
        })
        .unwrap_or(false)
}
