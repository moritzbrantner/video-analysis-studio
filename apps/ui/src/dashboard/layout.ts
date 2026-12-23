export type DashboardWidgetId =
  | "media-preview"
  | "summary"
  | "source-assets"
  | "scenes"
  | "observations"
  | "transcript"
  | "audio-events"
  | "text-events"
  | "data-buckets"
  | "collection-summary"
  | "collection-browser"
  | "collection-table"
  | "song-identification"
  | "song-music"
  | "result-delivery"
  | "split-plan"
  | "diagnostics";

export type DashboardSplitDirection = "row" | "column";
export type DropSide = "top" | "right" | "bottom" | "left";

export type DashboardLayout =
  | { type: "widget"; id: DashboardWidgetId }
  | {
      type: "split";
      id: string;
      direction: DashboardSplitDirection;
      sizes: number[];
      children: DashboardLayout[];
    };

export type DashboardDataKind =
  | "media_preview"
  | "video_metadata"
  | "scene_result"
  | "video_observation"
  | "audio_event"
  | "audio_feature"
  | "audio_frame"
  | "audio_wav"
  | "transcript_segment"
  | "text_event"
  | "data_record"
  | "data_bucket"
  | "model_prediction"
  | "video_frame"
  | "json_report"
  | "collection_manifest"
  | "collection_item"
  | "collection_report"
  | "collection_table"
  | "song_fingerprint"
  | "song_match"
  | "music_feature";

export type ReportKind =
  | "youtube-video"
  | "youtube-collection"
  | "song-analysis"
  | "subtitle-generation";

interface DashboardWidgetOption {
  id: DashboardWidgetId;
  label: string;
  dataKinds: DashboardDataKind[];
  reportKinds: ReportKind[];
}

export interface DashboardWidgetBindingSummary {
  widgetId: DashboardWidgetId;
  dataKind: DashboardDataKind;
  sourceLabel: string;
}

const videoReportKinds: ReportKind[] = ["youtube-video"];
const songReportKinds: ReportKind[] = ["song-analysis"];
const collectionReportKinds: ReportKind[] = ["youtube-collection"];

export const widgetOptions: DashboardWidgetOption[] = [
  { id: "media-preview", label: "Media Preview", dataKinds: ["media_preview"], reportKinds: videoReportKinds },
  { id: "summary", label: "Summary", dataKinds: ["video_metadata", "scene_result"], reportKinds: ["youtube-video", "song-analysis", "subtitle-generation"] },
  { id: "source-assets", label: "Source + Assets", dataKinds: ["json_report"], reportKinds: ["youtube-video", "song-analysis", "subtitle-generation"] },
  { id: "scenes", label: "Scenes", dataKinds: ["scene_result"], reportKinds: videoReportKinds },
  { id: "observations", label: "Observations", dataKinds: ["video_observation"], reportKinds: videoReportKinds },
  { id: "transcript", label: "Transcript", dataKinds: ["transcript_segment"], reportKinds: ["youtube-video", "song-analysis", "subtitle-generation"] },
  { id: "audio-events", label: "Audio Events", dataKinds: ["audio_event"], reportKinds: videoReportKinds },
  { id: "text-events", label: "Text Events", dataKinds: ["text_event"], reportKinds: videoReportKinds },
  { id: "data-buckets", label: "Data Buckets", dataKinds: ["data_bucket"], reportKinds: ["youtube-video", "song-analysis"] },
  { id: "collection-summary", label: "Collection Summary", dataKinds: ["collection_report"], reportKinds: collectionReportKinds },
  { id: "collection-browser", label: "Collection Browser", dataKinds: ["collection_item"], reportKinds: collectionReportKinds },
  { id: "collection-table", label: "Collection Table", dataKinds: ["collection_table"], reportKinds: collectionReportKinds },
  { id: "song-identification", label: "Song Identification", dataKinds: ["song_fingerprint", "song_match"], reportKinds: songReportKinds },
  { id: "song-music", label: "BPM and Key", dataKinds: ["music_feature"], reportKinds: songReportKinds },
  { id: "result-delivery", label: "Save Results", dataKinds: ["json_report"], reportKinds: ["youtube-video", "youtube-collection", "song-analysis", "subtitle-generation"] },
  { id: "split-plan", label: "Split Plan", dataKinds: ["scene_result"], reportKinds: videoReportKinds },
  {
    id: "diagnostics",
    label: "Diagnostics",
    dataKinds: ["video_frame", "audio_frame", "audio_wav", "model_prediction", "audio_feature", "data_record"],
    reportKinds: ["youtube-video", "song-analysis", "subtitle-generation"],
  },
];

let nextSplitId = 0;

export const defaultDashboardLayout: DashboardLayout = {
  type: "split",
  id: "default-root",
  direction: "column",
  sizes: [1.1, 1.9],
  children: [
    {
      type: "widget",
      id: "media-preview",
    },
    {
      type: "split",
      id: "default-content-row",
      direction: "row",
      sizes: [1, 1],
      children: [
        {
          type: "split",
          id: "default-left-column",
          direction: "column",
          sizes: [1, 1, 1],
          children: [{ type: "widget", id: "summary" }, { type: "widget", id: "observations" }, { type: "widget", id: "audio-events" }],
        },
        {
          type: "split",
          id: "default-right-column",
          direction: "column",
          sizes: [1, 1, 1],
          children: [{ type: "widget", id: "scenes" }, { type: "widget", id: "transcript" }, { type: "widget", id: "data-buckets" }],
        },
      ],
    },
  ],
};

const collectionDefaultDashboardLayout: DashboardLayout = {
  type: "split",
  id: "collection-default-root",
  direction: "column",
  sizes: [1, 1, 1, 1],
  children: [
    { type: "widget", id: "collection-summary" },
    { type: "widget", id: "collection-browser" },
    { type: "widget", id: "collection-table" },
    { type: "widget", id: "result-delivery" },
  ],
};

const songDefaultDashboardLayout: DashboardLayout = {
  type: "split",
  id: "song-default-root",
  direction: "row",
  sizes: [1, 1],
  children: [
    {
      type: "split",
      id: "song-default-left-column",
      direction: "column",
      sizes: [1, 1, 1],
      children: [
        { type: "widget", id: "summary" },
        { type: "widget", id: "song-identification" },
        { type: "widget", id: "song-music" },
      ],
    },
    {
      type: "split",
      id: "song-default-right-column",
      direction: "column",
      sizes: [1, 1, 1],
      children: [
        { type: "widget", id: "transcript" },
        { type: "widget", id: "data-buckets" },
        { type: "widget", id: "result-delivery" },
      ],
    },
  ],
};

const subtitleDefaultDashboardLayout: DashboardLayout = {
  type: "split",
  id: "subtitle-default-root",
  direction: "column",
  sizes: [1, 1, 1, 1],
  children: [
    { type: "widget", id: "summary" },
    { type: "widget", id: "source-assets" },
    { type: "widget", id: "transcript" },
    { type: "widget", id: "result-delivery" },
  ],
};

export function dashboardDataKindsForWidgets(layout: DashboardLayout): string[] {
  return Array.from(
    new Set(
      widgetIdsForLayout(layout).flatMap(
        (widgetId) => widgetOptions.find((option) => option.id === widgetId)?.dataKinds ?? [],
      ),
    ),
  );
}

export function defaultDashboardLayoutForReportKind(kind: ReportKind): DashboardLayout {
  switch (kind) {
    case "youtube-collection":
      return collectionDefaultDashboardLayout;
    case "song-analysis":
      return songDefaultDashboardLayout;
    case "subtitle-generation":
      return subtitleDefaultDashboardLayout;
    case "youtube-video":
      return defaultDashboardLayout;
  }
}

export function dashboardWidgetOptionsForReportKind(kind: ReportKind): DashboardWidgetOption[] {
  return widgetOptions.filter((option) => option.reportKinds.includes(kind));
}

export function sanitizeDashboardLayout(layout: DashboardLayout, kind: ReportKind): DashboardLayout {
  const available = new Set(dashboardWidgetOptionsForReportKind(kind).map((option) => option.id));
  const sanitized = sanitizeDashboardLayoutNode(layout, available);
  return sanitized ?? defaultDashboardLayoutForReportKind(kind);
}

function sanitizeDashboardLayoutNode(layout: DashboardLayout, available: Set<DashboardWidgetId>): DashboardLayout | null {
  if (layout.type === "widget") {
    return available.has(layout.id) ? layout : null;
  }

  const children = layout.children
    .map((child) => sanitizeDashboardLayoutNode(child, available))
    .filter((child): child is DashboardLayout => child !== null);

  if (children.length === 0) {
    return null;
  }
  if (children.length === 1) {
    return children[0];
  }

  return normalizeLayout({
    ...layout,
    children,
    sizes: normalizeSizes(layout.sizes, children.length),
  });
}

export function layoutsEqual(left: DashboardLayout, right: DashboardLayout): boolean {
  return JSON.stringify(left) === JSON.stringify(right);
}

function widgetNode(widgetId: DashboardWidgetId): DashboardLayout {
  return { type: "widget", id: widgetId };
}

export function insertWidget(
  layout: DashboardLayout,
  targetId: DashboardWidgetId,
  widgetId: DashboardWidgetId,
  side: DropSide,
): DashboardLayout {
  return normalizeLayout(insertWidgetRecursive(layout, targetId, widgetId, side).layout);
}

function insertWidgetRecursive(
  layout: DashboardLayout,
  targetId: DashboardWidgetId,
  widgetId: DashboardWidgetId,
  side: DropSide,
): { layout: DashboardLayout; inserted: boolean } {
  if (layout.type === "widget") {
    if (layout.id !== targetId) {
      return { layout, inserted: false };
    }

    const direction = side === "left" || side === "right" ? "row" : "column";
    const children =
      side === "left" || side === "top" ? [widgetNode(widgetId), layout] : [layout, widgetNode(widgetId)];
    return {
      layout: {
        type: "split",
        id: createSplitId(),
        direction,
        sizes: [1, 1],
        children,
      },
      inserted: true,
    };
  }

  const children = [...layout.children];
  for (let index = 0; index < children.length; index += 1) {
    const result = insertWidgetRecursive(children[index], targetId, widgetId, side);
    if (result.inserted) {
      children[index] = result.layout;
      return { layout: { ...layout, children }, inserted: true };
    }
  }

  return { layout, inserted: false };
}

export function removeWidget(layout: DashboardLayout, widgetId: DashboardWidgetId): DashboardLayout | null {
  if (layout.type === "widget") {
    return layout.id === widgetId ? null : layout;
  }

  const children = layout.children
    .map((child) => removeWidget(child, widgetId))
    .filter((child): child is DashboardLayout => child !== null);

  if (children.length === 0) {
    return null;
  }
  if (children.length === 1) {
    return children[0];
  }

  return normalizeLayout({ ...layout, children, sizes: normalizeSizes(layout.sizes, children.length) });
}

function normalizeLayout(layout: DashboardLayout): DashboardLayout {
  if (layout.type === "widget") {
    return layout;
  }

  const children = layout.children.map(normalizeLayout);

  if (children.length === 1) {
    return children[0];
  }

  return {
    ...layout,
    children,
    sizes: normalizeSizes(layout.sizes, children.length),
  };
}

export function updateSplitSizes(layout: DashboardLayout, path: number[], sizes: number[]): DashboardLayout {
  if (path.length === 0) {
    return layout.type === "split" ? { ...layout, sizes } : layout;
  }
  if (layout.type === "widget") {
    return layout;
  }

  const [index, ...rest] = path;
  return {
    ...layout,
    children: layout.children.map((child, childIndex) =>
      childIndex === index ? updateSplitSizes(child, rest, sizes) : child,
    ),
  };
}

export function getSplitAtPath(layout: DashboardLayout, path: number[]): Extract<DashboardLayout, { type: "split" }> | null {
  if (path.length === 0) {
    return layout.type === "split" ? layout : null;
  }
  if (layout.type === "widget") {
    return null;
  }

  const [index, ...rest] = path;
  return getSplitAtPath(layout.children[index], rest);
}

export function containsWidget(layout: DashboardLayout, widgetId: DashboardWidgetId): boolean {
  return layout.type === "widget"
    ? layout.id === widgetId
    : layout.children.some((child) => containsWidget(child, widgetId));
}

export function widgetIdsForLayout(layout: DashboardLayout): DashboardWidgetId[] {
  return layout.type === "widget" ? [layout.id] : layout.children.flatMap(widgetIdsForLayout);
}

export function dashboardWidgetIdsForLayout(layout: DashboardLayout): DashboardWidgetId[] {
  return widgetIdsForLayout(layout);
}

export function normalizeSizes(sizes: number[], count: number): number[] {
  const next = Array.from({ length: count }, (_, index) => (Number.isFinite(sizes[index]) ? sizes[index] : 1));
  const total = next.reduce((sum, size) => sum + size, 0);
  return total > 0 ? next.map((size) => size / total) : next.map(() => 1 / count);
}

function createSplitId(): string {
  nextSplitId += 1;
  return `split-${nextSplitId}`;
}

export function widgetLabel(widgetId: DashboardWidgetId): string {
  return widgetOptions.find((option) => option.id === widgetId)?.label ?? widgetId;
}

export function dashboardWidgetLabel(widgetId: DashboardWidgetId): string {
  return widgetLabel(widgetId);
}

export function formatDashboardDataKind(kind: DashboardDataKind): string {
  return kind.replace(/_/g, " ");
}
