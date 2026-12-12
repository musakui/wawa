# Self-hosting the WebAssembly binary encoder

> Implementation handoff; not yet implemented.

## Goal

Make the entire WaWa compilation toolchain runnable in a browser, without requiring a native compiler or external assembler at runtime. Keep TypeScript 7 as the frontend, JavaScript for WaWa lowering, and implement the WebAssembly binary encoder in `.wa.ts` itself.

Today the compiler prints folded WAT and uses `parse` from `@bytecodealliance/jco` (a Rust `wast`/`wasm-encoder` implementation compiled to a WASM component, reported as 2.5 MB in the original notes). This is already WebAssembly, but is an external component with host dependencies. The new encoder should consume normalized IR directly, avoiding a text round trip. A future WAT parser should reuse the same encoder.

The goal is self-hosting the binary backend, not replacing TypeScript or rewriting the entire compiler in WaWa.

## Architecture

```text
.wa.ts -> TypeScript checker -> WaWa lowering -> checked Module IR
                                                    |
                          +-------------------------+------------------+
                          |                                            |
                    WAT printer                                normalization
                          |                                            |
                         WAT                                    binary-ready IR
                                                                       |
.wat -> lexer/parser -> symbol/type resolution ------------------------+
                                                                       |
                                                          WaWa binary encoder
                                                                       |
                                                                    .wasm
```

WAT remains an optional human-readable output, a debugging aid and the input to the reference assembler. It is not a mandatory intermediate representation. The future WAT frontend must not depend on TypeScript.

### Scope

- **First milestone:** encode modules produced by the existing WaWa compiler, including all delivered features.
- **Later:** parse hand-written WAT, including folded and unfolded instructions, into the same binary-ready representation.
- **Out of scope:** a replacement TypeScript frontend, general-purpose optimizer, binary-to-text disassembler, independent full WASM validator, and a WASI dependency for the encoder itself.
- Browser integration of the TypeScript WASI port is a separate workstream, not a prerequisite for developing the encoder.

## Current integration points

`lib/compile.js` already exposes `check(project)` and `analyze(project)`, returning `{ modules, diagnostics }` before printing. `compile(project)` currently maps those modules through `printModule(m, features)` and returns WAT files. Reuse `analyze()` for the direct backend; do not bypass diagnostics. Preserve the existing WAT API during migration.

`lib/print/index.js` contains more than text formatting: it combines feature-provided type definitions into recursive groups, dispatches feature-specific expressions and statements, and inserts drops for unused results. Audit all such semantic transformations in `lib/print/clauses.js` and `lib/features/*/print.js`. Move shared binary-relevant decisions into normalization or shared helpers; do not independently reimplement them in two backends without parity tests.

`lib/plugin/wat.js` currently handles both `.wa.ts` and `.wat` and imports jco. Keep its loading and instantiation behavior intact while changing the backend selection. Separate browser-safe compilation from Node/Vite filesystem and path handling.

## IR boundary

Distinguish the existing compiler IR from the binary-ready IR. The former contains nested expressions, symbolic names, feature-specific nodes and diagnostic information. The latter contains ordered module declarations, resolved index spaces, binary value/heap types, structured instruction sequences and typed immediates. It need not be a second large object model: normalization can write directly into the transport representation.

Example (illustrative, not an existing API):

```text
compiler expression: i32.add(local.get $a, local.get $b)
normalized stream:   local.get 0; local.get 1; i32.add; end
instruction bytes:   20 00 20 01 6a 0b
```

The encoder must not understand TypeScript ASTs, WaWa source names or folded expressions. Normalize evaluation order, multi-value results, drops, block signatures, branch depths and terminators explicitly. Resolve indices separately for types, functions, globals, tables, memories, tags, elements, data and locals as applicable; imports precede definitions within each relevant index space. Parameters precede locals. Recursive groups require stable type identities and correct group/member counts. Preserve names separately for optional debug metadata.

The existing string-based type representation can be adapted initially. Structured reference types and collision-free internal identities are desirable follow-ups, not mandatory wholesale refactors before the first encoder milestone. Do not silently change current module-per-file or linking semantics.

## Transport and API

Use linear memory for bulk transfer, as already demonstrated by `tests/boundary.wa.ts` and `boundary.test.js`. GC arrays are opaque to JavaScript; they may be useful internally but are not the host ABI. Avoid JSON, WAT text, and per-instruction host calls in the production path.

Start with a small section-oriented transport rather than designing a comprehensive general-purpose binary IR format. A section can have its own documented record layout; instruction records can use fixed-width opcode identifiers and opcode-specific typed immediate fields. Use little-endian fields, explicit lengths and bounds. Keep the format independent of the host so a future WaWa WAT parser can produce it or invoke the same internal encoder routines directly.

Illustrative API (names and layout are proposals):

```text
reset()
alloc(size) -> ptr
begin_module()
encode_section(kind, ptr, len) -> status
finish_module() -> status
output_ptr() -> ptr
output_len() -> len
error_code() -> code
error_offset() -> offset
```

Alternatively, a single `assemble(ptr, len)` entry point can be added when a whole-module transport is justified. Do not implement both interfaces merely for completeness. Section calls are logical operations; actual emission must follow spec-defined ordering, not numeric section IDs (e.g. data count before code, tags in their specified position).

Use an arena or reusable scratch buffers for compilation-lifetime allocations. Define output validity until reset or the next assembly; callers retaining bytes must copy them. Reacquire `memory.buffer` after every operation that may grow memory. Reject malformed record lengths, out-of-bounds pointers, integer overflow, unsupported opcodes and excessive allocation requests with explicit errors. Do not retain stale views. Define whether calls are synchronous and non-reentrant (recommended initially).

## Binary encoding

Implement reusable primitives for byte writes, unsigned/signed LEB128 (including 64-bit and signed 33-bit forms where required), little-endian float bits, byte vectors, UTF-8 names and length-prefixed sections/function bodies. Use scratch space or a sizing pass to emit canonical lengths without expensive repeated shifting. Encode type groups, imports, functions, globals, exports, code, memory, data, elements, tags and other sections as required by the delivered corpus.

### Floats and strings

Direct IR avoids decimal float parsing entirely. Serialize f32/f64 as IEEE-754 bits using host conversion, preserving negative zero and rounding f32 correctly. Define NaN handling; explicit WAT NaN payloads in the future parser must not be lost through JS Number conversion. The original proposal to print hex floats is no longer necessary for the direct path; retain it as an optional aid for a restricted WAT parser. Full WAT support eventually requires correctly rounded decimal and hexadecimal literals, infinities and NaN payloads.

Pass import/export names as UTF-8 bytes, not JSON-escaped strings. Preserve the original note about JSON.stringify versus WAT Unicode escapes as a printer/parser compatibility test.

### Opcode metadata

The original notes report 398 registered instructions and propose generating opcode tables from jco-backed registry tests. Preserve this approach, but include immediate schemas, prefix/subopcode encoding and feature requirements, not just opcode bytes. Use the specification for structured/GC instructions absent from the registry. Generate reproducible checked-in metadata from `types/intrinsics/*.d.ts`, `lib/intrinsics.js` and explicit spec-derived entries; do not require jco to generate tables at browser runtime. Test each generated entry independently.

### Validation and diagnostics

The encoder is not a full validator. Reject malformed transport and unencodable constructs; use `WebAssembly.validate`/`compile` for engine validation, with the appropriate supported proposals and compile options. Preserve compiler source diagnostics before encoding. Encoder errors should identify a section/record offset and reason. Future WAT parser errors should carry source offsets and line/column information. Engine rejection of a well-formed binary is distinct from encoding failure.

## Future WAT frontend

Reuse the original reader design when this milestone begins: tokens are spans `(start, length, kind)` into input bytes; a GC `Node` with `child` and `next` can represent an S-expression tree if useful. Symbol tables may start as linear lists of name spans and indices, with hashing only if measured necessary. A parser must also handle unfolded instruction syntax, inline imports/exports, implicit type uses, labels, nested comments, string escapes and numeric literals. Resolve forward references and normalize to the same encoder input. Start with compiler-generated WAT if useful, then expand against spec tests. Do not claim full WAT support until the supported grammar is documented and tested.

## Existing language capabilities

The original notes establish that growable `Arr<u8>`, GC structs, nullable refs, persistent buffers, i64, passive data, non-null global buffers and error codes are available. `switch`/`br_table` would improve dispatch but is not a blocker; if-chains are sufficient initially. No closures are needed. `Arr.filled` takes value before length. There is no bulk linear-memory-to-GC-array copy; use linear memory directly or a single explicit copy loop. Reuse the existing boundary tests.

## Corpus and differential testing

The original inventory (historical, not a current coverage count) found 23 fixtures, 46 KB WAT and 125 distinct instructions. Refresh it before implementation. Include scalar arithmetic, control flow, GC and recursive types, packed storage, memory and memargs, SIMD/lane immediates, globals, imports, active/passive data and data count, function references and declarative elements, exceptions/tags/try_table, and all other delivered registry features.

Keep jco as the development oracle (`tests/support.js`, `lib/intrinsics.test.js`, `lib/plugin/wat.js` currently use it). For each fixture, compare direct encoding with `jco.parse(printModule(...))`. Strip optional name/custom sections for initial byte comparisons. Byte equality is a useful target when canonicalization and declaration ordering agree, not a universal correctness requirement. Where bytes differ, explain the difference and compare validation, exports and runtime results, including traps and stateful behavior. Include negative transport tests and explicit coverage reporting; no silently skipped delivered features.

Keep WAT snapshots and existing diagnostics tests. Add deterministic encoding checks and bootstrap checks. Benchmark large modules for compilation time, peak memory and boundary calls; do not assume direct IR is faster without measurement.

## Milestones and acceptance criteria

Each milestone should be a small independently testable commit or series of commits. Do not switch the default backend until coverage is complete.

| Stage | Work                                                         | Exit criteria                                                                                                                            |
| ----- | ------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------- |
| 0     | Refresh corpus; expose checked IR; add differential harness  | Existing WAT output unchanged; every delivered fixture inventoried; harness reports unsupported cases explicitly                         |
| 1     | Byte writer, memory ABI, header, LEB128, section sizing      | Boundary and malformed-input tests pass; exact primitive encoding vectors pass                                                           |
| 2     | Normalize and encode basic functions, types, control flow    | `tests/add.wat` equivalent and basic fixtures validate and execute; oracle parity                                                        |
| 3     | GC, recursive types, packed storage, reference operations    | Relevant struct/array fixtures pass; index and recursion tests pass                                                                      |
| 4     | Remaining delivered features, generated opcode metadata, etc | All delivered fixtures and registry tests pass through direct backend; no silent fallback                                                |
| 5     | Optional name section and deterministic output               | Names match intended metadata; repeated builds identical under fixed inputs                                                              |
| 6     | Bootstrap encoder using itself                               | Stage 0 built by jco; stage 1 built using stage 0; stage 2 using stage 1; stages 1 and 2 byte-identical, stage 0 semantically equivalent |
| 7     | Switch `.wa.ts` plugin path; browser integration             | Existing loader tests pass; browser compiles and executes a sample without jco or native tools                                           |
| 8     | WAT parser frontend                                          | Shared encoder used; folded/unfolded equivalents pass; documented grammar and differential tests; expand toward full WAT                 |

Stage 0 and later stages must retain a working reference path. Stage 7 may keep jco optional for raw `.wat` until stage 8. Do not eagerly import it in the browser direct backend.

## Browser-native toolchain

Target components: TypeScript checker compiled from Go to WASM; WaWa lowering/normalization in JavaScript; WaWa encoder compiled to WASM; optional WAT parser compiled to WASM; browser WebAssembly engine for execution.

Candidate frontend distribution: [`@typescript/typescript-wasip1-wasm`](https://www.npmjs.com/package/@typescript/typescript-wasip1-wasm). WASI Preview 1 is not a native browser API. Verify the package's actual checker API, host imports, filesystem/process assumptions and compatibility with `lib/ts/adapter.js`. A CLI port alone does not guarantee access to the semantic APIs WaWa requires. Prototype this separately using a browser-compatible WASI host and virtual project filesystem if needed. Do not introduce WASI into the encoder simply because the frontend requires it.

Browser acceptance: load the toolchain assets, supply a small multi-file project and declarations, obtain diagnostics, lower, encode, validate and instantiate a module entirely in-browser. Test without Node filesystem APIs or runtime jco. Document required browser WASM proposal support and asset loading. A worker is optional for responsiveness, not a prerequisite.

## Open decisions

- Exact section transport record layouts, versioning and whether a whole-module entry point is useful later.
- How much shared normalization should replace existing feature printer logic; inspect before choosing abstractions.
- Whether to use GC scratch buffers or linear memory throughout, based on measured simplicity and cost.
- When to implement `switch` and optional name metadata.
- TypeScript WASI package integration feasibility and browser host requirements.
- Scope and timing of full hand-written WAT support.

## References in the repository

- `lib/compile.js`: checked module IR and current WAT compilation API
- `lib/print/index.js`, `lib/print/clauses.js`, `lib/features/*/print.js`: current backend semantics
- `lib/plugin/wat.js`: Vite integration and jco call site
- `tests/support.js`, `lib/intrinsics.test.js`: differential oracle and registry tests
- `types/intrinsics/*.d.ts`, `lib/intrinsics.js`: instruction registry
- `tests/boundary.wa.ts`, `boundary.test.js`: host-memory boundary proof referenced by original notes

## Handoff guidance

Begin by inspecting the current branch and refreshing the corpus. Preserve existing language semantics and feature organization. Prefer small concrete functions and shared normalization over a new compiler framework. Do not implement the WAT reader first, do not remove jco from development tests, and do not expand scope into self-hosting TypeScript. The exact ABI and milestone breakdown above are proposed design decisions, not verified implementation details. No tests were run in preparing this document; the npm package integration has not been independently verified.
