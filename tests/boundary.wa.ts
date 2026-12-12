// needs: arrays, structs

// An array cannot cross the JS boundary, so bytes cross through linear memory: the host writes
// them into the memory and says where, the module works on them, and the host reads the result
// from where the module says. `boundary.test.js` is the host.
declare const mem: Memory<{ min: 1 }>

interface Bytes extends Arr<u8> {}

// Copies `length` bytes at `offset` into an array, makes the ASCII letters upper case there, and
// writes the result after the input. Gives where the result starts, and it is as long as the input.
export function upcase(offset: i32, length: i32) {
	const bytes = array.new_default<Bytes>(length)
	for (let i = i32.const(0); i32.lt_s(i, length); i = i32.add(i, i32.const(1))) {
		array.set(bytes, i, i32.load8_u(i32.add(offset, i)))
	}

	for (let i = i32.const(0); i32.lt_s(i, array.len(bytes)); i = i32.add(i, i32.const(1))) {
		const b = array.get(bytes, i)
		if (i32.and(i32.ge_u(b, i32.const(97)), i32.le_u(b, i32.const(122)))) {
			array.set(bytes, i, i32.sub(b, i32.const(32)))
		}
	}

	const result = i32.add(offset, length)
	for (let i = i32.const(0); i32.lt_s(i, array.len(bytes)); i = i32.add(i, i32.const(1))) {
		i32.store8(i32.add(result, i), array.get(bytes, i))
	}
	return result
}

// Grows the memory by a page and writes into it, which is what leaves the host's view of the old
// buffer behind. Gives where the byte is.
export function grow() {
	const end = i32.mul(memory.size(), i32.const(65536))
	memory.grow(i32.const(1))
	i32.store8(end, i32.const(42))
	return end
}
