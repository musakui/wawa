// a struct that is extended is open, one that extends is a subtype, and the parent is defined first
// wat: /\(type \$Animal \(sub \(struct \(field \$legs i32\)\)\)\)/
// wat: /\(type \$Dog\s+\(sub \$Animal\s+\(struct\s+\(field \$legs i32\)\s+\(field \$tail i32\)\s+\(field \$name \(mut i32\)\)/
// a leaf is final
// wat: /\(type \$Puppy\s+\(sub final \$Dog\s/
// wat: /\(type \$Cat\s+\(sub final \$Animal\s/
// wat: /\(type \$Animal [\s\S]*\(type \$Dog\s[\s\S]*\(type \$Puppy\s/
interface Animal extends Struct {
	readonly legs: i32
}
// declared before its parent is, to show that the parent is still defined first
interface Puppy extends Dog {
	readonly age: i32
}
interface Dog extends Animal {
	readonly tail: i32
	name: i32
}
interface Cat extends Animal {
	readonly lives: i32
}
interface Kennel extends Struct {
	resident: Animal
}

function dog(): Dog {
	return Struct.create<Dog>({ legs: i32.const(4), tail: i32.const(1), name: i32.const(7) })
}

function cat(): Cat {
	return Struct.create<Cat>({ legs: i32.const(4), lives: i32.const(9) })
}

function legsOf(a: Animal) {
	return struct.get(a, 'legs')
}

// a struct is an argument where its parent is wanted, and so is a struct two levels down
// test: argument() => 8
export function argument() {
	const p = Struct.create<Puppy>({
		legs: i32.const(4),
		tail: i32.const(1),
		name: i32.const(0),
		age: i32.const(2),
	})
	return i32.add(legsOf(dog()), legsOf(p))
}

function asAnimal(): Animal {
	return dog()
}

// test: returned() => 4
export function returned() {
	return struct.get(asAnimal(), 'legs')
}

// and a field
// test: field() => 4
export function field() {
	const k = Struct.create<Kennel>({ resident: cat() })
	return struct.get(struct.get(k, 'resident'), 'legs')
}

// and an assignment
// test: assigned() => 4
export function assigned() {
	let a: Animal = dog()
	a = cat()
	return struct.get(a, 'legs')
}

// test: either(1) => 1
// test: either(0) => 9
export function either(first: i32) {
	const a = pick(first)
	if (ref.test<Dog>(a)) {
		return struct.get(ref.cast<Dog>(a), 'tail')
	}
	return struct.get(ref.cast<Cat>(a), 'lives')
}

// a dog and a cat are not one type until a local says which
function pick(first: i32): Animal {
	let a: Animal = cat()
	if (first) {
		a = dog()
	}
	return a
}

// test: picked(1) => 4
// test: picked(0) => 4
export function picked(first: i32) {
	return struct.get(pick(first), 'legs')
}

// two references are the same struct when they are, whatever each is typed as
// test: sameness() => 10
export function sameness() {
	const d = dog()
	const a: Animal = d
	let result = i32.const(0)
	if (ref.eq(a, d)) {
		result = i32.add(result, i32.const(10))
	}
	if (i32.eqz(ref.eq(a, cat()))) {
		result = i32.add(result, i32.const(0))
	}
	return result
}

// a test is false for null and for another kind, and true for the struct and for one that extends it
// test: kinds() => 1010
export function kinds() {
	const a: Animal = dog()
	const b: Animal = cat()
	let result = i32.const(0)
	if (ref.test<Dog>(a)) {
		result = i32.add(result, i32.const(1000))
	}
	if (ref.test<Dog>(b)) {
		result = i32.add(result, i32.const(100))
	}
	if (ref.test<Animal>(b)) {
		result = i32.add(result, i32.const(10))
	}
	if (ref.test<Puppy>(a)) {
		result = i32.add(result, i32.const(100000))
	}
	return result
}

function isAnimal(a: Animal | null) {
	if (ref.test<Animal>(a)) {
		return i32.const(1)
	}
	return i32.const(0)
}

// test: nullIsNone() => 0
export function nullIsNone() {
	return isAnimal(null)
}

// test: somethingIs() => 1
export function somethingIs() {
	return isAnimal(cat())
}

// a test does not narrow: where a `Dog` is wanted, the cast is written
function tailOf(d: Dog) {
	return struct.get(d, 'tail')
}

// wat: /\(ref\.test \(ref \$Dog\)/
// wat: /\(ref\.cast \(ref \$Dog\)/
// test: narrowed() => 1
export function narrowed() {
	const a: Animal = dog()
	if (ref.test<Dog>(a)) {
		return tailOf(ref.cast<Dog>(a))
	}
	return i32.const(0)
}

// a negated test is `i32.eqz` of it
// test: negated() => 1
export function negated() {
	const a: Animal = dog()
	if (i32.eqz(ref.test<Dog>(a))) {
		return i32.const(0)
	}
	return struct.get(ref.cast<Dog>(a), 'tail')
}

interface Owner extends Struct {
	pet: Animal
}

// test: fieldNarrowed() => 1
export function fieldNarrowed() {
	const o = Struct.create<Owner>({ pet: dog() })
	if (ref.test<Dog>(struct.get(o, 'pet'))) {
		return tailOf(ref.cast<Dog>(struct.get(o, 'pet')))
	}
	return i32.const(0)
}

// a cast is the struct, or a trap
// test: cast() => 1
export function cast() {
	const a: Animal = dog()
	return struct.get(ref.cast<Dog>(a), 'tail')
}

// test: wrongCast() throws WebAssembly.RuntimeError
export function wrongCast() {
	const a: Animal = cat()
	return struct.get(ref.cast<Dog>(a), 'tail')
}

// test: nullCast() throws WebAssembly.RuntimeError
export function nullCast() {
	return legsOfMaybe(null)
}

function legsOfMaybe(a: Animal | null) {
	return struct.get(ref.cast<Animal>(a), 'legs')
}
