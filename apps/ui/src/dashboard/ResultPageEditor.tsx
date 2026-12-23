import {
  Fragment,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type DragEvent as ReactDragEvent,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
} from "react";
import type { StudioReport } from "../index";
import { isSongAnalysisReport, isSubtitleGenerationReport, isYoutubeCollectionReport } from "../api/client";
import { useVideoSelectionState, type VideoSelectionControls } from "./video-selection";
import { renderWidget, reportForVideoSelection } from "./ResultWidget";
import {
  type DashboardWidgetId,
  type DashboardSplitDirection,
  type DropSide,
  type DashboardLayout,
  type ReportKind,
  type DashboardWidgetBindingSummary,
  widgetOptions,
  dashboardDataKindsForWidgets,
  defaultDashboardLayoutForReportKind,
  dashboardWidgetOptionsForReportKind,
  sanitizeDashboardLayout,
  layoutsEqual,
  insertWidget,
  removeWidget,
  updateSplitSizes,
  getSplitAtPath,
  containsWidget,
  widgetIdsForLayout,
  normalizeSizes,
  widgetLabel,
  formatDashboardDataKind,
} from "./layout";

interface DragPayload {
  source: "palette" | "layout";
  widgetId: DashboardWidgetId;
}

const WIDGET_DRAG_TYPE = "application/x-video-analysis-result-widget";
const MIN_SPLIT_SIZE = 0.12;

export function ResultPageEditor({
  report,
  runId,
  layout,
  bindingSummaries = [],
  onLayoutChange,
}: {
  report: StudioReport;
  runId?: string | null;
  layout: DashboardLayout;
  bindingSummaries?: DashboardWidgetBindingSummary[];
  onLayoutChange: (layout: DashboardLayout) => void;
}) {
  const reportKind = reportKindForReport(report);
  const videoSelectionReport = useMemo(() => reportForVideoSelection(report), [report]);
  const videoSelection = useVideoSelectionState(videoSelectionReport, null);
  const sanitizedLayout = useMemo(() => sanitizeDashboardLayout(layout, reportKind), [layout, reportKind]);
  const activeWidgetIds = useMemo(() => widgetIdsForLayout(sanitizedLayout), [sanitizedLayout]);
  const inactiveOptions = dashboardWidgetOptionsForReportKind(reportKind).filter(
    (option) => !activeWidgetIds.includes(option.id),
  );
  const visibleCount = activeWidgetIds.length;
  const [currentDragPayload, setCurrentDragPayload] = useState<DragPayload | null>(null);

  useEffect(() => {
    if (!layoutsEqual(layout, sanitizedLayout)) {
      onLayoutChange(sanitizedLayout);
    }
  }, [layout, onLayoutChange, sanitizedLayout]);

  function handlePaletteDragStart(event: ReactDragEvent<HTMLElement>, widgetId: DashboardWidgetId) {
    const payload: DragPayload = { source: "palette", widgetId };
    setCurrentDragPayload(payload);
    setDragPayload(event, payload);
  }

  function handleWidgetDragStart(event: ReactDragEvent<HTMLElement>, widgetId: DashboardWidgetId) {
    const payload: DragPayload = { source: "layout", widgetId };
    setCurrentDragPayload(payload);
    setDragPayload(event, payload);
  }

  function handleDragEnd() {
    setCurrentDragPayload(null);
  }

  function handleDrop(targetId: DashboardWidgetId, side: DropSide, event: ReactDragEvent<HTMLElement>) {
    event.preventDefault();
    event.stopPropagation();

    const payload = getDragPayload(event) ?? currentDragPayload;
    setCurrentDragPayload(null);
    if (!payload || payload.widgetId === targetId) {
      return;
    }
    if (payload.source === "palette" && activeWidgetIds.includes(payload.widgetId)) {
      return;
    }

    const targetLayout = payload.source === "layout" ? removeWidget(sanitizedLayout, payload.widgetId) : sanitizedLayout;
    if (!targetLayout || !containsWidget(targetLayout, targetId)) {
      return;
    }
    onLayoutChange(insertWidget(targetLayout, targetId, payload.widgetId, side));
  }

  function handleRemove(widgetId: DashboardWidgetId) {
    const nextLayout = removeWidget(sanitizedLayout, widgetId);
    if (nextLayout) {
      onLayoutChange(nextLayout);
    }
  }

  function handleSplitResize(
    path: number[],
    dividerIndex: number,
    direction: DashboardSplitDirection,
    containerRef: RefObject<HTMLDivElement | null>,
    event: ReactPointerEvent<HTMLDivElement>,
  ) {
    const container = containerRef.current;
    const split = getSplitAtPath(sanitizedLayout, path);
    if (!container || !split) {
      return;
    }

    event.preventDefault();
    const rect = container.getBoundingClientRect();
    const totalPixels = direction === "row" ? rect.width : rect.height;
    if (totalPixels <= 0) {
      return;
    }

    const startPointer = direction === "row" ? event.clientX : event.clientY;
    const startSizes = normalizeSizes(split.sizes, split.children.length);
    const pairTotal = startSizes[dividerIndex] + startSizes[dividerIndex + 1];
    const minSize = Math.min(pairTotal / 2, MIN_SPLIT_SIZE);

    function handlePointerMove(moveEvent: globalThis.PointerEvent) {
      const nextPointer = direction === "row" ? moveEvent.clientX : moveEvent.clientY;
      const delta = (nextPointer - startPointer) / totalPixels;
      const first = clamp(startSizes[dividerIndex] + delta, minSize, pairTotal - minSize);
      const nextSizes = [...startSizes];
      nextSizes[dividerIndex] = first;
      nextSizes[dividerIndex + 1] = pairTotal - first;
      onLayoutChange(updateSplitSizes(sanitizedLayout, path, nextSizes));
    }

    function stopResize() {
      window.removeEventListener("pointermove", handlePointerMove);
    }

    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("pointerup", stopResize, { once: true });
  }

  return (
    <section className="space-y-4">
      <div className="rounded-lg border border-zinc-200 bg-white shadow-sm">
        <div className="flex flex-col gap-3 border-b border-zinc-200 px-4 py-3 xl:flex-row xl:items-center xl:justify-between">
          <div>
            <h2 className="text-sm font-semibold text-zinc-950">Result Page Editor</h2>
            <p className="mt-1 text-sm text-zinc-600">
              {visibleCount} visible components | {dashboardDataKindsForWidgets(layout).length} data types covered
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex flex-wrap items-center gap-2">
              {inactiveOptions.length === 0 ? (
                <span className="inline-flex h-9 items-center rounded-lg border border-zinc-200 bg-zinc-50 px-3 text-xs font-medium text-zinc-500">
                  All components placed
                </span>
              ) : (
                inactiveOptions.map((option) => (
                  <span
                    key={option.id}
                    draggable
                    className="inline-flex h-9 cursor-grab items-center rounded-lg border border-zinc-300 bg-white px-3 text-xs font-medium text-zinc-800 shadow-sm hover:bg-zinc-50 active:cursor-grabbing"
                    onDragStart={(event) => handlePaletteDragStart(event, option.id)}
                    onDragEnd={handleDragEnd}
                    title={`Drag ${option.label}`}
                  >
                    {option.label}
                  </span>
                ))
              )}
            </div>
            <button
              className="inline-flex h-9 items-center gap-2 rounded-lg border border-zinc-300 bg-white px-3 text-xs font-medium text-zinc-800 shadow-sm hover:bg-zinc-50"
              onClick={() => onLayoutChange(defaultDashboardLayoutForReportKind(reportKind))}
              title="Reset layout"
            >
              <RefreshIcon className="h-4 w-4" />
              Reset
            </button>
          </div>
        </div>
      </div>

      <div className="result-layout-tree">
        <DashboardLayoutNode
          node={sanitizedLayout}
          path={[]}
          report={report}
          runId={runId}
          videoSelection={videoSelection}
          bindingSummaries={bindingSummaries}
          canRemove={visibleCount > 1}
          currentDragPayload={currentDragPayload}
          onDragWidget={handleWidgetDragStart}
          onDragEnd={handleDragEnd}
          onDropWidget={handleDrop}
          onRemoveWidget={handleRemove}
          onResizeSplit={handleSplitResize}
        />
      </div>
    </section>
  );
}

function reportKindForReport(report: StudioReport): ReportKind {
  if (isYoutubeCollectionReport(report)) {
    return "youtube-collection";
  }
  if (isSongAnalysisReport(report)) {
    return "song-analysis";
  }
  if (isSubtitleGenerationReport(report)) {
    return "subtitle-generation";
  }
  return "youtube-video";
}

function DashboardLayoutNode({
  node,
  path,
  report,
  runId,
  videoSelection,
  bindingSummaries,
  canRemove,
  currentDragPayload,
  onDragWidget,
  onDragEnd,
  onDropWidget,
  onRemoveWidget,
  onResizeSplit,
}: {
  node: DashboardLayout;
  path: number[];
  report: StudioReport;
  runId?: string | null;
  videoSelection: VideoSelectionControls;
  bindingSummaries: DashboardWidgetBindingSummary[];
  canRemove: boolean;
  currentDragPayload: DragPayload | null;
  onDragWidget: (event: ReactDragEvent<HTMLElement>, widgetId: DashboardWidgetId) => void;
  onDragEnd: () => void;
  onDropWidget: (targetId: DashboardWidgetId, side: DropSide, event: ReactDragEvent<HTMLElement>) => void;
  onRemoveWidget: (widgetId: DashboardWidgetId) => void;
  onResizeSplit: (
    path: number[],
    dividerIndex: number,
    direction: DashboardSplitDirection,
    containerRef: RefObject<HTMLDivElement | null>,
    event: ReactPointerEvent<HTMLDivElement>,
  ) => void;
}) {
  if (node.type === "widget") {
    return (
      <ResultWidgetPanel
        widgetId={node.id}
        report={report}
        runId={runId}
        videoSelection={videoSelection}
        bindingSummaries={bindingSummaries}
        canRemove={canRemove}
        currentDragPayload={currentDragPayload}
        onDragWidget={onDragWidget}
        onDragEnd={onDragEnd}
        onDropWidget={onDropWidget}
        onRemoveWidget={onRemoveWidget}
      />
    );
  }

  return (
    <SplitPane
      node={node}
      path={path}
      report={report}
      runId={runId}
      videoSelection={videoSelection}
      bindingSummaries={bindingSummaries}
      canRemove={canRemove}
      currentDragPayload={currentDragPayload}
      onDragWidget={onDragWidget}
      onDragEnd={onDragEnd}
      onDropWidget={onDropWidget}
      onRemoveWidget={onRemoveWidget}
      onResizeSplit={onResizeSplit}
    />
  );
}

function SplitPane({
  node,
  path,
  report,
  runId,
  videoSelection,
  bindingSummaries,
  canRemove,
  currentDragPayload,
  onDragWidget,
  onDragEnd,
  onDropWidget,
  onRemoveWidget,
  onResizeSplit,
}: {
  node: Extract<DashboardLayout, { type: "split" }>;
  path: number[];
  report: StudioReport;
  runId?: string | null;
  videoSelection: VideoSelectionControls;
  bindingSummaries: DashboardWidgetBindingSummary[];
  canRemove: boolean;
  currentDragPayload: DragPayload | null;
  onDragWidget: (event: ReactDragEvent<HTMLElement>, widgetId: DashboardWidgetId) => void;
  onDragEnd: () => void;
  onDropWidget: (targetId: DashboardWidgetId, side: DropSide, event: ReactDragEvent<HTMLElement>) => void;
  onRemoveWidget: (widgetId: DashboardWidgetId) => void;
  onResizeSplit: (
    path: number[],
    dividerIndex: number,
    direction: DashboardSplitDirection,
    containerRef: RefObject<HTMLDivElement | null>,
    event: ReactPointerEvent<HTMLDivElement>,
  ) => void;
}) {
  const splitRef = useRef<HTMLDivElement | null>(null);
  const sizes = normalizeSizes(node.sizes, node.children.length);

  return (
    <div ref={splitRef} className={`result-split result-split-${node.direction}`}>
      {node.children.map((child, index) => (
        <Fragment key={layoutNodeKey(child, index)}>
          <div className="result-pane" style={resultPaneStyle(sizes[index])}>
            <DashboardLayoutNode
              node={child}
              path={[...path, index]}
              report={report}
              runId={runId}
              videoSelection={videoSelection}
              bindingSummaries={bindingSummaries}
              canRemove={canRemove}
              currentDragPayload={currentDragPayload}
              onDragWidget={onDragWidget}
              onDragEnd={onDragEnd}
              onDropWidget={onDropWidget}
              onRemoveWidget={onRemoveWidget}
              onResizeSplit={onResizeSplit}
            />
          </div>
          {index < node.children.length - 1 && (
            <div
              className={`result-split-divider result-split-divider-${node.direction}`}
              onPointerDown={(event) => onResizeSplit(path, index, node.direction, splitRef, event)}
              role="separator"
              aria-orientation={node.direction === "row" ? "vertical" : "horizontal"}
              title="Resize components"
            />
          )}
        </Fragment>
      ))}
    </div>
  );
}

function ResultWidgetPanel({
  widgetId,
  report,
  runId,
  videoSelection,
  bindingSummaries,
  canRemove,
  currentDragPayload,
  onDragWidget,
  onDragEnd,
  onDropWidget,
  onRemoveWidget,
}: {
  widgetId: DashboardWidgetId;
  report: StudioReport;
  runId?: string | null;
  videoSelection: VideoSelectionControls;
  bindingSummaries: DashboardWidgetBindingSummary[];
  canRemove: boolean;
  currentDragPayload: DragPayload | null;
  onDragWidget: (event: ReactDragEvent<HTMLElement>, widgetId: DashboardWidgetId) => void;
  onDragEnd: () => void;
  onDropWidget: (targetId: DashboardWidgetId, side: DropSide, event: ReactDragEvent<HTMLElement>) => void;
  onRemoveWidget: (widgetId: DashboardWidgetId) => void;
}) {
  const [dropSide, setDropSide] = useState<DropSide | null>(null);
  const widgetBindings = bindingSummaries.filter((binding) => binding.widgetId === widgetId);

  return (
    <section
      className="result-component rounded-lg border border-zinc-200 bg-white shadow-sm"
      onDragOver={(event) => {
        const activePayload = currentDragPayload ?? getDragPayload(event);
        if (activePayload?.widgetId === widgetId) {
          setDropSide(null);
          return;
        }

        event.preventDefault();
        event.dataTransfer.dropEffect = activePayload?.source === "layout" ? "move" : "copy";
        setDropSide(getDropSide(event, event.currentTarget));
      }}
      onDragLeave={(event) => {
        const relatedTarget = event.relatedTarget;
        if (!(relatedTarget instanceof Node) || !event.currentTarget.contains(relatedTarget)) {
          setDropSide(null);
        }
      }}
      onDrop={(event) => {
        const side = getDropSide(event, event.currentTarget);
        setDropSide(null);
        onDropWidget(widgetId, side, event);
      }}
    >
      {dropSide && <div className={`result-drop-highlight result-drop-highlight-${dropSide}`} />}
      <div className="flex min-h-11 items-center justify-between gap-3 border-b border-zinc-200 px-3 text-sm font-medium text-zinc-800">
        <div
          draggable
          className="flex min-w-0 flex-1 cursor-grab items-center gap-2 active:cursor-grabbing"
          onDragStart={(event) => onDragWidget(event, widgetId)}
          onDragEnd={onDragEnd}
          title="Move component"
        >
          <GripIcon className="h-4 w-4 shrink-0 text-zinc-400" />
          <span className="truncate">{widgetLabel(widgetId)}</span>
        </div>
        <button
          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-zinc-200 text-zinc-500 hover:bg-zinc-50 hover:text-zinc-950 disabled:cursor-not-allowed disabled:text-zinc-300"
          onClick={() => onRemoveWidget(widgetId)}
          disabled={!canRemove}
          title="Remove component"
        >
          <CloseIcon className="h-4 w-4" />
        </button>
      </div>
      <div className="min-h-0 flex-1 overflow-auto p-3">
        {widgetBindings.length > 0 && (
          <div className="mb-3 flex flex-wrap gap-1.5">
            {widgetBindings.map((binding) => (
              <span
                key={`${binding.widgetId}-${binding.dataKind}`}
                className="rounded-md border border-zinc-200 bg-zinc-50 px-2 py-1 text-[11px] font-medium text-zinc-600"
                title={`${formatDashboardDataKind(binding.dataKind)} source`}
              >
                {formatDashboardDataKind(binding.dataKind)}: {binding.sourceLabel}
              </span>
            ))}
          </div>
        )}
        {renderWidget(widgetId, report, runId, videoSelection)}
      </div>
    </section>
  );
}

function getDropSide(event: ReactDragEvent<HTMLElement>, element: HTMLElement): DropSide {
  const rect = element.getBoundingClientRect();
  const x = event.clientX - rect.left;
  const y = event.clientY - rect.top;
  const distances: Record<DropSide, number> = {
    top: y,
    right: rect.width - x,
    bottom: rect.height - y,
    left: x,
  };

  return (Object.entries(distances) as Array<[DropSide, number]>).reduce((nearest, candidate) =>
    candidate[1] < nearest[1] ? candidate : nearest,
  )[0];
}

function setDragPayload(event: ReactDragEvent<HTMLElement>, payload: DragPayload) {
  const serialized = JSON.stringify(payload);
  event.dataTransfer.effectAllowed = payload.source === "palette" ? "copy" : "move";
  event.dataTransfer.setData(WIDGET_DRAG_TYPE, serialized);
  event.dataTransfer.setData("text/plain", payload.widgetId);
}

function getDragPayload(event: ReactDragEvent<HTMLElement>): DragPayload | null {
  const serialized = event.dataTransfer.getData(WIDGET_DRAG_TYPE);
  if (!serialized) {
    return null;
  }

  try {
    const payload = JSON.parse(serialized) as DragPayload;
    return widgetOptions.some((option) => option.id === payload.widgetId) ? payload : null;
  } catch {
    return null;
  }
}

function resultPaneStyle(size: number): CSSProperties {
  return {
    flexBasis: `${Math.max(0, size) * 100}%`,
    flexGrow: size,
    flexShrink: 1,
  };
}

function layoutNodeKey(node: DashboardLayout, fallback: number): string {
  return node.type === "widget" ? node.id : node.id || `split-${fallback}`;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

function GripIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 20 20" fill="currentColor" aria-hidden="true" className={className}>
      <circle cx="7" cy="5" r="1.2" />
      <circle cx="13" cy="5" r="1.2" />
      <circle cx="7" cy="10" r="1.2" />
      <circle cx="13" cy="10" r="1.2" />
      <circle cx="7" cy="15" r="1.2" />
      <circle cx="13" cy="15" r="1.2" />
    </svg>
  );
}

function RefreshIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true" className={className}>
      <path d="M16 6v4h-4" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M15.1 10A5.5 5.5 0 1 1 13.7 6.3L16 8.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function CloseIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true" className={className}>
      <path d="m5 5 10 10" strokeLinecap="round" />
      <path d="m15 5-10 10" strokeLinecap="round" />
    </svg>
  );
}
