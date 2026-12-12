# Host references: `anyref`, `externref` and `funcref`

`anyref`, `externref` and `funcref` as value types, and the conversions `extern.convert_any` and `any.convert_extern`. Without one there is no way to hold a host object, which JS interop and WASI would both want. `externref` is the one reference type that JS can hold and hand back as any value it likes, where a struct is opaque. Tables wait on this too: a table's element type is `funcref` or `externref` ([tables.md](tables.md)). [i31ref.md](i31ref.md) needs `anyref` to be useful.

## The type problem

`RefType` is only the name of a struct (`$Point`, `$Point?`). `isRef` and `nonNull` in `lib/refs.js`, and `wat` in `lib/print/clauses.js`, assume it: a type is a reference when it starts with `$`, and `wat` spells it `(ref $Name)`. `ValType` is `WasmType | RefType`, so `externref` has no place in it. The ways in:

- **Add them to `WasmType`.** `externref`, `funcref` and `anyref` are then plain strings like `i32`, and `wat` prints them as they are. Cheap, but they are not `isRef`, so null checks, equality and the struct join and subtype checks would not see them, and each of those would need a case.
- **Make `ValType` structured.** A reference becomes `{ heap, nullable }` where `heap` is a struct name or an abstract type. It is the change that [simplify-followups.md](simplify-followups.md) asks for under "Altitude", it also fixes the `to`-named struct alias problem, and arrays and `i31ref` need the same shape. More work now.

I would do the second, because three features want it.

## Spelling in source

Open. Opaque ambient classes like the value types would be the closest to the language, such as `externref` and `funcref` next to `i32`, each nominal through a private member. `null` is already `T | null` for a struct. For these, `externref` is nullable by its nature and `(ref extern)` is not, so decide whether source can say the non-null one.

## What it touches

- **IR.** The `null` expression prints `ref.null <struct>` from a field that is a struct name, and would print `ref.null extern` from the same field, but the field is named for what it is not. `ref.test` and `ref.cast` print `wat(type)`, which is a plain string for the abstract types.
- **Intrinsics.** `ref.is_null`, `ref.eq` and `ref.as_non_null` are typed `Struct | null` in `ref.d.ts` and need a wider type. `extern.convert_any` and `any.convert_extern` are new, and `ref.func` is what function values already use, with the `(elem declare func ...)` that lists them (`Module.refFuncs`).
- **Boundary.** A struct or function value cannot be seen by JS, but an `externref` can. A function that takes or returns one is the way to pass a host object. `declare function get(): externref` would be an import. `funcref` as an export is a JS function.
- **Subtyping.** Every struct is an `anyref`, and an `externref` is not (the conversions are the only crossing). If a struct can be passed as `anyref`, `joinStructs` and `isSubtype` need `anyref` as the top of the lineage, and `ref.test` and `ref.cast` from it are what [arrays.md](arrays.md) and [i31ref.md](i31ref.md) test against.
- **Tests.** An import that returns an `externref`, passed through a function, and a null check on it, run with a host object.
