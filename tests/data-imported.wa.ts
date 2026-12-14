// imports: { env: { imp: new WebAssembly.Memory({ initial: 5 }) } }
// the default memory is the imported one, since imports come first, so a segment is checked against
// its 5 pages and not against the 1 page of the memory defined above it
export const mem = Memory.create<{ min: 1 }>()
const imp = Memory.import<{ min: 5 }>()

Data.active(i32.const(100000), 'hi')

// test: first() => 104
export function first() {
	return i32.load8_u(i32.const(100000), { memory: imp })
}
