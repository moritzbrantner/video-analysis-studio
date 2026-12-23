import { afterAll, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { readRuntimeConfig, repoRoot, studioApiBaseUrl, uiDevUrl, uiE2eUrl } from "./runtime-config.mjs";

const directory = mkdtempSync(path.join(tmpdir(), "runtime-config-"));
afterAll(() => rmSync(directory, { recursive: true }));

function load(contents) {
  const file = path.join(directory, "runtime.json");
  writeFileSync(file, typeof contents === "string" ? contents : JSON.stringify(contents));
  return readRuntimeConfig(file);
}

const valid = {
  api: { host: "127.0.0.1", port: 6000 },
  ui: { host: "0.0.0.0", devPort: 6001, e2eHost: "127.0.0.1", e2ePort: 6002 },
};

test("urls follow the configured hosts and ports", () => {
  const config = load(valid);
  expect(studioApiBaseUrl(config)).toBe("http://127.0.0.1:6000");
  expect(uiDevUrl(config)).toBe("http://127.0.0.1:6001");
  expect(uiE2eUrl(config)).toBe("http://127.0.0.1:6002");
});

test("invalid files name the file and the field", () => {
  expect(() => load("{")).toThrow(/runtime\.json/);
  expect(() => load({ ...valid, api: { host: "studio", port: 6000 } })).toThrow(/api\.host/);
  expect(() => load({ ...valid, api: { host: "127.0.0.1", port: 0 } })).toThrow(/api\.port/);
  expect(() => load({ ...valid, ui: { ...valid.ui, devPort: undefined } })).toThrow(/ui\.devPort/);
});

// Tauri needs a static devUrl to compile; scripts/desktop-dev.mjs overrides it.
test("the static Tauri dev URL matches the committed runtime config", () => {
  const tauri = JSON.parse(readFileSync(path.join(repoRoot, "apps/desktop/src-tauri/tauri.conf.json"), "utf8"));
  expect(tauri.build.devUrl).toBe(uiDevUrl());
});
