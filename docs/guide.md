# Writing `.wa.ts`

How to write a module.

A `.wa.ts` file is ordinary TypeScript that the compiler turns into one WAT module. It looks like TypeScript, and the editor type checks it, but only a small subset compiles. Anything outside the subset is an error with a message that says what to write instead.

## Project setup

Compile options live in `tsconfig.wa.json`. A project extends it and lists its own files. The ambient declarations, which give the editor `i32` and the rest, come with the base through `types`, so they need no `include`:

```json
{
	"extends": "@musakui/wawa/tsconfig.wa.json",
	"include": ["./**/*.wa.ts"]
}
```

If the project sets `types` itself, that replaces the base's list, so keep ours in it:

```json
{
	"compilerOptions": { "types": ["@musakui/wawa/types", "other-types"] }
}
```

Inside this repo, extend the base by path (`"extends": "../tsconfig.wa.json"`) and set `"types": ["../types/index.d.ts"]`, since the package name does not resolve to itself.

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

**SIMD** is the same: `i32x4.add(a, b)`, `i32x4.extract_lane(v, 3)`. A lane index is an immediate and must be a literal. A `v128` constant is written per shape with one literal per lane, `i32x4.of(1, 2, 3, 4)`, and is checked against the lane's range.

## Statements

`if`/`else`, `while`, `for`, `break`, `continue`, blocks and `try`/`catch`/`finally` work as in TypeScript. `switch`, `do`/`while` and `for`/`of` are errors.

A label lets `break` and `continue` leave an outer loop. A label on a block can be left with `break`, but cannot be continued:

```ts
export function find(target: i32) {
	let found = i32.const(-1)
	outer: for (let i = i32.const(1); i32.lt_s(i, i32.const(10)); i = i32.add(i, i32.const(1))) {
		for (let j = i32.const(1); i32.lt_s(j, i32.const(10)); j = i32.add(j, i32.const(1))) {
			if (i32.eq(i32.mul(i, j), target)) {
				found = i32.add(i32.mul(i, i32.const(10)), j)
				break outer
			}
		}
	}
	return found
}
```

- A condition must be `i32`. There is no truthiness.
- Numbers compare with `<`, `<=`, `>`, `>=`, `===` and `!==`, and `!n` is true for zero. Both sides of a comparison are of one type (`i32`, `i64`, `f32` or `f64`), integers compare as signed, and an `i64` `!` is `i64.eqz`. They are conditions: they work in `if`, `while`, `for` and as the test of `?:`, but the result is not a value, so `const c = a < b` is an error. Use `i32.lt_s(a, b)` and the other instructions for that, and for unsigned comparisons.
- `cond ? a : b` is an expression. Both arms must be the same WASM type (two structs join to the nearest one they share), and `cond` is `i32`:

```ts
function max(a: i32, b: i32) {
	return a > b ? a : b
}
```

- Assignment (`x = v`) is a statement, not an expression. `+=` and `++` are errors.
- `const` and `let` become locals. Parameters can be reassigned.
- Module-level `const X = i32.const(1)` is an immutable global, and `let` is a mutable one. The initializer must be a constant: an `i32.const`-style call (or `i32x4.of` for a `v128`), a `Struct.create` whose fields are all constants, or an `Arr.create`, `Arr.filled` or `Arr.of` of constants.
- `const limit = Global.import<i32>()` imports a global, from module `"env"` and a field with the name of the variable. `let counter = Global.import<i32>('Host')` imports a mutable one, and `Global.import<i32>('Host', 'ctr')` names the field too. An imported global cannot be exported. It can be a number, a `v128`, or an `externref` or `funcref`. A global that the host makes holds a nullable reference, so write `Global.import<externref | null>()`.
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
- `import { f } from './other.wa.ts'` imports an exported function with a body from another file. Each file is its own module, linked when instantiated. Only named imports of functions work: reading a value, memory, tag or struct from another file is an error for now.
- A struct or an array can be a parameter, a result or a global of an export, and part of an import's signature. JS holds it as an opaque reference: it can pass it back in, but not read a field or an element. The interface itself cannot be exported.
- `v128` can be in any signature, including an export, an import and an exported global, and the compiler does not check it. JS has no value for it, so a call to or from JS, or a read of the global from JS, throws a `TypeError` when it happens. Another WASM module is fine.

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

The limits are in 64 KiB pages. `export const` exports the memory, and a module can have several. `const mem = Memory.import<{ min: 1 }>()` imports one instead, from module `"env"` and a field with the name of the `const`. `Memory.import<L>('Host')` names the module, and `Memory.import<L>('Host', 'scratch')` names the field too. The host's memory must have at least `min` pages, and no more than `max` as its maximum. An imported memory is always imported, even when nothing uses it, and cannot be exported. The default memory is the first import, if there is one. A memory that only needs to be the default has no use for a name: `Memory.import<{ min: 1 }>('env', 'memory')` as a statement imports it, and needs both the module and the field.

Loads and stores are statics on the value types (`i32.load8_u(addr)`). `memory.size`, `memory.grow`, `memory.fill` and `memory.copy` are statics on `memory`. A trailing literal gives `{ offset, align }` in bytes. `{ memory: other }` picks a memory other than the default, which is memory 0. The named memory must be declared in the same file.

### Data

`Data.active` is a statement at module level that fills a memory when the module is instantiated:

```ts
export const mem = Memory.create<{ min: 1 }>()

Data.active(i32.const(16), [0x68, 0x69, 0x21])
Data.active(i32.const(32), 'héllo') // UTF-8
Data.active(i32.const(8), [1, 2], { memory: other })
```

The offset must be an `i32.const(n)` that is not negative. The bytes are a string literal, which is written as UTF-8, or an array of integer literals from 0 to 255. Strings and arrays are accepted nowhere else. A segment must fit in the pages the memory starts with (`min`), and two segments in one memory cannot overlap. The memory is the first one unless `{ memory }` names another.

A segment is given a name by writing it as the initializer of a `const`. For an active one the name gives its `offset` and `length`, which are constants:

```ts
const hello = Data.active(i32.const(16), 'hello')
export function end() {
	return i32.add(hello.offset, hello.length)
}
```

A passive segment keeps its bytes in the module until an instruction copies them out, and it is always named, since the name is how an instruction finds it:

```ts
const keywords = Data.passive('if else loop')

export function load() {
	// into memory: dest, segment, offset in the segment, number of bytes
	memory.init(i32.const(64), keywords, i32.const(3), i32.const(4))
	// into an array: the bytes at `offset` are `length` elements, in little-endian order
	const bytes = Arr.fromData<Bytes>(keywords, i32.const(0), keywords.length)
	// into an array that exists: index, segment, offset, number of elements
	array.init_data(bytes, i32.const(0), keywords, i32.const(0), i32.const(2))
	data.drop(keywords) // free the bytes. Later copies of it can only be empty.
}
```

A segment is not a value: it cannot be assigned, passed or returned, only read for its `length` (and `offset`) or named in `memory.init`, `data.drop`, `Arr.fromData` and `array.init_data`. Only a passive segment can be named by those, since an active one is gone once the module is instantiated. A range that is constant and runs past the end of the segment is an error, and any other traps when it runs. Array elements must be numbers or packed, as a reference has no bytes.

## Structs

A struct is an interface that extends `Struct`, and is made with `Struct.create`:

```ts
interface Point extends Struct {
	readonly x: i32
	readonly y: i32
}
interface Counter extends Struct {
	n: i32
}
interface Node extends Struct {
	readonly value: i32
	next: Node | null
}

export function demo() {
	const p = Struct.create<Point>({ x: i32.const(3), y: i32.const(4) })
	const c = Struct.create<Counter>({ n: i32.const(0) })
	c.n = i32.add(c.n, p.x)
	return c.n
}
```

- A `readonly` field cannot be assigned. Any other field can.
- `Struct.create<T>({ ... })` lists fields in declaration order, each as `name: value` or the shorthand `x`. Spread is an error. The struct is a type argument and is not inferred.
- Every field has to be given, including `next: null` for a nullable reference. Only a struct with no fields is made with `Struct.create<T>()`.
- `T | null` is a nullable reference. A null check is only accepted as a condition (`x === null`, `x !== null`), and then TypeScript narrows it, and each use that needs a non-null reference is wrapped in `ref.as_non_null` for you. `ref.is_null(x)` is the same test as an `i32`, and `ref.as_non_null(x)` is `x`, or a trap if it is null, written out:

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

- Only a narrowing to non-null is lowered, whether it comes from a condition or from an assertion function (`asserts n is Node`). A narrowing to a subtype is not, and the compiler says to write `ref.cast<Dog>(a)`.

- `a === b` and `a !== b` test whether two references are the same struct, not whether their fields are equal. `ref.eq(a, b)` is the same, as a value. `ref.is_null(x)` and `ref.as_non_null(x)` are the other two.
- A struct has no methods, and cannot be exported or declared with `declare`. Two structs with the same fields are still two types.

A struct can extend one other struct in the same file. It has the parent's fields, and can be used where the parent is wanted:

```ts
interface Animal extends Struct {
	readonly legs: i32
}
interface Dog extends Animal {
	readonly tail: i32
}

function legs(a: Animal) {
	return a.legs
}

export function demo() {
	const d = Struct.create<Dog>({ legs: i32.const(4), tail: i32.const(1) })
	return legs(d)
}
```

To go the other way, `ref.test<Dog>(a)` is an `i32`: 1 when `a` is a `Dog` or extends it, and 0 for null. It does not narrow `a`. `ref.cast<Dog>(a)` gives a `Dog`, or traps if `a` is null or not one, and is written wherever a `Dog` is needed:

```ts
function tail(a: Animal) {
	if (ref.test<Dog>(a)) {
		return ref.cast<Dog>(a).tail
	}
	return i32.const(0)
}

function mustBeDog(a: Animal) {
	return ref.cast<Dog>(a).tail
}
```

### Packed fields

A field can be stored in 8 or 16 bits. The name says how it is read back: `u8` and `u16` are zero-extended, `s8` and `s16` are sign-extended. To the rest of the code each one is an `i32`:

```ts
interface Pixel extends Struct {
	r: u8
	g: s8
	readonly w: u16
	h: s16
}

export function demo(): [i32, i32, i32] {
	const p = Struct.create<Pixel>({
		r: i32.const(511),
		g: i32.const(255),
		w: i32.const(16),
		h: i32.const(9),
	})
	p.h = i32.const(65535)
	return [p.r, p.g, p.h] // 255, -1, -1
}
```

A write keeps the low bits (511 is `0x1ff`, so `r` holds 255). A packed name means something only as the type of a field or an array element, so writing one for a parameter, a result, a local or a global is an error: use `i32`, which is what the value is once it is read.

## Arrays

An array is an interface that extends `Arr<E>`, and is made with `Arr.create`, `Arr.filled` or `Arr.of`. It has no members, and nothing can extend it.

```ts
interface Words extends Arr<i32> {}
interface Table extends ConstArr<i32> {}

export function demo(n: i32) {
	const a = Arr.create<Words>(n) // every element is 0
	for (let i = i32.const(0); i32.lt_s(i, a.length); i = i32.add(i, i32.const(1))) {
		array.set(a, i, i)
	}
	const t = Arr.of<Table>(i32.const(10), i32.const(20))
	return i32.add(array.get(a, i32.const(1)), array.get(t, i32.const(0)))
}
```

- `Arr<E>` has elements that can be assigned, and `ConstArr<E>` has none. `array.set` on a `ConstArr` is a TypeScript error.
- An element is a value type, a struct or array reference (`Arr<Node | null>`), or a packed type (`Arr<u8>`, as for a field). `Arr<Node>` has elements that cannot be null.
- `Arr.create<T>(n)` makes `n` elements at their default (zero, or null), so it is rejected for elements that cannot be null. `Arr.filled<T>(value, n)` makes `n` copies of `value`, and the value comes first. `Arr.of<T>(a, b, c)` lists the elements. The array is a type argument and is not inferred.
- `array.get(a, i)`, `array.set(a, i, v)`, `array.fill(a, i, v, n)` and `array.copy(dest, di, src, si, n)` read and write elements, and `a.length` is the number of them. An index out of range traps. `a[i]` is not available, since an index has to be an `i32`.
- `array.copy` needs arrays whose elements are stored the same way, and its ranges may overlap. `Arr<u8>` and `Arr<s8>` are, `Arr<u8>` and `Arr<i32>` are not.
- An array is a reference like a struct: `T | null`, `x === null`, `a === b` (the same array, not equal elements), `ref.eq` and `ref.is_null` all work. `ref.test` and `ref.cast` do not, since an array has no supertype.

A global that holds a buffer between calls is `T | null`, which is null until it is made. TypeScript narrows it in a condition, so `buf` is an array inside the `if`:

```ts
interface Bytes extends Arr<u8> {}

let buf: Bytes | null = null

export function reset(n: i32) {
	buf = Arr.create<Bytes>(n)
}

export function grow(n: i32) {
	if (buf !== null) {
		const bigger = Arr.create<Bytes>(n)
		array.copy(bigger, i32.const(0), buf, i32.const(0), buf.length)
		buf = bigger
	}
}
```

An array can be passed to and from JS, which cannot read it: it holds an opaque object and can hand it back. To get bytes in and out, export `put(i, v)` and `at(i)` and call them once per element.

A module-level array is made when the module is instantiated, so it is never null. Its length and elements must be constants, and its elements can still be assigned:

```ts
const table = Arr.of<Bytes>(i32.const(10), i32.const(20), i32.const(30))
```

Not supported: `T[]` and `Array<T>`, `[a, b]` as a value, indexing with `a[i]`, an array from another file, and `array.new_elem` and `array.init_elem`. See [todo/arrays.md](todo/arrays.md).

## Function values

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

There are no closures: an arrow function or function expression is an error. To give a function some data, pass a struct that holds it as the first parameter and write the type of the function to take it:

```ts
interface Counter extends Struct {
	n: i32
}

function bump(c: Counter) {
	c.n = i32.add(c.n, i32.const(1))
}

function repeat(f: (c: Counter) => void, c: Counter, times: i32) {
	for (let i = i32.const(0); i32.lt_s(i, times); i = i32.add(i, i32.const(1))) {
		f(c)
	}
}
```

These are errors:

- an arrow function, a function expression, or a nested function declaration
- a function type whose tuple result has fewer than two elements, or an optional, rest or non-WASM one
- a call through a value used as a value when it returns a tuple, which is only destructured, returned or dropped, as a call by name is
- a function used where a different function type is wanted, such as one that returns `i32` where `() => void` is asked for
- an intrinsic (`i32.add` as a value), and a function from another file
- a function type that refers to itself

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
		return Tag.match(e, [OutOfRange, (code) => code], [Tag.otherwise(), () => i32.const(-1)])
	}
}
```

This is not JS `catch`. A tag has a fixed list of WASM-typed payload values. `Tag.throw(T, ...payload)` is a statement. A `catch (e)` block is one `Tag.match(e, ...)`, as a statement or as `return Tag.match(...)`. Each case is `[tag, (payload) => value]`, where the parameters of the arrow function are the payload. The cases are tried in order. The last case can be `[Tag.otherwise(), () => value]`, which takes everything else, and without it an exception that no case names propagates to the caller. A handler is an expression, so it cannot `return`, `break` or `continue`, and as a statement it is a call or an assignment. `e` can only appear as the first argument of `Tag.match`, as the argument of `Tag.rethrow(e)` or as `throw e`. `catch { }` with no binding catches everything. `Tag.rethrow(e)` as a handler, such as `[Overflow, () => Tag.rethrow(e)]`, throws the caught exception again with its payload. `throw e` does the same in a catch that is not a `Tag.match`, and it is the only `throw` statement.

`finally` runs its block after the `try` and any handler, whether they finish, `return`, `break`, `continue` or throw. A `try` has a `catch`, a `finally` or both:

```ts
declare function cleanup(): void

export function run(x: i32) {
	try {
		return risky(x)
	} finally {
		cleanup()
	}
}
```

## Compiling

`compile(project)` in `lib/compile.js` takes a project opened from a tsconfig and returns WAT for each file with the diagnostics. Nothing is printed when there is any diagnostic, and TypeScript's errors and the compiler's are reported together.

Examples of every feature are in `tests/*.wa.ts`, and the `*.errors.wa.ts` next to them are the programs that are rejected, each with the expected error.
