export const mem = Memory.create<{ min: 1 }>()
export const other = Memory.create<{ min: 1 }>()

// the first memory, from an array of bytes
Data.active(i32.const(16), [0x68, 0x69, 0x21])

// a string is UTF-8
Data.active(i32.const(32), 'héllo')

// a memory named in the options
Data.active(i32.const(8), [1, 2], { memory: other })

export function byte(addr: i32) {
	return i32.load8_u(addr)
}

export function otherByte(addr: i32) {
	return i32.load8_u(addr, { memory: other })
}
