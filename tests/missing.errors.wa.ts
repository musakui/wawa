export function noMemory(a: i32) {
	return i32.load(a) // error: need a memory
}

// only the first use is reported
export function stillNone() {
	return memory.size()
}
