export const mem = Memory.create<{ min: 1 }>()

interface Bytes extends Arr<u8> {}
interface Words extends Arr<i32> {}

// a passive segment is named by the const, and kept until an instruction copies it
// wat: /\(data \$keywords "\\69\\66\\20\\65\\6c\\73\\65"\)/
const keywords = Data.passive('if else')

// the same bytes, which are two `i32`s in little-endian order
// wat: /\(data \$numbers "\\01\\00\\00\\00\\02\\00\\00\\00"\)/
const numbers = Data.passive([1, 0, 0, 0, 2, 0, 0, 0])

// an active segment can be named as well, and says where it is
// wat: /\(data \$hey \(i32\.const 32\) "\\68\\65\\79"\)/
const hey = Data.active(i32.const(32), 'hey')

// the length of a segment is a constant
// test: sizes() => 50
export function sizes() {
	return i32.add(
		i32.add(Data.length(keywords), Data.length(numbers)),
		i32.add(Data.length(hey), Data.offset(hey)),
	)
}

// wat: /\(memory\.init \$keywords \(i32\.const 64\) \(i32\.const 3\) \(i32\.const 4\)\)/
// test: toMemory() => 101
export function toMemory() {
	memory.init(i32.const(64), keywords, i32.const(3), i32.const(4))
	return i32.load8_u(i32.const(64))
}

// test: toMemoryLast() => 115
export function toMemoryLast() {
	memory.init(i32.const(64), keywords, i32.const(3), i32.const(4))
	return i32.load8_u(i32.const(66))
}

// the segment is only read, so it can be copied again
// test: twice() => 209
export function twice() {
	memory.init(i32.const(0), keywords, i32.const(0), i32.const(7))
	memory.init(i32.const(16), keywords, i32.const(3), i32.const(4))
	return i32.add(i32.load8_u(i32.const(4)), i32.load8_u(i32.const(16)))
}

// the elements are read from the bytes, whatever their width
// wat: /array\.new_data \$Bytes \$keywords/
// test: bytesOf() => 102
export function bytesOf() {
	const b = array.new_data<Bytes>(keywords, i32.const(0), Data.length(keywords))
	return array.get(b, i32.const(1))
}

// test: wordsOf() => 3
export function wordsOf() {
	const w = array.new_data<Words>(numbers, i32.const(0), i32.const(2))
	return i32.add(array.get(w, i32.const(0)), array.get(w, i32.const(1)))
}

// wat: /array\.init_data \$Bytes \$keywords/
// test: intoArray() => 102
export function intoArray() {
	const b = array.new_default<Bytes>(i32.const(8))
	array.init_data(b, i32.const(2), keywords, i32.const(0), i32.const(2))
	return array.get(b, i32.const(3))
}

// a segment that was dropped can only be copied empty
// test: dropped() => 0
export function dropped() {
	data.drop(keywords)
	const empty = array.new_data<Bytes>(keywords, i32.const(0), i32.const(0))
	return array.len(empty)
}

// test: droppedThenCopied() throws WebAssembly.RuntimeError
export function droppedThenCopied() {
	data.drop(keywords)
	const b = array.new_data<Bytes>(keywords, i32.const(0), i32.const(1))
	return array.len(b)
}

// what a constant range cannot tell is checked when it runs
// test: pastTheEnd(5) throws WebAssembly.RuntimeError
export function pastTheEnd(n: i32) {
	const b = array.new_data<Bytes>(keywords, i32.const(4), n)
	return array.len(b)
}
