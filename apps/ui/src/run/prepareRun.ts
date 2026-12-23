import type { RunRecord, WorkflowClient } from "../api/client";
import {
  buildImageSimilarityRunRequest,
  buildSongAnalysisRunRequest,
  buildSubtitleGenerationRunRequest,
  buildVideoRedCarsRunRequest,
  buildYoutubeCollectionRunRequest,
  buildYoutubeRunRequest,
} from "./runRequests";
import type {
  CollectionManifestPreviewState,
  ImageSimilarityRunRequest,
  WorkflowKindId,
  WorkflowRunForm,
  WorkflowRunRequest,
} from "./types";
import type { WorkflowRunInputModel } from "../workflow-editor/types";

export type PreparedRun =
  | { runsIn: "browser"; request: ImageSimilarityRunRequest }
  | { runsIn: "studio-api"; request: WorkflowRunRequest; start: (client: WorkflowClient) => Promise<RunRecord> };

/** Turns the run form into the request of one workflow kind and the call that starts it. */
export function prepareRun(
  workflowKind: WorkflowKindId,
  form: WorkflowRunForm,
  inputModel: WorkflowRunInputModel,
  manifestPreview: CollectionManifestPreviewState,
): PreparedRun {
  switch (workflowKind) {
    case "image-similarity":
      return { runsIn: "browser", request: buildImageSimilarityRunRequest(form) };
    case "youtube-collection": {
      const request = buildYoutubeCollectionRunRequest(form, manifestPreview);
      return { runsIn: "studio-api", request, start: (client) => client.startYoutubeCollectionRun(request) };
    }
    case "video-red-cars": {
      const request = buildVideoRedCarsRunRequest(form, inputModel);
      return { runsIn: "studio-api", request, start: (client) => client.startVideoRedCarsRun(request) };
    }
    case "subtitle-generation": {
      const request = buildSubtitleGenerationRunRequest(form, inputModel);
      return { runsIn: "studio-api", request, start: (client) => client.startSubtitleGenerationRun(request) };
    }
    case "song-analysis": {
      const request = buildSongAnalysisRunRequest(form, inputModel);
      return { runsIn: "studio-api", request, start: (client) => client.startSongAnalysisRun(request) };
    }
    case "youtube-video": {
      const request = buildYoutubeRunRequest(form, inputModel);
      return { runsIn: "studio-api", request, start: (client) => client.startYoutubeVideoRun(request) };
    }
  }
}
