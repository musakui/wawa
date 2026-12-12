# Canonical value types and type identity

**Status:** Proposed design / implementation handoff

## Objective

Extend WaWa's type system to support abstract heap types, tables, reference intrinsics and future multi-file compilation without sacrificing cheap equality, cache keys or the simplicity of the existing string-based IR. Keep the representation suitable for direct binary encoding as described in `self-hosting.md`.

**Decision:** retain canonical strings for `ValType`; use structured records for defined types. Separate semantic identity from source spelling, WAT names and binary type indices. Do not migrate every value type to an object.

## Current implementation and motivation

The reviewed `dev` snapshot contains the following relevant mechanisms:

- `lib/types.d.ts`: `RefType = \`$${string}\``and`ValType = WasmType | RefType | 'exnref'`. `StorageType`additionally permits packed`i8`and`i16`; expression results are `ValType[]`.
- `lib/refs.js`: references start with `$`, nullability ends with `?`, and `refType(name, nullable)` calls `wasmName(name)`.
- `lib/names.js`: WAT mangling is not injective (`é` and `_ue9_` collide).
- `lib/ts/adapter.js`: `classified` caches type classification by checker object identity; `signatures` interns function signatures by a generated `$fn.<sig>` name. `signatureOf` builds the key by joining textual type spellings with dots. `classify` derives defined reference identity from `heap.symbol.name`.
- `lib/lower/context.js`: `typeOf` caches checker results by node; `sigOf` looks up the project signature map; `isSubtype` strips nullability and delegates to the join hook.
- `lib/features/function-values/lower.js`: `useType` registers signatures and dependencies; `declaredTypes` enumerates IR locations holding types; `finish` ensures definitions are emitted.
- `lib/print/clauses.js`: `wat(type)` interprets the reference string and directly emits its heap name.

`docs/todo/simplify-followups.md` already identifies name collisions, function signature ownership, incomplete type registration and the need for richer value types. This proposal supersedes only its recommendation to make every `ValType` structured, not the underlying concerns.

## Why retain strings?

JavaScript strings compare by value and are immutable. Independently constructed equal strings work as `Map` keys and with `===`. Objects compare by identity unless interned. Interned objects are viable but require canonical factories and lifetime management; compound signatures still need structural keys or separate interning. Numeric handles also work but add lookup indirection and are less readable.

The existing node/type caches do not themselves require string values; the concrete benefits are cheap equality and signature deduplication. Do not claim strings are faster than interned objects without measurement. Preserve the existing checker caches regardless of the chosen identity scheme.

## Representation

Use a small, unambiguous grammar. The following spelling is a proposed default, not a public ABI:

```ts
type NumericType = 'i32' | 'i64' | 'f32' | 'f64' | 'v128'
type BuiltinHeap =
	| 'any'
	| 'eq'
	| 'struct'
	| 'array'
	| 'i31'
	| 'func'
	| 'extern'
	| 'exn'
	| 'none'
	| 'nofunc'
	| 'noextern'
	| 'noexn'
type DefinedHeap = `$t${number}`
type HeapType = `@${BuiltinHeap}` | DefinedHeap
type RefType = HeapType | `${HeapType}?`
type ValType = NumericType | RefType
```

Examples: `i32`, `$t0`, `$t0?`, `@extern?`, `@i31`. Keep the actual existing numeric alias if suitable. Template literal types alone do not enforce canonical numeric IDs; factories must do so. `void`, packed storage types and invalid expressions remain separate. Migrate the existing `exnref` spelling to the appropriate nullable abstract reference internally while preserving source syntax and output semantics.

A defined heap ID is an opaque identity scoped to its owning compilation context. It is not a WAT name or final binary index. Builtin and defined namespaces cannot collide. Do not embed arbitrary source names or signature text in IDs. IDs need not be stable across independent compilations; deterministic allocation within a reproducible build is desirable.

## Type registry and ownership

Maintain a registry of defined heap identities and structured definitions. Reuse existing struct, array and function definition records where practical; do not create parallel copies of all IR metadata.

Conceptually each entry contains an ID, kind, source/debug name, definition payload and any supported declared supertype/finality information. Allocate IDs from resolved declaration identity (not `symbol.name`), using the adapter's supported symbol identity mechanism. Verify symbol identity stability with the actual checker API before relying on it. Allocate placeholders before resolving recursive fields; distinguish pending, resolved and failed entries.

A project-scoped semantic registry is a reasonable first step because the adapter currently caches types and signatures across the project. Each emitted module selects its own reachable definitions and assigns its own WAT names and binary indices. Do not reuse project IDs as module indices. Future compilation units can share the semantic registry. Avoid global caches that outlive a checker/project refresh.

Function signatures should be interned structurally by ordered parameter and result types, not by printed names. A simple collision-free key is `JSON.stringify([params, results])` over canonical strings. Preserve parameter/result boundaries, order, arity and nullability. Keep a signature-key-to-ID map and an ID-to-definition map. Treat recursive function signatures as a separate extension; preserve current rejection behavior until recursion is explicitly supported.

Defined type identity is compiler identity, not a claim that all separately declared WASM types are semantically distinct. WebAssembly recursive type equivalence and declared subtyping must be handled deliberately. Preserve existing supported source-language restrictions rather than silently expanding assignability.

## Central helper API

Extend `refs.js` or introduce a small type module; avoid a generic type framework.

```js
isRef(type)
isNullable(type)
heapOf(ref) // canonical heap identity, without nullability
refType(heap, nullable)
nonNull(type) // preserve existing behavior for numeric types
asNullable(ref)
isBuiltinHeap(heap)
isDefinedHeap(heap)
```

Registry-dependent operations should accept the registry/context explicitly: definition lookup, signature lookup, diagnostic formatting, subtype and join. Only this module should interpret the canonical grammar. Audit direct `$` checks, `?` suffix checks, slicing, string concatenation and name-based lookups throughout lowering and printing. Do not replace unrelated WAT identifier handling.

## Equality, subtyping and joins

- Equality is canonical string equality within one identity domain.
- Assignability is a separate semantic operation. Numeric types require equality. A non-null reference may flow to a compatible nullable reference; the reverse is not generally valid.
- Heap subtyping follows the supported WASM hierarchy: defined structs/arrays under their abstract kinds, `struct`, `array` and `i31` under `eq`, and `eq` under `any`. Function, external and exception references are separate hierarchies. Bottom types belong to their respective hierarchies.
- Declared defined-type supertype edges must be respected; do not infer WASM subtyping from TypeScript structural assignability alone.
- Join computes a supported common supertype, including nullability. Preserve current restrictions on implicit widening unless a feature explicitly changes them. Do not automatically join unrelated types merely because an abstract common ancestor exists.
- The current `isSubtype` helper strips nullability intentionally in some reference checks. Audit callers before replacing it; distinguish heap compatibility from full value assignability so existing narrowing and diagnostics remain correct.
- `ref.eq` is restricted to the equality-reference hierarchy; `ref.is_null`, casts, tests and external conversions each have their own operand rules.

## Output boundaries

The printer maps defined IDs to unique module-local WAT names, and abstract IDs to their WAT heap spelling. For example `$t0?` may print `(ref null $Node)` while `@extern?` prints `(ref null extern)`. Retain readable names and existing snapshots where collision-free. Allocate unique names deterministically when necessary. Diagnostics should use source/debug names, not opaque IDs.

Audit not only `wat()` but also type clauses, struct/array instruction immediates, `call_ref`, `ref.null`, cast/test instructions and feature-specific printers. Where an instruction currently stores a type in `names`, distinguish type identity from ordinary identifiers at the IR boundary. Do not make the binary encoder parse WAT names or infer semantics from strings intended for display.

For the future binary encoder, resolve defined IDs to module-local type indices and builtin heaps to their specified encodings. Nullability is encoded independently. Recursive groups and dependency ordering must be finalized before indices are assigned. Keep transport format decisions in `self-hosting.md`; no binary serialization work is required for this refactor.

## Type registration and reachability

Replace signature registration that depends on an ever-growing list of IR locations with a reliable definition-use mechanism. A small centralized registration operation or explicit finalization walk is sufficient. Ensure every referenced type is emitted exactly once, including types used only in instruction immediates, nested fields, signatures, imports, globals and future tables/segments. Handle cycles with visited/pending state. Do not implement general recursive-group support solely to complete this refactor; preserve existing supported groups and reject unsupported cycles clearly.

## Incremental implementation plan

Each commit should compile and pass its applicable tests independently. Keep mechanical migration separate from new language features.

1. **Audit and characterize.** DONE. Inventory all `ValType` consumers and caches. Add regression fixtures for current valid references, signatures, nullability and diagnostics. Add collision tests that demonstrate the existing problem, then enable them with the corresponding fix (do not leave a red commit).
2. **Centralize helpers.** DONE. Remove scattered parsing of type strings while retaining existing representation and output. Preserve cache behavior and test snapshots.
3. **Separate identity and naming.** DONE. Introduce canonical defined IDs and registry ownership; migrate adapter classification, struct/array definitions and all type consumers together as needed to keep the commit green. Allocate WAT names separately. Cover distinct declarations with equal source names and mangling collisions where the source language permits them.
4. **Intern signatures structurally.** DONE. Replace `$fn.<sig>` as semantic key, preserve signature deduplication and typed function references. Test ordered params/results, nullable components and nested signatures. Preserve unsupported recursive-signature diagnostics.
5. **Finalize type registration.** Remove fragile enumeration where practical; test every supported IR location and transitive dependency. Keep existing recursive-group behavior.
6. **Introduce abstract heap representation.** Add builtin identities, normalize exception references, separate heap compatibility from full assignability, and test hierarchy/nullability rules. Source exposure may follow in separate commits.
7. **Enable dependent features separately.** General reference intrinsics, i31, external conversions, tables and element segments. Do not bundle these with the representation migration.

Steps 3 and 4 may need to be combined if an intermediate representation cannot be made coherent without temporary complexity. Prefer a small green commit over a contrived transitional abstraction.

## Acceptance criteria

- Existing valid fixtures still assemble, validate and execute; existing invalid fixtures retain meaningful diagnostics.
- Equal canonical values work as `Map` keys without deep comparison or object interning.
- Distinct declarations cannot alias because of source names, mangling or generated function names.
- Equal function signatures deduplicate; differing arity, order, result types or nullability do not accidentally alias.
- No semantic lookup depends on a printed WAT name. WAT names are unique in their applicable namespace.
- Nullable and non-nullable references behave correctly in assignments, joins, narrowing and casts; packed storage and multi-value results are unaffected.
- Every emitted type use resolves to a valid definition or builtin heap; no missing or duplicate definitions.
- Repeated compilation is deterministic for the same input and configuration; project refresh does not reuse stale identities.
- Existing checker caches remain effective. Measure compile time and memory on representative fixtures if performance changes materially; do not impose an invented performance threshold.
- Run the repository's full test, lint and build commands using its supported runtime. Inspect WAT changes and validate emitted binaries. No new feature should be marked complete solely because its fixture was skipped.

## Non-goals and related work

No object-based `ValType` migration, global interning framework, full WASM subtype inference, new source syntax, source-level linking implementation or binary encoder implementation in this task. The proposed registry should make those later tasks easier without anticipating all their requirements.

Update the relevant entries in `simplify-followups.md` to point here; reconcile the function-values, host-references, arrays, i31ref and tables plans as applicable. Keep the browser/self-hosting plan separate. The exact ID grammar and registry API may be adjusted after auditing the implementation, provided the identity, equality and output-boundary invariants remain intact.

## Review basis and limitations

Based on the uploaded `wawa-dev.zip` snapshot and the design discussion. The existing files and excerpts named above were inspected; the proposed API, migration sequence and abstract heap semantics are design recommendations, not implemented changes. A full call-site audit, specification conformance check and test execution remain implementation tasks. No benchmark has established a performance advantage for strings over interned objects.
