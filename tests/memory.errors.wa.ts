export const mem = Memory.create<{ min: 1; max: 16 }>()
const second = Memory.create<{ min: 1 }>()
let mutable = Memory.create<{ min: 1 }>() // error: must be declared with `const`
declare const imported: Memory<{ min: 1 }>
declare namespace Host {
	const scratch: Memory<{ min: 1; max: 2 }>
}
export declare const reexported: Memory<{ min: 1 }> // error: cannot be exported
declare const wrongType: i32 // error: only memories can be declared
const notMemory = i32.const(1)

const later = Memory.create<{ min: 1 }>()

export function access(a: i32, v: i32) {
	i32.store(a, v, { offset: 4, align: 2 })
	i32.store(a, v, { offset: 4294967295 })
	i32.store(a, v, { align: 4 })
	i32.store(a, v, {})
	i32.store(a, v, { offset: -1 }) // error: out of range
	i32.store(a, v, { offset: 1.5 }) // error: must be an integer literal
	i32.store(a, v, { ...{ offset: 1 } }) // error: write each memory option as
	return i32.load8_s(a, { offset: 1, align: 1 })
}

export function lanes(a: i32) {
	const v = i32x4.splat(a)
	v128.load32_lane(a, v, 3, { offset: 4, align: 4, memory: second })
	v128.store64_lane(a, v, 1)
	v128.load64_splat(a, { offset: 8, align: 8 })
	return v128.any_true(v128.load8x8_u(a))
}

export function memories(a: i32, v: i32) {
	i32.store(a, v, { memory: second })
	i32.store(a, v, { memory: imported, offset: 4, align: 4 })
	i32.store(a, v, { memory: Host.scratch })
	i32.store(a, v, { memory: later })
	memory.fill(a, v, a, { memory: second })
	memory.copy(a, a, a, { dest: second })
	memory.copy(a, a, a, { dest: second, source: Host.scratch })
	return i32.add(memory.size({ memory: later }), memory.grow(a, { memory: second }))
}

export function results(a: i32) {
	const v = i32.store(a, a) // error: a void call has no value
	return a
}

export function misuse(a: i32) {
	const m = Memory.create<{ min: 1 }>() // error: `Memory.create` must initialize a module-level const
	return a
}
