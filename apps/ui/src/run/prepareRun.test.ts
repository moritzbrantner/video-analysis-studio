import { describe, expect, test } from "bun:test";

import type { RunRecord, WorkflowClient } from "../api/client";
import { prepareRun } from "./prepareRun";
import { initialCollectionManifestPreview, initialForm } from "./runForm";
import { formFromRunRequest } from "./runRequests";
import type { WorkflowKindId } from "./types";
import { workflowKindFromRunRequest } from "./workflowKinds";
import type { WorkflowRunInputModel } from "../workflow-editor/types";

const inputModel: WorkflowRunInputModel = {
  inputs: [],
  sourceModes: ["url", "file"],
  configInputs: [],
  openInputs: [],
  genericInputs: [],
};
const form = { ...initialForm, url: "https://www.youtube.com/watch?v=abc123", targetObject: "truck" };

const startMethods: Record<Exclude<WorkflowKindId, "image-similarity">, keyof WorkflowClient> = {
  "youtube-video": "startYoutubeVideoRun",
  "video-red-cars": "startVideoRedCarsRun",
  "youtube-collection": "startYoutubeCollectionRun",
  "song-analysis": "startSongAnalysisRun",
  "subtitle-generation": "startSubtitleGenerationRun",
};

describe("prepareRun", () => {
  for (const [kind, method] of Object.entries(startMethods) as Array<[WorkflowKindId, keyof WorkflowClient]>) {
    test(`${kind} starts through ${method} and restores its form`, async () => {
      const prepared = prepareRun(kind, form, inputModel, initialCollectionManifestPreview);
      if (prepared.runsIn !== "studio-api") {
        throw new Error("expected an API run");
      }
      const calls: unknown[] = [];
      const client = { [method]: async (request: unknown) => (calls.push(request), {} as RunRecord) };
      await prepared.start(client as unknown as WorkflowClient);

      expect(calls).toEqual([prepared.request]);
      expect(workflowKindFromRunRequest(prepared.request)).toBe(kind);
      expect(formFromRunRequest(prepared.request).url).toBe(form.url);
    });
  }

  test("image similarity runs in the browser", () => {
    const prepared = prepareRun("image-similarity", form, inputModel, initialCollectionManifestPreview);
    expect(prepared.runsIn).toBe("browser");
    expect(workflowKindFromRunRequest(prepared.request)).toBe("image-similarity");
  });
});
