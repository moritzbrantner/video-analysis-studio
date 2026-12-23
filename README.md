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

During development, run the app with `bun dev`. It reads `config/runtime.json` at startup, starts the localhost API from that config, launches the desktop app against the shared UI dev server on the configured port, waits for that UI to come up, and opens the browser version to the same URL. The default UI dev port remains `8702`.

If you need the backend separately, use `bun run api:dev`.

If you only need the desktop shell with the same shared UI dev server, use `bun run desktop:dev`.

The API host and port, UI dev port, and UI test port all come from `config/runtime.json`. The browser UI uses the same startup config for its default API base URL. `VITE_STUDIO_API_URL` can still override the API URL when needed.

Runtime workflow output is written to the ignored `workflow-output/` directory by default. Committed example reports live under `fixtures/workflow-output/` so local analysis runs do not create repository noise.
