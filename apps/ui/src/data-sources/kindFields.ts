import type { DataSourceKind } from "../api/client";

export const dataSourceKinds: DataSourceKind[] = ["sqlite", "json", "csv", "txt", "folder", "api", "other"];

export function describeDataSourceKind(kind: DataSourceKind): string {
  switch (kind) {
    case "sqlite":
      return "Structured records backed by a local SQLite database file.";
    case "json":
      return "Structured JSON documents, objects, or arrays.";
    case "csv":
      return "Tabular rows from a CSV file with a typed record shape.";
    case "txt":
      return "Plain text, prompts, notes, or templates.";
    case "folder":
      return "A directory-shaped source whose contents are treated as a bucket.";
    case "api":
      return "HTTP responses or endpoint contracts with typed payloads.";
    case "other":
      return "Anything else that still needs a stable typed handle.";
  }
}

export function locationFieldLabel(kind: DataSourceKind): string {
  switch (kind) {
    case "api":
      return "Endpoint URL";
    case "folder":
      return "Folder Path";
    default:
      return "Location / Path / URL";
  }
}

export function locationFieldHint(kind: DataSourceKind): string {
  switch (kind) {
    case "api":
      return "Use a full URL or a workspace-relative route description.";
    case "folder":
      return "Point this source at the directory that will satisfy the schema.";
    default:
      return "Keep the payload external and reference where it lives.";
  }
}

export function locationPlaceholder(kind: DataSourceKind): string {
  switch (kind) {
    case "sqlite":
      return "studio-data/catalog.sqlite";
    case "csv":
      return "studio-data/catalog.csv";
    case "txt":
      return "studio-data/notes.txt";
    case "folder":
      return "studio-data/assets";
    case "api":
      return "https://api.example.com/catalog";
    case "json":
      return "studio-data/catalog.json";
    case "other":
      return "s3://bucket/path-or-custom-reference";
  }
}

export function inlineBodyLabel(kind: DataSourceKind): string {
  switch (kind) {
    case "txt":
      return "Inline Text";
    case "api":
      return "Sample Response Body";
    default:
      return "Inline Body";
  }
}

export function inlineBodyHint(kind: DataSourceKind, typeError: string | null): string {
  if (typeError) {
    return "Fix the type contract JSON above before this inline payload can be validated.";
  }
  switch (kind) {
    case "txt":
      return "Store the text contents directly in the catalog.";
    case "api":
      return "Paste a representative JSON response for this endpoint.";
    default:
      return "Paste JSON that matches the selected type contract.";
  }
}

export function inlineBodyPlaceholder(kind: DataSourceKind): string {
  switch (kind) {
    case "txt":
      return "Write the source contents here...";
    case "api":
      return '{\n  "items": []\n}';
    default:
      return '{\n  "id": "example"\n}';
  }
}
