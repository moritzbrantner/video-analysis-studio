use std::fs;
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};

use super::filters::{
    describe_local_file_filter, describe_manifest_filter, local_file_filter_matches,
    manifest_filter_needs_enrichment, metadata_filter_matches, validate_local_file_filter,
    validate_manifest_filter, AlreadyDownloadedPolicy, FailedProbeBehavior, LocalFileFilterSpec,
    ManifestFilterSpec,
};
use super::manifest::{
    discover_collection_manifest, enrich_manifest_items, YoutubeCollectionManifest,
    YoutubeCollectionManifestItem, YoutubeCollectionSource,
};
use super::request::{SourceSpec, YoutubeRunOptions};
use super::video::run_youtube_video_workflow;
use crate::error::{Result, StudioError};
use crate::media::validate_youtube_url;
use crate::report::{
    AppliedCollectionFilters, CapabilityReport, CollectionAssetReport, CollectionItemReport,
    CollectionItemStatus, CollectionSummary, YoutubeCollectionReport,
    YoutubeCollectionSourceReport, YoutubeVideoReport,
};
use crate::run_manager::{RunCancellationToken, WorkflowProgress};
use crate::workflow_support::{display_path, download_youtube_video_to_dir, write_json_report};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct YoutubeCollectionRunRequest {
    pub source: Option<YoutubeCollectionSource>,
    pub manifest: Option<YoutubeCollectionManifest>,
    #[serde(default)]
    pub metadata_filter: ManifestFilterSpec,
    #[serde(default)]
    pub local_file_filter: LocalFileFilterSpec,
    #[serde(default)]
    pub analysis: YoutubeRunOptions,
    #[serde(default)]
    pub delete_filtered_downloads: bool,
    pub work_dir: Option<PathBuf>,
    pub max_items: Option<u64>,
}

impl YoutubeCollectionRunRequest {
    pub fn validate(&self) -> Result<()> {
        if self.source.is_none() && self.manifest.is_none() {
            return Err(StudioError::InvalidRequest(
                "source or manifest is required".to_string(),
            ));
        }
        if let Some(source) = &self.source {
            validate_youtube_url(source.url())?;
        }
        validate_manifest_filter(&self.metadata_filter)?;
        validate_local_file_filter(&self.local_file_filter)?;
        self.analysis.validate()?;
        if self.max_items == Some(0) {
            return Err(StudioError::InvalidRequest(
                "max_items must be positive when provided".to_string(),
            ));
        }
        Ok(())
    }

    pub fn resolved_work_dir(&self, data_dir: &Path, run_id: uuid::Uuid) -> PathBuf {
        self.work_dir
            .clone()
            .unwrap_or_else(|| data_dir.join("runs").join(run_id.to_string()))
    }
}

pub fn run_youtube_collection_workflow(
    request: YoutubeCollectionRunRequest,
    work_dir: PathBuf,
    report_path: PathBuf,
    cancellation: RunCancellationToken,
    progress: &mut dyn FnMut(WorkflowProgress),
) -> Result<YoutubeCollectionReport> {
    request.validate()?;
    cancellation.check()?;
    fs::create_dir_all(&work_dir)?;

    let mut manifest = match request.manifest.clone() {
        Some(manifest) => manifest,
        None => {
            let source = request.source.clone().ok_or_else(|| {
                StudioError::InvalidRequest("source or manifest is required".to_string())
            })?;
            discover_collection_manifest(&source, request.max_items)?
        }
    };
    if manifest_filter_needs_enrichment(&request.metadata_filter) {
        enrich_manifest_items(&mut manifest)?;
    }

    let manifest_path = work_dir.join("manifest.json");
    write_json_report(&manifest_path, &manifest)?;

    let mut completed = vec!["collection_discovery".to_string()];
    let mut skipped = Vec::new();
    let mut item_reports = Vec::new();
    let mut selected_items = 0_u64;
    let mut downloaded_items = 0_u64;

    for item in &manifest.items {
        cancellation.check()?;
        if !metadata_filter_matches(item, &request.metadata_filter) {
            item_reports.push(collection_item_report(
                item,
                None,
                CollectionItemStatus::MetadataFiltered,
                Some("filtered by metadata".to_string()),
                None,
            ));
            continue;
        }

        let item_dir = work_dir.join("items").join(&item.item_id);
        let media_dir = item_dir.join("media");
        let existing = find_existing_item_video(&media_dir);
        if existing.is_some()
            && request.metadata_filter.already_downloaded == AlreadyDownloadedPolicy::Skip
        {
            item_reports.push(collection_item_report(
                item,
                existing.as_ref(),
                CollectionItemStatus::SkippedExisting,
                Some("already downloaded".to_string()),
                None,
            ));
            continue;
        }

        selected_items += 1;
        let mut local_video = existing;
        if local_video.is_none() {
            match download_youtube_video_to_dir(
                &item.source_url,
                &media_dir,
                &item.item_id,
                &cancellation,
            ) {
                Ok(path) => {
                    downloaded_items += 1;
                    local_video = Some(path);
                }
                Err(error) => {
                    item_reports.push(collection_item_report(
                        item,
                        None,
                        CollectionItemStatus::Failed,
                        Some(error.to_string()),
                        None,
                    ));
                    continue;
                }
            }
        }

        let Some(local_video_path) = local_video.clone() else {
            item_reports.push(collection_item_report(
                item,
                None,
                CollectionItemStatus::Failed,
                Some("download did not produce a local video".to_string()),
                None,
            ));
            continue;
        };

        match local_file_filter_matches(&local_video_path, &request.local_file_filter) {
            Ok(true) => {}
            Ok(false) => {
                if request.delete_filtered_downloads {
                    let _ = fs::remove_file(&local_video_path);
                }
                item_reports.push(collection_item_report(
                    item,
                    Some(&local_video_path),
                    CollectionItemStatus::FileFiltered,
                    Some("filtered by local file metadata".to_string()),
                    None,
                ));
                continue;
            }
            Err(error) => match request.local_file_filter.failed_probe_behavior {
                FailedProbeBehavior::Include => {}
                FailedProbeBehavior::Filtered => {
                    item_reports.push(collection_item_report(
                        item,
                        Some(&local_video_path),
                        CollectionItemStatus::FileFiltered,
                        Some(error.to_string()),
                        None,
                    ));
                    continue;
                }
                FailedProbeBehavior::Failed => {
                    item_reports.push(collection_item_report(
                        item,
                        Some(&local_video_path),
                        CollectionItemStatus::Failed,
                        Some(error.to_string()),
                        None,
                    ));
                    continue;
                }
            },
        }

        let analysis_work_dir = item_dir.join("analysis-work");
        let item_report_path = item_dir.join("analysis.json");
        let item_request = request.analysis.to_request(
            SourceSpec::LocalFile {
                path: local_video_path.clone(),
            },
            analysis_work_dir.clone(),
        );
        match run_youtube_video_workflow(
            item_request,
            analysis_work_dir,
            item_report_path,
            cancellation.clone(),
            progress,
        ) {
            Ok(report) => item_reports.push(collection_item_report(
                item,
                Some(&local_video_path),
                CollectionItemStatus::Analyzed,
                None,
                Some(report),
            )),
            Err(error) => item_reports.push(collection_item_report(
                item,
                Some(&local_video_path),
                CollectionItemStatus::Failed,
                Some(error.to_string()),
                None,
            )),
        }
    }

    let analyzed_items = item_reports
        .iter()
        .filter(|item| item.status == CollectionItemStatus::Analyzed)
        .count() as u64;
    let failed_items = item_reports
        .iter()
        .filter(|item| item.status == CollectionItemStatus::Failed)
        .count() as u64;
    let filtered_items = item_reports
        .iter()
        .filter(|item| {
            matches!(
                item.status,
                CollectionItemStatus::MetadataFiltered | CollectionItemStatus::FileFiltered
            )
        })
        .count() as u64;
    let skipped_items = item_reports
        .iter()
        .filter(|item| item.status == CollectionItemStatus::SkippedExisting)
        .count() as u64;

    if analyzed_items > 0 {
        completed.push("collection_analysis".to_string());
    }
    if failed_items > 0 {
        skipped.push(format!("{failed_items} collection items failed"));
    }
    if filtered_items > 0 {
        skipped.push(format!("{filtered_items} collection items filtered"));
    }
    if skipped_items > 0 {
        skipped.push(format!("{skipped_items} existing collection items skipped"));
    }

    let total_duration_seconds = item_reports
        .iter()
        .filter_map(|item| item.report.as_ref()?.video.duration_seconds)
        .reduce(|left, right| left + right);

    let report = YoutubeCollectionReport {
        workflow: "youtube_collection_analysis".to_string(),
        collection: CollectionSummary {
            collection_id: manifest.collection_id.clone(),
            title: manifest.title.clone(),
            source_url: manifest.source.url().to_string(),
            discovered_items: manifest.items.len() as u64,
            selected_items,
            analyzed_items,
            failed_items,
            filtered_items,
            skipped_items,
            downloaded_items,
            total_duration_seconds,
        },
        source: YoutubeCollectionSourceReport {
            kind: manifest.source.kind_name().to_string(),
            url: manifest.source.url().to_string(),
            title: manifest.title.clone(),
        },
        filters: AppliedCollectionFilters {
            metadata: describe_manifest_filter(&request.metadata_filter),
            local_file: describe_local_file_filter(&request.local_file_filter),
        },
        items: item_reports,
        assets: CollectionAssetReport {
            work_dir: display_path(&work_dir),
            report_path: display_path(&report_path),
            manifest_path: display_path(&manifest_path),
        },
        capabilities: CapabilityReport { completed, skipped },
    };

    cancellation.check()?;
    write_json_report(&report_path, &report)?;

    if analyzed_items == 0 && failed_items > 0 {
        return Err(StudioError::Workflow(
            "collection analysis failed for every selected item".to_string(),
        ));
    }

    Ok(report)
}

fn find_existing_item_video(media_dir: &Path) -> Option<PathBuf> {
    let mut candidates = fs::read_dir(media_dir)
        .ok()?
        .filter_map(|entry| entry.ok().map(|entry| entry.path()))
        .filter(|path| is_video_file(path))
        .collect::<Vec<_>>();
    candidates.sort();
    candidates.pop()
}

pub(super) fn is_video_file(path: &Path) -> bool {
    matches!(
        path.extension()
            .and_then(|value| value.to_str())
            .map(|value| value.to_ascii_lowercase()),
        Some(value) if matches!(value.as_str(), "mp4" | "mkv" | "webm" | "mov")
    )
}

fn collection_item_report(
    item: &YoutubeCollectionManifestItem,
    local_video: Option<&PathBuf>,
    status: CollectionItemStatus,
    error: Option<String>,
    report: Option<YoutubeVideoReport>,
) -> CollectionItemReport {
    CollectionItemReport {
        item_id: item.item_id.clone(),
        youtube_id: item.youtube_id.clone(),
        playlist_index: item.playlist_index,
        title: item.title.clone(),
        source_url: item.source_url.clone(),
        local_video: local_video.map(|path| display_path(path)),
        status,
        error,
        report,
    }
}
