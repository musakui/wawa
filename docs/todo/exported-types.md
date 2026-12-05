# Types for JS consumers of the `.wasm`

A generated `.d.ts` so `instance.exports.add` is typed. It needs to cover:

- functions, with `i64` as `bigint` and the other numbers as `number`
- memories
- tags
- tuple results, which map `[i32, i32]` to `[number, number]`. The component model's canonical ABI allows at most one flat result from an export, so this only matters for core modules.

Currently typed manually via `#wa/*` in `src/wa.d.ts`. Automate generating this `.d.ts` from `.wa.ts` exports. [imports-and-cross-file.md](imports-and-cross-file.md) and [struct-accessors.md](struct-accessors.md) depend on this.
