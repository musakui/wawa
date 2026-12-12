export const mem = Memory.create<{ min: 1 }>()
const base = i32.const(4)

Data.active(i32.const(-1), [1]) // error: the offset cannot be negative
Data.active(base, [1]) // error: the offset must be an `i32.const(...)` literal
Data.active(i32.const(0), [256]) // error: a byte must be an integer literal from 0 to 255
Data.active(i32.const(0), [1.5]) // error: a byte must be an integer literal from 0 to 255
Data.active(i32.const(0), [1 + 1]) // error: a byte must be an integer literal from 0 to 255
Data.active(i32.const(65535), [1, 2]) // error: past the 1 page(s)
Data.active(i32.const(100), [1, 2, 3])
Data.active(i32.const(101), [9]) // error: overlaps an earlier segment

export function inside() {
	Data.active(i32.const(0), [1]) // error: only valid as a statement or the initializer of a `const` at module level
	return i32.const(0)
}

// a segment that is named
const greeting = Data.active(i32.const(200), 'hi')
const keywords = Data.passive('if else loop')
const empty = Data.passive([256]) // error: a byte must be an integer literal from 0 to 255
export const exportedSegment = Data.passive('x') // error: a data segment cannot be exported
Data.passive('stray') // error: `Data.passive` must initialize a module-level `const`

// a segment is a name for bytes, not a value
export function notAValue() {
	const k = keywords // error: a data segment cannot be used as a value
	return i32.const(0)
}

// only the instructions that take a segment name one, and only a passive one
export function copies() {
	memory.init(i32.const(0), greeting, i32.const(0), i32.const(1)) // error: an active segment is copied when the module is instantiated
	memory.init(i32.const(0), keywords, i32.const(8), i32.const(5)) // error: the segment has 12 bytes, and this reads up to byte 13
	data.drop(greeting) // error: an active segment is copied
}
