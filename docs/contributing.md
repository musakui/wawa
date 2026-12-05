# Contributing

How the repo is laid out and how to work in it. For the language, see [guide.md](guide.md). For the reasons behind the design, see [design.md](design.md).

## Layout

- `types/intrinsics.d.ts` is the source of truth for intrinsics. Classes are value types (or SIMD lane shapes, which namespace `v128` instructions), and static methods are instructions. To add an instruction, add a static method.
  - A shared signature belongs on a lane base class (`IntLanes`, `MinMaxLanes`, `SatLanes`, `FloatLanes`), not on each shape.
  - A parameter typed as a union of `0..n-1` literals is an immediate. `MemArg`, `MemRef` and `MemCopy` are the memory options. Any other kind of immediate needs its own parameter `kind` in `adapter.js` (today `'immediate'` and `'memory'`), and a case where `lowerIntrinsicCall` reads it.
  - A new class also needs an entry in `lib/intrinsics.js` (`wasmTypes`, `laneShapeNames`, `laneBases`, `instructionClasses` or `helperClasses`, plus `literals`/`laneShapes` for `const`). `openProject` throws if they disagree.
  - `lib/intrinsics.test.js` assembles and validates every registered instruction, so a typo in a name or signature fails there.
- `types/globals.d.ts` is the shim so `noLib: true` projects typecheck.
- `lib/ts/adapter.js` is the only module that touches the TS 7 API. `openProject(tsconfig)` returns `program`, `checker`, `instructions`, `sourceFiles`, `getDiagnostics()`, `isIntrinsic(symbol)`, struct and function-type helpers (`structOf`, `signatures`), and `close()`.
- The compiler is a syntax pass and a lowering pass that validates, then a printer:
  - `lib/lower/syntax.js` is a list of independent rules, each a node-level test for syntax wawa does not take (labels, `finally`, rest parameters, enums, ...). `rejectedSyntax(file)` returns the nodes it rejects. A rule is added with `rule(kinds, check)`, which names the kinds of node it looks at, so a node is only given to the rules that can reject it. The rules do not depend on each other, so their order does not matter and a new one can go anywhere.
  - `lib/lower/` walks the AST once and returns IR, one module per file. `core.js` lowers what the language always has: instructions, locals, `if`, functions and module-level constants. Every other part is a feature, in a file of its own (see "Features" below). `lower(project, on)` takes the features that are on. It reports what the syntax pass rejected, and skips those nodes, except function declarations, which it still lowers so that uses of them resolve. Whatever else it does not handle is reported through `ctx.report(node, text)`, which returns an `invalid` node, so one run reports every problem. This is also the allowlist: anything not explicitly handled is rejected. Types are read through the checker (`getTypeAtLocation`, `getPropertiesOfType`, ...) rather than from type syntax, so a type alias works wherever a type literal does.
  - `lib/print.js` turns IR into folded WAT through a small s-expression formatter. It is the only place that spells a reference type as WAT does.
  - `lib/names.js` has `mangle`, `wasmName` (which gives `$mangled`) and the reference-type helpers (`isRef`, `isNullable`, `nonNull`, `ENV`, `wat`).
  - `lib/compile.js`: `check(project)` is lower plus module checks, and gives only our diagnostics. `analyze(project)` adds TypeScript's, in file order. Where one of ours covers the same code as one of TypeScript's, ours is kept. `compile(project)` also prints, and refuses to print when any diagnostic exists.
  - `lib/validate.js` holds `formatDiagnostic` and `getLineAndColumn`. To get only our diagnostics for a project, use `check(project).diagnostics` from `lib/compile.js`.
- Leave a check to TypeScript when the types already say it: an argument that does not fit a parameter, a missing property, a lane or alignment outside the union a parameter is typed as. Keep ours when it guards lowering (a value we must read as a literal) or says what to write instead (`use i32.add(a, b)`).
- Features, in `lib/lower/`: `function-values.js`, `closures.js`, `loops.js`, `comparisons.js`, `conditional.js`, `tuples.js`, `structs.js`, `exceptions.js` and `memory.js`. A `Feature` is `{ name, requires?, expressions?, statements?, declarations?, calls?, hooks? }`:
  - `expressions`, `statements` and `declarations` map a `SyntaxKind` to the function that lowers it (an expression, a statement in a function, a module-level declaration). A kind no feature maps is reported as unsupported.
  - `calls` map a `'Class.method'` such as `'Tag.throw'` to a `CallForm`, which says what the call means as a `value`, as an `effect` (a statement) or as a `global` (a module-level initializer). Use it for a static that has no ordinary instruction, since several features can each add their own.
  - `hooks` replace a part of lowering that only one feature owns, such as how a variable is read (closures) or how a function's results are found (tuples). `defaultHooks` in `context.js` is what lowering does without them, which is to report `unsupported syntax: ...`. A hook slot holds one function, so a second feature that needs the same seam should get a map like `calls`, not a second hook.
  - A feature file imports from `core.js` and `context.js`, never the other way. `core.js` does not know which features exist, and `index.js` is the only place that lists them. State a feature needs lives in `LowerContext` (`boxed`, `memoryRefs`, ...), and helpers that several features share go in `context.js`.
  - Add a feature by writing the file, adding it to `features` in `index.js`, and adding a case to `lib/lower/features.test.js` that checks its program is rejected without it.
- `lib/types.d.ts` has the shared types, including the IR. Unit tests sit next to the code they cover (`lib/*.test.js`).
- `tests/<feature>/` holds one feature's programs and its test (`<feature>.test.js`). `tests/support.js` has the helpers.
  - `*.wa.ts` are valid programs. `programs(import.meta.dirname)` compiles the folder, and a test checks the WAT (`wat(name)`) or instantiates it and checks results (`instantiate(name)`). Every program must have no diagnostics, assemble with `jco` `parse` and pass `WebAssembly.validate`. Add a program when you add a construct. `tests/functions/add.wat` is a snapshot, updated with `node --test --test-update-snapshots`.
  - `*.errors.wa.ts` are negative cases, run by `rejectedPrograms`. A `// error: text` comment marks an expected diagnostic of ours that contains `text` (several: `// error: a | b`), and a statement without one must have none. A marker is matched to a statement, not a line, so it survives formatting:
    - trailing, it belongs to the statement it ends;
    - on its own line, it belongs to the next line of code;
    - as the first line in a block, it belongs to the statement that opens the block (the formatter moves a trailing comment after `{` there). To expect an error on the first statement inside, write the marker trailing on that statement.
  - `// ts: text` is a note, not an assertion, on a line TypeScript reports and ours does not. Only our diagnostics are tested, so TypeScript's wording can change. The line still has to lower without a second diagnostic from us.
  - To add a rule, add a line to an `*.errors.wa.ts`. Those files are invalid on purpose, so the editor shows red there. Use `// oxfmt-ignore` before a construct the formatter would rewrite into something else.
  - `tests/type-error/` covers TypeScript's errors reaching `compile`.
- `tsconfig.wa.json` holds the compiler options for `.wa.ts` projects. `tests/tsconfig.json` extends it and holds every test program, valid and rejected alike, in one project. Each `include` must list `globals.d.ts` and `intrinsics.d.ts`. `tests/type-error/` has its own, since it is meant to have a TypeScript error. `compile` and `analyze` only report TypeScript's diagnostics about the files they compile, so a rejected program next to a valid one does not block it. Give `globals.d.ts` any global type that a rejected construct needs under `noLib` (generators need `IterableIterator`), or TypeScript reports it as a global error.

Commands: `npm test`, `npm run test:watch`, `npm run lint` (oxlint), `npm run fmt` / `npm run fmt:check` (oxfmt), and `npx tsc`. The configs are `.oxlintrc.json` and `.oxfmtrc.json`.

## Conventions

- The code is JS with JSDoc, not TS. Large types go in a `types.d.ts`.
- Scratch files go in `.tmp/`, never `/tmp`.
- Imports across directories use the `#/` alias (`#/ts/adapter.js` is `lib/ts/adapter.js`). Same-directory imports stay relative. Always include the `.js` extension, including in JSDoc `@import`s, because the alias has no extension fallback.
- `npx tsc` runs over `lib/` with `checkJs` (the root `tsconfig.json`) and needs `@types/node`.
- No type casts. Narrow with the `is*` guards that `lib/ts/adapter.js` re-exports from `typescript/unstable/ast`, and add `@returns` only where inference would widen (a `'void'` literal) or the function is recursive.
- Lowering functions take the shared `LowerContext` (`c`) first and keep no module-level mutable state. Per-function state is `c.fn`.
- TS 7 is strict by default, so do not re-specify strict options.
- Tests use `node:test`. Open the TS project in `before`/`after`, not with `using` inside `describe` (the callback returns before the tests run, so the project would already be closed).

## TS 7 API

- `import { API } from 'typescript/unstable/sync'`. `new API({ cwd })` spawns the native binary, so always `close()` it.
- Document identifiers are absolute path strings. A relative path loads no project and fails silently (`getProjects()` is empty).
- Walk nodes with `node.forEachChild(cb)`. Node kinds are in `typescript/unstable/ast` (`SyntaxKind`). Guard names differ from classic TS in places (`isPropertySignatureDeclaration`, and there is no `isParameter`, so compare `kind`), so grep `node_modules/typescript/dist/ast/` when one is missing.
- `symbol.declarations` are `NodeHandle`s. `handle.path` gives the file with no resolve, but may be case-normalized (we compare case-insensitively). `handle.resolve()` gives the node. `symbol.id` is stable, and lowering keys locals by it.
- A `Type` has `getTypes()` only after an `isUnionType` guard, and `value` only after `isNumberLiteralType` (both from `typescript/unstable/sync`).
- Global diagnostics come from `program.getGlobalDiagnostics()`.
- The API is explicitly unstable, and pinned to `typescript@7.0.2`.

## Easy to trip over

- A bare `if (x)` narrows `x` to `never` afterwards, and `Tag.is(a, T)` on a non-catch value narrows `a` to an intersection. Give each fixture case its own function, so a case for one rule does not trip another.
- A TS error can change a name's type and cascade into ours. `const [x] = notATuple` makes `x` `any`, so a fixture that then uses `x` reports a second diagnostic.
- A diagnostic of ours hides any of TypeScript's inside its range, so one reported on a whole construct hides what TypeScript found within it. Report on the smallest node that is wrong.
- When lowering rejects a declaration, still declare the names it introduces (locals, destructured names, closure parameters, a memory with bad limits), so uses of them do not report again.
- The WAT backstop (`parse` plus `WebAssembly.validate`) lives in the tests, not in `compile()`. A failure there is an internal compiler error.
- A function with a result whose body does not end in `return` gets a trailing `unreachable`. TS has checked every path returns, but WASM still wants a valid stack at the end.
- Long expressions wrap onto several lines in the printed WAT, so a test that matches printed text should allow `\s+` between operands.
- A top-level `declare function` or `declare const` imports from module `"env"`, a placeholder.
- A reference type in the IR is a string (`$Point`, `$Point?`). Use `isRef`, `isNullable` and `nonNull` from `names.js` instead of inspecting it.
- A shorthand struct field (`{ x }`) is rejected because TS resolves the shorthand name to the property symbol, not the local.
- A local narrowed to `null` takes its declared type, not the narrowed one.
- A function used as a closure's code must be declared with `(type $fn.S)`: an inline function type is not canonical with the types in the `rec` group.
