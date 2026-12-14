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
- `v128` is not checked at the boundary. JS has no value for it, but WASM does, and the compiler cannot tell whether an export is called from JS or from another module, or whether a `declare` import is provided by JS or by another module. So `v128` is allowed in any signature and in an exported global. If JS is the other side, the call or the read throws a `TypeError` when it happens, which is the engine's check and is never unsafe.

## Intrinsics

The declarations in `types/intrinsics/*.d.ts` have no runtime implementation. The compiler recognizes an intrinsic by its TypeScript symbol and declaration, never by name. An intrinsic is only valid as the callee of a call. This one rule rejects aliasing, `.call`/`.apply`/`.bind` and passing intrinsics as callbacks.

### The registry

**`types/intrinsics/*.d.ts` is the single source of truth.** The compiler reads it through the checker when a project opens, so the editor and the compiler cannot disagree. Intrinsic handling is not hard-coded a second time.

- **Instruction groups.** What is declared inside `declare namespace Instructions { ... }` is the instruction registry. Each group in it is a WASM value type (a `class`, whose `const` is its literal) or a `namespace` of instructions. Each function is an instruction: its parameter and return types give the signature, and the opcode is `<group>.<function>`. There is no list of the groups. `lib/intrinsics.js` has only the few facts the d.ts cannot say (literal ranges, lane shapes). Each group has one `import i32 = Instructions.i32` line after the `Instructions` block of the file that declares it (the first one, for a group spread over several files), which makes it a global, so a program writes `i32.add`.
- **Everything outside `Instructions` is not read as instructions.** `Tag` and `Memory` (classes) and `Struct`, `Data`, `ref`, `Arr` and `array` (namespaces) have no ordinary instructions, so the feature that owns each one gives meaning to its statics (`Tag.throw`, `Memory.create`, `Struct.create`, `ref.cast`, `Arr.create`, `array.get`) through `calls`, keyed by `Owner.name`. A struct, an array or a type argument (`ref.cast<Dog>(a)`, `array.get(bytes, i)`) is not a value type or an immediate, which is all a registered instruction may take, so these are kept apart by where they are declared and not by a list.
- A lane shape (`i32x4`, ...) is not a value type: it namespaces SIMD instructions on `v128`. It is a `declare namespace` like any other, so TypeScript itself rejects it as a type. A `v128` literal is spelled per shape, one literal per lane, as `i32x4.of(1, 2, 3, 4)`. It is `of` and not `const` because `const` is a reserved word, which a namespace function cannot be. `literalName` in `lib/intrinsics.js` is where the two names are decided.
- **Literal kinds.** What a literal may be is written in the parameters of `const` and `of`. `Integer` (`type Integer = number`) is a whole number, and `bigint` in a union allows a bigint, so `i64.const(value: Integer | bigint)` and `f32.const(value: number)` differ. The checker erases an alias, so the adapter reads the name from the parameter's annotation, as it does for `u8` and `s16`, once when the registry is read (`project.literals`). What a type cannot say stays in `lib/intrinsics.js`: how many literals, their lane type, and the bounds of each.
- **Immediates.** A parameter typed as a union of the literals `0..n-1` (`Lane4`, ...) is an immediate such as a lane index. It must be an integer literal at the call site and is printed before the operands.
- **Memory options.** A trailing `MemArg<1 | 2 | 4>` is an access's options literal (`MemRef` and `MemCopy` for `memory.*`). The type argument lists the alignments the instruction allows. An instruction with one needs the module to declare a memory.
- **Shared instructions.** A namespace cannot extend another, so each lane shape declares every instruction it has, including the ones other shapes have too. One that names another shape belongs to the shape that produces the result (`i16x8.extend_low_i8x16_s`).
- A test builds a function around every registered instruction and has the assembler and validator check it, so a misspelt opcode or wrong signature fails there. Opening a project fails if the d.ts is missing or uses a non-WASM type in a signature. A misspelt group name is not caught on its own, because the name is whatever is declared. It shows as a missing alias in the test, or as a group that nothing calls.

## Expressions

All computation uses explicit intrinsics, so `a + b` is rejected with a hint. Nested intrinsic calls fold into one nested S-expression with no locals.

**Constants** are read from the AST, never evaluated or folded through the checker. The argument must be a numeric literal, validated against its type.

## Statements and control flow

- Conditions must be `i32` as JS truthiness would need a rule for every type.
- **Operators are the `operators` feature.** A comparison of two numbers of one type (`<`, `<=`, `>`, `>=`, `===`, `!==`, `==`, `!=`) and `!` are read as conditions, through the `condition` hook, and nowhere else: TypeScript types them as `boolean`, which is not a WASM type, so `const c = a < b` is rejected. A comparison lowers to `<type>.<op>`, signed for integers. `!x` is `eqz` of `x` (`i64.eqz` for an `i64`), and `!(a < b)` is `eqz` of the comparison and not `a >= b`, since that differs for a NaN. The operand of `!` is itself a condition, so `narrowing` can answer for it later. `cond ? a : b` is an expression whose arms are values of one WASM type, or two references that the `join` hook joins.
- Assignment is only a statement, because there is no `local.tee` for it to be an expression. `+=` and `++` are rejected with a hint.
- `while` and `for` lower to one fixed shape of `block`, `loop` and `br`, so `break` and `continue` need no special cases: a `$brk` block around a `$loop`, a `br_if $brk` on the negated condition, the body in a `$cont` block, then the update and `br $loop`. Labels come from a per-function counter (`$brk0`), not relative depths, so nesting needs no depth arithmetic.
- **Labels.** `fn.loops` is the stack of what a jump can leave, and each entry keeps the source labels it has, so `break outer` and `continue outer` are a `br` to that entry's `$brk` or `$cont`, which an inner loop can already reach. A label on a loop names the loop. A label on any other statement makes a block with only a `$brk`, so `break name` can leave it, and an unlabeled `break` or `continue` still means the innermost loop. The misuses (an unknown or repeated label, `continue` to a block, a jump with no loop around it) are all TypeScript's to report, so lowering emits nothing for them. Leaving a `finally` this way is the same as for `return`: the jump is hoisted to an exit that runs the cleanup first.

## Locals and globals

- Every `const` and `let` in a function is a WASM local: a declaration is a `local.set` and a read is a `local.get`. That keeps evaluation order and never duplicates side effects, with no analysis. Block scoping can give two variables one name, so a later one gets a suffix (`$i`, `$i_1`). There are no closures to make an exception (see "Function values").
- Module-level `const X = <constant>` is an immutable global and `let` is a mutable one. The initializer must be a constant: a `*.const` call, a `Struct.create` whose fields are all constants (a struct is a constant expression when everything in it is one), or an `Arr.create`, `Arr.filled` or `Arr.of` of constants.
- There is no local elimination or `const` inlining. Redundant locals are cheap, and a post-pass or `wasm-opt` can remove them.

## Multi-value returns

A tuple return type is a multi-value result. TypeScript already has first-class tuples, so the checker handles inference, arity and element types. Returning `{ q, r }` is rejected because it would imply an object representation.

Tuples are real arrays in TypeScript, so the rule is to reject anything that would need an actual array at runtime. That allows a tuple as a return type, `return [a, b]`, `return f()`, destructuring (holes and unlisted trailing results are dropped) and a bare `f()`. It rejects tuple parameters, locals, globals and fields, `const t = f()`, indexing, nested, rest, optional and empty tuples, array types and assignment destructuring.

The return annotation is required, because `return [x, y]` infers an array. Folded S-expressions cannot express a value flowing to something other than its parent, and taking apart a multi-value result is the one case that needs bare stack-popping instructions (a call followed by `local.set`s in reverse, since the last result is on top, or by `drops`).

## Memory

A memory is a module-level `const`, like a tag, with the limits as the type argument. That keeps the declaration a value the checker resolves by symbol. `Memory.create<L>()` defines one and `Memory.import<L>(module?, field?)` imports one, which is an import and not a `declare const`: it is a statement of the file that is always emitted, so nothing is ambient and nothing is dropped for being unused. The module is `"env"` and the field is the name of the `const` unless they are given. `Global.import<T>(module?, field?)` imports a global the same way, and a table will ([todo/tables.md](todo/tables.md)). Loads and stores are static methods on the value types (`i32.load8_u(addr)`), so they read as the instruction does, and `align` and `offset` must be literals because they are encoded in the instruction.

**Order.** A memory may be declared below its first use, so the memories an instruction names are checked once the whole file is lowered.

**Which memory.** An instruction uses memory 0 unless its options name another. WASM numbers imported memories before the ones a module defines, so the default is the first import if there is one, and otherwise the first defined memory, whatever the source order. The named memory must be a `const` in the same file. A module that uses memory without declaring one is an error. An imported memory's limits are what the host's must satisfy, and it cannot be exported or have an initializer.

**Data.** `Data.active(offset, bytes, options?)` is an active data segment, written as a statement at module level, since that is where it lives in the module. `const name = Data.active(...)` and `const name = Data.passive(bytes)` give a segment a name, which is how an instruction refers to one: `name` is `$name` in WAT, and a segment is a name for bytes and not a value, so a use of it where a value is wanted is reported. An instruction that takes a segment (`memory.init`, `data.drop`, `Arr.fromData`, `array.init_data`) reads the argument from the AST, as an options literal reads `{ memory: mem }`: it is the `segment` kind of argument, which `data` reads, and the declaration is found by its symbol, so a segment can be declared after its use. `memory.init` and `data.drop` are ordinary registry instructions, whose `PassiveData` parameter is that kind, and the arrays feature asks for the same kind with `parseArg`. `data` sits before `globals` in the feature list for two reasons: it owns a `const` that `Data.active` or `Data.passive` initializes, so `globals`, which takes the other module-level variables, must not see it first, and its `reference` hook runs first, since `globals` would take the name for a global. The length of a segment is known when it is lowered, so `name.length` is a constant and a constant range past the end is reported. It is its own feature, built on memory, which gives it the memory options and the memory checks. The offset and the bytes are read from the AST like constants are, never evaluated, and are the one place a string or an array literal is accepted. A string is encoded as UTF-8, which is also what the canonical ABI uses. Whether a segment fits the pages the memory starts with and whether segments overlap are checked after the memories are settled, because the default memory is not known before that. Every byte is printed as a hex escape, so no byte needs quoting.

## Structs

Grouped data uses Wasm GC, so the host manages memory and nothing is shipped (no allocator or collector). A struct is an `interface` that extends the intrinsic `Struct`, with the fields as its members. An interface is a pure type, so nothing about it can be mistaken for an object with a runtime, and the checker supplies naming, field types, hover and `extends` for free. Methods, index signatures, optional fields, generics, `declare` and `export` are rejected, and so is any interface that does not extend a struct. A struct is made with `Struct.create<P>(...)`, since an interface has nothing to `new`.

- A `readonly` field is immutable, and any other field can be assigned. This is TypeScript's own modifier, so the editor reports a write to a `readonly` field before the compiler runs. The default is the opposite of what Wasm GC engines optimise best, so prefer `readonly` for a field that never changes.
- `Struct.create<P>({ x: ..., y: ... })` lists fields in declaration order, each as `name: value` or the shorthand `x`. Order matters because `struct.new` takes its operands in order and evaluation order must be the source order. A spread or computed key is rejected.
- Every field has to be given, so the result is always `struct.new`, and a struct with no fields is `Struct.create<P>()` or `{}`. TypeScript reports a missing field in an object, since the brand is optional, and lowering reports the one case it cannot, a struct with fields made with no argument.
- A struct as a type is a non-null ref, and `P | null` is a nullable one. `null` takes its type from the contextual type. `ref.is_null(x)` is an `i32`, and `ref.as_non_null(x)` is explicit. `structs` does not read `x === null` or narrow, and the `narrowing` feature (which requires it) does: a null check is only accepted as a condition (`x === null`, `x !== null`), lowered to `ref.is_null`, so TypeScript's narrowing and our lowering agree about when a ref is non-null, and a narrowed use gets `ref.as_non_null`. `a === b` on two references is `ref.eq`, as a condition, and one type must be the other or extend it, because TypeScript takes two structs of the same shape for one type, and WASM does not.
- **What `structs` says about narrowing.** TypeScript narrows a use whether or not a feature follows it, and the module would fail validation if the lowering did not (the local is still `(ref null $Node)`, and a use wants `(ref $Node)`). So the `narrow` hook of `structs` (`rejectNarrowing`) reports a use that TypeScript has narrowed, with the call to write. `narrowing` answers first for a narrowing to non-null, so it has to be listed before `structs`, and what it does not answer, a narrowing to a subtype, is still reported there. A cast to a subtype is always written by hand.
- `ref.eq(a, b)` compares identity of two references. Either side may be nullable, but one type must be the other or extend it, because TypeScript takes two structs of the same shape for one type, and WASM does not.
- **Subtyping.** `interface Dog extends Animal` makes `Dog` a subtype. It has the parent's fields first, may not declare them again, and extends at most one struct in the same file, as WASM has one supertype. A `Dog` can be used wherever an `Animal` is wanted: an argument, a result, a field, an assignment. The returns of a function that does not say what it returns are the nearest struct that all of them are, which `narrowing` works out through the `commonType` hook, and without it a function that returns different structs has to say what it returns. A struct that is extended is printed open (`sub`) and one that is not is `sub final`, and a parent is defined before the structs that extend it, whatever order they are written in.
- **Casts.** `ref.test<Dog>(a)` is an `i32` call, and is not a condition, so TypeScript has nothing to narrow on. A null is not a `Dog`. `ref.cast<Dog>(a)` gives the `Dog` or traps, and is always written by hand where a `Dog` is needed. Both need the struct written as a type argument.
- A module-level struct is a constant expression when everything in it is one.
- All struct types go in one `rec` group whenever one has a field that is a ref. Working out which are mutually recursive buys nothing, since a one-member group costs the same.
- A struct can be an export's parameter, result or global, and part of an imported signature or a tag's payload. JS holds it as an opaque reference and can only hand it back, so it cannot read a field. See [todo/exported-types.md](todo/exported-types.md).

A reference type in the IR is a string: a defined type (`$t0`) or a builtin heap type (`@any`), with `?` after it when nullable. Value types never start with `$` or `@`, so that is all it takes to tell them apart, and only `wat` in `lib/print/clauses.js` spells them as WAT does (`(ref null $Point)`). Strings keep `===`, `Set` and `Map` keys working with no interning table.

## Arrays

An array is an `interface` like a struct, with its element as the base it extends: `interface Bytes extends Arr<u8> {}` has elements that can be assigned, and `interface Table extends ConstArr<i32> {}` has none. Mutability is part of the WASM type, so it is a different base and not a modifier. `Arr<E>` extends `ConstArr<E>` and adds a brand, so TypeScript rejects `array.set` on a `ConstArr` and the lowering does not check it again. An array has no members, and no `export`, `declare` or type parameters. It is final: nothing extends an array. An element is a value type, a reference (nullable or not), or a packed type (see "Packed fields and elements").

- **Making one.** `Arr.create<T>(n)` is `array.new_default`, so the element must have a default and a reference that cannot be null is rejected. `Arr.filled<T>(value, n)` is `array.new`, and takes the value first because `array.new` evaluates its operands in that order and source order has to be evaluation order. `Arr.create(n, init)` would swap them, and there is no `local.tee` to fix it with. `Arr.of<T>(a, b, c)` is `array.new_fixed`, with the items as arguments and not an array literal, since an array literal is rejected for needing a runtime array.
- **Reading and writing.** `a[i]` is not available: TypeScript indexes by `number`, `string` or `symbol`, and a WASM index is an `i32`. So these are intrinsics like the rest: `array.get(a, i)`, `array.set(a, i, v)`, `array.fill(a, i, v, n)` and `array.copy(dest, di, src, si, n)`, whose ranges may overlap. `a.length` is `array.len`, through the `field` hook. An index out of range traps. These take a nullable reference and trap on null, so a `ref.as_non_null` that narrowing added is dropped, as for a struct field.
- **As a reference.** The adapter's `heapOf(type, is)` finds the struct or array a type is, and `structOf`, `arrayOf` and `refOf` are its three uses. `classify` uses `refOf`, so an array is a `$Name` reference wherever a struct is one: a field, parameter, result, global, `T | null`, `ref.eq`, `ref.is_null` and `ref.as_non_null`. `ref.test` and `ref.cast` stay for structs, since an array has no supertype to test from until there is an `anyref`. The `arrays` feature requires `structs`, which owns `null` and the `ref.*` calls. The intrinsic `Arr` interface extends `ConstArr`, so `isArray` leaves intrinsic symbols out.
- **Same shape.** TypeScript takes two arrays with the same element for one type, so what has to differ is checked by the lowering: passing one where another is wanted is a `type mismatch`, and `array.copy` reports arrays whose elements are not stored the same way.
- **Printing.** `(type $Bytes (array (mut i8)))`, and an immutable element is just the type. The group is a `rec` when the element is a reference, or when any struct has a reference field, which an array field is.
- **JS.** An array can be an export's parameter, result or global, and part of an import's signature. JS holds it as an opaque object with no prototype: it cannot read an element or `.length`, only hand it back. Moving bytes in and out is therefore one exported call per byte (`put`, `at`), until accessors exist (see [todo/arrays.md](todo/arrays.md)).

## Packed fields and elements

`i8` and `i16` are storage types, not value types. A read gives an `i32`, and a write keeps the low bits. WASM reads them with `struct.get_s` or `_u` (and `array.get_s` or `_u`), so a read has to say which, and `p.r` and `p.r = v` have nowhere to say it. TypeScript has no separate read and write type for a property, so a field typed as a class `i8` would need every write to be a call.

So the sign is in the name of the type: `u8` and `u16` read zero-extended, `s8` and `s16` sign-extended. Each is `type u8 = i32` in `types/intrinsics/array.d.ts`, so a read, an assignment, `Struct.create` and `Arr.of` need nothing special. The checker erases an alias, so the compiler reads the type as it was written (`packedOf` in `lib/lower/context.js`). The field or array keeps `packed: { storage: 'i8' | 'i16', sign: 's' | 'u' }` and its value type stays `i32`. The printer spells the storage, and `struct.get` and `array.get` get the sign.

- A struct field is `r: u8`, and an array is `Arr<u8>`. The sign is how the element is read and not how it is stored, so `Arr<u8>` and `Arr<s8>` have the same storage and `array.copy` between them keeps the bits.
- To TypeScript `u8` is an `i32`, so `Arr<u8>` and `Arr<i32>` are one type. That is why the lowering checks `array.copy`, and why a test asserts that TypeScript does not tell them apart: if it ever does, our check is redundant.
- A packed name anywhere but a struct field or an array element is an error (`'u8' is not valid as a value`), since the value it gives is an `i32`.

## Function values

A declared or imported function can be used as a value: passed, returned, stored in a struct field, and called through the value. There are no closures. WASM has none either, only typed function references, and a closure would be something the compiler builds (a lifted function, an environment struct, boxes for what is assigned), which is the kind of thing this compiler leaves out. To carry data with a function, write the environment as a `Struct` and pass it as the first parameter.

**A value is a typed reference.** A function type is `$fn.<sig>`, a WASM `(func ...)` type named by its spelling (`i32.i32.to.i32`, and a function type inside another is written `<i32.to.i32>`), so the output is diffable and equal signatures are one type. A value of it is `(ref $fn.<sig>)`, never null. There is no wrapper and no allocation: the value of a function is `ref.func $name`.

**Declared as the type.** A function used as a value is declared `(func $name (type $fn.S) ...)`, imports too, because an inline function type is not canonical with the one in the `rec` group. `ref.func` also needs the function listed in `(elem declare func ...)`. The lowering collects both as it goes (`Module.refFuncs`, and `Func.type` set by `finish`).

**Calls.** A call through a value is `call_ref $fn.S`, with the arguments first and the value last. That is the order of the operands, so the value is evaluated after the arguments, where JavaScript evaluates the callee first. It only shows when the callee has a side effect.

**Tuples.** A function type can have several results, spelled `i32.i32.to.i32.i32`, and `call_ref` leaves them on the stack. The tuple rules are the same as for a call by name: a call through a value is destructured, returned or dropped, and anything else is a "tuple is not a value" error. The type needs no `tuples` feature, but a function that returns one does.

**Types.** A function type is defined in the module only if something names it: a parameter, local, result, global, struct field or array element, or an expression that makes or calls a value. The types go in the `rec` group with the structs and arrays when any of them refers to another type.

**Rejected:**

- Arrow functions and function expressions (that is, closures), since there is nothing to lift them to without capturing.
- A function type whose tuple result is not two or more required elements that are all WASM values.
- An intrinsic, and a function from another file.
- A function type that refers to itself, directly or through another, since it is not a WASM type.
- A function used where a different function type is wanted. TypeScript lets a function that returns `i32` stand in for one that returns `void`, but in WASM they are different types, so this is reported as a type mismatch.

## Imports and exports

- An exported function with a body is a WASM export, and one without `export` is internal.
- A function declared with `declare` and no body is a WASM import. `declare namespace Host { function sin(x: f64): f64 }` imports `"Host" "sin"` (namespace = module, function = field). A top-level `declare function` imports from `"env"`, a placeholder until the mapping is decided.
- `import { f } from './b.wa.ts'` imports an exported function with a body from another file as a WASM import (`(import "./b.wa.ts" "f" ...)`), with each file its own module. Only named function imports are supported. Values, memories, tags and structs from other files are rejected, and the module specifier is not yet mapped to the compiled output.
- A declared or imported function can be used as a value like any other.
- Functions are identified by `ts.Symbol`, never by name.

## Exceptions

WebAssembly exceptions are tag-based: a tag has a fixed, param-only signature, `throw` unwinds, and a `try_table` clause branches to a label with the payload on the stack. Wasm has no instruction to test whether a caught value has a given tag, so a test of a tag cannot lower to a runtime one. The compiler instead reads `Tag.match` at compile time and turns its cases into `catch` clauses: TypeScript supplies the types of the payloads and editor support, and the compiler supplies the semantics. The accepted syntax is a deliberate subset, and not JS `catch`. Unmatched exceptions never reach a handler by accident, and the caught value is not a first-class value: it can be matched or thrown again, and nothing else.

- A tag is a module-level `const T = Tag.create<[code: i32]>()` (or `Tag.import`, for a tag the host makes), and the first argument of `Tag.throw` and the tag of a case of `Tag.match` must resolve to one by symbol. `Tag.throw` is a statement. Anywhere else it is rejected, since it has no type to use as an operand.
- A `catch { }` catches everything, and so does a `catch (e)` whose body is not a `Tag.match`, where `e` can only be thrown again. Otherwise the whole body of `catch (e)` is one `Tag.match(e, [T, (payload) => value], ...)`, as a statement or as `return Tag.match(...)`. A case is a tag and an arrow function, whose parameters are the payload (TypeScript infers their types from the tag). A tag can have one case, and the last case can be `[Tag.otherwise(), () => value]`, which is the `catch_all`. Without it there is no `catch_all` clause, so an exception that no case names propagates to the caller, and one that does is handled and does not. `e` may only appear as the first argument of `Tag.match`, as the argument of `Tag.rethrow` and as `throw e`.
- A handler is an expression, and not a block: an arrow function is only read as a case, so a `return`, `break` or `continue` in it would mean leaving the arrow, which has no meaning here. In `return Tag.match(...)` the value of each handler is returned from the function, and as a statement the handler is a call or an assignment, run for its effect. Cases become `catch` clauses in source order (first match wins, as in Wasm), and each handler gets fresh locals for its payload.
- **Rethrow.** `throw e`, inside a catch that is not a `Tag.match`, is the only `throw` statement, and `Tag.rethrow(e)` is the same for a handler of `Tag.match`, where the handler is an expression and so cannot hold a statement. `Tag.rethrow(e)` has type `never`, so it fits any result, and a handler that is one returns nothing. A handler that has one is given the exception as well (`catch_ref` and `catch_all_ref` in place of `catch` and `catch_all`), keeps it in an `exnref` local, and the rethrow is `throw_ref` of that local. A handler that does not has none of this. The `exnref` is never a type the source can write, so nothing can hold the exception past its handler (see [todo/exnref-rethrow.md](todo/exnref-rethrow.md)).
- **`finally`.** A `try` has a `catch`, a `finally` or both, and the `finally` wraps the `try` and its handlers. The body runs under a `catch_all_ref`, which saves the exception, runs the cleanup and `throw_ref`s it. When the body ends normally the cleanup follows, so it is printed twice. A `return`, `break` or `continue` out of the body does not run the cleanup where it is, because an exception the cleanup throws there would be caught by the same `finally` and run it again. Each distinct exit branches to a label of its own, and the code after that label runs the cleanup and then makes the jump. A `return` value is saved in locals first, and two exits that make the same jump share a label. A jump to a label inside the body stays as it is, and a nested `finally` is handled the same way.

A `try` lowers to nested blocks, because clauses branch to a label: handler 1 is the innermost block, so its code follows that block's end, inside the block of handler 2, and so on, with the catch-all outermost. The payload arrives with the last element on top of the stack, so it is stored with `local.set` in reverse.

## Intermediate representation

A small typed IR sits between the TypeScript AST and WAT, with one `Module` per `.wa.ts` file. It is a tree of tagged objects (discriminated unions on `kind`, in `lib/types.d.ts`), not nested arrays, so the printer gets exhaustive checks and `switch (node.kind)` narrows without casts. Every expression carries a list of WASM types (`[]` is void, one element is a value, more is multi-value).

- **One generic `op` node, not one kind per instruction.** `types/intrinsics/*.d.ts` already lists the instructions. An `op` is its WAT name, then `mem`, `names` (a local, a function, a type and a field, a segment), `attrs` and `imms`, then its operands. That covers constants, `local.get`, `call`, `ref.*`, `struct.*` and `array.*`, and an instruction that writes (`local.set`, `struct.set`, `array.set`) is an `op` with no `type`, in an `expr` statement. A feature builds one with `op` from `lib/lower/context.js` and adds no kind and no printer entry. Add a kind only when the printer has to do more than print an instruction: `cond`, `tuple`, `destructure`, `if`, `block`, `loop`, `try` and `finally` nest or rearrange what they hold.
- **Control flow is desugared during lowering**, so the printer only sees WASM's own constructs. `try` and `finally` stay one node each, and the printer owns the block nesting `try_table` needs.
- **A value nobody uses is dropped by the printer.**
- Declarations and expressions carry an optional TS `node` so IR checks can report where a problem is. Lowering sets it on every expression it lowers from the AST, and the innermost node wins (`at` in `context.js`). An expression a feature makes up, such as the negated condition of a loop, has none, so a check must be ready for that. Statements carry none.

The IR is close to folded WAT's AST, so the printer is mostly a translation: each node prints to a nested array, which is flattened into one line of WAT. There is no optimization or stack scheduling. A feature that adds IR nodes adds the printing of them in its own `print.js`, which the feature names as its `printer`, and `lib/print/index.js` only combines the printers of the features that are on. A feature that is left out has its nodes unprinted too, as it has none.

## Compiler architecture

TypeScript (via the adapter) type checks and resolves symbols. `lib/lower/` walks the AST once and returns IR. `lib/compile.js` refuses to print if any diagnostic was reported, and `lib/print/index.js` prints WAT.

Lowering and validation are one pass, not two. A validator and a lowerer are both a switch on node kind where the default means "unsupported", and two copies of that knowledge drift apart: the validator accepts something the builder cannot lower, or the reverse. With one pass the central rule holds by construction, because the compiler can only emit what it explicitly handled.

There is no list of syntax that is not taken. A node that nothing handles is reported as `unsupported syntax: <Kind>`, and the few things that are not allowed on a node that is handled (`var`, `?.`, rest parameters, `async`, ...) are checked by the code that lowers that node. So supporting something, such as `finally`, means editing the code that lowers it and nothing else.

Lowering is a core plus features. The core is what core's own code needs: instructions, locals, calls, constants, `if`, `return` and functions. Anything whose absence just gives `unsupported syntax` is a feature, however common it is. The features are `namespaces`, `globals`, `imports`, `control` (`while`, `for`, `break` and `continue`, with labels), `tuples`, `data`, `memory`, `structs`, `arrays`, `function-values`, `operators`, `narrowing` and `exceptions`, each in its own folder and listed in `lib/features/index.js`. A feature that is left out is rejected with `unsupported syntax: ...`, as if the language never had it. A feature adds lowering for some kinds of node and some statics, and replaces a few named parts of the core (reading a variable, finding a function's results) through hooks. The core never mentions a feature, so a feature can be added, changed or removed without editing the others, and a feature can say what it is built on with `requires` (`arrays` needs `structs`). This is the same rule as the syntax pass: one place knows each thing.

Features are composed by checks, not by convention. A `calls` or `expressions` key can belong to one feature, and a second one that claims it throws. Each hook has a merge mode in `lib/lower/compose.js`: `first` (the first feature to return something other than `undefined` wins) or `all` (every one runs). A hook with no mode is exclusive, and two features defining it throw. A feature that `requires` one that is not on throws too.

An instruction can take an argument that is not a value, such as the `{ offset, memory }` of a load or the name of a data segment. Each kind of these is a parameter kind in the registry (`MemArg`, `MemRef` and `MemCopy` are `memory`, and `PassiveData` is `segment`), and the feature that knows how to read one gives it in `args`: `parse` reads the argument from the AST and says what it adds to the instruction (the memories and names it writes, and attributes), `use` is told that an instruction with this kind was called, and `check` looks at the call once its values are lowered. The core and the other features ask for one with `parseArg(c, kind, node, spec)` and `useArg`, and a kind that no feature gives is `unsupported`. A kind belongs to one feature, as a `calls` key does. This is what keeps the core from naming a feature: it used to call a hook for memory and another for data segments, and a new kind of argument would have needed another.

Types are read through the checker, not from type syntax. TypeScript already knows what a type alias, an intersection or a `const` literal means, and re-reading the syntax would only handle some of them.

- Lowering functions take a shared context and report with `ctx.report(node, text)`, which records the diagnostic and returns an `invalid` node. Lowering continues, so one run reports every problem, and `invalid` nodes never reach the printer.
- The consumer chooses the policy. `analyze` collects everything, TypeScript's diagnostics included, and `check` gives only ours.
- TypeScript's diagnostics and ours are merged by range. Where both cover the same code, ours is kept, since it says what to write instead. A check is left to TypeScript when the types already say it, and kept when it guards lowering.
- A callback was chosen over generators that `yield` diagnostics: every helper would become a `function*`, and forgetting a `*` hands back a generator where an IR node was expected.
- Lowering has no module-level mutable state.

The public entry point is `compile(project)`, from a project to WAT per file plus diagnostics. The plugin and any CLI are thin wrappers over it.

## Errors

Unsupported syntax produces a diagnostic with the file, line and column, the relevant source and a clear explanation. TypeScript's diagnostics and ours are one stream in one format. Every rejection names the construct and says what to write instead.

Assembling the WAT and running `WebAssembly.validate` on it is a safety net: a failure is an internal compiler error, never a user error. The compiler does not silently emit incorrect WAT or fall back to JavaScript semantics.

## Testing

Tests are the `.wa.ts` files in `tests/`, named for the feature they cover. Positive tests run every program through the compiler, the assembler and the validator, then instantiate it and check results. Negative tests mark each expected diagnostic inline in an `*.errors.wa.ts`, matched to a statement rather than a line so that formatting does not break them. Only our diagnostics are asserted, since TypeScript's wording is not ours to pin. A project with any diagnostic prints no WAT.
