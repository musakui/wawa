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

- [ ] Intrinsic recognition goes by identifier text in `ts/adapter.js`: `MemArg`, `MemRef`, `MemCopy`, the WASM type names, `const`, and `Struct` in `isStruct` (after `isIntrinsic` has checked the file). Resolve the symbols once from the intrinsic files and compare by identity.
- [ ] Intrinsic identity is re-derived by name at each use (`context.js` `intrinsicCall`, `core.js` `lowerCall`, `lowerIntrinsicCall`). Have the adapter map a declaration to an instruction record once.
- [ ] `compile.js` `checkModule` finds duplicate names after lowering, on mangled strings, and blames the wrong item when a synthesized one has no node. `mangle` is not injective: a user identifier `_ue9_` collides with the mangled `é`. Defined types are named through `heapNameTable` now, which renames the second one, but functions, globals, tags and segments are not. Declare names through a module name table that reports at the point of declaration.
- [ ] Path-case handling in `ts/adapter.js` is a heuristic: the case-sensitivity probe, `pathKey` at every comparison, and `isIntrinsicFile` as a prefix match. Classify files once from the program and expose `{ intrinsic, declaration, source }` sets.

## Type identity

A `ValType` is a canonical string, kept on purpose: equal values work as `Map` keys and with `===`, and the IR stays plain data. Only `lib/refs.js` reads the grammar. A defined type is `$t<n>`, an opaque identity that is not a WAT name or a binary index, and WebAssembly's own heap types are `@any`, `@eq`, `@struct`, `@array`, `@i31`, `@func`, `@extern`, `@exn` and their bottoms. A `?` after either makes it nullable. A module names its defined types with `heapNameTable` in `lib/names.js`, so two types that would print the same get a numbered suffix. Pure heap subtyping and assignability are `isHeapSubtype` and `isAssignable`, which the project's registry answers for with `project.defined`. These are what is left:

- [ ] `isSubtype` in `lower/context.js` goes by `isHeapSubtype` now and still ignores nullability, so that narrowing can tell a missing `ref.as_non_null` from a missing `ref.cast`. The `join` hook is still what `?:` and `commonType` use to find a common type, and only knows the struct lineage. A struct where an `anyref` is wanted is accepted by lowering but not by TypeScript.
- [ ] The IR holds a type's WAT name where an instruction names one (`call_ref`, `ref.cast`, `ref.null`, `struct.get`, `Func.type`), as a plain string in `names`. Nothing looks a name up by its text for meaning except `parentsFirst` in `structs/print.js` and the struct `parent` field, which match by name. Make the IR hold the identity there and have the printer map it, which the binary encoder will need, as it must not parse names.
- [ ] The registry is the maps in `openProject` (`heapIds`, `heapSymbols`, `heapNames`, `signatures`). Give it a name and an interface of its own when a second compilation unit shares it. Allocation goes by declaration symbol, so check that a project refresh does not keep an identity for a symbol that is gone. Compiling twice giving the same output is tested in `tests/identity.test.js`.
- [ ] A function type is final and cannot mention itself. A type that does gets the same rejection as before, and the only recursive group is the one `rec` that holds every type of a module when any of them refers to another. Finality and a declared supertype are only tracked for structs.
- [ ] No binary encoder reads the IR yet. When one does, it resolves a defined identity to a module-local index after the recursive groups are final, and a builtin to its encoding, with nullability encoded apart.
- [ ] Measure compile time and memory on a few fixtures if the type grammar changes again. Nothing has been measured, and strings against interned objects is a design bet, not a result.
- [ ] Tables and element segments are not started ([tables.md](tables.md)).

## Data

- [ ] Replace linear scans with a `Set` or `Map` on the context: `data` `finish` (`memories.find(...)` per segment becomes a `Map` by name).
- [ ] `data` `finish`: the overlap check is `before.some(...)` against every earlier segment, which is O(n^2). Sort each memory's segments by start and compare each with its predecessor.
- [ ] `data` `print.js`: `[...d.bytes].map(...).join('')` makes about 2N temporary allocations. `d.bytes.toHex().replace(/../g, '\\$&')` is one pass. Check the Node version first (`Uint8Array.prototype.toHex`).

## From function values

- [ ] The adapter keeps a project-wide `signatures` map and `sigByKey`, which `sigOf` reads. A signature is a structural key and an opaque `$t<n>` identity, and its `$fn.<sig>` spelling is only a preferred WAT name, so what is left is to have the lowering context intern signatures per module.
- [ ] `function-values` `useType` finds a type with `c.module.sigs.includes(sig)` and the `refFuncs.includes(func)` check per function value is also a scan. Use a `Set` on the context.
- [ ] `function-values` `heldTypes` finds the types a module holds by walking its data for the keys `type`, `types`, `params`, `results` and `elem`. A feature that keeps a type under another key is not found, and the module does not validate. The tag payload case has no test since the exceptions fixture was left out: add `type-uses.wa.ts` with a function type that only a tag payload mentions.
- [ ] An exported function can take or return a function value. It is allowed, and `function-refs.test.js` tests it: JS can only pass one that is an exported WASM function of the same type, and anything else is the engine's `TypeError`. A function type that is in the one `rec` group of a module with types that refer to each other does not match across modules. Test that when it comes up.

## From the whole-`lib/` pass

### Altitude

- [ ] `core.js` reads `c.importedFuncs` (written by `imports`) and sorts `ImportDeclaration` first. A `callTarget` hook (merge `first`, default: same-file name or `calling functions from other files`) and a hoist order owned by `imports` would stop core naming the feature.
- [ ] `newFn` sets up `loops`, `labels` (control) and `caught`, `catchVars` (exceptions), and `lowerFunction` sets `fn.tuple`. A per-function `stateOf` twin on `FnState` would let each feature own its slot.
- [ ] The `tupleResults` hook has a `report` flag that one caller passes, `checkResult` special-cases a tuple, and core says `plain arrays are not supported`. Rename it to `resultTypes` and move the array message to the feature that owns it.
- [ ] The `sigOf` exemption in `structs` `checkRef` could go if `join` rejected unequal function types, which would remove the `value` hook in `function-values`. Needs a test run to see what depends on it.

### Reuse and simplification

- [ ] `structInfo`, `arrayInfo`, `structArgument` and `arrayArgument` are the same shape. `heritageClauses?.find(... ExtendsKeyword)` is written four times (`structs`, `arrays`, and twice in the adapter).
- [ ] `wasmTypeOfNode` in the adapter has one caller and a branch that cannot run. `lowerFieldSet` in `structs` checks twice that the left side is a struct, but `fieldTarget` can also return `undefined` for another reason, so it needs care.

### Efficiency

- [ ] `lib/plugin/wat.js` opens and closes a TypeScript project for every `.wa.ts` file, and each one re-reads the intrinsics. One project per tsconfig, refreshed on change, would do.
- [ ] `arrays` `arrayInfo` re-reads the heritage clause and calls the checker on every use. Cache it per declaration like `structs` does for fields.
- [ ] The adapter's `refOfNode`, `structOfNode` and `arrayOfNode` skip the per-node cache that `typeOf` has, so the same node is asked for up to three times.
- [ ] The loader the plugin emits instantiates dependencies one after another. `Promise.all` would do it together.
