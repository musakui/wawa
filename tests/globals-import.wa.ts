// imports: { env: { limit: new WebAssembly.Global({ value: 'i32' }, 100), host: new WebAssembly.Global({ value: 'externref' }, {}) }, Host: { ctr: new WebAssembly.Global({ value: 'i32', mutable: true }, 10) } }
// wat: /\(import "env" "limit" \(global \$limit i32\)\)/
// wat: /\(import "Host" "ctr" \(global \$counter \(mut i32\)\)\)/
// wat: /\(import "env" "host" \(global \$host externref\)\)/
// the name is the variable's, the field is the variable's unless it is given, and `let` is mutable.
// A global the host makes holds a nullable reference, so a reference is imported as `| null`.
const limit = Global.import<i32>()
let counter = Global.import<i32>('Host', 'ctr')
const host = Global.import<externref | null>()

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

// test: present() => 1
export function present() {
	return i32.eqz(ref.is_null(host))
}
