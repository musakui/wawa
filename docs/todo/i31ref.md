# `i31ref`

`ref.i31` and `i31.get_s` and `i31.get_u`: a 31-bit integer stored in a reference with no allocation. `jco parse` and `WebAssembly.validate` accept them, as `i31ref` in a parameter and result, and `ref.test` and `ref.cast` to `(ref i31)` (checked with hand-written WAT, not run).

Where it is useful: a field or a local that holds either a struct or a small number, such as a tagged value or an enum, without boxing the number in a struct. That needs a type that both a struct and an `i31` fit in, which is `anyref` or `eqref`, so this waits on [host-references.md](host-references.md) for `anyref`, and there is little to do with `i31ref` alone.

What it needs:

- **A type for it.** `RefType` is only a struct name (`$Name`), so `i31ref` does not fit, and neither does a plain string, which `isRef` would not see as a reference. It shares the change to `ValType` that the host references need.
- **Intrinsics.** `ref.i31(i32): i31` (the value is truncated to 31 bits) and `i31.get_s` and `i31.get_u`, which read it back as an `i32`. Both can follow `ref`: an object in `types/intrinsics/`, with a `calls` entry in a feature.
- **Casts.** `ref.test` and `ref.cast` take a struct as a type argument (`structArgument` in `structs/lower.js`). `ref.test<i31>(x)` would need that to accept another heap type. `ref.test` is a plain `i32` call and nothing narrows on it, so that is all it needs.
- **Constants.** `ref.i31` of a constant is a constant expression, so it can initialize a global ([module-level.md](module-level.md)).
- **Tests.** The range (`-2^30` to `2^30 - 1`), the sign of `get_s` against `get_u`, and a cast that fails.
