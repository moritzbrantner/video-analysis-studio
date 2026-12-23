use std::fs;
use std::path::Path;

use serde::{Deserialize, Serialize};
use video_analysis_ffmpeg::FfmpegVideoSource;

use super::manifest::YoutubeCollectionManifestItem;
use crate::error::{Result, StudioError};
use crate::workflow_support::display_path;

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum AlreadyDownloadedPolicy {
    Include,
    Skip,
    Reuse,
}

impl Default for AlreadyDownloadedPolicy {
    fn default() -> Self {
        Self::Reuse
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Default)]
pub struct ManifestFilterSpec {
    pub title_contains: Option<String>,
    #[serde(default)]
    pub title_excludes: Vec<String>,
    pub playlist_index_min: Option<u64>,
    pub playlist_index_max: Option<u64>,
    pub upload_date_from: Option<String>,
    pub upload_date_to: Option<String>,
    pub duration_seconds_min: Option<f64>,
    pub duration_seconds_max: Option<f64>,
    #[serde(default)]
    pub already_downloaded: AlreadyDownloadedPolicy,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum FailedProbeBehavior {
    Failed,
    Include,
    Filtered,
}

impl Default for FailedProbeBehavior {
    fn default() -> Self {
        Self::Failed
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Default)]
pub struct LocalFileFilterSpec {
    pub duration_seconds_min: Option<f64>,
    pub duration_seconds_max: Option<f64>,
    pub file_size_bytes_min: Option<u64>,
    pub file_size_bytes_max: Option<u64>,
    #[serde(default)]
    pub extension_allowlist: Vec<String>,
    #[serde(default)]
    pub failed_probe_behavior: FailedProbeBehavior,
}

pub(super) fn metadata_filter_matches(
    item: &YoutubeCollectionManifestItem,
    filter: &ManifestFilterSpec,
) -> bool {
    if let Some(needle) = filter.title_contains.as_deref().map(normalize_text_filter) {
        let title = item
            .title
            .as_deref()
            .map(normalize_text_filter)
            .unwrap_or_default();
        if !title.contains(&needle) {
            return false;
        }
    }
    let title = item
        .title
        .as_deref()
        .map(normalize_text_filter)
        .unwrap_or_default();
    for excluded in &filter.title_excludes {
        if !excluded.trim().is_empty() && title.contains(&normalize_text_filter(excluded)) {
            return false;
        }
    }
    if let Some(min) = filter.playlist_index_min {
        if item.playlist_index.unwrap_or(0) < min {
            return false;
        }
    }
    if let Some(max) = filter.playlist_index_max {
        if item.playlist_index.unwrap_or(u64::MAX) > max {
            return false;
        }
    }
    if let Some(min) = filter.duration_seconds_min {
        if item
            .duration_seconds
            .map(|duration| duration < min)
            .unwrap_or(true)
        {
            return false;
        }
    }
    if let Some(max) = filter.duration_seconds_max {
        if item
            .duration_seconds
            .map(|duration| duration > max)
            .unwrap_or(true)
        {
            return false;
        }
    }
    if let Some(from) = normalize_upload_date_filter(filter.upload_date_from.as_deref()) {
        if item
            .upload_date
            .as_deref()
            .and_then(|value| normalize_upload_date_filter(Some(value)))
            .map(|value| value < from)
            .unwrap_or(true)
        {
            return false;
        }
    }
    if let Some(to) = normalize_upload_date_filter(filter.upload_date_to.as_deref()) {
        if item
            .upload_date
            .as_deref()
            .and_then(|value| normalize_upload_date_filter(Some(value)))
            .map(|value| value > to)
            .unwrap_or(true)
        {
            return false;
        }
    }
    true
}

pub(super) fn local_file_filter_matches(path: &Path, filter: &LocalFileFilterSpec) -> Result<bool> {
    let metadata = fs::metadata(path)?;
    if let Some(min) = filter.file_size_bytes_min {
        if metadata.len() < min {
            return Ok(false);
        }
    }
    if let Some(max) = filter.file_size_bytes_max {
        if metadata.len() > max {
            return Ok(false);
        }
    }
    if !filter.extension_allowlist.is_empty() {
        let extension = path
            .extension()
            .and_then(|value| value.to_str())
            .map(|value| value.trim_start_matches('.').to_ascii_lowercase())
            .unwrap_or_default();
        let allowed = filter.extension_allowlist.iter().any(|allowed| {
            allowed
                .trim()
                .trim_start_matches('.')
                .eq_ignore_ascii_case(&extension)
        });
        if !allowed {
            return Ok(false);
        }
    }

    if filter.duration_seconds_min.is_some() || filter.duration_seconds_max.is_some() {
        let duration = probe_local_video_duration(path)?.ok_or_else(|| {
            StudioError::Workflow(format!(
                "could not read local video duration: {}",
                display_path(path)
            ))
        })?;
        if let Some(min) = filter.duration_seconds_min {
            if duration < min {
                return Ok(false);
            }
        }
        if let Some(max) = filter.duration_seconds_max {
            if duration > max {
                return Ok(false);
            }
        }
    }

    Ok(true)
}

fn probe_local_video_duration(path: &Path) -> Result<Option<f64>> {
    let source = FfmpegVideoSource::open(path)?;
    Ok(source.metadata().duration_seconds)
}

pub(super) fn validate_manifest_filter(filter: &ManifestFilterSpec) -> Result<()> {
    validate_optional_nonnegative_f64(filter.duration_seconds_min, "duration_seconds_min")?;
    validate_optional_nonnegative_f64(filter.duration_seconds_max, "duration_seconds_max")?;
    if let (Some(min), Some(max)) = (filter.duration_seconds_min, filter.duration_seconds_max) {
        if min > max {
            return Err(StudioError::InvalidRequest(
                "duration_seconds_min must be less than or equal to duration_seconds_max"
                    .to_string(),
            ));
        }
    }
    if let (Some(min), Some(max)) = (filter.playlist_index_min, filter.playlist_index_max) {
        if min > max {
            return Err(StudioError::InvalidRequest(
                "playlist_index_min must be less than or equal to playlist_index_max".to_string(),
            ));
        }
    }
    Ok(())
}

pub(super) fn validate_local_file_filter(filter: &LocalFileFilterSpec) -> Result<()> {
    validate_optional_nonnegative_f64(filter.duration_seconds_min, "duration_seconds_min")?;
    validate_optional_nonnegative_f64(filter.duration_seconds_max, "duration_seconds_max")?;
    if let (Some(min), Some(max)) = (filter.duration_seconds_min, filter.duration_seconds_max) {
        if min > max {
            return Err(StudioError::InvalidRequest(
                "local duration_seconds_min must be less than or equal to local duration_seconds_max"
                    .to_string(),
            ));
        }
    }
    if let (Some(min), Some(max)) = (filter.file_size_bytes_min, filter.file_size_bytes_max) {
        if min > max {
            return Err(StudioError::InvalidRequest(
                "file_size_bytes_min must be less than or equal to file_size_bytes_max".to_string(),
            ));
        }
    }
    Ok(())
}

fn validate_optional_nonnegative_f64(value: Option<f64>, name: &str) -> Result<()> {
    if let Some(value) = value {
        if !value.is_finite() || value < 0.0 {
            return Err(StudioError::InvalidRequest(format!(
                "{name} must be finite and non-negative"
            )));
        }
    }
    Ok(())
}

pub(super) fn manifest_filter_needs_enrichment(filter: &ManifestFilterSpec) -> bool {
    filter.duration_seconds_min.is_some()
        || filter.duration_seconds_max.is_some()
        || filter.upload_date_from.is_some()
        || filter.upload_date_to.is_some()
}

pub(super) fn describe_manifest_filter(filter: &ManifestFilterSpec) -> Vec<String> {
    let mut descriptions = Vec::new();
    if let Some(value) = filter
        .title_contains
        .as_deref()
        .filter(|value| !value.trim().is_empty())
    {
        descriptions.push(format!("title contains '{value}'"));
    }
    for value in &filter.title_excludes {
        if !value.trim().is_empty() {
            descriptions.push(format!("title excludes '{value}'"));
        }
    }
    if let Some(value) = filter.playlist_index_min {
        descriptions.push(format!("playlist index >= {value}"));
    }
    if let Some(value) = filter.playlist_index_max {
        descriptions.push(format!("playlist index <= {value}"));
    }
    if let Some(value) = filter.upload_date_from.as_deref() {
        descriptions.push(format!("upload date >= {value}"));
    }
    if let Some(value) = filter.upload_date_to.as_deref() {
        descriptions.push(format!("upload date <= {value}"));
    }
    if let Some(value) = filter.duration_seconds_min {
        descriptions.push(format!("duration >= {value}s"));
    }
    if let Some(value) = filter.duration_seconds_max {
        descriptions.push(format!("duration <= {value}s"));
    }
    descriptions.push(format!(
        "already downloaded: {:?}",
        filter.already_downloaded
    ));
    descriptions
}

pub(super) fn describe_local_file_filter(filter: &LocalFileFilterSpec) -> Vec<String> {
    let mut descriptions = Vec::new();
    if let Some(value) = filter.duration_seconds_min {
        descriptions.push(format!("local duration >= {value}s"));
    }
    if let Some(value) = filter.duration_seconds_max {
        descriptions.push(format!("local duration <= {value}s"));
    }
    if let Some(value) = filter.file_size_bytes_min {
        descriptions.push(format!("file size >= {value} bytes"));
    }
    if let Some(value) = filter.file_size_bytes_max {
        descriptions.push(format!("file size <= {value} bytes"));
    }
    if !filter.extension_allowlist.is_empty() {
        descriptions.push(format!(
            "extensions: {}",
            filter.extension_allowlist.join(", ")
        ));
    }
    descriptions.push(format!("failed probe: {:?}", filter.failed_probe_behavior));
    descriptions
}

fn normalize_text_filter(value: &str) -> String {
    value.trim().to_ascii_lowercase()
}

fn normalize_upload_date_filter(value: Option<&str>) -> Option<String> {
    let normalized = value?
        .chars()
        .filter(|ch| ch.is_ascii_digit())
        .collect::<String>();
    if normalized.len() == 8 {
        Some(normalized)
    } else {
        None
    }
}
