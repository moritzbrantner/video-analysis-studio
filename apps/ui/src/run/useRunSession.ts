import { useCallback, useEffect, useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { buildYoutubeCollectionManifestRequest, type CliRun, type StudioReport } from "../index";
import {
  getWorkflowClient,
  waitForRunCompletion,
  type DataSourceRecord,
  type RunEvent,
  type RunRecord,
  type RunStatus,
  type TranscriptionCatalog,
} from "../api/client";
import {
  queryKeys,
  reportQueryOptions,
  runEventsQueryOptions,
  runQueryOptions,
  useDiscoverYoutubeCollectionManifestMutation,
} from "../api/queries";
import { appendRunEvent, normalizeRunEvents } from "../runEvents";
import type { SavedWorkflow, SavedWorkflowRun } from "../workflow-editor/types";
import { runImageSimilarityWorkflow } from "./imageSimilarity";
import { prepareRun } from "./prepareRun";
import { initialCollectionManifestPreview, initialForm } from "./runForm";
import { isYoutubeCollectionRunRequest } from "./runGuards";
import {
  collectionManifestFormKey,
  createDefaultRunForm,
  defaultTranscriptionEngine,
  defaultWhisperCppModel,
  formFromRunRequest,
  getRunValidation,
  runRecordToCliRun,
  workflowInputSummaryFromForm,
  workflowRunToCliRun,
} from "./runRequests";
import type { CollectionManifestPreviewState, ViewMode, WorkflowKindId, WorkflowRunForm } from "./types";
import { defaultOutputForWorkflowKind, defaultWorkDirForWorkflowKind, workflowKindFromRunRequest } from "./workflowKinds";
import { fetchWorkflowReport } from "./workflowReport";
import { deriveWorkflowRunInputModel } from "./workflowRunInputs";
import {
  createSavedWorkflowRun,
  loadSavedWorkflowRuns,
  maxSavedWorkflowRuns,
  mergeBackendWorkflowRuns,
  persistSavedWorkflowRuns,
  workflowRunFromRunRecord,
} from "./workflowRuns";

/** A report a run produced, with the workflow whose result panel shows it. */
export interface RunReport {
  report: StudioReport;
  runId: string | null;
  workflow: SavedWorkflow;
  viewMode: ViewMode;
}

/**
 * Owns the run form, the run it started or reopened, and the saved run list.
 * Reports leave through `onReport`; the caller decides how to show them.
 */
export function useRunSession({
  activeWorkflow,
  workflows,
  transcriptionCatalog,
  dataSources,
  onReport,
}: {
  activeWorkflow: SavedWorkflow;
  workflows: SavedWorkflow[];
  transcriptionCatalog: TranscriptionCatalog | null;
  dataSources: DataSourceRecord[];
  onReport: (runReport: RunReport) => void;
}) {
  const cache = useQueryClient();
  const discoverManifestMutation = useDiscoverYoutubeCollectionManifestMutation();
  const [form, setForm] = useState<WorkflowRunForm>(initialForm);
  const [runStatus, setRunStatus] = useState<CliRun["status"]>("pending");
  const [lastRun, setLastRun] = useState<CliRun | null>(null);
  const [runOutput, setRunOutput] = useState<{ stdout?: string; stderr?: string }>({});
  const [activeBackendRunId, setActiveBackendRunId] = useState<string | null>(null);
  const [activeRunRecord, setActiveRunRecord] = useState<RunRecord | null>(null);
  const [runEvents, setRunEvents] = useState<RunEvent[]>([]);
  const [collectionManifestPreview, setCollectionManifestPreview] = useState<CollectionManifestPreviewState>(
    initialCollectionManifestPreview,
  );
  const [workflowRuns, setWorkflowRuns] = useState<SavedWorkflowRun[]>(loadSavedWorkflowRuns);

  const workflowKind = activeWorkflow.kind;
  const inputModel = useMemo(() => deriveWorkflowRunInputModel(activeWorkflow), [activeWorkflow]);
  const validationMessage = getRunValidation(form, inputModel, workflowKind);

  useEffect(() => {
    let canceled = false;
    getWorkflowClient()
      .listRuns({ limit: maxSavedWorkflowRuns })
      .then((records) => {
        if (canceled) {
          return;
        }
        setWorkflowRuns((currentRuns) => mergeBackendWorkflowRuns(currentRuns, records, workflows));
      })
      .catch(() => {
        // The local API can be unavailable when the UI is opened against static fixtures.
      });
    return () => {
      canceled = true;
    };
  }, [workflows]);

  useEffect(() => {
    if (!transcriptionCatalog) {
      return;
    }
    setForm((current) => {
      const nextEngine =
        current.transcriptionEngine === initialForm.transcriptionEngine
          ? defaultTranscriptionEngine(transcriptionCatalog)
          : current.transcriptionEngine;
      const nextModel =
        current.transcriptionModel === initialForm.transcriptionModel
          ? defaultWhisperCppModel(transcriptionCatalog)
          : current.transcriptionModel;
      return nextEngine === current.transcriptionEngine && nextModel === current.transcriptionModel
        ? current
        : { ...current, transcriptionEngine: nextEngine, transcriptionModel: nextModel };
    });
  }, [transcriptionCatalog]);

  /** Forgets the current run; the form and the saved runs stay. */
  const clearRun = useCallback(() => {
    setRunStatus("pending");
    setLastRun(null);
    setRunOutput({});
    setActiveBackendRunId(null);
    setActiveRunRecord(null);
    setRunEvents([]);
  }, []);

  const startNewRun = useCallback(() => {
    setForm({
      ...createDefaultRunForm(workflowKind, transcriptionCatalog),
      sourceMode: workflowKind === "youtube-collection" ? "collection" : "url",
    });
    clearRun();
    setCollectionManifestPreview(initialCollectionManifestPreview);
  }, [clearRun, transcriptionCatalog, workflowKind]);

  /** Points the form at another workflow kind and keeps its other values. */
  const applyWorkflowKind = useCallback((kind: WorkflowKindId) => {
    setForm((current) => ({
      ...current,
      sourceMode: kind === "youtube-collection" ? "collection" : current.sourceMode === "collection" ? "url" : current.sourceMode,
      workDir: defaultWorkDirForWorkflowKind(kind),
      output: defaultOutputForWorkflowKind(kind),
    }));
    setCollectionManifestPreview(initialCollectionManifestPreview);
  }, []);

  const changeForm = useCallback(
    (nextForm: WorkflowRunForm) => {
      const collectionKeyChanged = collectionManifestFormKey(form) !== collectionManifestFormKey(nextForm);
      setForm(nextForm);
      clearRun();
      if (workflowKind !== "youtube-collection") {
        setCollectionManifestPreview(initialCollectionManifestPreview);
      } else if (collectionKeyChanged) {
        setCollectionManifestPreview((current) =>
          current.manifest ? { ...current, stale: true, error: null } : current,
        );
      }
    },
    [clearRun, form, workflowKind],
  );

  const previewCollectionManifest = useCallback(async () => {
    setCollectionManifestPreview((current) => ({ ...current, status: "loading", error: null }));
    try {
      const manifest = await discoverManifestMutation.mutateAsync(buildYoutubeCollectionManifestRequest(form));
      setCollectionManifestPreview({
        status: "ready",
        manifest,
        selectedItemIds: manifest.items.map((item) => item.item_id),
        stale: false,
        error: null,
      });
    } catch (error) {
      setCollectionManifestPreview((current) => ({
        ...current,
        status: "error",
        stale: false,
        error: error instanceof Error ? error.message : String(error),
      }));
    }
  }, [discoverManifestMutation, form]);

  const selectCollectionItems = useCallback((selectedItemIds: string[]) => {
    setCollectionManifestPreview((current) => ({ ...current, selectedItemIds }));
  }, []);

  /** Fills the form and run state from a saved run. */
  const restoreRun = useCallback(
    (run: SavedWorkflowRun) => {
      setForm(formFromRunRequest(run.request, transcriptionCatalog));
      setRunStatus(run.status);
      setLastRun(workflowRunToCliRun(run));
      setRunOutput({});
      setActiveBackendRunId(run.backendRunId ?? null);
      setActiveRunRecord(null);
      setRunEvents([]);
      if (isYoutubeCollectionRunRequest(run.request) && run.request.manifest) {
        setCollectionManifestPreview({
          status: "ready",
          manifest: run.request.manifest,
          selectedItemIds: run.request.manifest.items.map((item) => item.item_id),
          stale: false,
          error: null,
        });
      } else {
        setCollectionManifestPreview(initialCollectionManifestPreview);
      }
    },
    [transcriptionCatalog],
  );

  /** Loads the record and events the API holds for a restored run. */
  const loadRunRecord = useCallback(
    async (run: SavedWorkflowRun) => {
      if (!run.backendRunId) {
        return;
      }
      try {
        const client = getWorkflowClient();
        const [record, events] = await Promise.all([
          cache.fetchQuery(runQueryOptions(run.backendRunId)),
          cache.fetchQuery(runEventsQueryOptions(run.backendRunId)),
        ]);
        setActiveRunRecord(record);
        setRunStatus(record.status);
        setRunEvents(normalizeRunEvents(events));
        setLastRun(runRecordToCliRun(record, client.label, run.workflowName));
      } catch (error) {
        setRunEvents([
          {
            run_id: run.backendRunId,
            status: "failed",
            message: error instanceof Error ? error.message : String(error),
            timestamp: new Date().toISOString(),
          },
        ]);
      }
    },
    [cache],
  );

  const addWorkflowRun = useCallback(
    (run: SavedWorkflowRun) => {
      const nextRuns = [run, ...workflowRuns].slice(0, maxSavedWorkflowRuns);
      persistSavedWorkflowRuns(nextRuns);
      setWorkflowRuns(nextRuns);
    },
    [workflowRuns],
  );

  const updateWorkflowRun = useCallback((runId: string, update: (run: SavedWorkflowRun) => SavedWorkflowRun) => {
    setWorkflowRuns((currentRuns) => {
      const nextRuns = currentRuns
        .map((run) => (run.id === runId ? update(run) : run))
        .slice(0, maxSavedWorkflowRuns);
      persistSavedWorkflowRuns(nextRuns);
      return nextRuns;
    });
  }, []);

  const cancelActiveRun = useCallback(async () => {
    if (!activeBackendRunId) {
      return;
    }
    const client = getWorkflowClient();
    await client.cancelRun(activeBackendRunId);
    const now = new Date().toISOString();
    const event: RunEvent = {
      run_id: activeBackendRunId,
      status: "canceled",
      message: "cancel requested",
      timestamp: now,
    };
    setRunEvents((events) => appendRunEvent(events, event));
    setRunStatus("canceled");
    setActiveRunRecord((record) => {
      const nextRecord = record
        ? { ...record, status: "canceled" as const, updated_at: now, finished_at: now, message: "canceled" }
        : record;
      if (nextRecord) {
        cache.setQueryData(queryKeys.run(nextRecord.run_id), nextRecord);
      }
      return nextRecord;
    });
    setLastRun((run) => (run ? { ...run, status: "canceled", exit_code: null, message: "canceled" } : run));
    setWorkflowRuns((currentRuns) => {
      const nextRuns = currentRuns.map((run) =>
        run.backendRunId === activeBackendRunId
          ? { ...run, status: "canceled" as RunStatus, updatedAt: now, message: "canceled" }
          : run,
      );
      persistSavedWorkflowRuns(nextRuns);
      return nextRuns;
    });
  }, [activeBackendRunId, cache]);

  const openActiveReport = useCallback(async () => {
    if (!activeBackendRunId) {
      return;
    }
    const client = getWorkflowClient();
    const record = activeRunRecord ?? (await cache.fetchQuery(runQueryOptions(activeBackendRunId)));
    const reportKind = workflowKindFromRunRequest(
      workflowRuns.find((run) => run.backendRunId === activeBackendRunId)?.request ??
        prepareRun(workflowKind, form, inputModel, collectionManifestPreview).request,
    );
    const report = await cache.fetchQuery(
      reportQueryOptions(record.run_id, reportKind, () => fetchWorkflowReport(client, record.run_id, reportKind)),
    );
    const reportWorkflowId =
      workflowRuns.find((run) => run.backendRunId === activeBackendRunId && run.workflowId)?.workflowId ??
      activeWorkflow.id;
    onReport({
      report,
      runId: record.run_id,
      workflow: workflows.find((workflow) => workflow.id === reportWorkflowId) ?? activeWorkflow,
      viewMode: "result",
    });
  }, [
    activeBackendRunId,
    activeRunRecord,
    activeWorkflow,
    cache,
    collectionManifestPreview,
    form,
    inputModel,
    onReport,
    workflowKind,
    workflowRuns,
    workflows,
  ]);

  async function run() {
    const describeRun = (status: RunStatus, message: string): CliRun => ({
      command: "studio-api",
      args: [activeWorkflow.name, workflowKind],
      status,
      exit_code: null,
      output_files: [form.output],
      message,
    });

    if (validationMessage) {
      setRunStatus("failed");
      setLastRun(describeRun("failed", validationMessage));
      return;
    }

    setRunStatus("running");
    const prepared = prepareRun(workflowKind, form, inputModel, collectionManifestPreview);
    const localRun = createSavedWorkflowRun(
      activeWorkflow,
      prepared.request,
      workflowInputSummaryFromForm(form, inputModel, workflowKind),
    );
    addWorkflowRun(localRun);
    setLastRun(describeRun("running", `Starting ${activeWorkflow.name}`));
    setRunOutput({});
    setRunEvents([]);
    setActiveBackendRunId(null);
    setActiveRunRecord(null);

    try {
      if (prepared.runsIn === "browser") {
        const report = await runImageSimilarityWorkflow(form, dataSources);
        const now = new Date().toISOString();
        const message = "image similarity completed";
        const reportPath = "browser:image-similarity";
        setRunStatus("succeeded");
        updateWorkflowRun(localRun.id, (current) => ({
          ...current,
          status: "succeeded",
          updatedAt: now,
          reportPath,
          message,
        }));
        setRunEvents((events) =>
          appendRunEvent(events, {
            run_id: localRun.id,
            status: "succeeded",
            message,
            timestamp: now,
            node: "image-similarity",
            progress: 1,
          }),
        );
        setLastRun({
          command: "studio-ui",
          args: [activeWorkflow.name, workflowKind],
          status: "succeeded",
          exit_code: 0,
          output_files: [reportPath],
          message,
        });
        onReport({ report, runId: null, workflow: activeWorkflow, viewMode: "overview" });
        return;
      }

      const client = getWorkflowClient();
      const applyRecord = (record: RunRecord) => {
        cache.setQueryData(queryKeys.run(record.run_id), record);
        setActiveRunRecord(record);
        updateWorkflowRun(localRun.id, (current) => workflowRunFromRunRecord(current, record));
        setLastRun(runRecordToCliRun(record, client.label, activeWorkflow.name));
      };

      const started = await prepared.start(client);
      setActiveBackendRunId(started.run_id);
      applyRecord(started);

      const finalRun = await waitForRunCompletion(
        client,
        started.run_id,
        (record) => {
          setRunStatus(record.status);
          applyRecord(record);
        },
        (event) => {
          setRunEvents((events) => appendRunEvent(events, event));
          setRunOutput({ stdout: event.stdout ?? event.message, stderr: event.stderr ?? undefined });
        },
      );

      if (finalRun.status !== "succeeded") {
        setRunStatus(finalRun.status);
        applyRecord(finalRun);
        return;
      }

      const report = await cache.fetchQuery(
        reportQueryOptions(finalRun.run_id, workflowKind, () =>
          fetchWorkflowReport(client, finalRun.run_id, workflowKind),
        ),
      );
      setRunStatus("succeeded");
      applyRecord(finalRun);
      onReport({ report, runId: finalRun.run_id, workflow: activeWorkflow, viewMode: "result" });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      setRunStatus("failed");
      setRunEvents((events) =>
        appendRunEvent(events, {
          run_id: activeBackendRunId ?? localRun.id,
          status: "failed",
          message,
          timestamp: new Date().toISOString(),
        }),
      );
      updateWorkflowRun(localRun.id, (current) => ({
        ...current,
        status: "failed",
        updatedAt: new Date().toISOString(),
        message,
      }));
      setLastRun(describeRun("failed", message));
    }
  }

  return {
    form,
    inputModel,
    validationMessage,
    runStatus,
    lastRun,
    runOutput,
    activeBackendRunId,
    activeRunRecord,
    runEvents,
    collectionManifestPreview,
    workflowRuns,
    clearRun,
    startNewRun,
    applyWorkflowKind,
    changeForm,
    previewCollectionManifest,
    selectCollectionItems,
    restoreRun,
    loadRunRecord,
    cancelActiveRun,
    openActiveReport,
    run,
  };
}
