import { useState, useEffect, useMemo, useCallback } from "react";
import { useQueryClient } from "@tanstack/react-query";
import type { StudioReport } from "../index";
import { sampleReport } from "../sampleReport";
import { type DashboardLayout, defaultDashboardLayout, sanitizeDashboardLayout } from "../dashboard/layout";
import { ReportDashboard } from "../dashboard";
import { loadLegacyLocalDataSources, clearLegacyLocalDataSources } from "../data-sources/types";
import { DataSourcesPage as WorkspaceDataSourcesPage } from "../data-sources/page";
import {
  type TypeDefinition,
  loadTypeDefinitions,
  persistTypeDefinitions,
} from "../type-library/definitions";
import { TypeLibraryPage } from "../type-library/page";
import { importLegacyDataSources } from "../data-sources/importLegacy";
import { collectDataSourceReferences } from "../data-sources/references";
import { getWorkflowClient, type DataSourceUpsert, type DataSourceDerivationInput } from "../api/client";
import {
  useWorkflowCatalogQuery,
  useTranscriptionCatalogQuery,
  useDataSourcesQuery,
  useDataSourceMutations,
  queryKeys,
  dataSourcesQueryOptions,
} from "../api/queries";
import { workflowShareTokenFromUrl, decodeWorkflowSharePayload } from "../workflowShare";
import { AppHeader } from "./AppHeader";
import { AppSidebar } from "./AppSidebar";
import { type AppPage, appLocationFromPath, pathForAppPage, pathForTypeDefinitionPage } from "./routing";
import { useRunSession, type RunReport } from "../run/useRunSession";
import { AnalysisHomePage, RunWorkspace } from "../run/RunWorkspace";
import type { ViewMode } from "../run/types";
import { workflowKindFromRunRequest } from "../run/workflowKinds";
import { SettingsPage } from "../settings/SettingsPage";
import { classNames, loadStoredBoolean, persistStoredBoolean } from "../shared/utils";
import { ComponentsPage } from "../workflow-editor/ComponentsPage";
import { defaultHotkeyBindings, loadHotkeyBindings, persistHotkeyBindings } from "../workflow-editor/hotkeys";
import { loadPortTypeColors, persistPortTypeColors } from "../workflow-editor/portColors";
import { defaultPortTypeColors } from "../workflow-editor/portTypes";
import {
  normalizeWorkflowResultPanel,
  resultPanelBindingSummaries,
  workflowReportKind,
} from "../workflow-editor/resultPanels";
import { loadSavedWorkflowBlocks, persistSavedWorkflowBlocks } from "../workflow-editor/savedBlocks";
import type {
  HotkeyBindings,
  PortTypeColors,
  SavedWorkflowBlock,
  SavedWorkflowFile,
  SavedWorkflowLibrary,
  SavedWorkflowRun,
  WorkflowFocusTarget,
  WorkflowRunInput,
} from "../workflow-editor/types";
import { WorkflowBuilder } from "../workflow-editor/WorkflowBuilder";
import {
  activeSavedWorkflow,
  createBlankSavedWorkflow,
  createComponentDraftWorkflow,
  importSharedWorkflowFile,
  loadSavedWorkflowLibrary,
  persistSavedWorkflowLibrary,
  renameWorkflowLibraryDataSourceId,
  workflowStateFromSavedWorkflow,
} from "../workflow-editor/workflowLibrary";

const mainSidebarCollapsedStorageKey = "video-analysis.mainSidebarCollapsed.v1";

export function App() {
  const cache = useQueryClient();
  const workflowCatalogQuery = useWorkflowCatalogQuery();
  const transcriptionCatalogQuery = useTranscriptionCatalogQuery();
  const dataSourcesQuery = useDataSourcesQuery();
  const dataSourceMutations = useDataSourceMutations();
  const [report, setReport] = useState<StudioReport | null>(null);
  const [page, setPage] = useState<AppPage>(() =>
    typeof window === "undefined" ? "analysis" : appLocationFromPath(window.location.pathname).page,
  );
  const [activeTypeRouteId, setActiveTypeRouteId] = useState<string | null>(() =>
    typeof window === "undefined" ? null : appLocationFromPath(window.location.pathname).typeId,
  );
  const [viewMode, setViewMode] = useState<ViewMode>("home");
  const [activeReportRunId, setActiveReportRunId] = useState<string | null>(null);
  const [dashboardLayout, setDashboardLayout] = useState<DashboardLayout>(defaultDashboardLayout);
  const [workflowLibrary, setWorkflowLibrary] = useState<SavedWorkflowLibrary>(loadSavedWorkflowLibrary);
  const [savedBlocks, setSavedBlocks] = useState<SavedWorkflowBlock[]>(loadSavedWorkflowBlocks);
  const [typeDefinitions, setTypeDefinitions] = useState<TypeDefinition[]>(loadTypeDefinitions);
  const [legacyLocalDataSources, setLegacyLocalDataSources] = useState(() => loadLegacyLocalDataSources());
  const [portTypeColors, setPortTypeColors] = useState<PortTypeColors>(loadPortTypeColors);
  const [hotkeyBindings, setHotkeyBindings] = useState<HotkeyBindings>(loadHotkeyBindings);
  const [workflowFocusTarget, setWorkflowFocusTarget] = useState<WorkflowFocusTarget | null>(null);
  const [workflowBuilderMessage, setWorkflowBuilderMessage] = useState<string | null>(null);
  const [pendingWorkflowShareToken, setPendingWorkflowShareToken] = useState<string | null>(() =>
    typeof window === "undefined" ? null : workflowShareTokenFromUrl(window.location.href),
  );
  const [mainSidebarCollapsed, setMainSidebarCollapsed] = useState(() =>
    loadStoredBoolean(mainSidebarCollapsedStorageKey, false),
  );
  const activeWorkflow = useMemo(() => activeSavedWorkflow(workflowLibrary), [workflowLibrary]);
  const activeWorkflowResultPanel = useMemo(
    () => normalizeWorkflowResultPanel(activeWorkflow.resultPanel, activeWorkflow.kind, activeWorkflow.name),
    [activeWorkflow],
  );
  const dataSources = dataSourcesQuery.data ?? [];
  const dataSourcesLoading = dataSourcesQuery.isLoading;
  const workflowCatalog = workflowCatalogQuery.data ?? null;
  const transcriptionCatalog = transcriptionCatalogQuery.data ?? null;
  const dataSourceReferences = useMemo(() => collectDataSourceReferences(workflowLibrary), [workflowLibrary]);
  const resultPanelBindingSummariesForActiveWorkflow = useMemo(
    () =>
      resultPanelBindingSummaries(
        activeWorkflowResultPanel,
        workflowStateFromSavedWorkflow(activeWorkflow).nodes,
        dataSources,
        typeDefinitions,
      ),
    [activeWorkflow, activeWorkflowResultPanel, dataSources, typeDefinitions],
  );
  useEffect(() => {
    persistStoredBoolean(mainSidebarCollapsedStorageKey, mainSidebarCollapsed);
  }, [mainSidebarCollapsed]);

  useEffect(() => {
    persistPortTypeColors(portTypeColors);
  }, [portTypeColors]);

  useEffect(() => {
    persistHotkeyBindings(hotkeyBindings);
  }, [hotkeyBindings]);

  useEffect(() => {
    persistSavedWorkflowBlocks(savedBlocks);
  }, [savedBlocks]);

  useEffect(() => {
    persistTypeDefinitions(typeDefinitions);
  }, [typeDefinitions]);

  useEffect(() => {
    if (typeof window === "undefined") {
      return;
    }
    const onPopState = () => {
      const nextLocation = appLocationFromPath(window.location.pathname);
      setPage(nextLocation.page);
      setActiveTypeRouteId(nextLocation.typeId);
      setPendingWorkflowShareToken(workflowShareTokenFromUrl(window.location.href));
      const nextWorkflowId = nextLocation.workflowId;
      if (!nextWorkflowId) {
        return;
      }
      setWorkflowLibrary((currentLibrary) => {
        if (!currentLibrary.workflows.some((workflow) => workflow.id === nextWorkflowId)) {
          return currentLibrary;
        }
        if (currentLibrary.activeWorkflowId === nextWorkflowId) {
          return currentLibrary;
        }
        const nextLibrary = {
          ...currentLibrary,
          activeWorkflowId: nextWorkflowId,
        };
        persistSavedWorkflowLibrary(nextLibrary);
        return nextLibrary;
      });
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  useEffect(() => {
    if (!pendingWorkflowShareToken) {
      return;
    }

    let canceled = false;
    (async () => {
      try {
        const sharedWorkflowFile = await decodeWorkflowSharePayload<SavedWorkflowFile>(pendingWorkflowShareToken);
        if (canceled) {
          return;
        }
        let importedWorkflowId = workflowLibrary.activeWorkflowId;
        let message = "Imported shared workflow";
        setWorkflowLibrary((currentLibrary) => {
          const imported = importSharedWorkflowFile(currentLibrary, sharedWorkflowFile);
          importedWorkflowId = imported.workflowId;
          message = imported.message;
          persistSavedWorkflowLibrary(imported.library);
          return imported.library;
        });
        setPage("workflow");
        setWorkflowBuilderMessage(message);
        if (typeof window !== "undefined") {
          window.history.replaceState({}, "", pathForAppPage("workflow", importedWorkflowId));
        }
      } catch (error) {
        if (canceled) {
          return;
        }
        setPage("workflow");
        setWorkflowBuilderMessage(error instanceof Error ? error.message : "Could not open shared workflow link");
        if (typeof window !== "undefined") {
          window.history.replaceState({}, "", pathForAppPage("workflow", workflowLibrary.activeWorkflowId));
        }
      } finally {
        if (!canceled) {
          setPendingWorkflowShareToken(null);
        }
      }
    })();

    return () => {
      canceled = true;
    };
  }, [pendingWorkflowShareToken, workflowLibrary.activeWorkflowId]);

  useEffect(() => {
    if (typeof window === "undefined") {
      return;
    }
    const expectedPath =
      page === "types" ? pathForTypeDefinitionPage(activeTypeRouteId) : pathForAppPage(page, activeWorkflow.id);
    if (window.location.pathname !== expectedPath) {
      window.history.replaceState({}, "", expectedPath);
    }
  }, [activeTypeRouteId, activeWorkflow.id, page]);

  const navigateToPage = useCallback((nextPage: AppPage, options?: { workflowId?: string | null; history?: "push" | "replace" }) => {
    setPage(nextPage);
    setActiveTypeRouteId(null);
    if (typeof window === "undefined") {
      return;
    }
    const nextPath = pathForAppPage(nextPage, options?.workflowId ?? activeWorkflow.id);
    if (window.location.pathname !== nextPath) {
      const method = options?.history === "replace" ? "replaceState" : "pushState";
      window.history[method]({}, "", nextPath);
    }
  }, [activeWorkflow.id]);

  const navigateToTypeDefinition = useCallback((typeId: string | null, options?: { history?: "push" | "replace" }) => {
    setPage("types");
    setActiveTypeRouteId(typeId);
    if (typeof window === "undefined") {
      return;
    }
    const nextPath = pathForTypeDefinitionPage(typeId);
    if (window.location.pathname !== nextPath) {
      const method = options?.history === "replace" ? "replaceState" : "pushState";
      window.history[method]({}, "", nextPath);
    }
  }, []);

  const showRunReport = useCallback((runReport: RunReport) => {
    const { workflow } = runReport;
    setDashboardLayout(normalizeWorkflowResultPanel(workflow.resultPanel, workflow.kind, workflow.name).layout);
    setReport(runReport.report);
    setActiveReportRunId(runReport.runId);
    navigateToPage("analysis");
    setViewMode(runReport.viewMode);
  }, [navigateToPage]);

  const runSession = useRunSession({
    activeWorkflow,
    workflows: workflowLibrary.workflows,
    transcriptionCatalog,
    dataSources,
    onReport: showRunReport,
  });
  const { applyWorkflowKind, clearRun, loadRunRecord, restoreRun, startNewRun } = runSession;

  const loadReport = useCallback((nextReport: StudioReport) => {
    setReport(nextReport);
    setActiveReportRunId(null);
    clearRun();
    navigateToPage("analysis");
    setViewMode("overview");
  }, [clearRun, navigateToPage]);

  const loadSampleReport = useCallback(() => loadReport(sampleReport), [loadReport]);

  const commitWorkflowLibrary = useCallback((library: SavedWorkflowLibrary) => {
    persistSavedWorkflowLibrary(library);
    setWorkflowLibrary(library);
  }, []);

  const updateAttachedDashboardLayout = useCallback((layout: DashboardLayout) => {
    setDashboardLayout(layout);
    setWorkflowLibrary((currentLibrary) => {
      const currentWorkflow = activeSavedWorkflow(currentLibrary);
      const panel = normalizeWorkflowResultPanel(currentWorkflow.resultPanel, currentWorkflow.kind, currentWorkflow.name);
      const nextLibrary: SavedWorkflowLibrary = {
        ...currentLibrary,
        workflows: currentLibrary.workflows.map((workflow) =>
          workflow.id === currentWorkflow.id
            ? {
                ...workflow,
                updatedAt: new Date().toISOString(),
                resultPanel: {
                  ...panel,
                  layout: sanitizeDashboardLayout(layout, workflowReportKind(workflow.kind)),
                },
              }
            : workflow,
        ),
      };
      persistSavedWorkflowLibrary(nextLibrary);
      return nextLibrary;
    });
  }, []);

  const activateComponentDraft = useCallback(
    (block: SavedWorkflowBlock, targetPage: "workflow" | "runs") => {
      const workflow = createComponentDraftWorkflow(block);
      const nextLibrary: SavedWorkflowLibrary = {
        ...workflowLibrary,
        activeWorkflowId: workflow.id,
        workflows: [workflow, ...workflowLibrary.workflows],
      };
      commitWorkflowLibrary(nextLibrary);
      setWorkflowBuilderMessage(
        targetPage === "runs"
          ? `Testing component "${block.name}" in a workflow draft`
          : `Editing component "${block.name}" in a workflow draft`,
      );
      setViewMode("home");
      navigateToPage(targetPage, {
        workflowId: workflow.id,
        history: targetPage === "runs" ? "replace" : undefined,
      });
    },
    [commitWorkflowLibrary, navigateToPage, workflowLibrary],
  );

  const reloadDataSources = useCallback(async () => {
    await cache.invalidateQueries({ queryKey: queryKeys.dataSources });
    const records = await cache.fetchQuery({
      ...dataSourcesQueryOptions(),
      staleTime: 0,
    });
    return records;
  }, [cache]);

  const createWorkspaceDataSource = useCallback(async (request: DataSourceUpsert) => {
    return dataSourceMutations.createDataSource.mutateAsync(request);
  }, [dataSourceMutations.createDataSource]);

  const updateWorkspaceDataSource = useCallback(async (currentId: string, request: DataSourceUpsert) => {
    const updated = await dataSourceMutations.updateDataSource.mutateAsync({ currentId, request });
    if (currentId !== updated.id) {
      setWorkflowLibrary((currentLibrary) => renameWorkflowLibraryDataSourceId(currentLibrary, currentId, updated.id));
    }
    return updated;
  }, [dataSourceMutations.updateDataSource]);

  const deleteWorkspaceDataSource = useCallback(async (id: string) => {
    await dataSourceMutations.deleteDataSource.mutateAsync(id);
  }, [dataSourceMutations.deleteDataSource]);

  const createWorkspaceDataSourceDerivation = useCallback(
    async (parentId: string, request: DataSourceDerivationInput) => {
      return dataSourceMutations.createDataSourceDerivation.mutateAsync({ parentId, request });
    },
    [dataSourceMutations.createDataSourceDerivation],
  );

  const importLegacyLocalDataSourcesToWorkspace = useCallback(async () => {
    if (legacyLocalDataSources.length === 0) {
      return;
    }
    await importLegacyDataSources(
      getWorkflowClient(),
      legacyLocalDataSources,
      await cache.fetchQuery(dataSourcesQueryOptions()),
    );
    clearLegacyLocalDataSources();
    setLegacyLocalDataSources([]);
    await reloadDataSources();
  }, [cache, legacyLocalDataSources, reloadDataSources]);

  const activateWorkflowDefinition = useCallback(
    (workflowId: string) => {
      const workflow = workflowLibrary.workflows.find((candidate) => candidate.id === workflowId);
      if (!workflow) {
        return;
      }
      commitWorkflowLibrary({ ...workflowLibrary, activeWorkflowId: workflowId });
      applyWorkflowKind(workflow.kind);
    },
    [applyWorkflowKind, commitWorkflowLibrary, workflowLibrary],
  );

  const selectWorkflowDefinition = useCallback(
    (workflowId: string) => {
      activateWorkflowDefinition(workflowId);
      navigateToPage("workflow", { workflowId });
    },
    [activateWorkflowDefinition, navigateToPage],
  );

  const createWorkflowDefinition = useCallback(() => {
    const workflow = createBlankSavedWorkflow("Untitled Workflow", activeWorkflow.kind);
    commitWorkflowLibrary({
      ...workflowLibrary,
      activeWorkflowId: workflow.id,
      workflows: [workflow, ...workflowLibrary.workflows],
    });
    navigateToPage("workflow", { workflowId: workflow.id });
  }, [activeWorkflow.kind, commitWorkflowLibrary, navigateToPage, workflowLibrary]);

  const startNewWorkflowRun = useCallback(() => {
    startNewRun();
    navigateToPage("runs", { workflowId: activeWorkflow.id });
  }, [activeWorkflow.id, navigateToPage, startNewRun]);

  const openWorkflowRunWorkspace = useCallback(() => {
    navigateToPage("runs", { workflowId: activeWorkflow.id });
  }, [activeWorkflow.id, navigateToPage]);

  const focusWorkflowInput = useCallback(
    (input: WorkflowRunInput) => {
      setWorkflowFocusTarget({
        workflowId: activeWorkflow.id,
        nodeId: input.nodeId,
        direction: input.source === "open" ? "in" : "out",
        portId: input.port.id,
        portType: input.port.type,
      });
      navigateToPage("workflow", { workflowId: activeWorkflow.id });
    },
    [activeWorkflow.id, navigateToPage],
  );

  const deleteWorkflowDefinition = useCallback(
    (workflowId: string) => {
      const workflow = workflowLibrary.workflows.find((candidate) => candidate.id === workflowId);
      if (!workflow) {
        return;
      }
      if (typeof window !== "undefined" && !window.confirm(`Delete workflow "${workflow.name}"?`)) {
        return;
      }

      const remainingWorkflows = workflowLibrary.workflows.filter((candidate) => candidate.id !== workflowId);
      const nextActiveWorkflow =
        workflowLibrary.activeWorkflowId === workflowId
          ? (remainingWorkflows[0] ?? createBlankSavedWorkflow())
          : activeWorkflow;
      const nextWorkflows = remainingWorkflows.length === 0 ? [nextActiveWorkflow] : remainingWorkflows;
      commitWorkflowLibrary({
        ...workflowLibrary,
        activeWorkflowId: nextActiveWorkflow.id,
        workflows: nextWorkflows,
      });
      navigateToPage("workflow", { workflowId: nextActiveWorkflow.id, history: "replace" });
    },
    [activeWorkflow, commitWorkflowLibrary, navigateToPage, workflowLibrary],
  );

  const openWorkflowRun = useCallback(
    async (run: SavedWorkflowRun) => {
      const workflowKind = workflowKindFromRunRequest(run.request);
      const runWorkflowId = workflowLibrary.workflows.some((workflow) => workflow.id === run.workflowId)
        ? run.workflowId
        : activeWorkflow.id;
      if (workflowLibrary.workflows.some((workflow) => workflow.id === run.workflowId)) {
        commitWorkflowLibrary({
          ...workflowLibrary,
          activeWorkflowId: run.workflowId,
          workflows: workflowLibrary.workflows.map((workflow) =>
            workflow.id === run.workflowId ? { ...workflow, kind: workflowKind } : workflow,
          ),
        });
      }
      restoreRun(run);
      navigateToPage("runs", { workflowId: runWorkflowId });
      await loadRunRecord(run);
    },
    [activeWorkflow.id, commitWorkflowLibrary, loadRunRecord, navigateToPage, restoreRun, workflowLibrary],
  );

  const selectRunWorkflowDefinition = useCallback(
    (workflowId: string) => {
      activateWorkflowDefinition(workflowId);
      navigateToPage("runs", { workflowId });
    },
    [activateWorkflowDefinition, navigateToPage],
  );

  return (
    <main className="min-h-screen bg-zinc-50 text-zinc-950">
      <div
        className={classNames(
          "grid min-h-screen",
          mainSidebarCollapsed ? "lg:grid-cols-[64px_1fr]" : "lg:grid-cols-[280px_1fr]",
        )}
      >
        <AppSidebar
          collapsed={mainSidebarCollapsed}
          page={page}
          workflows={workflowLibrary.workflows}
          activeWorkflowId={activeWorkflow.id}
          runs={runSession.workflowRuns}
          report={report}
          onToggleCollapsed={() => setMainSidebarCollapsed((collapsed) => !collapsed)}
          onNavigate={navigateToPage}
          onCreateWorkflow={createWorkflowDefinition}
          onSelectWorkflow={selectWorkflowDefinition}
          onDeleteWorkflow={deleteWorkflowDefinition}
          onCreateRun={startNewWorkflowRun}
          onOpenRun={openWorkflowRun}
        />

        <div className="min-w-0">
          <AppHeader
            page={page}
            viewMode={viewMode}
            activeWorkflow={activeWorkflow}
            report={report}
            onViewModeChange={setViewMode}
            onLoadSample={loadSampleReport}
          />

          <div className={classNames("mx-auto px-4 py-5 sm:px-6 xl:px-8", page === "workflow" ? "max-w-none" : "max-w-7xl")}>
            {page === "workflow" ? (
              <WorkflowBuilder
                workflowLibrary={workflowLibrary}
                onWorkflowLibraryChange={setWorkflowLibrary}
                savedBlocks={savedBlocks}
                onSavedBlocksChange={setSavedBlocks}
                workflowCatalog={workflowCatalog}
                dataSources={dataSources}
                typeDefinitions={typeDefinitions}
                portTypeColors={portTypeColors}
                hotkeyBindings={hotkeyBindings}
                focusTarget={workflowFocusTarget?.workflowId === activeWorkflow.id ? workflowFocusTarget : null}
                externalMessage={workflowBuilderMessage}
                onOpenRunWorkspace={openWorkflowRunWorkspace}
              />
            ) : page === "components" ? (
              <ComponentsPage
                savedBlocks={savedBlocks}
                typeDefinitions={typeDefinitions}
                onSavedBlocksChange={setSavedBlocks}
                onEditComponent={(block) => activateComponentDraft(block, "workflow")}
                onTestComponent={(block) => activateComponentDraft(block, "runs")}
              />
            ) : page === "runs" ? (
              <RunWorkspace
                form={runSession.form}
                onFormChange={runSession.changeForm}
                onRun={runSession.run}
                isRunning={runSession.runStatus === "running"}
                runDisabled={runSession.runStatus === "running" || runSession.validationMessage !== null}
                validationMessage={runSession.validationMessage}
                cliRun={runSession.lastRun}
                runOutput={runSession.runOutput}
                activeRunId={runSession.activeBackendRunId}
                activeRunRecord={runSession.activeRunRecord}
                runEvents={runSession.runEvents}
                collectionManifestPreview={runSession.collectionManifestPreview}
                dataSources={dataSources}
                workflowLibrary={workflowLibrary}
                activeWorkflow={activeWorkflow}
                activeWorkflowInputModel={runSession.inputModel}
                transcriptionCatalog={transcriptionCatalog}
                selectedWorkflowKind={activeWorkflow.kind}
                onSelectWorkflow={selectRunWorkflowDefinition}
                onCreateWorkflow={createWorkflowDefinition}
                onEditWorkflow={() => navigateToPage("workflow", { workflowId: activeWorkflow.id })}
                onFocusWorkflowInput={focusWorkflowInput}
                onCancelRun={runSession.cancelActiveRun}
                onRetryRun={runSession.run}
                onOpenReport={runSession.openActiveReport}
                onPreviewCollectionManifest={runSession.previewCollectionManifest}
                onCollectionManifestSelectionChange={runSession.selectCollectionItems}
                onLoadReport={loadReport}
              />
            ) : page === "data-sources" ? (
              <WorkspaceDataSourcesPage
                dataSources={dataSources}
                references={dataSourceReferences}
                loading={dataSourcesLoading}
                legacyMigrationAvailable={legacyLocalDataSources.length > 0}
                onImportLegacy={importLegacyLocalDataSourcesToWorkspace}
                onCreateDataSource={createWorkspaceDataSource}
                onUpdateDataSource={updateWorkspaceDataSource}
                onDeleteDataSource={deleteWorkspaceDataSource}
                onCreateDataSourceDerivation={createWorkspaceDataSourceDerivation}
                onOpenWorkflow={(workflowId) => {
                  activateWorkflowDefinition(workflowId);
                  navigateToPage("workflow", { workflowId });
                }}
                typeDefinitions={typeDefinitions}
                onTypeDefinitionsChange={setTypeDefinitions}
              />
            ) : page === "types" ? (
              <TypeLibraryPage
                workflowLibrary={workflowLibrary}
                definitions={typeDefinitions}
                onDefinitionsChange={setTypeDefinitions}
                selectedDefinitionId={activeTypeRouteId}
                onDefinitionRouteChange={navigateToTypeDefinition}
              />
            ) : page === "settings" ? (
              <SettingsPage
                portTypeColors={portTypeColors}
                onPortTypeColorChange={(type, color) =>
                  setPortTypeColors((currentColors) => ({
                    ...currentColors,
                    [type]: color,
                  }))
                }
                onResetPortTypeColors={() => setPortTypeColors(defaultPortTypeColors)}
                hotkeyBindings={hotkeyBindings}
                onHotkeyChange={(actionId, binding) =>
                  setHotkeyBindings((currentBindings) => ({
                    ...currentBindings,
                    [actionId]: binding,
                  }))
                }
                onResetHotkeys={() => setHotkeyBindings(defaultHotkeyBindings)}
              />
            ) : viewMode === "home" ? (
              <AnalysisHomePage
                activeWorkflow={activeWorkflow}
                onStartRun={startNewWorkflowRun}
                onEditWorkflow={() => navigateToPage("workflow")}
                onLoadSample={loadSampleReport}
                onLoadReport={loadReport}
              />
            ) : (
              <ReportDashboard
                report={report ?? sampleReport}
                mode={viewMode}
                runId={activeReportRunId}
                layout={dashboardLayout}
                bindingSummaries={resultPanelBindingSummariesForActiveWorkflow}
                onLayoutChange={updateAttachedDashboardLayout}
              />
            )}
          </div>
        </div>
      </div>
    </main>
  );
}
