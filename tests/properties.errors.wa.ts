interface Counter extends Struct {
	n: i32
	next: Counter | null
}
interface Words extends Arr<i32> {}

let shared = Struct.create<Counter>({ n: i32.const(1), next: null })

// a field is assigned with `=`, since the instruction sets it to a value
export function compound(c: Counter) {
	c.n += i32.const(1) // error: unsupported syntax: BinaryExpression
	return c.n
}
export function increment(c: Counter) {
	c.n++ // error: unsupported syntax: PostfixUnaryExpression
	return c.n
}

// only what a feature gives a property is one
export function noSuchOnArray(w: Words) {
	return w.foo // error: cannot resolve 'w.foo'
}
export function noSuchOnNumber(x: i32) {
	return x.foo // error: cannot resolve 'x.foo'
}

// a read of a field is not a constant
export const initial = shared.n // error: module-level values must be initialized with a constant
