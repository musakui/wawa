// v128 is not checked where the host is involved. Whatever links these has to be WASM, or the
// call or the read throws a TypeError in JS.
// wat: /\(import "env" "sum" \(func \$sum \(param v128\) \(result i32\)\)\)/
// wat: /\(import "Host" "make" \(func \$Host\.make \(param i32\) \(result v128\)\)\)/
// wat: /\(global \$shared \(export "shared"\) v128/
declare function sum(a: v128): i32

declare namespace Host {
	function make(a: i32): v128
}

export const shared = i32x4.of(0, 0, 0, 0)

export function call(a: i32) {
	return i32.add(sum(Host.make(a)), i32.const(1))
}
