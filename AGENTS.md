# Repository Rules

## Development Runtime

- `config/runtime.json` owns hosts and ports. Read them through `crates/studio-api/src/runtime_config.rs` or `scripts/runtime-config.mjs`; keep the two validating the same rules.
- The UI dev server runs on `8702`, which is reserved for this app. Do not change it unless the user asks.

## Cross-repository dependencies

- `studio-core` is the application-owned capability-composition façade. API and desktop code must reach audio, text, and visual capabilities through it.
- Multi-domain composition inside `studio-core` is intentional application behavior.
- Run `python3 scripts/check_dependency_boundaries.py` and `python3 scripts/test_check_dependency_boundaries.py` after changing Cargo boundaries.

- The Rust workspace does not resolve from crates.io alone. Run `scripts/fetch-source-deps`, then `bash scripts/source-deps activate`, before any Cargo command. Siblings must sit at the revisions in `.coding-tooling.source-deps.json`; if another task moved them, work in a separate parent directory instead of resetting them.
- `Cargo.lock` holds `moenarch-model-runtime` at 0.1.0 on purpose: 0.1.1 requires `runtime-core =0.2.1`, which conflicts with the rest of the graph.
- Pin exact revisions, never branches, and use caret `X.Y` requirements for `moenarch-*` packages. After changing either, run the Rust tests and commit `Cargo.lock`.
- Do not publish packages to unblock feature work.
