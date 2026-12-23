use axum::body::Body;
use axum::http::header::ACCESS_CONTROL_ALLOW_ORIGIN;
use axum::http::{HeaderValue, Request, StatusCode};
use serde_json::json;
use studio_api::{build_app, build_app_with_options, ApiOptions, STUDIO_API_TOKEN_HEADER};
use studio_core::{RunManager, YoutubeRunRequest};
use tower::ServiceExt;

#[tokio::test]
async fn health_returns_ok() {
    let dir = tempfile::tempdir().unwrap();
    let app = build_app(RunManager::new(dir.path().to_path_buf()));
    let response = app
        .oneshot(Request::get("/health").body(Body::empty()).unwrap())
        .await
        .unwrap();
    assert_eq!(response.status(), StatusCode::OK);
}

#[tokio::test]
async fn mutating_api_routes_require_token_when_configured() {
    let dir = tempfile::tempdir().unwrap();
    let app = build_app_with_options(
        RunManager::new(dir.path().to_path_buf()),
        ApiOptions {
            auth_token: Some("secret-token".to_string()),
            allowed_origins: vec![],
        },
    );
    let response = app
        .oneshot(
            Request::post("/api/workflows/youtube-video/runs")
                .header("content-type", "application/json")
                .body(Body::from(
                    json!({
                        "source": { "kind": "youtube_url", "url": "https://example.com/video" },
                        "scene_threshold": 27,
                        "min_scene_len": 15,
                        "visual_sample_every": 30
                    })
                    .to_string(),
                ))
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(response.status(), StatusCode::UNAUTHORIZED);
}

#[tokio::test]
async fn mutating_api_routes_accept_valid_token() {
    let dir = tempfile::tempdir().unwrap();
    let app = build_app_with_options(
        RunManager::new(dir.path().to_path_buf()),
        ApiOptions {
            auth_token: Some("secret-token".to_string()),
            allowed_origins: vec![],
        },
    );
    let response = app
        .oneshot(
            Request::post("/api/workflows/youtube-video/runs")
                .header("content-type", "application/json")
                .header(STUDIO_API_TOKEN_HEADER, "secret-token")
                .body(Body::from(
                    json!({
                        "source": { "kind": "youtube_url", "url": "https://example.com/video" },
                        "scene_threshold": 27,
                        "min_scene_len": 15,
                        "visual_sample_every": 30
                    })
                    .to_string(),
                ))
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(response.status(), StatusCode::BAD_REQUEST);
}

#[tokio::test]
async fn read_routes_do_not_require_token_when_configured() {
    let dir = tempfile::tempdir().unwrap();
    let app = build_app_with_options(
        RunManager::new(dir.path().to_path_buf()),
        ApiOptions {
            auth_token: Some("secret-token".to_string()),
            allowed_origins: vec![],
        },
    );
    let response = app
        .oneshot(
            Request::get("/api/system/dependencies")
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(response.status(), StatusCode::OK);
}

#[tokio::test]
async fn cors_allows_configured_origin_only() {
    let dir = tempfile::tempdir().unwrap();
    let app = build_app_with_options(
        RunManager::new(dir.path().to_path_buf()),
        ApiOptions {
            auth_token: None,
            allowed_origins: vec!["http://127.0.0.1:8702".to_string()],
        },
    );
    let allowed = app
        .clone()
        .oneshot(
            Request::get("/api/system/dependencies")
                .header("origin", "http://127.0.0.1:8702")
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(
        allowed.headers().get(ACCESS_CONTROL_ALLOW_ORIGIN),
        Some(&HeaderValue::from_static("http://127.0.0.1:8702"))
    );

    let rejected = app
        .oneshot(
            Request::get("/api/system/dependencies")
                .header("origin", "http://example.com")
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap();
    assert!(rejected
        .headers()
        .get(ACCESS_CONTROL_ALLOW_ORIGIN)
        .is_none());
}

#[tokio::test]
async fn invalid_url_request_returns_400() {
    let dir = tempfile::tempdir().unwrap();
    let app = build_app(RunManager::new(dir.path().to_path_buf()));
    let response = app
        .oneshot(
            Request::post("/api/workflows/youtube-video/runs")
                .header("content-type", "application/json")
                .body(Body::from(
                    json!({
                        "source": { "kind": "youtube_url", "url": "https://example.com/video" },
                        "scene_threshold": 27,
                        "min_scene_len": 15,
                        "visual_sample_every": 30
                    })
                    .to_string(),
                ))
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(response.status(), StatusCode::BAD_REQUEST);
}

#[tokio::test]
async fn invalid_collection_manifest_request_returns_400() {
    let dir = tempfile::tempdir().unwrap();
    let app = build_app(RunManager::new(dir.path().to_path_buf()));
    let response = app
        .oneshot(
            Request::post("/api/youtube/collection-manifests")
                .header("content-type", "application/json")
                .body(Body::from(
                    json!({
                        "source": { "kind": "playlist_url", "url": "https://example.com/playlist" },
                        "metadata_filter": {},
                        "metadata_depth": "fast",
                        "max_items": 25
                    })
                    .to_string(),
                ))
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(response.status(), StatusCode::BAD_REQUEST);
}

#[tokio::test]
async fn invalid_collection_run_request_returns_400() {
    let dir = tempfile::tempdir().unwrap();
    let app = build_app(RunManager::new(dir.path().to_path_buf()));
    let response = app
        .oneshot(
            Request::post("/api/workflows/youtube-collection/runs")
                .header("content-type", "application/json")
                .body(Body::from(
                    json!({
                        "source": null,
                        "manifest": null,
                        "metadata_filter": {},
                        "local_file_filter": {},
                        "analysis": {
                            "scene_threshold": 27,
                            "min_scene_len": 15,
                            "visual_sample_every": 30,
                            "transcription": { "enabled": true },
                            "models": {}
                        },
                        "delete_filtered_downloads": false
                    })
                    .to_string(),
                ))
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(response.status(), StatusCode::BAD_REQUEST);
}

#[tokio::test]
async fn workflows_include_song_analysis() {
    let dir = tempfile::tempdir().unwrap();
    let app = build_app(RunManager::new(dir.path().to_path_buf()));
    let response = app
        .oneshot(Request::get("/api/workflows").body(Body::empty()).unwrap())
        .await
        .unwrap();
    assert_eq!(response.status(), StatusCode::OK);
    let bytes = axum::body::to_bytes(response.into_body(), usize::MAX)
        .await
        .unwrap();
    let value: serde_json::Value = serde_json::from_slice(&bytes).unwrap();
    assert!(value
        .as_array()
        .unwrap()
        .iter()
        .any(|item| item["id"] == "song-analysis" && item["kind"] == "song_analysis"));
}

#[tokio::test]
async fn workflows_include_video_red_cars() {
    let dir = tempfile::tempdir().unwrap();
    let app = build_app(RunManager::new(dir.path().to_path_buf()));
    let response = app
        .oneshot(Request::get("/api/workflows").body(Body::empty()).unwrap())
        .await
        .unwrap();
    assert_eq!(response.status(), StatusCode::OK);
    let bytes = axum::body::to_bytes(response.into_body(), usize::MAX)
        .await
        .unwrap();
    let value: serde_json::Value = serde_json::from_slice(&bytes).unwrap();
    assert!(value
        .as_array()
        .unwrap()
        .iter()
        .any(|item| { item["id"] == "video-red-cars" && item["kind"] == "video_red_cars" }));
}

#[tokio::test]
async fn workflows_include_subtitle_generation() {
    let dir = tempfile::tempdir().unwrap();
    let app = build_app(RunManager::new(dir.path().to_path_buf()));
    let response = app
        .oneshot(Request::get("/api/workflows").body(Body::empty()).unwrap())
        .await
        .unwrap();
    assert_eq!(response.status(), StatusCode::OK);
    let bytes = axum::body::to_bytes(response.into_body(), usize::MAX)
        .await
        .unwrap();
    let value: serde_json::Value = serde_json::from_slice(&bytes).unwrap();
    assert!(value.as_array().unwrap().iter().any(|item| {
        item["id"] == "subtitle-generation" && item["kind"] == "subtitle_generation"
    }));
}

#[tokio::test]
async fn workflow_catalog_endpoint_returns_local_pipeline_nodes() {
    let dir = tempfile::tempdir().unwrap();
    let app = build_app(RunManager::new(dir.path().to_path_buf()));
    let response = app
        .oneshot(
            Request::get("/api/workflow/catalog")
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(response.status(), StatusCode::OK);
    let bytes = axum::body::to_bytes(response.into_body(), usize::MAX)
        .await
        .unwrap();
    let value: serde_json::Value = serde_json::from_slice(&bytes).unwrap();
    assert!(value["version"].as_i64().unwrap_or_default() >= 1);
    assert!(value["nodes"]
        .as_array()
        .unwrap()
        .iter()
        .any(|node| { node["id"] == "download" && node["package_name"] == "yt-dlp" }));
    assert!(value["nodes"]
        .as_array()
        .unwrap()
        .iter()
        .any(|node| { node["id"] == "content-detector" }));
}

#[tokio::test]
async fn data_source_crud_routes_round_trip() {
    let dir = tempfile::tempdir().unwrap();
    let app = build_app(RunManager::new(dir.path().to_path_buf()));

    let create_response = app
        .clone()
        .oneshot(
            Request::post("/api/data-sources")
                .header("content-type", "application/json")
                .body(Body::from(
                    json!({
                        "id": "song_catalog",
                        "name": "Song Catalog",
                        "kind": "sqlite",
                        "type": {
                            "type": "object",
                            "properties": [],
                            "additional_properties": true,
                            "semantic": "song_catalog"
                        },
                        "location": "studio-data/catalog.sqlite",
                        "description": "workspace catalog",
                        "tags": ["songs", "matching"],
                        "body": ""
                    })
                    .to_string(),
                ))
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(create_response.status(), StatusCode::OK);

    let list_response = app
        .clone()
        .oneshot(
            Request::get("/api/data-sources")
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(list_response.status(), StatusCode::OK);
    let bytes = axum::body::to_bytes(list_response.into_body(), usize::MAX)
        .await
        .unwrap();
    let records: Vec<studio_core::DataSourceRecord> = serde_json::from_slice(&bytes).unwrap();
    assert!(records.iter().any(|record| record.id == "song_catalog"));

    let update_response = app
        .clone()
        .oneshot(
            Request::put("/api/data-sources/song_catalog")
                .header("content-type", "application/json")
                .body(Body::from(
                    json!({
                        "id": "song_catalog_v2",
                        "name": "Song Catalog V2",
                        "kind": "sqlite",
                        "type": {
                            "type": "object",
                            "properties": [],
                            "additional_properties": true,
                            "semantic": "song_catalog"
                        },
                        "location": "studio-data/catalog.sqlite",
                        "description": "workspace catalog",
                        "tags": ["songs"],
                        "body": ""
                    })
                    .to_string(),
                ))
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(update_response.status(), StatusCode::OK);

    let delete_response = app
        .oneshot(
            Request::delete("/api/data-sources/song_catalog_v2")
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(delete_response.status(), StatusCode::NO_CONTENT);
}

#[tokio::test]
async fn derivation_route_creates_child_and_blocks_parent_delete() {
    let dir = tempfile::tempdir().unwrap();
    let app = build_app(RunManager::new(dir.path().to_path_buf()));

    let create_parent = Request::post("/api/data-sources")
        .header("content-type", "application/json")
        .body(Body::from(
            json!({
                "id": "catalog",
                "name": "Catalog",
                "kind": "json",
                "type": { "type": "any" },
                "location": "studio-data/catalog.json",
                "description": "",
                "tags": [],
                "body": "{}"
            })
            .to_string(),
        ))
        .unwrap();
    let response = app.clone().oneshot(create_parent).await.unwrap();
    assert_eq!(response.status(), StatusCode::OK);

    let derive_response = app
        .clone()
        .oneshot(
            Request::post("/api/data-sources/catalog/derivations")
                .header("content-type", "application/json")
                .body(Body::from(
                    json!({
                        "id": "catalog_view",
                        "name": "Catalog View",
                        "type": { "type": "any" },
                        "description": "derived",
                        "tags": ["view"],
                        "derivation_kind": "alias",
                        "summary": "subset"
                    })
                    .to_string(),
                ))
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(derive_response.status(), StatusCode::OK);

    let delete_response = app
        .oneshot(
            Request::delete("/api/data-sources/catalog")
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(delete_response.status(), StatusCode::BAD_REQUEST);
}

#[tokio::test]
async fn invalid_subtitle_generation_request_returns_400() {
    let dir = tempfile::tempdir().unwrap();
    let app = build_app(RunManager::new(dir.path().to_path_buf()));
    let response = app
        .oneshot(
            Request::post("/api/workflows/subtitle-generation/runs")
                .header("content-type", "application/json")
                .body(Body::from(
                    json!({
                        "source": { "kind": "local_file", "path": "" },
                        "transcription": { "enabled": true },
                        "overwrite": true
                    })
                    .to_string(),
                ))
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(response.status(), StatusCode::BAD_REQUEST);
}

#[tokio::test]
async fn invalid_song_analysis_request_returns_400() {
    let dir = tempfile::tempdir().unwrap();
    let app = build_app(RunManager::new(dir.path().to_path_buf()));
    let response = app
        .oneshot(
            Request::post("/api/workflows/song-analysis/runs")
                .header("content-type", "application/json")
                .body(Body::from(
                    json!({
                        "source": { "kind": "local_file", "path": "" },
                        "catalog": {},
                        "identification": { "enabled": true, "min_score": 0.82, "ambiguous_margin": 0.03, "max_candidates": 5 },
                        "transcription": { "enabled": true },
                        "music": { "enabled": true, "window_seconds": 30, "hop_seconds": 15, "min_bpm": 60, "max_bpm": 200 }
                    })
                    .to_string(),
                ))
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(response.status(), StatusCode::BAD_REQUEST);
}

#[tokio::test]
async fn song_run_creation_returns_run_id_and_missing_report_404() {
    let dir = tempfile::tempdir().unwrap();
    let app = build_app(RunManager::new(dir.path().to_path_buf()));
    let response = app
        .clone()
        .oneshot(
            Request::post("/api/workflows/song-analysis/runs")
                .header("content-type", "application/json")
                .body(Body::from(
                    json!({
                        "source": { "kind": "local_file", "path": dir.path().join("missing.mp3") },
                        "work_dir": dir.path().join("song-work"),
                        "catalog": {},
                        "identification": { "enabled": true, "min_score": 0.82, "ambiguous_margin": 0.03, "max_candidates": 5 },
                        "transcription": { "enabled": true },
                        "music": { "enabled": true, "window_seconds": 30, "hop_seconds": 15, "min_bpm": 60, "max_bpm": 200 }
                    })
                    .to_string(),
                ))
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(response.status(), StatusCode::OK);
    let bytes = axum::body::to_bytes(response.into_body(), usize::MAX)
        .await
        .unwrap();
    let record: studio_core::RunRecord = serde_json::from_slice(&bytes).unwrap();
    let report_response = app
        .oneshot(
            Request::get(format!("/api/runs/{}/report", record.run_id))
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(report_response.status(), StatusCode::NOT_FOUND);
}

#[tokio::test]
async fn run_creation_returns_run_id_and_missing_report_404() {
    let dir = tempfile::tempdir().unwrap();
    let app = build_app(RunManager::new(dir.path().to_path_buf()));
    let response = app
        .clone()
        .oneshot(
            Request::post("/api/workflows/youtube-video/runs")
                .header("content-type", "application/json")
                .body(Body::from(
                    json!({
                        "source": { "kind": "local_file", "path": dir.path().join("missing.mp4") },
                        "scene_threshold": 27,
                        "min_scene_len": 15,
                        "visual_sample_every": 30
                    })
                    .to_string(),
                ))
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(response.status(), StatusCode::OK);
    let bytes = axum::body::to_bytes(response.into_body(), usize::MAX)
        .await
        .unwrap();
    let record: studio_core::RunRecord = serde_json::from_slice(&bytes).unwrap();
    let report_response = app
        .oneshot(
            Request::get(format!("/api/runs/{}/report", record.run_id))
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(report_response.status(), StatusCode::NOT_FOUND);
}

#[tokio::test]
async fn event_history_returns_stored_run_events() {
    let dir = tempfile::tempdir().unwrap();
    let manager = RunManager::new(dir.path().to_path_buf());
    let run = manager
        .start_youtube_video(YoutubeRunRequest::local_file(
            dir.path().join("missing.mp4"),
        ))
        .await
        .unwrap();
    manager.cancel_run(run.run_id).await.unwrap();
    let app = build_app(manager);

    let response = app
        .oneshot(
            Request::get(format!("/api/runs/{}/events/history", run.run_id))
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap();

    assert_eq!(response.status(), StatusCode::OK);
    let bytes = axum::body::to_bytes(response.into_body(), usize::MAX)
        .await
        .unwrap();
    let value: serde_json::Value = serde_json::from_slice(&bytes).unwrap();
    assert!(value
        .as_array()
        .unwrap()
        .iter()
        .any(|event| event["status"] == "canceled"));
}

#[tokio::test]
async fn list_runs_returns_persisted_runs() {
    let dir = tempfile::tempdir().unwrap();
    let manager = RunManager::new(dir.path().to_path_buf());
    let run = manager
        .start_youtube_video(YoutubeRunRequest::local_file(
            dir.path().join("missing.mp4"),
        ))
        .await
        .unwrap();
    manager.cancel_run(run.run_id).await.unwrap();
    let app = build_app(RunManager::new(dir.path().to_path_buf()));

    let response = app
        .oneshot(
            Request::get("/api/runs?limit=10&status=canceled")
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap();

    assert_eq!(response.status(), StatusCode::OK);
    let bytes = axum::body::to_bytes(response.into_body(), usize::MAX)
        .await
        .unwrap();
    let records: Vec<studio_core::RunRecord> = serde_json::from_slice(&bytes).unwrap();
    assert!(records.iter().any(|record| record.run_id == run.run_id));
}

#[tokio::test]
async fn media_route_serves_referenced_file() {
    let dir = tempfile::tempdir().unwrap();
    let media_path = dir.path().join("sample.mp4");
    std::fs::write(&media_path, b"media bytes").unwrap();
    let manager = RunManager::new(dir.path().to_path_buf());
    let run = manager
        .start_youtube_video(YoutubeRunRequest::local_file(&media_path))
        .await
        .unwrap();
    write_test_video_report(&run, &media_path);
    let app = build_app(manager);

    let response = app
        .oneshot(
            Request::get(format!(
                "/api/runs/{}/media?path={}",
                run.run_id,
                media_path.to_string_lossy()
            ))
            .body(Body::empty())
            .unwrap(),
        )
        .await
        .unwrap();

    assert_eq!(response.status(), StatusCode::OK);
    let bytes = axum::body::to_bytes(response.into_body(), usize::MAX)
        .await
        .unwrap();
    assert_eq!(&bytes[..], b"media bytes");
}

#[tokio::test]
async fn media_route_rejects_unreferenced_file() {
    let dir = tempfile::tempdir().unwrap();
    let media_path = dir.path().join("sample.mp4");
    let other_path = dir.path().join("other.mp4");
    std::fs::write(&media_path, b"media bytes").unwrap();
    std::fs::write(&other_path, b"other bytes").unwrap();
    let manager = RunManager::new(dir.path().to_path_buf());
    let run = manager
        .start_youtube_video(YoutubeRunRequest::local_file(&media_path))
        .await
        .unwrap();
    write_test_video_report(&run, &media_path);
    let app = build_app(manager);

    let response = app
        .oneshot(
            Request::get(format!(
                "/api/runs/{}/media?path={}",
                run.run_id,
                other_path.to_string_lossy()
            ))
            .body(Body::empty())
            .unwrap(),
        )
        .await
        .unwrap();

    assert_eq!(response.status(), StatusCode::FORBIDDEN);
}

fn write_test_video_report(run: &studio_core::RunRecord, media_path: &std::path::Path) {
    if let Some(parent) = run.report_path.parent() {
        std::fs::create_dir_all(parent).unwrap();
    }
    std::fs::write(
        &run.report_path,
        json!({
            "workflow": "youtube_video_analysis",
            "source": { "url": null, "local_video": media_path.to_string_lossy() },
            "assets": {
                "work_dir": run.work_dir.to_string_lossy(),
                "report_path": run.report_path.to_string_lossy(),
                "audio_wav": null
            },
            "capabilities": { "completed": [], "skipped": [] },
            "video": {
                "width": 1920,
                "height": 1080,
                "frame_rate": "30/1",
                "duration_seconds": 1.0,
                "frames_processed": 0,
                "scenes": [],
                "observations": []
            },
            "transcription": { "status": "skipped", "text": null, "segments": [], "message": null },
            "audio": { "status": "skipped", "frames_processed": 0, "events": [], "message": null },
            "text": { "status": "skipped", "segments_processed": 0, "events": [], "message": null },
            "data_buckets": []
        })
        .to_string(),
    )
    .unwrap();
}
