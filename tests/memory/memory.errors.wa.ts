export const mem = Memory.create<{ min: 1; max: 16 }>()
const second = Memory.create<{ min: 1 }>()
let mutable = Memory.create<{ min: 1 }>() // error: must be declared with `const`
declare const imported: Memory<{ min: 1 }>
declare namespace Host {
	const scratch: Memory<{ min: 1; max: 2 }>
}
export declare const reexported: Memory<{ min: 1 }> // error: cannot be exported
declare const wrongType: i32 // error: only memories can be declared
declare const noLimits: Memory<{ max: 1 }> // ts: Property 'min' is missing
const notMemory = i32.const(1)

export function access(a: i32, v: i32) {
	i32.store(a, v, { offset: 4, align: 2 })
	i32.store(a, v, { offset: 4294967295 })
	i32.store(a, v, { align: 4 })
	i32.store(a, v, {})
	i32.store(a, v, { offset: -1 }) // error: out of range
	i32.store(a, v, { offset: a }) // error: must be an integer literal
	i32.store(a, v, { offset: 1.5 }) // error: must be an integer literal
	i32.store(a, v, { align: 8 }) // ts: an alignment the instruction does not allow
	i32.store8(a, v, { align: 2 }) // ts: an alignment the instruction does not allow
	i32.store(a, v, { size: 4 }) // ts: 'size' is not an option
	i32.store(a, v, { offset: 1, offset: 2 }) // ts: given twice
	i32.store(a, v, { ...{ offset: 1 } }) // error: write each memory option as
	i32.store(a, v, a) // error: must be an object literal
	return i32.load8_s(a, { offset: 1, align: 1 })
}

export function lanes(a: i32) {
	const v = i32x4.splat(a)
	v128.load32_lane(a, v, 3, { offset: 4, align: 4, memory: second })
	v128.store64_lane(a, v, 1)
	v128.load16_lane(a, v, 8) // ts: out of range for the lane
	v128.store8_lane(a, v, a) // error: must be an integer literal
	v128.load8_lane(a, v, 0, { align: 2 }) // ts: an alignment the instruction does not allow
	v128.load64_splat(a, { offset: 8, align: 8 })
	v128.load32_zero(a, { align: 8 }) // ts: an alignment the instruction does not allow
	return v128.any_true(v128.load8x8_u(a))
}

export function memories(a: i32, v: i32) {
	i32.store(a, v, { memory: second })
	i32.store(a, v, { memory: imported, offset: 4, align: 4 })
	i32.store(a, v, { memory: Host.scratch })
	i32.store(a, v, { memory: later })
	i32.store(a, v, { memory: a }) // error: name a memory declared in this file
	i32.store(a, v, { memory: i32.const(0) }) // error: name a memory declared in this file
	i32.store(a, v, { memory: notMemory }) // error: not a memory declared in this file
	i32.store(a, v, { memory: second, memory: mem }) // ts: given twice
	memory.fill(a, v, a, { memory: second })
	memory.fill(a, v, a, { offset: 1 }) // ts: 'offset' is not an option here
	memory.copy(a, a, a, { dest: second })
	memory.copy(a, a, a, { dest: second, source: Host.scratch })
	memory.copy(a, a, a, { memory: second }) // ts: 'memory' is not an option here
	return i32.add(memory.size({ memory: later }), memory.grow(a, { memory: second }))
}

export function results(a: i32) {
	const v = i32.store(a, a) // error: a void call has no value
	return i32.add(memory.fill(a, a, a), a) // error: a void call has no value
}

export function misuse(a: i32) {
	const m = Memory.create<{ min: 1 }>() // error: `Memory.create` must initialize a module-level const
	return a
}

const later = Memory.create<{ min: 1 }>()
