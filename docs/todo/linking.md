# Linking `.wa.ts` files into one module

Today each `.wa.ts` file is its own wasm module, and a cross-file import is a wasm import that the plugin's wrapper links at run time (`lib/plugin/wat.js`, the `_d0(o, c)` chain). The demo in `src/` is two modules, `scene` (4216 bytes) and `math` (2032 bytes), and every `quat_mul` and `mat4_mul` call crosses the boundary, with its tuple results. With one entry point there is no reason for it. This note is what was found when trying to build one module, and what is left.

## What works: link at the binary level with binaryen

`binaryen` 132 is already in `node_modules`, because `@bytecodealliance/jco` depends on it. It has `wasm-merge`, `wasm-metadce` and `wasm-opt`, and a JS API. Merging the demo:

|                                           | size                     |
| ----------------------------------------- | ------------------------ |
| `scene` + `math`                          | 2032 + 4216 = 6248 bytes |
| `wasm-merge`                              | 4222 bytes, one module   |
| non-entry exports dropped, then optimized | 3557 bytes               |

The merged module imports only `env.memory` and `Math.*`. Run through the demo's scene (12 nodes, 120 frames, then a reparent, a detach, a move, a destroy and a scale), it gives the same matrices as the unlinked build, bit for bit.

The steps that worked:

1. Print each file to WAT and assemble it with jco's `parse`.
2. `wasm-merge math.wasm ./math.wa.ts scene.wasm scene`. The name given to a module is the specifier that the others import it by, which is what the compiler already writes as the import's module.
3. With the JS API, `removeExport` for every export that is not the entry's, since `wasm-merge` keeps all of them.
4. `remove-unused-module-elements`, then `optimize`. That is the tree shaking, and it inlines across what was the file boundary.

Things that would have caught us out:

- **Feature flags.** `-all` (and `Features.All`) turns on the compact import section and exact reference types. The optimizer then emits both, and Node 26 rejects the module (`unknown import kind 0x7e`, then `invalid heap type 'exact'`). Pass an explicit feature set: MVP, mutable globals, non-trapping float to int, SIMD, bulk memory, sign extension, exception handling, tail calls, reference types, multivalue, GC, multi-memory, extended const. On the CLI, `--disable-compact-imports` is enough for the merge alone.
- **Exports.** The merged module exports every function of `math` too, until step 3 removes them.
- **The dependency.** `binaryen` is only a transitive dependency of jco. If the build uses it, declare it.
- **A warning.** binaryen prints `unknown name subsection with id 3` for the name section jco writes. It is harmless.

## Where each piece comes from

- **The graph and the chunks:** rollup and rolldown (Vite 8 uses rolldown). The wrapper module for each `.wa.ts` already imports the wrappers of its dependencies, so the bundler knows which output chunk each one lands in. At bundle time, merge the `.wa.ts` modules of one chunk into one wasm module, and leave a module that is in another chunk as an import. That is the shared-chunk case without writing the graph analysis ourselves. In `vite dev` there are no chunks, so keep one module per file there.
- **Linking, tree shaking and inlining:** binaryen, as above.
- **Bindings:** [`unwasm`](https://github.com/unjs/unwasm) reads a wasm file's imports and exports and generates the ESM wrapper, with plugins for Rollup, Vite and Rolldown, and it infers the imports object from `package.json`. That is what our wrapper does by hand. It does not link, merge or tree shake (from its README, not tried). It is a choice for the wrapper only, and the link step stays binaryen's.

## What this does not do

The restrictions are in the compiler, before any binary exists: a struct cannot be passed to or from a function in another file (`reportImported` in `lib/features/imports/lower.js`), and a memory, a tag or a struct declared in another file cannot be used. Merging afterwards gives size and inlining. It does not remove those restrictions.

Removing them needs the files lowered as one unit: one `Module` and one `c.state` for a connected set of files, with a call into another file lowered as a call by name (the same-file branch of `lowerCall`) and colliding names suffixed. That is the larger change, and the one to make if cross-file structs or a shared memory are wanted. It also makes cycle detection between files part of the IR checks ([imports-and-cross-file.md](imports-and-cross-file.md)).

## Several consumers

When two entry points use the same file, the chunk it is in is shared, so it stays its own wasm module that both import. Two things to settle:

- **Struct references across modules.** GC types are the same type in two modules only if their rec groups are identical. We print one `rec` for every type of a module when any of them refers to another, so two modules with different type sets get different groups. The printer would have to group types by the components that refer to each other, so a shared chunk prints the same types wherever it is used.
- **Duplicate or share.** A call across modules cannot be inlined, so a small shared function is probably better copied into each chunk. A size threshold would decide.

## Open

- Whether to wire the merge into `lib/plugin/wat.js` for builds only (the plan above), or to do the unit-level lowering first.
- Whether to replace the hand-written wrapper with `unwasm`.
- Where the entry's exports come from when a chunk has several roots.
- Dead code is still type-checked, since the merge runs on the finished binary, so errors in unused functions are still reported.
