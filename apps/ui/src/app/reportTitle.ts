import type { StudioReport } from "../index";
import {
  isImageSimilarityReport,
  isSongAnalysisReport,
  isSubtitleGenerationReport,
  isYoutubeCollectionReport,
  isYoutubeVideoReport,
} from "../api/client";
import type { YoutubeVideoReport } from "../types";

/** The video report to summarize: the report itself or the first analyzed collection item. */
export function primaryVideoReport(report: StudioReport): YoutubeVideoReport | null {
  if (isYoutubeVideoReport(report)) {
    return report;
  }
  return isYoutubeCollectionReport(report) ? report.items.find((item) => item.report)?.report ?? null : null;
}

export function reportTitle(report: StudioReport): string {
  if (isYoutubeCollectionReport(report)) {
    return report.collection.title ?? report.collection.source_url;
  }
  if (isSongAnalysisReport(report)) {
    return report.identification.top_match?.title ?? report.source.local_media;
  }
  if (isSubtitleGenerationReport(report)) {
    return report.subtitle.path;
  }
  if (isImageSimilarityReport(report)) {
    return report.query.name;
  }
  return primaryVideoReport(report)?.source.local_video ?? "No report loaded";
}
