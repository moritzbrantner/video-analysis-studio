import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";
import { isIP } from "node:net";

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
export const repoRoot = path.resolve(scriptDir, "..");
const runtimeConfigPath = path.join(repoRoot, "config", "runtime.json");
const defaultDevApiTokenPath = path.join(repoRoot, "studio-data", "dev-api-token");

/** Reads config/runtime.json, the owner of the development hosts and ports. */
export function readRuntimeConfig(configPath = runtimeConfigPath) {
  try {
    const value = JSON.parse(readFileSync(configPath, "utf8"));
    validateRuntimeConfig(value);
    return value;
  } catch (error) {
    throw new Error(`invalid runtime config ${configPath}: ${error.message}`, { cause: error });
  }
}

export function studioApiBaseUrl(config = readRuntimeConfig()) {
  return `http://${browserHost(config.api.host)}:${config.api.port}`;
}

export function uiDevUrl(config = readRuntimeConfig()) {
  return `http://${browserHost(config.ui.host)}:${config.ui.devPort}`;
}

export function uiE2eUrl(config = readRuntimeConfig()) {
  return `http://${browserHost(config.ui.e2eHost)}:${config.ui.e2ePort}`;
}

export function devApiTokenFilePath() {
  return defaultDevApiTokenPath;
}

export function readOrCreateDevApiToken(tokenPath = defaultDevApiTokenPath) {
  const envToken = process.env.STUDIO_API_TOKEN?.trim();
  if (envToken) {
    return envToken;
  }
  if (existsSync(tokenPath)) {
    const token = readFileSync(tokenPath, "utf8").trim();
    if (token) {
      return token;
    }
  }
  mkdirSync(path.dirname(tokenPath), { recursive: true });
  const token = `${randomUUID()}${randomUUID()}`;
  writeFileSync(tokenPath, `${token}\n`);
  return token;
}

function validateRuntimeConfig(value) {
  assertRecord(value, "the file");
  assertRecord(value.api, "api");
  assertRecord(value.ui, "ui");
  if (typeof value.api.host !== "string" || isIP(value.api.host) === 0) {
    throw new Error("api.host must be an IP address");
  }
  assertPort(value.api.port, "api.port");
  assertString(value.ui.host, "ui.host");
  assertPort(value.ui.devPort, "ui.devPort");
  assertString(value.ui.e2eHost, "ui.e2eHost");
  assertPort(value.ui.e2ePort, "ui.e2ePort");
}

function assertRecord(value, label) {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    throw new Error(`${label} must be an object`);
  }
}

function assertString(value, label) {
  if (typeof value !== "string" || value.length === 0) {
    throw new Error(`${label} must be a non-empty string`);
  }
}

function assertPort(value, label) {
  if (!Number.isInteger(value) || value < 1 || value > 65535) {
    throw new Error(`${label} must be an integer between 1 and 65535`);
  }
}

/** Host name a browser uses to reach a server bound to `host`. */
function browserHost(host) {
  if (host === "0.0.0.0") {
    return "127.0.0.1";
  }
  if (host === "::" || host === "[::]") {
    return "[::1]";
  }
  return host;
}
