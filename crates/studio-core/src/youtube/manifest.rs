use std::collections::BTreeMap;
use std::path::PathBuf;
use std::process::Command;

use serde::{Deserialize, Serialize};

use super::filters::{
    manifest_filter_needs_enrichment, metadata_filter_matches, validate_manifest_filter,
    ManifestFilterSpec,
};
use crate::error::{Result, StudioError};
use crate::media::validate_youtube_url;
use crate::system::resolve_command;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum YoutubeCollectionSource {
    PlaylistUrl { url: String },
    ChannelUrl { url: String },
    YoutubeUrl { url: String },
}

impl YoutubeCollectionSource {
    pub fn url(&self) -> &str {
        match self {
            Self::PlaylistUrl { url } | Self::ChannelUrl { url } | Self::YoutubeUrl { url } => url,
        }
    }

    pub fn kind_name(&self) -> &'static str {
        match self {
            Self::PlaylistUrl { .. } => "playlist_url",
            Self::ChannelUrl { .. } => "channel_url",
            Self::YoutubeUrl { .. } => "youtube_url",
        }
    }
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum MetadataDepth {
    Fast,
    EnrichedWhenNeeded,
    Full,
}

impl Default for MetadataDepth {
    fn default() -> Self {
        Self::EnrichedWhenNeeded
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct YoutubeCollectionManifestRequest {
    pub source: YoutubeCollectionSource,
    #[serde(default)]
    pub metadata_filter: ManifestFilterSpec,
    #[serde(default)]
    pub metadata_depth: MetadataDepth,
    pub max_items: Option<u64>,
}

impl YoutubeCollectionManifestRequest {
    pub fn validate(&self) -> Result<()> {
        validate_youtube_url(self.source.url())?;
        validate_manifest_filter(&self.metadata_filter)?;
        if self.max_items == Some(0) {
            return Err(StudioError::InvalidRequest(
                "max_items must be positive when provided".to_string(),
            ));
        }
        Ok(())
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct YoutubeCollectionManifest {
    pub collection_id: String,
    pub source: YoutubeCollectionSource,
    pub title: Option<String>,
    pub items: Vec<YoutubeCollectionManifestItem>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct YoutubeCollectionManifestItem {
    pub item_id: String,
    pub youtube_id: Option<String>,
    pub playlist_index: Option<u64>,
    pub title: Option<String>,
    pub source_url: String,
    pub duration_seconds: Option<f64>,
    pub upload_date: Option<String>,
}

pub fn discover_youtube_collection_manifest(
    request: YoutubeCollectionManifestRequest,
) -> Result<YoutubeCollectionManifest> {
    request.validate()?;
    let mut manifest = discover_collection_manifest(&request.source, request.max_items)?;
    let needs_enrichment = request.metadata_depth == MetadataDepth::Full
        || (request.metadata_depth == MetadataDepth::EnrichedWhenNeeded
            && manifest_filter_needs_enrichment(&request.metadata_filter));
    if needs_enrichment {
        enrich_manifest_items(&mut manifest)?;
    }
    manifest
        .items
        .retain(|item| metadata_filter_matches(item, &request.metadata_filter));
    Ok(manifest)
}

#[derive(Debug, Deserialize)]
struct YtDlpCollectionJson {
    id: Option<String>,
    title: Option<String>,
    webpage_url: Option<String>,
    entries: Option<Vec<Option<YtDlpEntryJson>>>,
}

#[derive(Debug, Deserialize)]
struct YtDlpEntryJson {
    id: Option<String>,
    title: Option<String>,
    url: Option<String>,
    webpage_url: Option<String>,
    original_url: Option<String>,
    playlist_index: Option<u64>,
    duration: Option<f64>,
    upload_date: Option<String>,
}

pub(super) fn discover_collection_manifest(
    source: &YoutubeCollectionSource,
    max_items: Option<u64>,
) -> Result<YoutubeCollectionManifest> {
    let command = PathBuf::from("yt-dlp");
    if resolve_command(&command).is_none() {
        return Err(StudioError::Workflow(
            "yt-dlp is required for YouTube collection discovery".to_string(),
        ));
    }

    let output = Command::new("yt-dlp")
        .arg("--flat-playlist")
        .arg("-J")
        .arg(source.url())
        .output()?;
    if !output.status.success() {
        return Err(StudioError::Workflow(format!(
            "yt-dlp collection discovery failed: {}",
            String::from_utf8_lossy(&output.stderr).trim()
        )));
    }

    let parsed: YtDlpCollectionJson = serde_json::from_slice(&output.stdout)
        .map_err(|err| StudioError::Workflow(err.to_string()))?;
    collection_manifest_from_yt_dlp(source.clone(), parsed, max_items)
}

fn collection_manifest_from_yt_dlp(
    source: YoutubeCollectionSource,
    parsed: YtDlpCollectionJson,
    max_items: Option<u64>,
) -> Result<YoutubeCollectionManifest> {
    let collection_id = sanitize_item_id(
        parsed
            .id
            .as_deref()
            .or(parsed.webpage_url.as_deref())
            .unwrap_or_else(|| source.url()),
    );
    let mut seen = BTreeMap::<String, u64>::new();
    let limit = max_items.unwrap_or(u64::MAX) as usize;
    let items = parsed
        .entries
        .unwrap_or_default()
        .into_iter()
        .flatten()
        .take(limit)
        .enumerate()
        .map(|(index, entry)| {
            let mut item_id = entry
                .id
                .as_deref()
                .map(sanitize_item_id)
                .filter(|value| !value.is_empty())
                .unwrap_or_else(|| format!("item-{}", index + 1));
            let count = seen.entry(item_id.clone()).or_insert(0);
            if *count > 0 {
                item_id = format!("{item_id}-{}", *count + 1);
            }
            *count += 1;
            YoutubeCollectionManifestItem {
                item_id,
                youtube_id: entry.id.clone(),
                playlist_index: entry.playlist_index.or(Some((index + 1) as u64)),
                title: entry.title.clone(),
                source_url: source_url_from_entry(&entry),
                duration_seconds: entry.duration,
                upload_date: entry.upload_date.clone(),
            }
        })
        .collect();

    Ok(YoutubeCollectionManifest {
        collection_id,
        source,
        title: parsed.title,
        items,
    })
}

pub(super) fn enrich_manifest_items(manifest: &mut YoutubeCollectionManifest) -> Result<()> {
    let command = PathBuf::from("yt-dlp");
    if resolve_command(&command).is_none() {
        return Err(StudioError::Workflow(
            "yt-dlp is required for YouTube collection metadata enrichment".to_string(),
        ));
    }

    for item in &mut manifest.items {
        if item.duration_seconds.is_some() && item.upload_date.is_some() && item.title.is_some() {
            continue;
        }
        let output = Command::new("yt-dlp")
            .arg("--skip-download")
            .arg("--no-playlist")
            .arg("-J")
            .arg(&item.source_url)
            .output()?;
        if !output.status.success() {
            continue;
        }
        let Ok(entry) = serde_json::from_slice::<YtDlpEntryJson>(&output.stdout) else {
            continue;
        };
        if item.youtube_id.is_none() {
            item.youtube_id = entry.id;
        }
        if item.title.is_none() {
            item.title = entry.title;
        }
        if item.duration_seconds.is_none() {
            item.duration_seconds = entry.duration;
        }
        if item.upload_date.is_none() {
            item.upload_date = entry.upload_date;
        }
    }
    Ok(())
}

fn source_url_from_entry(entry: &YtDlpEntryJson) -> String {
    for value in [&entry.webpage_url, &entry.original_url, &entry.url]
        .into_iter()
        .flatten()
    {
        if value.starts_with("http://") || value.starts_with("https://") {
            return value.clone();
        }
    }
    if let Some(id) = entry.id.as_deref().or(entry.url.as_deref()) {
        return format!("https://www.youtube.com/watch?v={id}");
    }
    "https://www.youtube.com/".to_string()
}

fn sanitize_item_id(value: &str) -> String {
    let mut sanitized = value
        .chars()
        .map(|ch| {
            if ch.is_ascii_alphanumeric() || ch == '-' || ch == '_' {
                ch
            } else {
                '-'
            }
        })
        .collect::<String>()
        .trim_matches('-')
        .to_string();
    while sanitized.contains("--") {
        sanitized = sanitized.replace("--", "-");
    }
    if sanitized.is_empty() {
        "collection".to_string()
    } else {
        sanitized
    }
}
