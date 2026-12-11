// imports: { env: { log: () => {} } }
declare function log(value: i32): void

// test: wave(1) => 2
export function wave(x: i32) {
	log(x)
	return i32.add(x, i32.const(1))
}
