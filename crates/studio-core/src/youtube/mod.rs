//! The YouTube workflows: one video, or a collection of them.

mod collection;
mod filters;
mod manifest;
mod request;
mod video;

pub use collection::{run_youtube_collection_workflow, YoutubeCollectionRunRequest};
pub use filters::{
    AlreadyDownloadedPolicy, FailedProbeBehavior, LocalFileFilterSpec, ManifestFilterSpec,
};
pub use manifest::{
    discover_youtube_collection_manifest, MetadataDepth, YoutubeCollectionManifest,
    YoutubeCollectionManifestItem, YoutubeCollectionManifestRequest, YoutubeCollectionSource,
};
pub use request::{
    ExternalCommandConfig, ModelCommandConfig, SourceSpec, TranscriptionConfig,
    TranscriptionEngine, YoutubeRunOptions, YoutubeRunRequest, DEFAULT_MIN_SCENE_LEN,
    DEFAULT_SCENE_THRESHOLD, DEFAULT_VISUAL_SAMPLE_EVERY,
};
pub use video::run_youtube_video_workflow;
