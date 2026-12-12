# Simplify follow-ups

## C. Efficiency

### Efficiency

- [ ] `ts/adapter.js` `readInstructions` runs in every `openProject`. It walks every intrinsic declaration, with a checker round trip per parameter and result, and it re-reads a base class's statics for each derived class. Fill the table lazily on first use, memoise per class, or generate it at build time.
- [ ] `compile.js` `analyze` and `ts/adapter.js` `getDiagnostics` collect diagnostics for the whole program, then drop everything outside `project.sourceFiles`. Asking per root source file would skip `lib.d.ts` and the intrinsic files. Check which diagnostics the tests expect first.
- [ ] `lower/core.js` `lower`: the `declarationFiles` loop is inside the per-source-file loop, so `hooks.ambient` re-walks every declaration file for each module. Read the ambient hooks, then scan once.
- [ ] `structs/lower.js` calls `checker.getContextualType` for every reference that is checked (`checkRef`, `lowerNull`), and it is not cached the way `c.types` is.

### Simplification

- [ ] `lower/core.js` `lowerIntrinsicCall` has three mutable accumulators and an `ok` flag. Extracting `lowerIntrinsicArg` returning `{ imm } | { mem, attrs } | { arg }` was judged not worth it, because the accumulators stay.

### Altitude

- [ ] Types are strings that get parsed back (`names.js`, `refs.js`, `ts/adapter.js`): a ref starts with `$`, nullable ends with `?`. A struct named `fn.i32.to.i32` (a `.` is allowed in a mangled name) would alias a function type, which is spelled `$fn.<sig>`. Make `ValType` structured and render names only in `print.js`. Host references ([host-references.md](host-references.md)), arrays ([arrays.md](arrays.md)) and `i31ref` ([i31ref.md](i31ref.md)) need this too.
- [ ] Intrinsic recognition goes by identifier text in `ts/adapter.js`: `MemArg`, `MemRef`, `MemCopy`, the WASM type names, `const`, and `Struct` in `isStruct` (after `isIntrinsic` has checked the file). Resolve the symbols once from the intrinsic files and compare by identity.
- [ ] Intrinsic identity is re-derived by name at each use (`context.js` `intrinsicCall`, `core.js` `lowerCall`, `lowerIntrinsicCall`). Have the adapter map a declaration to an instruction record once.
- [ ] `compile.js` `checkModule` finds duplicate names after lowering, on mangled strings, and blames the wrong item when a synthesized one has no node. `mangle` is not injective: a user identifier `_ue9_` collides with the mangled `é`. Declare names through a module name table that reports at the point of declaration.
- [ ] Path-case handling in `ts/adapter.js` is a heuristic: the case-sensitivity probe, `pathKey` at every comparison, and `isIntrinsicFile` as a prefix match. Classify files once from the program and expose `{ intrinsic, declaration, source }` sets.

## Data

- [ ] Replace linear scans with a `Set` or `Map` on the context: `data` `finish` (`memories.find(...)` per segment becomes a `Map` by name).
- [ ] `data` `finish`: the overlap check is `before.some(...)` against every earlier segment, which is O(n^2). Sort each memory's segments by start and compare each with its predecessor.
- [ ] `data` `print.js`: `[...d.bytes].map(...).join('')` makes about 2N temporary allocations. `d.bytes.toHex().replace(/../g, '\\$&')` is one pass. Check the Node version first (`Uint8Array.prototype.toHex`).

## From function values

- [ ] The adapter mints IR names (`$fn.<sig>`) and keeps a project-wide `signatures` map, which `sigOf` reads. It should return a structural function type for the lowering context to intern and name per module.
- [ ] `function-values` `useType` finds a type with `c.module.sigs.includes(sig)` and the `refFuncs.includes(func)` check per function value is also a scan. Use a `Set` on the context.
- [ ] `function-values` `finish` has to know every place that holds a type (`declaredTypes`). A type that a new feature stores and that is left out is not defined, and the module does not validate. Have `useType` called where a type is made, or test that every kind of IR holds one.
- [ ] An exported function can take or return a function value, and JS can only pass one that is an exported WASM function of the same type. Nothing reports or tests it. Decide whether it is an error, and add a fixture either way.

## From the whole-`lib/` pass

### Altitude

- [ ] `core.js` reads `c.importedFuncs` (written by `imports`) and sorts `ImportDeclaration` first. A `callTarget` hook (merge `first`, default: same-file name or `calling functions from other files`) and a hoist order owned by `imports` would stop core naming the feature.
- [ ] `newFn` sets up `loops`, `labels` (control) and `caught`, `catchVars` (exceptions), and `lowerFunction` sets `fn.tuple`. A per-function `stateOf` twin on `FnState` would let each feature own its slot.
- [ ] The `tupleResults` hook has a `report` flag that one caller passes, `checkResult` special-cases a tuple, and core says `plain arrays are not supported`. Rename it to `resultTypes` and move the array message to the feature that owns it.
- [ ] The `sigOf` exemption in `structs` `checkRef` could go if `join` rejected unequal function types, which would remove the `value` hook in `function-values`. Needs a test run to see what depends on it.

### Reuse and simplification

- [ ] `{ kind: 'op', type: ['i32'], op: 'i32.eqz' | 'ref.is_null' | 'ref.eq' | 'ref.as_non_null', ... }` is written by hand in `control`, `operators`, `narrowing` and `structs`. `eqz(e)` and `isNull(e)` helpers on `op()` would do, but `op()` adds `names: []`, so check the printer and snapshots.
- [ ] `structInfo`, `arrayInfo`, `structArgument` and `arrayArgument` are the same shape. `heritageClauses?.find(... ExtendsKeyword)` is written four times (`structs`, `arrays`, and twice in the adapter).
- [ ] `wasmTypeOfNode` in the adapter has one caller and a branch that cannot run. `lowerFieldSet` in `structs` checks twice that the left side is a struct, but `fieldTarget` can also return `undefined` for another reason, so it needs care.

### Efficiency

- [ ] `lib/plugin/wat.js` opens and closes a TypeScript project for every `.wa.ts` file, and each one re-reads the intrinsics. One project per tsconfig, refreshed on change, would do.
- [ ] `arrays` `arrayInfo` re-reads the heritage clause and calls the checker on every use. Cache it per declaration like `structs` does for fields.
- [ ] The adapter's `refOfNode`, `structOfNode` and `arrayOfNode` skip the per-node cache that `typeOf` has, so the same node is asked for up to three times.
- [ ] The loader the plugin emits instantiates dependencies one after another. `Promise.all` would do it together.
