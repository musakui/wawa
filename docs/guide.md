# Writing `.wa.ts`

How to write a module.

A `.wa.ts` file is ordinary TypeScript that the compiler turns into one WAT module. It looks like TypeScript, and the editor type checks it, but only a small subset compiles. Anything outside the subset is an error with a message that says what to write instead.

## Project setup

Compile options live in `tsconfig.wa.json`. A project extends it and must include the two ambient files, which give the editor `i32` and the rest:

```json
{
	"extends": "./tsconfig.wa.json",
	"include": ["./types/globals.d.ts", "./types/intrinsics.d.ts", "./**/*.wa.ts"]
}
```

There is no `Math`, `console` or DOM, because the project uses `noLib: true`.

## Types

`i32`, `i64`, `f32`, `f64` and `v128` are the value types. They are distinct classes, so `i32` is not assignable to `f32`. Parameters need an annotation. Local types and return types are inferred, except for tuples.

`number`, `bigint`, `boolean`, `string`, objects and unions are errors, and so are implicit numeric conversions.

## Expressions

All computation uses intrinsics, which are static methods named after the instruction:

```ts
export function hypot2(a: f64, b: f64) {
	return f64.add(f64.mul(a, a), f64.mul(b, b))
}
```

`a + b` is an error with a hint at the intrinsic to use. An intrinsic can only be called directly: `const f = i32.add` and passing one as a callback are errors.

**Constants** are written `i32.const(42)`. The argument must be a numeric literal (hex, binary and octal are fine, and `n` for `i64`), optionally negated. `i32.const(2 ** 31)` and `i32.const(6.9)` are errors, and an `i64.const` past 2^53 must be a bigint literal, `i64.const(9007199254740993n)`.

**SIMD** is the same: `i32x4.add(a, b)`, `i32x4.extract_lane(v, 3)`. A lane index is an immediate and must be a literal.

## Statements

`if`/`else`, `while`, `for`, `break`, `continue`, blocks and `try`/`catch` work as in TypeScript.

- A condition must be `i32`. There is no truthiness.
- Assignment (`x = v`) is a statement, not an expression. `+=` and `++` are errors.
- `const` and `let` become locals. Parameters can be reassigned.
- Module-level `const X = i32.const(1)` is an immutable global, and `let` is a mutable one. The initializer must be a `*.const` call.
- A function with a result must return on every path.

## Functions, imports and exports

```ts
function helper(a: i32) {
	return a
}

export function run(a: i32) {
	return helper(a)
}

declare function log(x: i32): void
declare namespace Host {
	function sin(x: f64): f64
}
```

- `export function` is a WASM export. A function without `export` is internal.
- `declare function` with no body is an import. It needs an explicit return type. A top-level one imports from module `"env"`, and `declare namespace Host { function sin(...) }` imports `"Host" "sin"`.
- Calling a function or reading a value declared in another file is an error for now.
- `v128`, structs and function values cannot be exported, or appear in an exported or imported signature.

## Tuples

A tuple return type is a multi-value result. The annotation is required.

```ts
function divmod(a: i32, b: i32): [i32, i32] {
	return [i32.div_s(a, b), i32.rem_s(a, b)]
}

export function use(x: i32) {
	const [q, r] = divmod(x, i32.const(10))
	const [, rem] = divmod(x, i32.const(7)) // a hole drops a result
	return i32.add(q, r)
}
```

A tuple is allowed as a return type, `return [a, b]`, `return f()` of the same tuple, destructuring, and a bare `f()` statement. It is rejected as a parameter, local, global or field, and when indexed, nested, empty or optional. Returning an object `{ q, r }` is rejected.

## Memory

```ts
export const mem = Memory.create<{ min: 1; max: 4 }>()

export function roundtrip(addr: i32, v: i32) {
	i32.store(addr, v)
	return i32.load(addr)
}
```

The limits are in 64 KiB pages. `export const` exports the memory, and a module can have several. `declare const mem: Memory<{ min: 1 }>` imports one.

Loads and stores are statics on the value types (`i32.load8_u(addr)`). `memory.size`, `memory.grow`, `memory.fill` and `memory.copy` are statics on `memory`. A trailing literal gives `{ offset, align }` in bytes. `{ memory: other }` picks a memory other than the default, which is memory 0. The named memory must be declared in the same file.

## Structs

```ts
class Point extends Struct<{ readonly x: i32; readonly y: i32 }> {}
class Counter extends Struct<{ n: i32 }> {}
class Node extends Struct<{ readonly value: i32; next: Node | null }> {}

export function demo() {
	const p = new Point({ x: i32.const(3), y: i32.const(4) })
	const c = new Counter({ n: i32.const(0) })
	c.n = i32.add(c.n, p.x)
	return c.n
}
```

- A `readonly` field cannot be assigned. Any other field can.
- `new` lists every field in declaration order, each as `name: value`. Shorthand and spread are errors.
- `T | null` is a nullable reference. A null check is only accepted as a condition (`x === null`, `x !== null`), and then TypeScript narrows it:

```ts
function sum(list: Node | null) {
	let total = i32.const(0)
	while (list !== null) {
		total = i32.add(total, list.value)
		list = list.next
	}
	return total
}
```

- `Struct.eq(a, b)` tests whether two references are the same struct, not whether their fields are equal.
- A struct has no methods or inheritance, and a struct cannot be exported.

## Function values and closures

A function can be passed, returned and stored in a field of a struct, and called through the value. Declared and imported functions can be used this way, but intrinsics cannot.

```ts
function double(x: i32) {
	return i32.mul(x, i32.const(2))
}

function apply(f: (x: i32) => i32, v: i32) {
	return f(v)
}

export function demo() {
	return apply(double, i32.const(21))
}
```

An arrow function or function expression can capture variables of the function around it:

```ts
function makeCounter() {
	let count = i32.const(0)
	return () => {
		count = i32.add(count, i32.const(1))
		return count
	}
}
```

Each call to `makeCounter` has a count of its own, and closures made together share what they captured. A closure's parameters need a WASM type, which usually comes from where it is passed.

These are errors:

- a closure that refers to the variable it is being assigned to (use a declared function for recursion)
- capturing a variable declared in a `for` header (copy it into a `const` first)
- nested function declarations (use an arrow function), named function expressions, and closures at module level
- rest, optional and default parameters

## Exceptions

```ts
export const OutOfRange = Tag.create<[code: i32]>()

function risky(x: i32) {
	if (i32.lt_s(x, i32.const(0))) {
		Tag.throw(OutOfRange, i32.const(1))
	}
	return x
}

export function safe(x: i32) {
	try {
		return risky(x)
	} catch (e) {
		if (Tag.is(e, OutOfRange)) {
			return e.args[0]
		} else {
			return i32.const(-1)
		}
	}
}
```

This is not JS `catch`. A tag has a fixed list of WASM-typed payload values. `Tag.throw(T, ...payload)` is a statement. A `catch (e)` block must be one `if` / `else if` / `else` chain of `Tag.is(e, T)` guards with a final `else`, and `e` can only appear as `Tag.is(e, ...)` or `e.args[<literal>]`. `catch { }` with no binding catches everything. There is no `finally` and no `throw` statement.

## Compiling

`compile(project)` in `lib/compile.js` takes a project opened from a tsconfig and returns WAT for each file with the diagnostics. Nothing is printed when there is any diagnostic, and TypeScript's errors and the compiler's are reported together.

Examples of every feature are in `tests/<feature>/*.wa.ts`, and the `*.errors.wa.ts` next to them are the programs that are rejected, each with the expected error.
