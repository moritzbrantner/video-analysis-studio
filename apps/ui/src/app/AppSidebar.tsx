import type { ComponentType } from "react";
import type { StudioReport } from "../index";
import { isSongAnalysisReport, isYoutubeCollectionReport } from "../api/client";
import { runStatusClass } from "../run/RunStatus";
import { workflowKindFromRunRequest, workflowKindName } from "../run/workflowKinds";
import { Metric } from "../shared/controls";
import {
  CloseIcon,
  ComponentsIcon,
  DataSourceIcon,
  PanelCollapseIcon,
  PanelExpandIcon,
  PlayIcon,
  PlusIcon,
  RunIcon,
  SettingsIcon,
  TypeIcon,
  WorkflowIcon,
} from "../shared/icons";
import { classNames } from "../shared/utils";
import type { SavedWorkflow, SavedWorkflowRun } from "../workflow-editor/types";
import { primaryVideoReport } from "./reportTitle";
import type { AppPage } from "./routing";

const navigationItems: Array<{
  page: AppPage;
  label: string;
  description: string;
  Icon: ComponentType<{ className?: string }>;
}> = [
  { page: "analysis", label: "Analysis", description: "Reports and runs", Icon: RunIcon },
  { page: "runs", label: "Runs", description: "Dependencies and inputs", Icon: PlayIcon },
  { page: "workflow", label: "Workflow", description: "Builder", Icon: WorkflowIcon },
  { page: "components", label: "Components", description: "Reusable graphs", Icon: ComponentsIcon },
  { page: "data-sources", label: "Data Sources", description: "Catalogs and libraries", Icon: DataSourceIcon },
  { page: "types", label: "Types", description: "Contracts and usage", Icon: TypeIcon },
  { page: "settings", label: "Settings", description: "Hotkeys and colors", Icon: SettingsIcon },
];

export function AppSidebar({
  collapsed,
  page,
  workflows,
  activeWorkflowId,
  runs,
  report,
  onToggleCollapsed,
  onNavigate,
  onCreateWorkflow,
  onSelectWorkflow,
  onDeleteWorkflow,
  onCreateRun,
  onOpenRun,
}: {
  collapsed: boolean;
  page: AppPage;
  workflows: SavedWorkflow[];
  activeWorkflowId: string;
  runs: SavedWorkflowRun[];
  report: StudioReport | null;
  onToggleCollapsed: () => void;
  onNavigate: (page: AppPage) => void;
  onCreateWorkflow: () => void;
  onSelectWorkflow: (workflowId: string) => void;
  onDeleteWorkflow: (workflowId: string) => void;
  onCreateRun: () => void;
  onOpenRun: (run: SavedWorkflowRun) => void;
}) {
  return (
    <aside className="border-b border-zinc-200 bg-white lg:border-b-0 lg:border-r">
      <div className={classNames("sticky top-0 flex flex-col gap-5 p-4", collapsed && "items-center px-2")}>
        <div className={classNames("flex w-full items-start justify-between gap-3", collapsed && "justify-center")}>
          {!collapsed && (
            <div>
              <div className="text-lg font-semibold tracking-normal">Video Analysis Studio</div>
              <div className="mt-1 text-sm text-zinc-500">Workflows and reports</div>
            </div>
          )}
          <button
            type="button"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-zinc-300 bg-white text-zinc-700 shadow-sm hover:bg-zinc-50 focus:outline-none focus:ring-2 focus:ring-zinc-950 focus:ring-offset-2"
            onClick={onToggleCollapsed}
            title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          >
            {collapsed ? (
              <PanelExpandIcon className="h-4 w-4" />
            ) : (
              <PanelCollapseIcon className="h-4 w-4" />
            )}
          </button>
        </div>
        <nav className="space-y-2">
          {navigationItems.map(({ page: itemPage, label, description, Icon }) => (
            <button
              key={itemPage}
              type="button"
              className={classNames(
                "flex w-full items-center justify-between rounded-lg border px-3 py-3 text-left transition",
                collapsed && "h-10 justify-center px-0 py-0",
                page === itemPage
                  ? "border-zinc-950 bg-zinc-950 text-white"
                  : "border-zinc-200 bg-white text-zinc-800 hover:border-zinc-300 hover:bg-zinc-50",
              )}
              onClick={() => onNavigate(itemPage)}
              title={label}
              aria-label={label}
            >
              {!collapsed && (
                <span>
                  <span className="block text-sm font-medium">{label}</span>
                  <span className="block text-xs opacity-70">{description}</span>
                </span>
              )}
              <Icon className="h-4 w-4 shrink-0" />
            </button>
          ))}
        </nav>
        <div className="space-y-3">
          <div className={classNames("flex items-center justify-between gap-2", collapsed && "justify-center")}>
            {!collapsed && (
              <div className="text-xs font-semibold uppercase text-zinc-500">Workflows</div>
            )}
            <button
              type="button"
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-zinc-300 bg-white text-zinc-700 hover:bg-zinc-50"
              onClick={onCreateWorkflow}
              title="Create workflow"
              aria-label="Create workflow"
            >
              <PlusIcon className="h-4 w-4" />
            </button>
          </div>
          <div className="space-y-1">
            {workflows.map((workflow) => (
              <div
                key={workflow.id}
                className={classNames(
                  "group flex items-center rounded-lg border transition",
                  workflow.id === activeWorkflowId && page === "workflow"
                    ? "border-zinc-950 bg-zinc-950 text-white"
                    : "border-zinc-200 bg-white text-zinc-800 hover:border-zinc-300 hover:bg-zinc-50",
                )}
              >
                <button
                  type="button"
                  className={classNames(
                    "flex min-w-0 flex-1 items-center gap-2 px-3 py-2 text-left",
                    collapsed && "h-10 justify-center px-0 py-0",
                  )}
                  onClick={() => onSelectWorkflow(workflow.id)}
                  title={workflow.name}
                  aria-label={`Edit ${workflow.name}`}
                >
                  <WorkflowIcon className="h-4 w-4 shrink-0" />
                  {!collapsed && (
                    <span className="min-w-0">
                      <span className="block truncate text-xs font-semibold">{workflow.name}</span>
                      <span className="block text-[10px] opacity-70">
                        {workflowKindName(workflow.kind)} · v{workflow.version} · {workflow.nodes.length} components
                      </span>
                    </span>
                  )}
                </button>
                {!collapsed && (
                  <button
                    type="button"
                    className={classNames(
                      "mr-1 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md opacity-75 hover:opacity-100",
                      workflow.id === activeWorkflowId && page === "workflow"
                        ? "text-white hover:bg-white/10"
                        : "text-rose-700 hover:bg-rose-50",
                    )}
                    onClick={() => onDeleteWorkflow(workflow.id)}
                    title={`Delete ${workflow.name}`}
                    aria-label={`Delete ${workflow.name}`}
                  >
                    <CloseIcon className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
        <div className="space-y-3">
          <div className={classNames("flex items-center justify-between gap-2", collapsed && "justify-center")}>
            {!collapsed && <div className="text-xs font-semibold uppercase text-zinc-500">Runs</div>}
            <button
              type="button"
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-zinc-300 bg-white text-zinc-700 hover:bg-zinc-50"
              onClick={onCreateRun}
              title="Create run"
              aria-label="Create run"
            >
              <PlusIcon className="h-4 w-4" />
            </button>
          </div>
          <div className="space-y-1">
            {runs.length === 0 ? (
              !collapsed && (
                <div className="rounded-lg border border-dashed border-zinc-200 px-3 py-2 text-xs text-zinc-400">
                  No workflow runs
                </div>
              )
            ) : (
              runs.map((run) => (
                <button
                  key={run.id}
                  type="button"
                  className={classNames(
                    "flex w-full items-center gap-2 rounded-lg border border-zinc-200 bg-white px-3 py-2 text-left text-zinc-800 hover:border-zinc-300 hover:bg-zinc-50",
                    collapsed && "h-10 justify-center px-0 py-0",
                  )}
                  onClick={() => onOpenRun(run)}
                  title={`${run.workflowName}: ${run.inputSummary}`}
                  aria-label={`${run.workflowName} run ${run.status}`}
                >
                  <RunIcon className={classNames("h-4 w-4 shrink-0", runStatusClass(run.status))} />
                  {!collapsed && (
                    <span className="min-w-0">
                      <span className="block truncate text-xs font-semibold">{run.workflowName}</span>
                      <span className="block truncate text-[10px] text-zinc-500">
                        {run.status} · {workflowKindName(run.workflowKind ?? workflowKindFromRunRequest(run.request))} · {run.workflowVersion ? `v${run.workflowVersion} · ` : ""}{run.inputSummary}
                      </span>
                    </span>
                  )}
                </button>
              ))
            )}
          </div>
        </div>
        {!collapsed && <ReportSummary report={report} />}
      </div>
    </aside>
  );
}

function ReportSummary({ report }: { report: StudioReport | null }) {
  const songReport = report && isSongAnalysisReport(report) ? report : null;
  const collectionReport = report && isYoutubeCollectionReport(report) ? report : null;
  const videoReport = report && primaryVideoReport(report);
  if (!songReport && !collectionReport && !videoReport) {
    return (
      <div className="rounded-lg border border-dashed border-zinc-200 bg-zinc-50 p-3">
        <div className="text-sm font-medium text-zinc-900">No active report</div>
        <p className="mt-1 text-xs leading-5 text-zinc-500">
          Start a run, load a report JSON, or open a saved run from the sidebar.
        </p>
      </div>
    );
  }
  return (
    <div className="rounded-lg border border-zinc-200 bg-zinc-50 p-3">
      <img
        src="/goldeneye-stats.png"
        alt="Scene metrics preview"
        className="aspect-[16/9] w-full rounded-md object-cover"
      />
      <div className="mt-3 grid grid-cols-2 gap-2 text-xs text-zinc-600">
        <Metric
          label={songReport ? "Segments" : collectionReport ? "Items" : "Scenes"}
          value={String(songReport ? songReport.music.segments.length : collectionReport?.items.length ?? videoReport?.video.scenes.length ?? 0)}
        />
        <Metric
          label={songReport ? "Matches" : collectionReport ? "Analyzed" : "Frames"}
          value={String(songReport ? songReport.identification.candidates.length : collectionReport?.collection.analyzed_items ?? videoReport?.video.frames_processed ?? 0)}
        />
      </div>
    </div>
  );
}
