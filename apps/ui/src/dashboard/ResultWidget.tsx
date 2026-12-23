import {
  AssetSummary,
  CollectionDashboard,
  CollectionObjectBrowser,
  CollectionSummaryCards,
  DataBucketOverview,
  EventList,
  FlattenedCollectionTable,
  ModelObservationGrid,
  ObservationList,
  ResultPersistencePanel,
  ScenePanel,
  SourceSummary,
  SplitPlanTable,
  TranscriptPanel,
  VideoSummaryCards,
  SongDiagnosticsPanel,
  SongIdentificationPanel,
  SongMusicPanel,
  SongSourceAssetPanel,
  SongSummaryCards,
  type SubtitleGenerationReport,
  type StudioReport,
  type VideoRedCarsReport,
  type YoutubeVideoReport,
} from "../index";
import {
  isSongAnalysisReport,
  isSubtitleGenerationReport,
  isVideoRedCarsReport,
  isYoutubeCollectionReport,
  isYoutubeVideoReport,
} from "../api/client";
import { MediaPreviewPanel } from "../media";
import type { VideoSelectionControls } from "./video-selection";
import type { DashboardWidgetId } from "./layout";

export function renderWidget(
  widgetId: DashboardWidgetId,
  report: StudioReport,
  runId?: string | null,
  videoSelection?: VideoSelectionControls | null,
) {
  if (isVideoRedCarsReport(report)) {
    return renderWidget(widgetId, adaptVideoRedCarsReport(report), runId, videoSelection);
  }
  if (isYoutubeCollectionReport(report)) {
    switch (widgetId) {
      case "collection-summary":
      case "summary":
        return <CollectionSummaryCards report={report} />;
      case "collection-browser":
        return <CollectionObjectBrowser report={report} />;
      case "collection-table":
      case "data-buckets":
        return <FlattenedCollectionTable report={report} />;
      case "result-delivery":
        return (
          <ResultPersistencePanel
            result={report}
            defaultFilename={basename(report.assets.report_path) || "collection-analysis.json"}
            defaultLabel={report.collection.title ?? "Collection analysis"}
          />
        );
      default:
        return <CollectionDashboard report={report} />;
    }
  }
  if (isSubtitleGenerationReport(report)) {
    switch (widgetId) {
      case "summary":
      case "diagnostics":
      case "data-buckets":
        return <SubtitleDiagnosticsPanel report={report} />;
      case "source-assets":
        return (
          <div className="grid gap-4 2xl:grid-cols-2">
            <SourceSummary source={report.source} />
            <AssetSummary assets={report.assets} />
          </div>
        );
      case "transcript":
        return <TranscriptPanel transcription={report.transcription} />;
      case "result-delivery":
        return (
          <ResultPersistencePanel
            result={report}
            defaultFilename={basename(report.assets.report_path) || "subtitle-generation.json"}
            defaultLabel={basename(report.subtitle.path) || "Subtitle generation"}
          />
        );
      default:
        return <SubtitleDiagnosticsPanel report={report} />;
    }
  }
  if (isSongAnalysisReport(report)) {
    switch (widgetId) {
      case "summary":
        return <SongSummaryCards report={report} />;
      case "source-assets":
        return <SongSourceAssetPanel report={report} />;
      case "song-identification":
        return <SongIdentificationPanel report={report} />;
      case "song-music":
        return <SongMusicPanel report={report} />;
      case "transcript":
        return <TranscriptPanel transcription={report.lyrics} />;
      case "data-buckets":
        return <DataBucketOverview buckets={report.data_buckets} />;
      case "result-delivery":
        return (
          <ResultPersistencePanel
            result={report}
            defaultFilename={fileBasename(report.assets.report_path) || "song-analysis.json"}
            defaultLabel={
              report.identification.top_match?.title ??
              basename(report.source.local_media) ??
              "Song analysis"
            }
          />
        );
      case "diagnostics":
        return <SongDiagnosticsPanel report={report} />;
      default:
        return <SongDiagnosticsPanel report={report} />;
    }
  }
  if (!isYoutubeVideoReport(report)) {
    return null;
  }
  switch (widgetId) {
    case "media-preview":
      return (
        <MediaPreviewPanel
          ref={videoSelection?.mediaPreviewRef}
          report={report}
          runId={runId}
          activeSceneIndex={videoSelection?.activeSceneIndex}
          activeObservationIndex={videoSelection?.activeObservationIndex}
          activeTimelineItemId={videoSelection?.activeTimelineItemId}
          onSelectTimelineItem={videoSelection?.selectTimelineItem}
        />
      );
    case "summary":
      return <VideoSummaryCards video={report.video} />;
    case "source-assets":
      return (
        <div className="grid gap-4 2xl:grid-cols-2">
          <SourceSummary source={report.source} />
          <AssetSummary assets={report.assets} />
        </div>
      );
    case "scenes":
      return (
        <ScenePanel
          scenes={report.video.scenes}
          activeSceneIndex={videoSelection?.activeSceneIndex}
          onSelectScene={videoSelection?.selectTimelineScene}
        />
      );
    case "observations":
      return (
        <div className="grid gap-4 2xl:grid-cols-2">
          <ObservationList
            observations={report.video.observations}
            title="Video Observations"
            activeObservationIndex={videoSelection?.activeObservationIndex}
            onSelectObservation={videoSelection?.selectObservation}
          />
          <ModelObservationGrid
            observations={report.video.observations}
            activeObservationIndex={videoSelection?.activeObservationIndex}
            onSelectObservation={videoSelection?.selectObservation}
          />
        </div>
      );
    case "transcript":
      return (
        <TranscriptPanel
          transcription={report.transcription}
          activeSegmentIndex={videoSelection?.activeTranscriptSegmentIndex}
          onSelectSegment={videoSelection?.selectTranscriptSegment}
        />
      );
    case "audio-events":
      return (
        <EventList
          events={report.audio.events}
          title={`Audio Events (${report.audio.status})`}
          activeEventIndex={videoSelection?.activeAudioEventIndex}
          onSelectEvent={videoSelection?.selectAudioEvent}
        />
      );
    case "text-events":
      return (
        <EventList
          events={report.text.events}
          title={`Text Events (${report.text.status})`}
          activeEventIndex={videoSelection?.activeTextEventIndex}
          onSelectEvent={videoSelection?.selectTextEvent}
        />
      );
    case "data-buckets":
      return <DataBucketOverview buckets={report.data_buckets} />;
    case "collection-summary":
    case "collection-browser":
    case "collection-table":
      return <DiagnosticsPanel report={report} />;
    case "result-delivery":
      return (
        <ResultPersistencePanel
          result={report}
          defaultFilename={basename(report.assets.report_path) || "analysis.json"}
          defaultLabel={basename(report.source.local_video) || "Analysis result"}
        />
      );
    case "split-plan":
      return <SplitPlanTable scenes={report.video.scenes} videoName={basename(report.source.local_video)} />;
    case "diagnostics":
      return <DiagnosticsPanel report={report} />;
  }
}

export function reportForVideoSelection(report: StudioReport): YoutubeVideoReport | null {
  if (isYoutubeVideoReport(report)) {
    return report;
  }
  if (isVideoRedCarsReport(report)) {
    return adaptVideoRedCarsReport(report);
  }
  return null;
}

function adaptVideoRedCarsReport(report: VideoRedCarsReport): YoutubeVideoReport {
  return {
    workflow: report.workflow,
    use_case: report.use_case,
    source: report.source,
    assets: report.assets,
    capabilities: report.capabilities,
    video: {
      ...report.video,
    },
    transcription: {
      status: "skipped",
      text: null,
      segments: [],
      message: "Not part of this workflow",
    },
    audio: {
      status: "skipped",
      frames_processed: 0,
      events: [],
      message: "Not part of this workflow",
    },
    text: {
      status: "skipped",
      segments_processed: 0,
      events: [],
      message: "Not part of this workflow",
    },
    data_buckets: [],
  };
}

function DiagnosticsPanel({ report }: { report: YoutubeVideoReport }) {
  const recordCount = report.data_buckets.reduce((sum, bucket) => sum + bucket.records, 0);
  const modelCount = report.video.observations.filter((observation) =>
    ["object-command", "ocr-command", "scene-classifier"].includes(observation.analyzer),
  ).length;
  const rows = [
    ["Video frames", formatNumber(report.video.frames_processed), "decoded frames"],
    ["Audio frames", formatNumber(report.audio.frames_processed), "decoded audio frames"],
    ["Audio wav", report.assets.audio_wav ? "1" : "0", report.assets.audio_wav ?? "not exported"],
    ["Raw model predictions", formatNumber(modelCount), "external command responses"],
    ["Audio features", formatNumber(report.audio.frames_processed), "energy windows"],
    ["Data records", formatNumber(recordCount), "bucket input records"],
  ];

  return (
    <section className="rounded-lg border border-zinc-200 bg-white shadow-sm">
      <div className="border-b border-zinc-200 px-4 py-3">
        <h2 className="text-sm font-semibold text-zinc-950">Diagnostics</h2>
      </div>
      <div className="divide-y divide-zinc-100">
        {rows.map(([label, value, detail]) => (
          <div key={label} className="grid grid-cols-[minmax(0,1fr)_96px] gap-3 px-4 py-3 text-sm">
            <div>
              <div className="font-medium text-zinc-900">{label}</div>
              <div className="mt-0.5 text-xs text-zinc-500">{detail}</div>
            </div>
            <div className="text-right font-semibold tabular-nums text-zinc-950">{value}</div>
          </div>
        ))}
      </div>
    </section>
  );
}

function SubtitleDiagnosticsPanel({ report }: { report: SubtitleGenerationReport }) {
  const rows = [
    ["Subtitle format", report.subtitle.format.toUpperCase(), report.subtitle.path],
    ["Subtitle segments", formatNumber(report.subtitle.segments), report.subtitle.message ?? "written"],
    ["Transcription", report.transcription.status, report.transcription.message ?? "transcript"],
    ["Audio wav", report.assets.audio_wav ? "1" : "0", report.assets.audio_wav ?? "not exported"],
  ];

  return (
    <section className="rounded-lg border border-zinc-200 bg-white shadow-sm">
      <div className="border-b border-zinc-200 px-4 py-3">
        <h2 className="text-sm font-semibold text-zinc-950">Subtitle Output</h2>
      </div>
      <div className="divide-y divide-zinc-100">
        {rows.map(([label, value, detail]) => (
          <div key={label} className="grid grid-cols-[minmax(0,1fr)_120px] gap-3 px-4 py-3 text-sm">
            <div>
              <div className="font-medium text-zinc-900">{label}</div>
              <div className="mt-0.5 break-all text-xs text-zinc-500">{detail}</div>
            </div>
            <div className="truncate text-right font-semibold tabular-nums text-zinc-950">{value}</div>
          </div>
        ))}
      </div>
    </section>
  );
}

function formatNumber(value: number): string {
  return new Intl.NumberFormat("en-US").format(value);
}

function basename(path: string): string {
  const last = path.split(/[\\/]/).pop() ?? path;
  return last.replace(/\.[^.]+$/, "") || "video";
}

function fileBasename(path?: string | null): string {
  return path?.split(/[\\/]/).pop() ?? "";
}
