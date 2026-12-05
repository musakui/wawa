# Vite plugin for `.wa.ts`

`lib/plugin/wat.js` handles `.wat` only. Wire `.wa.ts` through the compiler so it produces WAT and then the same path, and decide how diagnostics surface (overlay or `this.error` formatting). TS's diagnostics and ours should arrive in one stream.

Two output modes, see [./esm-integration.md](./esm-integration.md): the plugin emits `.wasm` with specifier imports once native ESM integration is available, and a JS wrapper that does the linking until then.
