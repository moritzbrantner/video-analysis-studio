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
pub(crate) use request::{
    default_min_scene_len, default_scene_threshold, default_visual_sample_every,
    validate_scene_options,
};
pub use request::{
    ExternalCommandConfig, ModelCommandConfig, SourceSpec, TranscriptionConfig,
    TranscriptionEngine, YoutubeRunOptions, YoutubeRunRequest,
};
pub use video::run_youtube_video_workflow;
