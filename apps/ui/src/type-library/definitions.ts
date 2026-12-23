import type { WorkflowTypeSpec } from "../api/client";
import { parseWorkflowTypeScriptType } from "../workflowTypeScript";

const typeLibraryStorageKey = "video-analysis.typeLibrary.v1";
const devTypeDefinitionTimestamp = "2026-05-02T00:00:00.000Z";

interface StoredTypeDefinition {
  id: string;
  name: string;
  source: string;
  createdAt: string;
  updatedAt: string;
}

export interface TypeDefinition extends StoredTypeDefinition {
  spec: WorkflowTypeSpec;
}

const devTypeDefinitionSeeds: StoredTypeDefinition[] = [
  {
    id: "dev-clip-review-candidate",
    name: "DevClipReviewCandidate",
    source: `{
  clipId: string;
  startSeconds: number;
  endSeconds: number;
  transcript?: string;
  confidence: number;
}`,
    createdAt: devTypeDefinitionTimestamp,
    updatedAt: devTypeDefinitionTimestamp,
  },
  {
    id: "dev-reviewed-clip",
    name: "DevReviewedClip",
    source: `{
  clip: DevClipReviewCandidate;
  reviewer: string;
  accepted: boolean;
  notes?: string[];
}`,
    createdAt: devTypeDefinitionTimestamp,
    updatedAt: devTypeDefinitionTimestamp,
  },
  {
    id: "dev-http-experiment-request",
    name: "DevHttpExperimentRequest",
    source: `{
  url: string;
  method: string;
  headers?: {
    name: string;
    value: string;
  }[];
  body?: string;
}`,
    createdAt: devTypeDefinitionTimestamp,
    updatedAt: devTypeDefinitionTimestamp,
  },
];

export function loadTypeDefinitions(): TypeDefinition[] {
  if (typeof window === "undefined") {
    return defaultTypeDefinitions();
  }
  const raw = window.localStorage.getItem(typeLibraryStorageKey);
  if (!raw) {
    return defaultTypeDefinitions();
  }
  try {
    const parsed = JSON.parse(raw) as { definitions?: StoredTypeDefinition[] };
    const storedDefinitions = Array.isArray(parsed.definitions) ? parsed.definitions.filter(isStoredTypeDefinition) : [];
    return hydrateTypeDefinitions(withDevTypeDefinitionSeeds(storedDefinitions));
  } catch {
    return defaultTypeDefinitions();
  }
}

function defaultTypeDefinitions(): TypeDefinition[] {
  return hydrateTypeDefinitions(withDevTypeDefinitionSeeds([]));
}

function withDevTypeDefinitionSeeds(storedDefinitions: StoredTypeDefinition[]): StoredTypeDefinition[] {
  if (!devFixturesEnabled()) {
    return storedDefinitions;
  }
  const existingIds = new Set(storedDefinitions.map((definition) => definition.id));
  const existingNames = new Set(storedDefinitions.map((definition) => definition.name));
  const missingSeeds = devTypeDefinitionSeeds.filter(
    (definition) => !existingIds.has(definition.id) && !existingNames.has(definition.name),
  );
  return missingSeeds.concat(storedDefinitions);
}

function devFixturesEnabled(): boolean {
  return import.meta.env.DEV && import.meta.env.VITE_DISABLE_DEV_SEEDS !== "1";
}

function hydrateTypeDefinitions(storedDefinitions: StoredTypeDefinition[]): TypeDefinition[] {
  const allSource = storedDefinitions
    .map((definition) => sourceForDefinition(definition.name, definition.source))
    .join("\n\n");
  const hydrated: TypeDefinition[] = [];
  for (const definition of storedDefinitions) {
    try {
      hydrated.push({
        ...definition,
        spec: parseWorkflowTypeScriptType(allSource, definition.name),
      });
    } catch {
      hydrated.push({
        ...definition,
        spec: { type: "any" },
      });
    }
  }
  return hydrated;
}

export function persistTypeDefinitions(definitions: TypeDefinition[]) {
  if (typeof window === "undefined") {
    return;
  }
  const storedDefinitions: StoredTypeDefinition[] = definitions.map(({ id, name, source, createdAt, updatedAt }) => ({
    id,
    name,
    source,
    createdAt,
    updatedAt,
  }));
  window.localStorage.setItem(
    typeLibraryStorageKey,
    JSON.stringify({ format: "video-analysis.type-library", version: 1, definitions: storedDefinitions }),
  );
}

function isStoredTypeDefinition(value: unknown): value is StoredTypeDefinition {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    typeof value.name === "string" &&
    typeof value.source === "string" &&
    typeof value.createdAt === "string" &&
    typeof value.updatedAt === "string"
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function combinedDefinitionSource(peers: TypeDefinition[], name: string, source: string): string {
  return [...peers.map((definition) => sourceForDefinition(definition.name, definition.source)), sourceForDefinition(name, source)].join(
    "\n\n",
  );
}

export function parseNamedTypeDefinition(definitions: TypeDefinition[], name: string, source: string): WorkflowTypeSpec {
  return parseWorkflowTypeScriptType(combinedDefinitionSource(definitions, name, source), name);
}

export function parseWorkflowTypeSourceWithDefinitions(source: string, definitions: TypeDefinition[]): WorkflowTypeSpec {
  const localName = declaredTypeName(source) ?? "__DataSourceType";
  const localSource = sourceForDefinition(localName, source);
  return parseWorkflowTypeScriptType(
    [...definitions.map((definition) => sourceForDefinition(definition.name, definition.source)), localSource].join(
      "\n\n",
    ),
    localName,
  );
}

export function createTypeDefinitionFromSource(
  definitions: TypeDefinition[],
  name: string,
  source: string,
): TypeDefinition {
  const trimmedName = name.trim();
  const nameError = validateTypeName(trimmedName);
  if (nameError) {
    throw new Error(nameError);
  }
  if (definitions.some((definition) => definition.name === trimmedName)) {
    throw new Error(`Type "${trimmedName}" already exists.`);
  }
  const spec = parseNamedTypeDefinition(definitions, trimmedName, source);
  const now = new Date().toISOString();
  return {
    id: nextDefinitionId(),
    name: trimmedName,
    source: source.trim(),
    spec,
    createdAt: now,
    updatedAt: now,
  };
}

export function nextAvailableTypeName(definitions: TypeDefinition[], base = "DataSourceType"): string {
  const existing = new Set(definitions.map((definition) => definition.name));
  if (!existing.has(base)) {
    return base;
  }
  for (let index = 2; index < 10_000; index += 1) {
    const candidate = `${base}${index}`;
    if (!existing.has(candidate)) {
      return candidate;
    }
  }
  return `${base}${Date.now()}`;
}

function sourceForDefinition(name: string, source: string): string {
  const trimmed = source.trim() || "unknown";
  if (/^(export\s+)?(type|interface)\s/.test(trimmed)) {
    return trimmed;
  }
  return `type ${name} = ${trimmed};`;
}

function declaredTypeName(source: string): string | null {
  const match = /^(?:export\s+)?(?:type|interface)\s+([A-Za-z_$][A-Za-z0-9_$]*)\b/.exec(source.trim());
  return match?.[1] ?? null;
}

export function validateTypeName(value: string): string | null {
  if (!value) {
    return "Type name is required.";
  }
  if (!/^[A-Za-z_$][A-Za-z0-9_$]*$/.test(value)) {
    return "Type name must be a valid TypeScript identifier.";
  }
  return null;
}

export function nextTypeName(definitions: TypeDefinition[]): string {
  const existing = new Set(definitions.map((definition) => definition.name));
  for (let index = definitions.length + 1; index < definitions.length + 100; index += 1) {
    const candidate = `Type${index}`;
    if (!existing.has(candidate)) {
      return candidate;
    }
  }
  return `Type${Date.now()}`;
}

export function nextDefinitionId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return `type-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}
