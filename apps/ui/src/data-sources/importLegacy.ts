import type { DataSourceRecord, WorkflowClient } from "../api/client";
import { isDerivedOriginRecord } from "./derivations";
import type { ImportedDataSourceRecord } from "./types";

/**
 * Creates data sources that older versions kept in local storage through the
 * API. IDs already in use get a numeric suffix, and derivations follow their
 * renamed parents.
 */
export async function importLegacyDataSources(
  client: Pick<WorkflowClient, "createDataSource" | "createDataSourceDerivation">,
  legacyRecords: ImportedDataSourceRecord[],
  existingRecords: DataSourceRecord[],
): Promise<void> {
  const existingIds = new Set(existingRecords.map((record) => record.id));
  const importedIdMap = new Map<string, string>();
  const remember = (legacyId: string, createdId: string) => {
    existingIds.add(createdId);
    importedIdMap.set(legacyId, createdId);
  };

  for (const record of legacyRecords.filter((candidate) => candidate.origin.mode === "root")) {
    const created = await client.createDataSource({
      id: availableId(record.id, existingIds),
      name: record.name,
      kind: record.kind,
      type: record.type,
      location: record.location,
      description: record.description,
      tags: record.tags,
      body: record.body,
    });
    remember(record.id, created.id);
  }

  const pending = legacyRecords.filter(isDerivedOriginRecord);
  while (pending.length > 0) {
    let progressed = false;
    for (let index = 0; index < pending.length; index += 1) {
      const record = pending[index];
      const parentId = importedIdMap.get(record.origin.parent_id) ?? record.origin.parent_id;
      if (!existingIds.has(parentId)) {
        continue;
      }
      const created = await client.createDataSourceDerivation(parentId, {
        id: availableId(record.id, existingIds),
        name: record.name,
        type: record.type,
        description: record.description,
        tags: record.tags,
        derivation_kind: record.origin.derivation_kind,
        summary: record.origin.summary,
      });
      remember(record.id, created.id);
      pending.splice(index, 1);
      index -= 1;
      progressed = true;
    }
    if (!progressed) {
      throw new Error("Legacy data sources include derivations with missing parents.");
    }
  }
}

function availableId(id: string, existingIds: Set<string>): string {
  let nextId = id;
  let duplicateIndex = 2;
  while (existingIds.has(nextId)) {
    nextId = `${id}-${duplicateIndex}`;
    duplicateIndex += 1;
  }
  return nextId;
}
