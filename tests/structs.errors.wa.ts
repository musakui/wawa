interface Point extends Struct {
	readonly x: i32
	readonly y: i32
}
interface Counter extends Struct {
	n: i32
}
interface Link extends Struct {
	next: Link | null
}

// declarations
export interface Exported extends Struct {
	x: i32
} // error: a struct cannot be exported
interface WithMethod extends Struct {
	x: i32
	area(): i32 // error: a struct has only fields
}
interface Plain {
	x: i32
} // error: unsupported syntax: interfaces

// what a field is
interface BadField extends Struct {
	n: number // error: field type 'number' is not a WASM type
}
interface Optional extends Struct {
	x?: i32 // error: a struct field cannot be optional
}
interface Indexed extends Struct {
	[key: string]: i32 // error: a struct has only fields
}
interface Callable extends Struct {
	(): i32 // error: a struct has only fields
}
declare interface Declared extends Struct {
	x: i32
} // error: unsupported syntax: declared structs
interface Generic<T> extends Struct {
	x: i32
} // error: unsupported syntax: generic structs

// creating
function noTypeArgument() {
	return Struct.create({ x: i32.const(1) }) // error: needs the struct as a type argument
}

function outOfOrder() {
	return Struct.create<Point>({ y: i32.const(2), x: i32.const(1) }) // error: fields must be in declaration order ('x' comes before 'y')
}

// every field is needed
function leftOut() {
	return Struct.create<Holder>({}) // error: 'p' is missing: every field is needed
}

function leftOutOfSome() {
	return Struct.create<Wide>({ y: i32.const(1) }) // error: 'x' is missing: every field is needed
}

function notAnAssignment() {
	const x = i32.const(1)
	const y = i32.const(2)
	return Struct.create<Point>({ x, y: y, ...{} }) // error: write each field as `name: value`
}

interface Holder extends Struct {
	p: Point
}

function noArgument() {
	return Struct.create<Holder>() // error: 'p' is missing: every field is needed
}

function nullIsGiven() {
	return Struct.create<Link>({ next: null })
}

// reading and writing
function optionalChain(l: Link | null) {
	return l?.next // error: unsupported syntax: optional chaining
}

function mutable(c: Counter) {
	struct.set(c, 'n', i32.add(struct.get(c, 'n'), i32.const(1)))
}

// null
function nullWithoutType() {
	const x = null // error: `null` needs a nullable ref
	return i32.const(0)
}

// structs of compatible shapes are assignable in TypeScript, but are different types in WASM
interface Wide extends Struct {
	readonly x: i32
	readonly y: i32
	readonly z: i32
}

function takePoint(p: Point) {
	return struct.get(p, 'x')
}

function shapeMismatch(w: Wide) {
	return takePoint(w) // error: type mismatch
}

// a module-level struct is a constant expression, so everything in it is a constant
const globalOk = Struct.create<Point>({ x: i32.const(1), y: i32.const(2) })
const globalNull = Struct.create<Link>({ next: null })
const globalSum = Struct.create<Point>({ x: i32.const(1), y: i32.add(i32.const(1), i32.const(1)) }) // error: made of constants

// two references are the same struct only if they have the same struct type, and `Wide` fits where
// a `Point` is wanted in TypeScript, so it is the comparison that has to say no
function compareShapes(p: Point, w: Wide) {
	if (p === w) {
		// error: unsupported syntax: BinaryExpression
		return struct.get(p, 'x')
	}
	return struct.get(p, 'y')
}

// `ref.eq` of two different structs is a type mismatch, though TypeScript takes `Wide` for a `Point`
function refCalls(p: Point, w: Wide) {
	return ref.eq(p, w) // error: type mismatch
}
