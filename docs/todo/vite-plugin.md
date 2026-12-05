# Vite plugin for `.wa.ts`

`lib/plugin/wat.js` wires `.wa.ts` through the compiler, surfaces diagnostics via `this.error`, resolves `#wa/*` aliases, and emits a JS wrapper that links `.wa.ts` dependencies.

Remaining:

- Emit `.wasm` with specifier imports once native ESM integration is available (see [./esm-integration.md](./esm-integration.md)).
