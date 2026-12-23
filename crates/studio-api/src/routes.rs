use std::convert::Infallible;
use std::time::Duration;

use axum::extract::{Path, Query, State};
use axum::http::StatusCode;
use axum::middleware;
use axum::response::sse::{Event, KeepAlive, Sse};
use axum::routing::{get, post, put};
use axum::{Json, Router};
use futures::Stream;
use serde::{Deserialize, Serialize};
use studio_core::{
    check_system_dependencies, discover_youtube_collection_manifest, transcription_catalog,
    DataSourceDerivationInput, DataSourceRecord, DataSourceUpsert, RunEvent, RunId, RunManager,
    RunRecord, RunStatus, SongAnalysisRunRequest, SongCatalogImportRequest,
    SubtitleGenerationRunRequest, VideoRedCarsRunRequest, WorkflowKind,
    YoutubeCollectionManifestRequest, YoutubeCollectionRunRequest, YoutubeRunRequest,
};
use tokio_stream::wrappers::BroadcastStream;
use tokio_stream::StreamExt;
use tower_http::trace::TraceLayer;

use crate::access::{cors_layer, require_api_token};
use crate::error::ApiError;
use crate::media::{get_data_source_media, get_run_media};

#[derive(Clone)]
pub(crate) struct AppState {
    pub(crate) manager: RunManager,
    pub(crate) auth_token: Option<String>,
}

pub fn build_app(manager: RunManager) -> Router {
    build_app_with_options(manager, ApiOptions::default())
}

#[derive(Debug, Clone, Default)]
pub struct ApiOptions {
    pub auth_token: Option<String>,
    /// Browser origins that may call the API; empty allows none.
    pub allowed_origins: Vec<String>,
}

pub fn build_app_with_options(manager: RunManager, options: ApiOptions) -> Router {
    let state = AppState {
        manager,
        auth_token: options.auth_token.filter(|token| !token.trim().is_empty()),
    };
    let cors = cors_layer(&options.allowed_origins);
    Router::new()
        .route("/health", get(health))
        .route("/api/system/dependencies", get(system_dependencies))
        .route(
            "/api/transcription/catalog",
            get(transcription_catalog_route),
        )
        .route("/api/workflows", get(workflows))
        .route("/api/workflow/catalog", get(workflow_catalog))
        .route(
            "/api/data-sources",
            get(list_data_sources).post(create_data_source),
        )
        .route(
            "/api/data-sources/{id}",
            put(update_data_source).delete(delete_data_source),
        )
        .route(
            "/api/data-sources/{id}/derivations",
            post(create_data_source_derivation),
        )
        .route("/api/data-source-media", get(get_data_source_media))
        .route(
            "/api/youtube/collection-manifests",
            post(discover_collection_manifest),
        )
        .route(
            "/api/workflows/youtube-video/runs",
            post(start_youtube_video_run),
        )
        .route(
            "/api/workflows/video-red-cars/runs",
            post(start_video_red_cars_run),
        )
        .route(
            "/api/workflows/youtube-collection/runs",
            post(start_youtube_collection_run),
        )
        .route(
            "/api/workflows/song-analysis/runs",
            post(start_song_analysis_run),
        )
        .route(
            "/api/workflows/subtitle-generation/runs",
            post(start_subtitle_generation_run),
        )
        .route("/api/song-catalog/imports", post(import_song_catalog_items))
        .route("/api/runs", get(list_runs))
        .route("/api/runs/{run_id}", get(get_run))
        .route("/api/runs/{run_id}/events", get(get_events))
        .route("/api/runs/{run_id}/events/history", get(get_event_history))
        .route("/api/runs/{run_id}/media", get(get_run_media))
        .route("/api/runs/{run_id}/report", get(get_report))
        .route("/api/runs/{run_id}/cancel", post(cancel_run))
        .route_layer(middleware::from_fn_with_state(
            state.clone(),
            require_api_token,
        ))
        .layer(cors)
        .layer(TraceLayer::new_for_http())
        .with_state(state)
}

async fn health() -> Json<HealthResponse> {
    Json(HealthResponse { ok: true })
}

async fn system_dependencies() -> Json<studio_core::SystemDependencyReport> {
    Json(check_system_dependencies(&[]))
}

async fn transcription_catalog_route() -> Json<studio_core::TranscriptionCatalog> {
    Json(transcription_catalog())
}

async fn workflows() -> Json<Vec<WorkflowDescriptor>> {
    Json(vec![
        WorkflowDescriptor {
            id: "youtube-video",
            name: "YouTube Video",
            kind: WorkflowKind::YoutubeVideo,
        },
        WorkflowDescriptor {
            id: "video-red-cars",
            name: "Video Red Cars",
            kind: WorkflowKind::VideoRedCars,
        },
        WorkflowDescriptor {
            id: "youtube-collection",
            name: "YouTube Collection",
            kind: WorkflowKind::YoutubeCollection,
        },
        WorkflowDescriptor {
            id: "song-analysis",
            name: "Song Analysis",
            kind: WorkflowKind::SongAnalysis,
        },
        WorkflowDescriptor {
            id: "subtitle-generation",
            name: "Subtitle Generation",
            kind: WorkflowKind::SubtitleGeneration,
        },
    ])
}

async fn workflow_catalog() -> Json<studio_core::WorkflowCatalog> {
    Json(studio_core::default_workflow_catalog())
}

async fn list_data_sources(
    State(state): State<AppState>,
) -> Result<Json<Vec<DataSourceRecord>>, ApiError> {
    Ok(Json(state.manager.list_data_sources().await?))
}

async fn create_data_source(
    State(state): State<AppState>,
    Json(request): Json<DataSourceUpsert>,
) -> Result<Json<DataSourceRecord>, ApiError> {
    Ok(Json(state.manager.create_data_source(request).await?))
}

async fn update_data_source(
    State(state): State<AppState>,
    Path(id): Path<String>,
    Json(request): Json<DataSourceUpsert>,
) -> Result<Json<DataSourceRecord>, ApiError> {
    Ok(Json(state.manager.update_data_source(&id, request).await?))
}

async fn delete_data_source(
    State(state): State<AppState>,
    Path(id): Path<String>,
) -> Result<StatusCode, ApiError> {
    state.manager.delete_data_source(&id).await?;
    Ok(StatusCode::NO_CONTENT)
}

async fn create_data_source_derivation(
    State(state): State<AppState>,
    Path(id): Path<String>,
    Json(request): Json<DataSourceDerivationInput>,
) -> Result<Json<DataSourceRecord>, ApiError> {
    Ok(Json(
        state
            .manager
            .create_data_source_derivation(&id, request)
            .await?,
    ))
}

async fn discover_collection_manifest(
    Json(request): Json<YoutubeCollectionManifestRequest>,
) -> Result<Json<studio_core::YoutubeCollectionManifest>, ApiError> {
    Ok(Json(discover_youtube_collection_manifest(request)?))
}

async fn start_youtube_video_run(
    State(state): State<AppState>,
    Json(request): Json<YoutubeRunRequest>,
) -> Result<Json<studio_core::RunRecord>, ApiError> {
    Ok(Json(state.manager.start_youtube_video(request).await?))
}

async fn start_youtube_collection_run(
    State(state): State<AppState>,
    Json(request): Json<YoutubeCollectionRunRequest>,
) -> Result<Json<studio_core::RunRecord>, ApiError> {
    Ok(Json(state.manager.start_youtube_collection(request).await?))
}

async fn start_video_red_cars_run(
    State(state): State<AppState>,
    Json(request): Json<VideoRedCarsRunRequest>,
) -> Result<Json<studio_core::RunRecord>, ApiError> {
    Ok(Json(state.manager.start_video_red_cars(request).await?))
}

async fn start_song_analysis_run(
    State(state): State<AppState>,
    Json(request): Json<SongAnalysisRunRequest>,
) -> Result<Json<studio_core::RunRecord>, ApiError> {
    Ok(Json(state.manager.start_song_analysis(request).await?))
}

async fn start_subtitle_generation_run(
    State(state): State<AppState>,
    Json(request): Json<SubtitleGenerationRunRequest>,
) -> Result<Json<studio_core::RunRecord>, ApiError> {
    Ok(Json(
        state.manager.start_subtitle_generation(request).await?,
    ))
}

async fn import_song_catalog_items(
    State(state): State<AppState>,
    Json(request): Json<SongCatalogImportRequest>,
) -> Result<Json<studio_core::SongCatalogImportResponse>, ApiError> {
    Ok(Json(state.manager.import_song_catalog_items(request)?))
}

async fn get_run(
    State(state): State<AppState>,
    Path(run_id): Path<RunId>,
) -> Result<Json<studio_core::RunRecord>, ApiError> {
    Ok(Json(state.manager.get_run(run_id).await?))
}

#[derive(Debug, Deserialize)]
struct RunsQuery {
    limit: Option<usize>,
    workflow: Option<WorkflowKind>,
    status: Option<RunStatus>,
}

async fn list_runs(
    State(state): State<AppState>,
    Query(query): Query<RunsQuery>,
) -> Result<Json<Vec<RunRecord>>, ApiError> {
    Ok(Json(
        state
            .manager
            .list_runs(query.limit.unwrap_or(50), query.workflow, query.status)
            .await?,
    ))
}

async fn get_report(
    State(state): State<AppState>,
    Path(run_id): Path<RunId>,
) -> Result<Json<studio_core::StudioReport>, ApiError> {
    Ok(Json(state.manager.get_report(run_id).await?))
}

async fn get_event_history(
    State(state): State<AppState>,
    Path(run_id): Path<RunId>,
) -> Result<Json<Vec<RunEvent>>, ApiError> {
    Ok(Json(state.manager.list_events(run_id).await?))
}

async fn cancel_run(
    State(state): State<AppState>,
    Path(run_id): Path<RunId>,
) -> Result<StatusCode, ApiError> {
    state.manager.cancel_run(run_id).await?;
    Ok(StatusCode::NO_CONTENT)
}

async fn get_events(
    State(state): State<AppState>,
    Path(run_id): Path<RunId>,
) -> Result<Sse<impl Stream<Item = Result<Event, Infallible>>>, ApiError> {
    let receiver = state.manager.subscribe_events(run_id).await?;
    let stream = BroadcastStream::new(receiver).filter_map(|event| match event {
        Ok(event) => Some(Ok(sse_event(event))),
        Err(tokio_stream::wrappers::errors::BroadcastStreamRecvError::Lagged(_)) => None,
    });
    Ok(Sse::new(stream).keep_alive(
        KeepAlive::new()
            .interval(Duration::from_secs(10))
            .text("keep-alive"),
    ))
}

fn sse_event(event: RunEvent) -> Event {
    Event::default()
        .event("run-event")
        .json_data(event)
        .unwrap_or_else(|_| Event::default().event("run-event"))
}

#[derive(Debug, Serialize)]
struct HealthResponse {
    ok: bool,
}

#[derive(Debug, Serialize)]
struct WorkflowDescriptor {
    id: &'static str,
    name: &'static str,
    kind: WorkflowKind,
}
