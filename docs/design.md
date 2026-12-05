# Design

Design documentation for the compiler

## Overview

`.wa.ts` is a convenient, strongly typed TypeScript syntax for writing WebAssembly modules. It is not meant to be a general-purpose TypeScript compiler.

- TypeScript provides syntax, parsing, symbol resolution, type checking and inference.
- WebAssembly instructions are exposed through ambient TypeScript declarations.
- The compiler translates the supported constructs into folded WAT S-expressions.
- Everything else is a clear compile-time error.

## Principles

1. Correctness over feature coverage.
2. TypeScript's type checker over custom inference.
3. Explicit WASM instructions over implicit language semantics.
4. A strongly typed IR over string manipulation.
5. Good editor support over custom tooling.
6. Clear errors over permissive behavior.

## TypeScript 7

- TS 7 is strict by default, so `strict`-family options are not re-specified.
- The programmatic API is still unstable (under `typescript/unstable/*`). The version is pinned exactly and every use of the API is confined to one module (`lib/ts/adapter.js`), so churn touches one file.
- JS globals are removed with `noLib: true` plus `types/globals.d.ts`, a shim of the empty global interfaces TS insists on (`lib: []` alone reports "Cannot find global type 'Array'").

## Types

TypeScript's checker is the type checker, while the compiler keeps its own WASM type representation internally.

- `i32`, `i64`, `f32`, `f64` and `v128` are ambient classes. A distinct `private` member per class makes each nominal, so `i32` is not assignable to `f32`, and hovers still read `i32`.
- A non-void function must return on every path (`noImplicitReturns`).
- `v128` cannot cross the JS boundary, since JS has no value for it. It is fine internally.

## Intrinsics

The declarations in `types/intrinsics.d.ts` have no runtime implementation. The compiler recognizes an intrinsic by its TypeScript symbol and declaration, never by name. An intrinsic is only valid as the callee of a call. This one rule rejects aliasing, `.call`/`.apply`/`.bind` and passing intrinsics as callbacks.

### The registry

**`types/intrinsics.d.ts` is the single source of truth.** The compiler reads it through the checker when a project opens, so the editor and the compiler cannot disagree. Intrinsic handling is not hard-coded a second time.

- Each `declare class` is a WASM value type or a namespace of instructions. Each static method is an instruction: its parameter and return types give the signature, and the opcode is `<class>.<method>`. `lib/intrinsics.js` lists the classes and the few facts the d.ts cannot say (literal ranges, `const` shapes). `Tag`, `Caught`, `Memory` and `Struct` have no ordinary instructions, so the feature that owns each one gives meaning to its statics (`Tag.throw`, `Memory.create`, `Struct.eq`) through `calls`, keyed by `Class.method`.
- A lane shape (`i32x4`, ...) is a class that is not a value type: it namespaces SIMD instructions on `v128`. `v128.const` is spelled per shape, one literal per lane.
- **Immediates.** A parameter typed as a union of the literals `0..n-1` (`Lane4`, ...) is an immediate such as a lane index. It must be an integer literal at the call site and is printed before the operands.
- **Memory options.** A trailing `MemArg<1 | 2 | 4>` is an access's options literal (`MemRef` and `MemCopy` for `memory.*`). The type argument lists the alignments the instruction allows. An instruction with one needs the module to declare a memory.
- **Shared instructions.** Lane shapes share instructions through base classes, each narrowing the one before for the shapes that have more. An instruction is named after the class it is called on, not the one that declares it. One that names another shape belongs to the shape that produces the result (`i16x8.extend_low_i8x16_s`).
- A test builds a function around every registered instruction and has the assembler and validator check it, so a misspelt opcode or wrong signature fails there. Opening a project fails if the d.ts is missing, declares an unknown class, or uses a non-WASM type in a signature.

## Expressions

All computation uses explicit intrinsics, so `a + b` is rejected with a hint. Nested intrinsic calls fold into one nested S-expression with no locals.

**Constants** are read from the AST, never evaluated or folded through the checker. The argument must be a numeric literal, validated against its type.

## Statements and control flow

- Conditions must be `i32` as JS truthiness would need a rule for every type.
- Assignment is only a statement, because there is no `local.tee` for it to be an expression. `+=` and `++` are rejected with a hint.
- `while` and `for` lower to one fixed shape of `block`, `loop` and `br`, so `break` and `continue` need no special cases: a `$brk` block around a `$loop`, a `br_if $brk` on the negated condition, the body in a `$cont` block, then the update and `br $loop`. Labels come from a per-function counter (`$brk0`), not relative depths, so nesting needs no depth arithmetic.

## Locals and globals

- Every `const` and `let` in a function is a WASM local: a declaration is a `local.set` and a read is a `local.get`. That keeps evaluation order and never duplicates side effects, with no analysis. Block scoping can give two variables one name, so a later one gets a suffix (`$i`, `$i_1`). The one exception is a variable a closure captures and something assigns, which holds a box (see below).
- Module-level `const X = <constant>` is an immutable global and `let` is a mutable one. The initializer must be a `*.const` call.
- There is no local elimination or `const` inlining. Redundant locals are cheap, and a post-pass or `wasm-opt` can remove them.

## Multi-value returns

A tuple return type is a multi-value result. TypeScript already has first-class tuples, so the checker handles inference, arity and element types. Returning `{ q, r }` is rejected because it would imply an object representation.

Tuples are real arrays in TypeScript, so the rule is to reject anything that would need an actual array at runtime. That allows a tuple as a return type, `return [a, b]`, `return f()`, destructuring (holes and unlisted trailing results are dropped) and a bare `f()`. It rejects tuple parameters, locals, globals and fields, `const t = f()`, indexing, nested, rest, optional and empty tuples, array types and assignment destructuring.

The return annotation is required, because `return [x, y]` infers an array. Folded S-expressions cannot express a value flowing to something other than its parent, and taking apart a multi-value result is the one case that needs bare stack-popping instructions (a call followed by `local.set`s in reverse, since the last result is on top, or by `drops`).

## Memory

A memory is a module-level `const`, like a tag, with the limits as the type argument. That keeps the declaration a value the checker resolves by symbol. Loads and stores are static methods on the value types (`i32.load8_u(addr)`), so they read as the instruction does, and `align` and `offset` must be literals because they are encoded in the instruction.

**Which memory.** An instruction uses memory 0 unless its options name another. WASM numbers imported memories before the ones a module defines, so the default is the first import if there is one, and otherwise the first defined memory, whatever the source order. The named memory must be a `const` in the same file. A module that uses memory without declaring one is an error. An imported memory's limits are what the host's must satisfy, and it cannot be exported or have an initializer.

## Structs

Grouped data uses Wasm GC, so the host manages memory and nothing is shipped (no allocator or collector). A struct is a class that extends the intrinsic `Struct`, with the fields as the type argument. A class is the one TS construct that is both a type and a value you can `new`, so the checker supplies naming, field types and hover for free. Members, constructors, methods and inheritance are rejected, since there is no object model behind them.

- A `readonly` field is immutable, and any other field can be assigned. This is TypeScript's own modifier, so the editor reports a write to a `readonly` field before the compiler runs. The default is the opposite of what Wasm GC engines optimise best, so prefer `readonly` for a field that never changes.
- `new P({ x: ..., y: ... })` lists every field in declaration order, each as `name: value`. Order matters because `struct.new` takes its operands in order and evaluation order must be the source order. Shorthand is rejected because TS resolves the shorthand name to the property symbol, so it cannot be told from a local.
- A struct as a type is a non-null ref, and `P | null` is a nullable one. `null` takes its type from the contextual type. A null check is only accepted as a condition (`x === null`, `x !== null`), lowered to `ref.is_null`, so TypeScript's narrowing and our lowering agree about when a ref is non-null (a narrowed use gets `ref.as_non_null`).
- `Struct.eq(a, b)` tests identity (`ref.eq`). `a === b` is not used for it, because `===` on structs would read as field equality to anyone coming from TS, and `=== null` is already a special case.
- Struct types are final and have no subtyping, which keeps reference types from growing a hierarchy before anything needs one.
- All types go in one `rec` group whenever there is a function type or a struct field that is a ref. Working out which are mutually recursive buys nothing, since a one-member group costs the same.
- Refs are opaque to JS, so a struct or function value cannot be an exported parameter, result or global, or part of an imported signature.

A reference type in the IR is a string: the name of what it points to, `$Point`, with `?` after it when nullable. Value types never start with `$`, so that is all it takes to tell them apart, and only the printer spells them as WAT does (`(ref null $Point)`). Strings keep `===`, `Set` and `Map` keys working with no interning table.

## Function values and closures

Functions are values, and an arrow function or function expression can capture variables of the function around it. Both rest on one representation, so a plain function and a closure are interchangeable wherever a function type is expected.

**One representation.** Every function value is `$clo.<sig>`, a struct of `$f` (a `$fn.<sig>` function ref) and `$env` (`(ref null struct)`), and every `$fn.<sig>` takes the environment as its first parameter. The cost is an allocation per function value, and a thunk for a plain function that ignores the environment. The alternative, a bare `funcref` for plain functions and a pair for closures, would need two spellings of every function type and a conversion wherever the two meet, which is where mistakes would come from. Types are named by their spelling (`i32.i32.to.i32`), so the output is diffable and equal signatures are one type.

**Plain functions as values.** A declared or imported function used as a value gets a thunk `$name$clo` (made once), and the value is `struct.new $clo (ref.func $name$clo) null`. Code used as a closure's `$f` is declared with `(type $fn.S)`, because an inline function type is not canonical with the one in the `rec` group, and `ref.func` needs it listed in `(elem declare func ...)`.

**Calls.** A call through a value is `call_ref $fn.S` with the environment first. When the callee is not already a local it is stored in a temp so it is evaluated once.

**Closures are lambda lifted.** The body becomes a top-level function `$<outer>.<n>` whose first parameter is the environment, and the value is its code plus an environment struct `$env.<fn>.<n>` of what it captured. Inside, the environment is cast once to its own type in the prologue, and a captured read is a `struct.get` on it. A closure inside a closure captures through the one between, so each environment holds what its own body and its inner closures need. A closure that captures nothing gets a null environment.

**Capture rule: copy, unless it changes.** A captured variable is copied by value into the environment, which is right as long as nobody reassigns it. A variable that is both captured and assigned anywhere lives in a one-field mutable `$box.<T>` instead, and the function and its closures all go through the box. A pre-pass over any function that contains a lambda (`analyzeCaptures`) decides this per variable, and a function with no lambda is untouched. The analysis is deliberately simple: any capture plus any assignment boxes, whichever side assigns, so there is no ordering or flow analysis to get wrong.

**Rejected, because the semantics would be invented:**

- A closure that refers to the variable it is being initialised with (recursion), since the binding does not exist until the closure does. A recursive function should be a declared function.
- Capturing a `for`-header variable, since JS gives each iteration a fresh binding and a single local would not.
- A captured and reassigned variable that came from destructuring.
- `this` and `arguments`, named function expressions, nested function declarations, closures at module level, and any signature that is not WASM types.

Every closure and boxed variable is a heap allocation. That is acceptable here, but worth knowing in a hot loop.

## Imports and exports

- An exported function with a body is a WASM export, and one without `export` is internal.
- A function declared with `declare` and no body is a WASM import. `declare namespace Host { function sin(x: f64): f64 }` imports `"Host" "sin"` (namespace = module, function = field). A top-level `declare function` imports from `"env"`, a placeholder until the mapping is decided.
- A declared or imported function can be used as a value like any other.
- Functions are identified by `ts.Symbol`, never by name.

## Exceptions

WebAssembly exceptions are tag-based: a tag has a fixed, param-only signature, `throw` unwinds, and a `try_table` clause branches to a label with the payload on the stack. Wasm has no instruction to test whether a caught value has a given tag, so a TS type guard cannot lower to a runtime test. The compiler instead reads the guard chain at compile time and turns it into `catch` clauses: TypeScript supplies narrowing and editor support, and the compiler supplies the semantics. The accepted syntax is a deliberate subset, and not JS `catch`. Unmatched exceptions never reach a handler by accident, there is no `finally`, and the caught value is not a first-class value.

- A tag is a module-level `const T = Tag.create<[code: i32]>()`, and the first argument of `Tag.throw` and `Tag.is` must resolve to one by symbol. `Tag.throw` is its own statement (the `throw` statement stays rejected), and `Tag.is` is only a condition in a catch chain.
- `catch (e)` must be a single `if` / `else if` / `else` chain of `Tag.is(e, T)` guards, with no duplicate tag and an explicit final `else` (the catch-all). `Tag.is` narrows `e` to `Caught<P>`, so `e.args[<literal>]` is typed. `e` may only appear in those two forms inside the branch it narrowed.
- Guards become `catch` clauses in source order (first match wins, as in Wasm). `return`, `break` and `continue` in a body or handler lower normally, and each handler gets fresh locals for its payload.

A `try` lowers to nested blocks, because clauses branch to a label: handler 1 is the innermost block, so its code follows that block's end, inside the block of handler 2, and so on, with the catch-all outermost. The payload arrives with the last element on top of the stack, so it is stored with `local.set` in reverse.

## Intermediate representation

A small typed IR sits between the TypeScript AST and WAT, with one `Module` per `.wa.ts` file. It is a tree of tagged objects (discriminated unions on `kind`, in `lib/types.d.ts`), not nested arrays, so the printer gets exhaustive checks and `switch (node.kind)` narrows without casts. Every expression carries a list of WASM types (`[]` is void, one element is a value, more is multi-value).

- **One generic `op` node, not one kind per instruction.** `types/intrinsics.d.ts` already lists the instructions.
- **Control flow is desugared during lowering**, so the printer only sees WASM's own constructs. `try` stays one node, and the printer owns the block nesting `try_table` needs.
- **A value nobody uses is dropped by the printer.**
- Declarations and expressions carry an optional TS `node` so IR checks can report where a problem is. Lowering sets it on every expression it lowers from the AST, and the innermost node wins (`at` in `context.js`). An expression a feature makes up, such as the negated condition of a loop, has none, so a check must be ready for that. Statements carry none.

The IR is close to folded WAT's AST, so the printer is mostly a pretty-printer: each node prints to a nested array and a small formatter lays it out. There is no optimization or stack scheduling.

## Compiler architecture

TypeScript (via the adapter) type checks and resolves symbols. `lib/lower/` walks the AST once and returns IR. `lib/compile.js` refuses to print if any diagnostic was reported, and `lib/print.js` prints WAT.

Lowering and validation are one pass, not two. A validator and a lowerer are both a switch on node kind where the default means "unsupported", and two copies of that knowledge drift apart: the validator accepts something the builder cannot lower, or the reverse. With one pass the central rule holds by construction, because the compiler can only emit what it explicitly handled.

The one thing in front of it is a syntax pass (`lib/lower/syntax.js`, which imports nothing else from `lower/`): independent rules that name syntax wawa will never take, with no meaning attached. They are kept out of the lowering code so that it only has to know what it does take. Because the rules are independent, the order they are written in does not matter.

Lowering is a core plus features. The core is what every program has: instructions, locals, control flow, functions and constants. Function values, closures, tuples, structs, exceptions and memory are each a feature in its own file, and a feature that is left out is rejected with `unsupported syntax: ...`, as if the language never had it. A feature adds lowering for some kinds of node and some statics, and replaces a few named parts of the core (reading a variable, finding a function's results) through hooks. The core never mentions a feature, so a feature can be added, changed or removed without editing the others, and a feature can say what it is built on (closures need function values). This is the same rule as the syntax pass: one place knows each thing.

Types are read through the checker, not from type syntax. TypeScript already knows what a type alias, an intersection or a `const` literal means, and re-reading the syntax would only handle some of them.

- Lowering functions take a shared context and report with `ctx.report(node, text)`, which records the diagnostic and returns an `invalid` node. Lowering continues, so one run reports every problem, and `invalid` nodes never reach the printer.
- The consumer chooses the policy. `analyze` collects everything, TypeScript's diagnostics included, and `validate` is a check-only wrapper that gives only ours.
- TypeScript's diagnostics and ours are merged by range. Where both cover the same code, ours is kept, since it says what to write instead. A check is left to TypeScript when the types already say it, and kept when it guards lowering.
- A callback was chosen over generators that `yield` diagnostics: every helper would become a `function*`, and forgetting a `*` hands back a generator where an IR node was expected.
- Lowering has no module-level mutable state.

The public entry point is `compile(project)`, from a project to WAT per file plus diagnostics. The plugin and any CLI are thin wrappers over it.

## Errors

Unsupported syntax produces a diagnostic with the file, line and column, the relevant source and a clear explanation. TypeScript's diagnostics and ours are one stream in one format. Every rejection names the construct and says what to write instead.

Assembling the WAT and running `WebAssembly.validate` on it is a safety net: a failure is an internal compiler error, never a user error. The compiler does not silently emit incorrect WAT or fall back to JavaScript semantics.

## Testing

Tests are grouped by feature in `tests/<feature>/`. Positive tests run every program through the compiler, the assembler and the validator, then instantiate it and check results. Negative tests mark each expected diagnostic inline in an `*.errors.wa.ts`, matched to a statement rather than a line so that formatting does not break them. Only our diagnostics are asserted, since TypeScript's wording is not ours to pin. A project with any diagnostic prints no WAT.
