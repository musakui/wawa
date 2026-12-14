# Fit with WebAssembly ESM integration

Source: the README and EXAMPLES of `WebAssembly/esm-integration` (proposal at Phase 3, read 29 Nov 2026).

## What the proposal says that matters here

- **Two linking modes.** A host-linking import (`import { f } from './x.wasm'`) instantiates the module during evaluation and resolves its imports through the module graph. A source-phase import (`import source m from './x.wasm'`) gives a `WebAssembly.Module` to instantiate with custom imports.
- **Import module names are module specifiers.** In `(import "./counter.js" "getCount" ...)` the first string is resolved like a JS specifier, and import maps apply.
- **Imports are snapshotted.** Circular wasm modules are not supported.
- **Web APIs and globals are not importable.** The FAQ says to write a small JS module that re-exports what you need.
- **Wasm-to-wasm imports link directly.** Types must match, and the checks happen at instantiation.

## How it fits

- **Host builtins such as `Math`.** Map the namespace to the import module name, with `{ Math }` passed at instantiation. Under host linking, `"Math"` would be read as a bare specifier and fail to resolve. Two fixes work. One keeps the imports-object path, which is the source-phase pattern: the instantiate helper already takes an imports object, so it could become `import source` plus `new WebAssembly.Instance(mod, { Math })`. The other is a shim module that re-exports `Math`, mapped from `"Math"` by an import map or bundler alias. The host-math rule can stay as written either way.
- **Cross-file imports.** `import { f } from './b.wa.ts'` lowers to `(import "<specifier>" "f" ...)` (`lib/features/imports/lower.js`), with each file compiled to its own module and linked by the module system. That removes the need for static linking. Both files are in one TS program, so the checker already agrees on signatures. The catch is that the specifier written into the wasm must resolve at runtime to the compiled output, not the `.wa.ts` source, and Vite production builds may hash output names. Today the raw specifier is written as-is. The IR should store `module` as a specifier produced by one mapping function in the driver, not taken straight from the source.
- **Two output modes.** With native ESM integration the plugin emits `.wasm` with specifier imports and nothing else. Until that is widely available, bundler mode means the plugin emits a JS wrapper that does the linking, as webpack, Rollup and Parcel do today. Write the wrapper so its named exports and import wiring match what native integration would give, which makes dropping it later a plugin-only change. An export named `default` becomes the default export.
- **Cycles.** TypeScript allows circular imports but wasm modules cannot have them. The IR checks pass is the place to detect a cycle between `.wa.ts` files.
- **Globals, memory and tables.** An immutable global import can be satisfied by a plain JS number, while a mutable one needs an exported `WebAssembly.Global`. Memory and table imports must be `WebAssembly.Memory` and `WebAssembly.Table` objects. A reasonable mapping is `declare const x: i32` for an immutable global import and `declare let x: i32` for a mutable one, with memory shared by one module exporting it and others importing it.
- **Multi-value.** Wasm-to-wasm calls pass all results directly, and JS callers receive an array.
- **Single-pass lowering is unaffected.** Cross-file import resolution lives in the IR checks pass.

## Open questions

- Keep the imports-object path for host builtins, or use shim modules mapped through import maps?
- Which mapping function turns a `.wa.ts` specifier into the runtime specifier, and does it differ between dev and production builds?
- Do `declare const` and `declare let` map to immutable and mutable global imports as above?
