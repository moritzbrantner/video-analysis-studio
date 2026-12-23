import type { Dispatch, SetStateAction } from "react";
import type { DataSourceKind, DataSourceUpsert } from "../api/client";
import { Badge, Panel } from "../shared/primitives";
import { cn } from "../shared/utils";
import { formatWorkflowTypeSpec } from "../workflowTypeSpec";
import type { TypeDefinition } from "../type-library/definitions";
import {
  dataSourceKindLabel,
  dataSourcePopulationOptions,
  editableInlineBody,
  normalizeDataSourceId,
  type DataSourcePopulationMode,
} from "./types";
import { Field } from "./Field";
import { TypeContractPicker } from "./TypeContractPicker";
import {
  dataSourceKinds,
  describeDataSourceKind,
  locationFieldLabel,
  locationFieldHint,
  locationPlaceholder,
  inlineBodyLabel,
  inlineBodyHint,
  inlineBodyPlaceholder,
} from "./kindFields";
import { ReadOnlyValue } from "./page";

export function CreateDataSourceWizard({
  step,
  draft,
  tagText,
  populationMode,
  typeError,
  onDraftChange,
  onTagTextChange,
  onPopulationModeChange,
  onTypeChange,
  typeDefinitions,
  onTypeDefinitionsChange,
  onSelectKind,
  onBack,
  onCancel,
  onContinue,
  onCreate,
}: {
  step: "schema" | "population";
  draft: DataSourceUpsert;
  tagText: string;
  populationMode: DataSourcePopulationMode;
  typeError: string | null;
  onDraftChange: (next: DataSourceUpsert | ((current: DataSourceUpsert) => DataSourceUpsert)) => void;
  onTagTextChange: (value: string) => void;
  onPopulationModeChange: (mode: DataSourcePopulationMode) => void;
  onTypeChange: (value: DataSourceUpsert["type"], jsonError: string | null) => void;
  typeDefinitions: TypeDefinition[];
  onTypeDefinitionsChange?: Dispatch<SetStateAction<TypeDefinition[]>>;
  onSelectKind: (kind: DataSourceKind) => void;
  onBack: () => void;
  onCancel: () => void;
  onContinue: () => void;
  onCreate: () => Promise<void>;
}) {
  const populationOptions = dataSourcePopulationOptions(draft.kind);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap gap-2">
        <Badge tone={step === "schema" ? "sky" : "neutral"}>1. Schema</Badge>
        <Badge tone={step === "population" ? "sky" : "neutral"}>2. Data</Badge>
      </div>

      <Panel
        title="Choose A Starting Schema"
        description="Start from a source preset, then adjust the type contract if the default shape is too loose or too strict."
        className="shadow-none"
      >
        <div className="space-y-4">
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {dataSourceKinds.map((kind) => (
              <button
                key={kind}
                type="button"
                className={cn(
                  "rounded-lg border px-3 py-3 text-left transition",
                  draft.kind === kind
                    ? "border-zinc-950 bg-zinc-950 text-white"
                    : "border-zinc-200 bg-white text-zinc-900 hover:border-zinc-300 hover:bg-zinc-50",
                )}
                onClick={() => onSelectKind(kind)}
              >
                <div className="font-medium">{dataSourceKindLabel(kind)}</div>
                <div className="mt-1 text-xs opacity-80">{describeDataSourceKind(kind)}</div>
              </button>
            ))}
          </div>
          <TypeContractPicker
            value={draft.type}
            onChange={onTypeChange}
            kind={draft.kind}
            typeDefinitions={typeDefinitions}
            onTypeDefinitionsChange={onTypeDefinitionsChange}
            key={`create-${draft.kind}`}
          />
        </div>
      </Panel>

      {step === "population" ? (
        <Panel
          title="Choose How To Populate It"
          description="This decides whether the source stores inline contents, points at an external location, or exists as a typed contract only."
          className="shadow-none"
        >
          <div className="space-y-4">
            <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
              {populationOptions.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  className={cn(
                    "rounded-lg border px-3 py-3 text-left transition",
                    populationMode === option.value
                      ? "border-zinc-950 bg-zinc-950 text-white"
                      : "border-zinc-200 bg-white text-zinc-900 hover:border-zinc-300 hover:bg-zinc-50",
                  )}
                  onClick={() => onPopulationModeChange(option.value)}
                >
                  <div className="font-medium">{option.label}</div>
                  <div className="mt-1 text-xs opacity-80">{option.description}</div>
                </button>
              ))}
            </div>

            <div className="grid gap-4 md:grid-cols-2">
              <Field label="ID">
                <input
                  className="w-full rounded-lg border border-zinc-300 px-3 py-2 font-mono text-sm outline-none focus:border-zinc-950 focus:ring-2 focus:ring-zinc-950/10"
                  value={draft.id}
                  onBlur={() => onDraftChange((current) => ({ ...current, id: normalizeDataSourceId(current.id) }))}
                  onChange={(event) => onDraftChange((current) => ({ ...current, id: event.target.value }))}
                />
              </Field>
              <Field label="Name">
                <input
                  className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm outline-none focus:border-zinc-950 focus:ring-2 focus:ring-zinc-950/10"
                  value={draft.name}
                  onChange={(event) => onDraftChange((current) => ({ ...current, name: event.target.value }))}
                />
              </Field>
            </div>

            <div className="grid gap-4 md:grid-cols-2">
              <Field label="Kind">
                <ReadOnlyValue>{dataSourceKindLabel(draft.kind)}</ReadOnlyValue>
              </Field>
              <Field label="Type Summary">
                <ReadOnlyValue>{formatWorkflowTypeSpec(draft.type)}</ReadOnlyValue>
              </Field>
            </div>

            {populationMode === "location" ? (
              <Field label={locationFieldLabel(draft.kind)} hint={locationFieldHint(draft.kind)}>
                <input
                  className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm outline-none focus:border-zinc-950 focus:ring-2 focus:ring-zinc-950/10"
                  value={draft.location}
                  onChange={(event) => onDraftChange((current) => ({ ...current, location: event.target.value }))}
                  placeholder={locationPlaceholder(draft.kind)}
                />
              </Field>
            ) : null}

            {populationMode === "inline" && editableInlineBody(draft.kind) ? (
              <Field label={inlineBodyLabel(draft.kind)} hint={inlineBodyHint(draft.kind, typeError)}>
                <textarea
                  className="min-h-32 w-full rounded-lg border border-zinc-300 px-3 py-2 font-mono text-xs outline-none focus:border-zinc-950 focus:ring-2 focus:ring-zinc-950/10"
                  value={draft.body}
                  onChange={(event) => onDraftChange((current) => ({ ...current, body: event.target.value }))}
                  placeholder={inlineBodyPlaceholder(draft.kind)}
                  spellCheck={false}
                />
              </Field>
            ) : null}

            {populationMode === "metadata" ? (
              <div className="rounded-lg border border-dashed border-zinc-300 bg-zinc-50 px-3 py-3 text-sm text-zinc-600">
                This will create the typed source without attaching a body or location yet. You can fill those in later from the editor.
              </div>
            ) : null}

            <Field label="Tags">
              <input
                className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm outline-none focus:border-zinc-950 focus:ring-2 focus:ring-zinc-950/10"
                value={tagText}
                onChange={(event) => onTagTextChange(event.target.value)}
                placeholder="songs, matching, catalog"
              />
            </Field>

            <Field label="Description">
              <textarea
                className="min-h-24 w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm outline-none focus:border-zinc-950 focus:ring-2 focus:ring-zinc-950/10"
                value={draft.description}
                onChange={(event) => onDraftChange((current) => ({ ...current, description: event.target.value }))}
              />
            </Field>
          </div>
        </Panel>
      ) : null}

      <div className="flex flex-wrap justify-end gap-2">
        {step === "population" ? (
          <button
            type="button"
            className="inline-flex h-9 items-center justify-center rounded-lg border border-zinc-300 bg-white px-3 text-sm font-medium text-zinc-700 hover:bg-zinc-50"
            onClick={onBack}
          >
            Back
          </button>
        ) : null}
        <button
          type="button"
          className="inline-flex h-9 items-center justify-center rounded-lg border border-zinc-300 bg-white px-3 text-sm font-medium text-zinc-700 hover:bg-zinc-50"
          onClick={onCancel}
        >
          Cancel
        </button>
        {step === "schema" ? (
          <button
            type="button"
            className="inline-flex h-9 items-center justify-center rounded-lg bg-zinc-950 px-3 text-sm font-medium text-white hover:bg-zinc-800"
            onClick={onContinue}
          >
            Continue To Data
          </button>
        ) : (
          <button
            type="button"
            className="inline-flex h-9 items-center justify-center rounded-lg bg-zinc-950 px-3 text-sm font-medium text-white hover:bg-zinc-800"
            onClick={() => void onCreate()}
          >
            Create Source
          </button>
        )}
      </div>
    </div>
  );
}
