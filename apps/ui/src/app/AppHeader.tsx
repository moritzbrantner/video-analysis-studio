import type { StudioReport } from "../index";
import { downloadReport } from "../run/runRequests";
import type { ViewMode } from "../run/types";
import { workflowKindName } from "../run/workflowKinds";
import { IconButton, SegmentedControl } from "../shared/controls";
import { DownloadIcon, RefreshIcon } from "../shared/icons";
import type { SavedWorkflow } from "../workflow-editor/types";
import { reportTitle } from "./reportTitle";
import type { AppPage } from "./routing";

const homeViewOption: [ViewMode, string] = ["home", "Home"];
const reportViewOptions: Array<[ViewMode, string]> = [
  homeViewOption,
  ["overview", "Overview"],
  ["result", "Result"],
  ["scenes", "Scenes"],
  ["signals", "Signals"],
  ["data", "Data"],
];

export function AppHeader({
  page,
  viewMode,
  activeWorkflow,
  report,
  onViewModeChange,
  onLoadSample,
}: {
  page: AppPage;
  viewMode: ViewMode;
  activeWorkflow: SavedWorkflow;
  report: StudioReport | null;
  onViewModeChange: (viewMode: ViewMode) => void;
  onLoadSample: () => void;
}) {
  const { title, description } = pageHeading(page, viewMode, activeWorkflow, report);
  return (
    <header className="border-b border-zinc-200 bg-white">
      <div className="mx-auto flex max-w-7xl flex-col gap-4 px-4 py-5 sm:px-6 xl:px-8">
        <div className="flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
          <div>
            <h1 className="text-2xl font-semibold tracking-normal text-zinc-950">{title}</h1>
            <p className="mt-1 text-sm text-zinc-500">{description}</p>
          </div>
          {page === "analysis" && (
            <div className="flex flex-wrap gap-2">
              <IconButton icon={<RefreshIcon className="h-4 w-4" />} label="Sample" onClick={onLoadSample} />
              {report && (
                <IconButton
                  icon={<DownloadIcon className="h-4 w-4" />}
                  label="JSON"
                  onClick={() => downloadReport(report)}
                />
              )}
            </div>
          )}
        </div>
        {page === "analysis" && (
          <SegmentedControl<ViewMode>
            value={viewMode}
            options={report ? reportViewOptions : [homeViewOption]}
            onChange={onViewModeChange}
          />
        )}
      </div>
    </header>
  );
}

function pageHeading(
  page: AppPage,
  viewMode: ViewMode,
  activeWorkflow: SavedWorkflow,
  report: StudioReport | null,
): { title: string; description: string } {
  const kindName = workflowKindName(activeWorkflow.kind);
  switch (page) {
    case "workflow":
      return { title: "Workflow Builder", description: kindName };
    case "runs":
      return {
        title: "Runs Overview",
        description: `${activeWorkflow.name} · Select a workflow, review dependencies, and configure input arguments.`,
      };
    case "components":
      return { title: "Components", description: "Import, export, edit, and test composed workflow components" };
    case "data-sources":
      return {
        title: "Data Sources",
        description: "Catalogs, indices, references, and datasets for workflow nodes",
      };
    case "types":
      return { title: "Types", description: "Define reusable type contracts and inspect their usage" };
    case "settings":
      return { title: "Settings", description: "Hotkeys and workflow type colors" };
    case "analysis":
      return viewMode === "home"
        ? {
            title: "Video Analysis Studio",
            description: "Start a workflow run, load a report JSON, or open a saved run.",
          }
        : {
            title: activeWorkflow.name,
            description: report ? `${kindName} · ${reportTitle(report)}` : kindName,
          };
  }
}
