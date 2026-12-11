// imports: { env: { log: () => {} }, Host: { sin: Math.sin } }
declare namespace Host {
	function sin(x: f64): f64
}

declare function log(value: i32): void

// test: wave(1) => Math.sin(1)
export function wave(x: f64) {
	log(i32.const(1))
	return Host.sin(x)
}
