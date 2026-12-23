import { describe, expect, test } from "bun:test";

import type { DataSourceDerivationInput, DataSourceRecord, DataSourceUpsert } from "../api/client";
import { importLegacyDataSources } from "./importLegacy";
import type { ImportedDataSourceRecord } from "./types";

function legacy(id: string, parentId?: string): ImportedDataSourceRecord {
  return {
    id,
    name: id,
    kind: "json",
    type: { type: "any" },
    location: "",
    description: "",
    tags: [],
    body: "",
    origin: parentId ? { mode: "derived_view", parent_id: parentId, derivation_kind: "alias" } : { mode: "root" },
  };
}

function recordingClient() {
  const created: Array<{ id: string; parentId?: string }> = [];
  return {
    created,
    createDataSource: async (request: DataSourceUpsert) => {
      created.push({ id: request.id });
      return { id: request.id } as DataSourceRecord;
    },
    createDataSourceDerivation: async (parentId: string, request: DataSourceDerivationInput) => {
      created.push({ id: request.id, parentId });
      return { id: request.id } as DataSourceRecord;
    },
  };
}

describe("legacy data source import", () => {
  test("renames taken IDs and creates derivations after their renamed parents", async () => {
    const client = recordingClient();
    const existing = [{ id: "clips" }, { id: "clips-2" }] as DataSourceRecord[];

    await importLegacyDataSources(client, [legacy("grandchild", "child"), legacy("child", "clips"), legacy("clips")], existing);

    expect(client.created).toEqual([
      { id: "clips-3" },
      { id: "child", parentId: "clips-3" },
      { id: "grandchild", parentId: "child" },
    ]);
  });

  test("rejects derivations whose parent does not exist", async () => {
    await expect(importLegacyDataSources(recordingClient(), [legacy("child", "gone")], [])).rejects.toThrow(
      "missing parents",
    );
  });
});
