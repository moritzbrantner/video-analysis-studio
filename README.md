# Video Analysis Studio

Product workspace for the YouTube/local-video analysis workflow.

## Layout

- `crates/studio-core`: stable app-facing workflow DTOs, workflow catalog, dependency checks, run manager, and app-owned pipeline entrypoints.
- `crates/studio-api`: localhost Axum API for browser development.
- `apps/ui`: React/Vite UI used by both browser and desktop.
- `apps/desktop`: Tauri v2 desktop app wrapping the UI and calling Rust commands directly.

The Rust workflow engine consumes reusable analysis capabilities through their
versioned package coordinates, while this repository owns the app/API workflow
surface, composition, and catalog directly.

## Local Development

The Rust workspace builds on `audio-analysis`, `visual-analysis`, `nlp-stack` and
`moenarch-foundation`. Some of their packages are not on crates.io, so the
workspace only resolves with the source graph in `.coding-tooling.source-deps.json`
active. It expects those repositories, plus `coding-tooling`, next to this one.

```bash
bun install
scripts/fetch-source-deps         # check out missing siblings at the pinned revisions
bash scripts/source-deps activate # write the ignored .cargo/source-deps.toml
cargo test -p studio-core -p studio-api
bun dev
```

`fetch-source-deps` never changes an existing checkout; it reports one that is not
at the pinned revision. CI builds the same graph.

The app-owned workflow catalog lives at `crates/studio-core/src/workflow_catalog.json`.

`bun dev` starts the API, the UI dev server and the desktop shell, then opens the
UI in a browser. `bun run api:dev` starts only the API, `bun run desktop:dev` only
the desktop shell with the UI dev server.

## Configuration

`config/runtime.json` owns the development hosts and ports. The API, the dev
scripts, Vite and Playwright all read it and stop with the file and field name if
it is invalid.

| Field | Default | Used for |
| --- | --- | --- |
| `api.host`, `api.port` | `127.0.0.1`, `5179` | API bind address (an IP address) and the UI's API URL |
| `ui.host`, `ui.devPort` | `0.0.0.0`, `8702` | UI dev server; the API accepts its origin |
| `ui.e2eHost`, `ui.e2ePort` | `127.0.0.1`, `4173` | UI server that Playwright starts; the API accepts its origin |

If you change `ui.devPort`, change `build.devUrl` in
`apps/desktop/src-tauri/tauri.conf.json` too; `bun run scripts:test` checks it.

| Environment variable | Effect |
| --- | --- |
| `STUDIO_API_TOKEN` | API token; otherwise one is created in `studio-data/dev-api-token` |
| `VITE_STUDIO_API_URL`, `VITE_STUDIO_API_TOKEN` | API URL and token built into the browser UI |
| `VIDEO_ANALYSIS_MODEL_DIR` | Model cache; default `$XDG_CACHE_HOME/video-analysis/models` |

`cargo run -p studio-api -- --help` lists the API's own flags.

Runtime workflow output is written to the ignored `workflow-output/` directory by default. Committed example reports live under `fixtures/workflow-output/` so local analysis runs do not create repository noise.
