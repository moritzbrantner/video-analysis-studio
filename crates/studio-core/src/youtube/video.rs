use std::collections::BTreeMap;
use std::fs;
use std::path::{Path, PathBuf};

use audio_analysis_processing::AudioEnergyAnalyzer;
use model_runtime::{DownloadedModel, HuggingFaceModelSpec, ModelTask};
use text_transcripts::{segment_to_owned_text_segment, TranscriptSegment};
use video_analysis_core::{
    AnalysisEvent, Observation, ObservationKind, RealtimeVideoPipeline, SampledVideoAnalyzer,
};
use video_analysis_data::{
    BucketAggregator, BucketConfig, DataBucket, DataRecord, DataStreamKind, StreamSummary,
};
use video_analysis_detectors::ContentDetector;
use video_analysis_ffmpeg::{FfmpegAudioSource, FfmpegAudioSourceOptions, FfmpegVideoSource};
use video_analysis_ingest::{AudioFrameSource, VideoFrameSource};
use video_analysis_models::{ExternalCommandModel, ModelTextAnalyzer, ModelVideoAnalyzer};

use super::request::{SourceSpec, YoutubeRunRequest};
use crate::error::Result;
use crate::report::{
    AssetReport, AudioReport, CapabilityReport, DataBucketReport, EventReport, ObservationReport,
    RegionReport, SceneReport, SourceReport, StreamBucketReport, TextReport, TranscriptionReport,
    VideoReport, YoutubeVideoReport,
};
use crate::run_manager::{RunCancellationToken, WorkflowProgress};
use crate::workflow_support::{
    display_path, download_youtube_video, transcribe_media, write_json_report,
};

pub fn run_youtube_video_workflow(
    request: YoutubeRunRequest,
    work_dir: PathBuf,
    report_path: PathBuf,
    cancellation: RunCancellationToken,
    progress: &mut dyn FnMut(WorkflowProgress),
) -> Result<YoutubeVideoReport> {
    request.validate()?;
    cancellation.check()?;
    fs::create_dir_all(&work_dir)?;

    let mut completed = Vec::new();
    let mut skipped = Vec::new();

    let (source_url, video_path) = match &request.source {
        SourceSpec::LocalFile { path } => (None, path.clone()),
        SourceSpec::YoutubeUrl { url } => {
            let path = download_youtube_video(url, &work_dir, &cancellation)?;
            completed.push("youtube_download".to_string());
            (Some(url.clone()), path)
        }
    };
    cancellation.check()?;

    let mut data_buckets = Vec::new();
    let mut aggregator = BucketAggregator::new(BucketConfig::record_count(1_000)?)?;
    let (video, observations) = analyze_video(
        &request,
        &video_path,
        &mut aggregator,
        &mut data_buckets,
        &cancellation,
    )?;
    completed.push("scene_detection".to_string());
    if request.models.object.is_some() {
        completed.push("object_person_detection".to_string());
    } else {
        skipped.push("object/person detection: configure models.object".to_string());
    }
    if request.models.ocr.is_some() {
        completed.push("ocr".to_string());
    } else {
        skipped.push("on-screen text OCR: configure models.ocr".to_string());
    }

    let (transcription, audio_wav) = transcribe_media(
        &request.transcription,
        &video_path,
        &work_dir,
        &cancellation,
        &mut |event| {
            progress(WorkflowProgress::phase(
                "transcriber",
                event.phase.as_str(),
                event.message,
                event.progress,
            ));
        },
    )?;
    match transcription.status.as_str() {
        "completed" => completed.push("transcription".to_string()),
        _ => skipped.push(format!(
            "transcription: {}",
            transcription.message.as_deref().unwrap_or("not available")
        )),
    }

    let audio = match analyze_audio(
        &video_path,
        &mut aggregator,
        &mut data_buckets,
        &cancellation,
    ) {
        Ok(report) => {
            completed.push("audio_analysis".to_string());
            report
        }
        Err(err) => AudioReport {
            status: "skipped".to_string(),
            frames_processed: 0,
            events: Vec::new(),
            message: Some(err.to_string()),
        },
    };
    if audio.status != "completed" {
        skipped.push(format!(
            "audio analysis: {}",
            audio.message.as_deref().unwrap_or("not available")
        ));
    }

    let text =
        match analyze_transcript_text(&request, &transcription, &mut aggregator, &mut data_buckets)
        {
            Ok(report) => {
                if report.status == "completed" {
                    completed.push("transcript_text_analysis".to_string());
                }
                report
            }
            Err(err) => TextReport {
                status: "skipped".to_string(),
                segments_processed: 0,
                events: Vec::new(),
                message: Some(err.to_string()),
            },
        };
    if text.status != "completed" {
        skipped.push(format!(
            "transcript text analysis: {}",
            text.message.as_deref().unwrap_or("not available")
        ));
    }

    if let Some(bucket) = aggregator.finish() {
        data_buckets.push(bucket_report(&bucket));
    }
    cancellation.check()?;

    let report = YoutubeVideoReport {
        workflow: "youtube-video".to_string(),
        source: SourceReport {
            url: source_url,
            local_video: display_path(&video_path),
        },
        assets: AssetReport {
            work_dir: display_path(&work_dir),
            report_path: display_path(&report_path),
            audio_wav: audio_wav.as_ref().map(|path| display_path(path)),
        },
        capabilities: CapabilityReport { completed, skipped },
        video: video_report_with_observations(video, observations),
        transcription,
        audio,
        text,
        data_buckets,
    };

    write_json_report(&report_path, &report)?;
    Ok(report)
}

fn analyze_video(
    request: &YoutubeRunRequest,
    video_path: &Path,
    aggregator: &mut BucketAggregator,
    data_buckets: &mut Vec<DataBucketReport>,
    cancellation: &RunCancellationToken,
) -> Result<(VideoReport, Vec<ObservationReport>)> {
    let mut source = FfmpegVideoSource::open(video_path)?;
    let metadata = source.metadata().clone();
    let mut pipeline = build_video_pipeline(request)?;

    while let Some(frame) = source.next_video_frame()? {
        cancellation.check()?;
        let frame_ref = frame.as_frame();
        let record = DataRecord::video_frame("video", frame.position.frame_index, &frame_ref);
        push_record(aggregator, record, data_buckets)?;
        pipeline.process_frame(frame)?;
        if request
            .max_frames
            .map(|limit| pipeline.frames_processed() >= limit)
            .unwrap_or(false)
        {
            break;
        }
    }

    let result = pipeline.finish_analysis()?;
    let observations = result
        .observations
        .iter()
        .map(observation_report)
        .collect::<Vec<_>>();
    let scenes = result
        .detection
        .scenes
        .iter()
        .enumerate()
        .map(|(index, scene)| {
            let scene_observations = observations
                .iter()
                .filter(|observation| observation.scene_index == Some(index as u64))
                .cloned()
                .collect();
            SceneReport {
                index: index as u64,
                start_frame: scene.start.frame_index,
                end_frame: scene.end.frame_index,
                start_seconds: scene.start.timestamp.seconds(),
                end_seconds: scene.end.timestamp.seconds(),
                observations: scene_observations,
            }
        })
        .collect::<Vec<_>>();

    Ok((
        VideoReport {
            width: metadata.width,
            height: metadata.height,
            frame_rate: format!(
                "{}/{}",
                metadata.frame_rate.numer(),
                metadata.frame_rate.denom()
            ),
            duration_seconds: metadata.duration_seconds,
            frames_processed: result.frames_processed,
            scenes,
            observations: Vec::new(),
        },
        observations,
    ))
}

fn build_video_pipeline(request: &YoutubeRunRequest) -> Result<RealtimeVideoPipeline> {
    let mut builder = RealtimeVideoPipeline::builder()
        .scene_detector(ContentDetector::new(
            request.scene_threshold,
            request.min_scene_len,
        ))
        .start_in_scene(true);

    if let Some(command) = &request.models.object {
        let backend = ExternalCommandModel::new(
            &command.command,
            downloaded_external_model("object-command", ModelTask::ObjectDetection),
        )
        .args(command.args.clone());
        builder = builder.video_analyzer(SampledVideoAnalyzer::new(
            ModelVideoAnalyzer::new("object_person_detector", backend),
            request.visual_sample_every,
        ));
    }

    if let Some(command) = &request.models.ocr {
        let backend = ExternalCommandModel::new(
            &command.command,
            downloaded_external_model("ocr-command", ModelTask::Custom("ocr".to_string())),
        )
        .args(command.args.clone());
        builder = builder.video_analyzer(SampledVideoAnalyzer::new(
            ModelVideoAnalyzer::new("ocr", backend),
            request.visual_sample_every,
        ));
    }

    builder.build().map_err(Into::into)
}

fn analyze_audio(
    video_path: &Path,
    aggregator: &mut BucketAggregator,
    data_buckets: &mut Vec<DataBucketReport>,
    cancellation: &RunCancellationToken,
) -> Result<AudioReport> {
    let mut source = FfmpegAudioSource::open_path_with_options(
        video_path,
        FfmpegAudioSourceOptions::recorded().samples_per_chunk(16_384),
    )?;
    let mut pipeline = video_analysis_core::AudioPipeline::builder()
        .analyzer(AudioEnergyAnalyzer::default())
        .build()?;
    while let Some(frame) = source.next_audio_frame()? {
        cancellation.check()?;
        let frame_ref = frame.as_frame()?;
        let record = DataRecord::audio_frame("audio", pipeline.frames_processed(), &frame_ref);
        push_record(aggregator, record, data_buckets)?;
        pipeline.process_frame(frame)?;
    }

    let result = pipeline.finish_analysis()?;
    Ok(AudioReport {
        status: "completed".to_string(),
        frames_processed: result.frames_processed,
        events: result.events.iter().map(event_report).collect(),
        message: None,
    })
}

fn analyze_transcript_text(
    request: &YoutubeRunRequest,
    transcription: &TranscriptionReport,
    aggregator: &mut BucketAggregator,
    data_buckets: &mut Vec<DataBucketReport>,
) -> Result<TextReport> {
    if transcription.status != "completed" {
        return Ok(TextReport {
            status: "skipped".to_string(),
            segments_processed: 0,
            events: Vec::new(),
            message: Some("no transcript available".to_string()),
        });
    }

    let mut analyzer = request.models.text.as_ref().map(|command| {
        let model = ExternalCommandModel::new(
            &command.command,
            downloaded_external_model(
                "text-command",
                ModelTask::Custom("text_classification".to_string()),
            ),
        )
        .args(command.args.clone());
        ModelTextAnalyzer::new("transcript_text_model", model)
    });
    let mut events = Vec::new();

    for segment in &transcription.segments {
        let owned = segment_to_owned_text_segment(&TranscriptSegment {
            index: segment.index,
            start_seconds: segment.start_seconds,
            end_seconds: segment.end_seconds,
            text: segment.text.clone(),
            language: None,
            speaker: None,
            confidence: None,
            is_final: true,
        });
        let segment_ref = owned.as_segment();
        push_record(
            aggregator,
            DataRecord::text_segment("transcript", &segment_ref),
            data_buckets,
        )?;
        if let Some(analyzer) = &mut analyzer {
            events.extend(analyzer.analyze_segment(&segment_ref)?);
        }
    }

    if analyzer.is_none() {
        return Ok(TextReport {
            status: "skipped".to_string(),
            segments_processed: 0,
            events: Vec::new(),
            message: Some("text model command is not configured".to_string()),
        });
    }

    Ok(TextReport {
        status: "completed".to_string(),
        segments_processed: transcription.segments.len() as u64,
        events: events.iter().map(event_report).collect(),
        message: None,
    })
}

fn downloaded_external_model(name: &str, task: ModelTask) -> DownloadedModel {
    DownloadedModel {
        spec: HuggingFaceModelSpec::new(name, task).name(name),
        files: BTreeMap::new(),
    }
}

fn observation_report(observation: &Observation) -> ObservationReport {
    ObservationReport {
        timestamp_seconds: observation.timestamp.map(|timestamp| timestamp.seconds()),
        frame_index: observation.frame.map(|position| position.frame_index),
        scene_index: observation.scene_index,
        analyzer: observation.analyzer.clone(),
        kind: observation_kind_name(&observation.kind),
        label: observation.label.clone(),
        text: observation.text.clone(),
        score: observation.score,
        region: observation.region.map(RegionReport::from),
        track_id: observation.track_id.clone(),
        attributes: observation.attributes.clone(),
    }
}

fn observation_kind_name(kind: &ObservationKind) -> String {
    match kind {
        ObservationKind::Text => "text".to_string(),
        ObservationKind::Face => "face".to_string(),
        ObservationKind::Object => "object".to_string(),
        ObservationKind::Scene => "scene".to_string(),
        ObservationKind::Custom(value) => value.clone(),
    }
}

fn event_report(event: &AnalysisEvent) -> EventReport {
    EventReport {
        timestamp_seconds: event.timestamp.map(|timestamp| timestamp.seconds()),
        analyzer: event.analyzer.clone(),
        label: event.label.clone(),
        score: event.score,
    }
}

fn bucket_report(bucket: &DataBucket) -> DataBucketReport {
    DataBucketReport {
        bucket_index: bucket.bucket_index,
        records: bucket.records,
        estimated_bytes: bucket.estimated_bytes,
        streams: bucket
            .streams
            .iter()
            .map(|(stream_id, summary)| stream_bucket_report(stream_id, summary))
            .collect(),
    }
}

fn push_record(
    aggregator: &mut BucketAggregator,
    record: DataRecord<'_>,
    data_buckets: &mut Vec<DataBucketReport>,
) -> Result<()> {
    for bucket in aggregator.push(record)? {
        data_buckets.push(bucket_report(&bucket));
    }
    Ok(())
}

fn stream_bucket_report(stream_id: &str, summary: &StreamSummary) -> StreamBucketReport {
    StreamBucketReport {
        stream_id: stream_id.to_string(),
        records: summary.records,
        estimated_bytes: summary.estimated_bytes,
        payload_counts: summary
            .payload_counts
            .iter()
            .map(|(kind, count)| (data_stream_kind_name(*kind), *count))
            .collect(),
        video_frames: summary.video.frames,
        audio_frames: summary.audio.frames,
        text_segments: summary.text.segments,
    }
}

fn data_stream_kind_name(kind: DataStreamKind) -> String {
    match kind {
        DataStreamKind::Video => "video".to_string(),
        DataStreamKind::Audio => "audio".to_string(),
        DataStreamKind::Text => "text".to_string(),
        DataStreamKind::Number => "number".to_string(),
        DataStreamKind::Vector => "vector".to_string(),
        DataStreamKind::Custom => "custom".to_string(),
    }
}

fn video_report_with_observations(
    mut video_report: VideoReport,
    observations: Vec<ObservationReport>,
) -> VideoReport {
    video_report.observations = observations;
    video_report
}
