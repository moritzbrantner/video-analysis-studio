import type { WorkflowClient } from "../api/client";
import type { StudioReport } from "../types";
import type { WorkflowKindId } from "./types";

export function fetchWorkflowReport(
  client: WorkflowClient,
  runId: string,
  workflowKind: WorkflowKindId,
): Promise<StudioReport> {
  if (workflowKind === "youtube-collection") {
    return client.getYoutubeCollectionReport(runId);
  }
  if (workflowKind === "video-red-cars") {
    return client.getVideoRedCarsReport(runId);
  }
  if (workflowKind === "subtitle-generation") {
    return client.getSubtitleGenerationReport(runId);
  }
  if (workflowKind === "song-analysis") {
    return client.getSongAnalysisReport(runId);
  }
  return client.getYoutubeVideoReport(runId);
}
