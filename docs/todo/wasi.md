# WASI

Sources: wasi.dev release pages and the Bytecode Alliance announcement of 11 June 2026.

Ship a typed declaration file listing the preview-1 functions, which are ordinary core imports from module `wasi_snapshot_preview1`, so they fit the existing `declare function` rule. It also needs linear memory and the conventional exports, a memory named `memory` and a `_start` function.

Open:

- an export name that differs from the TS identifier, since `_start` is awkward as a function name
- whether the file is an example or part of the package

## Status

WASI 0.3 was ratified and announced on 11 June 2026, adding native async to Component Model components. The WASI site lists 0.3 as the stable current release, 0.2 as stable but superseded, and 0.1 as legacy. Wasmtime 46 and later runs 0.3 components by default, and `jco` ships an experimental 0.3 shim for Node.js. Most toolchains still target 0.2.

The split that matters is that 0.1 is an API for plain core modules, while 0.2 and 0.3 are defined in terms of components and WIT interfaces. WASI 0.1 has the widest runtime support and is widely used in production.

## Recommended position

**Support WASI 0.1 through typed `declare` imports.** A preview-1 import is an ordinary core import with module `wasi_snapshot_preview1` and a field such as `fd_write`, so it fits the existing `declare function` rule. Ship a typed declaration file, like `intrinsics.d.ts`, listing the preview-1 functions with `i32` and `i64` signatures. This also needs linear memory (now supported) and the conventional exports: a memory named `memory` and a `_start` function. Plan for an export name that differs from the TS identifier, since `_start` is awkward as a function name.

**Treat components as a separate packaging stage.** A component wraps a core module using the canonical ABI, which lifts and lowers strings, lists and records through linear memory using `realloc` and memory exports. That needs string and list design that we do not have, and 0.3 additionally needs the Component Model's async intrinsics.

## Interactions and notes

- **ESM integration.** The ESM proposal's README says the Component Model has its own ESM embedding that extends the core one. Web APIs are not importable as modules, and the same is likely for WASI in a browser: a shim module that exports the functions needed, mapped from the import name.
- **The "no JS runtime" principle.** WASI is the natural non-JS host interface, so a module that only imports `wasi_snapshot_preview1` should run unchanged under Wasmtime and similar runtimes. It makes a good stress test for the import rules and the memory design.
- **Not verified:** Node and browser support for preview-1 today.

## Open questions

- Should the repo ship a preview-1 declaration file, and as an example or as part of the package?
- How should exports be renamed (for example `_start`) without breaking the TS identifier rules?
- When strings and lists are designed, should they be designed to match the canonical ABI?
