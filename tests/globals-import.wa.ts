// imports: { env: { limit: new WebAssembly.Global({ value: 'i32' }, 100) }, Host: { ctr: new WebAssembly.Global({ value: 'i32', mutable: true }, 10) } }
// wat: /\(import "env" "limit" \(global \$limit i32\)\)/
// wat: /\(import "Host" "ctr" \(global \$counter \(mut i32\)\)\)/
// the name is the variable's, the field is the variable's unless it is given, and `let` is mutable.
const limit = Global.import<i32>()
let counter = Global.import<i32>('Host', 'ctr')

// test: below(5) => 1
// test: below(100) => 0
export function below(n: i32) {
	return i32.lt_s(n, limit)
}

// test: bump() => 11
export function bump() {
	counter = i32.add(counter, i32.const(1))
	return counter
}
