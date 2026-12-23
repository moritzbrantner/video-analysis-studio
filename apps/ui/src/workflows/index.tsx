import type { TranscriptionReport, TranscriptSegmentReport } from "../types";
import { Panel, EmptyState } from "../shared/primitives";
import { cn, formatNumber, formatSeconds } from "../shared/utils";

export function TranscriptPanel({
  transcription,
  activeSegmentIndex,
  onSelectSegment,
}: {
  transcription: TranscriptionReport;
  activeSegmentIndex?: number | null;
  onSelectSegment?: (segment: TranscriptSegmentReport) => void;
}) {
  return (
    <Panel
      title={`Transcript (${transcription.status})`}
      description={`${formatNumber(transcription.segments.length)} segments`}
    >
      {transcription.segments.length === 0 ? (
        <EmptyState>{transcription.message ?? "No transcript segments"}</EmptyState>
      ) : (
        <div className="space-y-3">
          {transcription.segments.map((segment) => {
            const active = activeSegmentIndex === segment.index;
            const Component = onSelectSegment ? "button" : "div";
            return (
              <Component
                key={segment.index}
                type={onSelectSegment ? "button" : undefined}
                className={cn(
                  "w-full rounded-lg border border-zinc-200 p-3 text-left",
                  onSelectSegment && "cursor-pointer hover:bg-zinc-50",
                  active && "border-sky-200 bg-sky-50",
                )}
                onClick={() => onSelectSegment?.(segment)}
              >
              <div className="mb-2 flex flex-wrap items-center gap-2 text-xs text-zinc-500">
                <span>#{segment.index}</span>
                <span>
                  {formatSeconds(segment.start_seconds)}-{formatSeconds(segment.end_seconds)}
                </span>
              </div>
              <p className="text-sm leading-6 text-zinc-800">{segment.text}</p>
              </Component>
            );
          })}
        </div>
      )}
    </Panel>
  );
}
