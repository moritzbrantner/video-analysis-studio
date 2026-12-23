use std::path::{Path, PathBuf};

use audio_analysis_transcription::WhisperCppConfig;
use serde::{Deserialize, Serialize};

use crate::error::{Result, StudioError};
use crate::media::{validate_local_file, validate_youtube_url};

const DEFAULT_SCENE_THRESHOLD: f32 = 27.0;
const DEFAULT_MIN_SCENE_LEN: u64 = 15;
const DEFAULT_VISUAL_SAMPLE_EVERY: u64 = 30;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum SourceSpec {
    YoutubeUrl { url: String },
    LocalFile { path: PathBuf },
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct ExternalCommandConfig {
    pub command: PathBuf,
    #[serde(default)]
    pub args: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct TranscriptionConfig {
    pub enabled: bool,
    #[serde(default)]
    pub engine: TranscriptionEngine,
    pub command: Option<ExternalCommandConfig>,
    #[serde(default)]
    pub whisper_cpp: WhisperCppConfig,
}

impl Default for TranscriptionConfig {
    fn default() -> Self {
        Self {
            enabled: true,
            engine: TranscriptionEngine::default(),
            command: None,
            whisper_cpp: WhisperCppConfig::default(),
        }
    }
}

impl TranscriptionConfig {
    pub fn normalized(mut self) -> Self {
        if self.engine == TranscriptionEngine::Whisper && self.command.is_none() {
            self.engine = TranscriptionEngine::WhisperCpp;
        }
        self
    }
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum TranscriptionEngine {
    WhisperCpp,
    Whisper,
    #[serde(alias = "fast_whisper")]
    FasterWhisper,
    WhisperX,
}

impl Default for TranscriptionEngine {
    fn default() -> Self {
        Self::WhisperCpp
    }
}

#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq, Eq)]
pub struct ModelCommandConfig {
    pub object: Option<ExternalCommandConfig>,
    pub ocr: Option<ExternalCommandConfig>,
    pub text: Option<ExternalCommandConfig>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct YoutubeRunRequest {
    pub source: SourceSpec,
    pub work_dir: Option<PathBuf>,
    #[serde(default = "default_scene_threshold")]
    pub scene_threshold: f32,
    #[serde(default = "default_min_scene_len")]
    pub min_scene_len: u64,
    pub max_frames: Option<u64>,
    #[serde(default = "default_visual_sample_every")]
    pub visual_sample_every: u64,
    #[serde(default)]
    pub transcription: TranscriptionConfig,
    #[serde(default)]
    pub models: ModelCommandConfig,
}

impl YoutubeRunRequest {
    pub fn local_file(path: impl Into<PathBuf>) -> Self {
        Self {
            source: SourceSpec::LocalFile { path: path.into() },
            work_dir: None,
            scene_threshold: DEFAULT_SCENE_THRESHOLD,
            min_scene_len: DEFAULT_MIN_SCENE_LEN,
            max_frames: None,
            visual_sample_every: DEFAULT_VISUAL_SAMPLE_EVERY,
            transcription: TranscriptionConfig::default(),
            models: ModelCommandConfig::default(),
        }
    }

    pub fn youtube_url(url: impl Into<String>) -> Self {
        Self {
            source: SourceSpec::YoutubeUrl { url: url.into() },
            work_dir: None,
            scene_threshold: DEFAULT_SCENE_THRESHOLD,
            min_scene_len: DEFAULT_MIN_SCENE_LEN,
            max_frames: None,
            visual_sample_every: DEFAULT_VISUAL_SAMPLE_EVERY,
            transcription: TranscriptionConfig::default(),
            models: ModelCommandConfig::default(),
        }
    }

    pub fn validate(&self) -> Result<()> {
        validate_scene_options(
            self.scene_threshold,
            self.min_scene_len,
            self.visual_sample_every,
        )?;
        match &self.source {
            SourceSpec::YoutubeUrl { url } => validate_youtube_url(url),
            SourceSpec::LocalFile { path } => validate_local_file(path),
        }
    }

    pub fn resolved_work_dir(&self, data_dir: &Path, run_id: uuid::Uuid) -> PathBuf {
        self.work_dir
            .clone()
            .unwrap_or_else(|| data_dir.join("runs").join(run_id.to_string()))
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct YoutubeRunOptions {
    #[serde(default = "default_scene_threshold")]
    pub scene_threshold: f32,
    #[serde(default = "default_min_scene_len")]
    pub min_scene_len: u64,
    pub max_frames: Option<u64>,
    #[serde(default = "default_visual_sample_every")]
    pub visual_sample_every: u64,
    #[serde(default)]
    pub transcription: TranscriptionConfig,
    #[serde(default)]
    pub models: ModelCommandConfig,
}

impl Default for YoutubeRunOptions {
    fn default() -> Self {
        Self {
            scene_threshold: DEFAULT_SCENE_THRESHOLD,
            min_scene_len: DEFAULT_MIN_SCENE_LEN,
            max_frames: None,
            visual_sample_every: DEFAULT_VISUAL_SAMPLE_EVERY,
            transcription: TranscriptionConfig::default(),
            models: ModelCommandConfig::default(),
        }
    }
}

impl YoutubeRunOptions {
    pub fn validate(&self) -> Result<()> {
        validate_scene_options(
            self.scene_threshold,
            self.min_scene_len,
            self.visual_sample_every,
        )
    }

    pub(super) fn to_request(&self, source: SourceSpec, work_dir: PathBuf) -> YoutubeRunRequest {
        YoutubeRunRequest {
            source,
            work_dir: Some(work_dir),
            scene_threshold: self.scene_threshold,
            min_scene_len: self.min_scene_len,
            max_frames: self.max_frames,
            visual_sample_every: self.visual_sample_every,
            transcription: self.transcription.clone(),
            models: self.models.clone(),
        }
    }
}

pub(crate) fn default_scene_threshold() -> f32 {
    DEFAULT_SCENE_THRESHOLD
}

pub(crate) fn default_min_scene_len() -> u64 {
    DEFAULT_MIN_SCENE_LEN
}

pub(crate) fn default_visual_sample_every() -> u64 {
    DEFAULT_VISUAL_SAMPLE_EVERY
}

/// Limits shared by every request that cuts scenes and samples frames.
pub(crate) fn validate_scene_options(
    scene_threshold: f32,
    min_scene_len: u64,
    visual_sample_every: u64,
) -> Result<()> {
    if !scene_threshold.is_finite() || scene_threshold <= 0.0 {
        return Err(StudioError::InvalidRequest(
            "scene_threshold must be finite and positive".to_string(),
        ));
    }
    if min_scene_len == 0 {
        return Err(StudioError::InvalidRequest(
            "min_scene_len must be positive".to_string(),
        ));
    }
    if visual_sample_every == 0 {
        return Err(StudioError::InvalidRequest(
            "visual_sample_every must be positive".to_string(),
        ));
    }
    Ok(())
}
