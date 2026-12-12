interface Animal extends Struct {
	readonly legs: i32
}
interface Dog extends Animal {
	readonly tail: i32
	name: i32
}
interface Cat extends Animal {
	readonly lives: i32
}
interface Plain {
	x: i32
} // error: unsupported syntax: interfaces

// a struct that extends one has its fields, so it cannot have them again
interface Again extends Dog {
	name: i32
} // error: 'name' is already a field of the struct it extends

// a type has one supertype in WASM
interface Both extends Dog, Cat {} // error: a struct extends at most one other struct
interface Mixin extends Struct, Animal {
	readonly tail: i32
}

// a test or a cast says what to test for
function animal(): Animal {
	return Struct.create<Dog>({ legs: i32.const(4), tail: i32.const(1), name: i32.const(0) })
}

function noTypeArgument(a: Animal) {
	if (ref.test(a)) {
		// error: needs the struct as a type argument
		return i32.const(1)
	}
	return i32.const(0)
}

function castWithoutType(a: Animal) {
	return ref.cast(a) // error: needs the struct as a type argument
}

// a test is an `i32`, which can be kept, and does not narrow
function asValue(a: Animal) {
	const is = ref.test<Dog>(a)
	return is
}

// TypeScript narrows after an assertion function, but nothing lowers that, so a use of the narrowed
// reference says to write `ref.cast`
function assertDog(a: Animal): asserts a is Dog {
	ref.cast<Dog>(a)
}

function narrowedToDog(a: Animal) {
	assertDog(a)
	return struct.get(a, 'tail') // error: narrowing is not supported: 'a' is Dog here, so write `ref.cast<Dog>(a)`
}

// TypeScript takes a struct with more fields for one with fewer, but WASM has no such subtype.
// These are references that may be null, which were not checked against the type they are used as.
interface Wide extends Struct {
	x: i32
	y: i32
}
interface Narrow extends Struct {
	x: i32
}

function nullableToOther(a: Wide | null): Narrow | null {
	return a // error: type mismatch
}

function narrowedToNullToOther(): Narrow | null {
	let a: Wide | null = null
	return a // error: type mismatch
}
