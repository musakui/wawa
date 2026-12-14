// needs: function-values, structs
// two declarations whose names mangle to the same WAT name are two types, and the second is renamed
// wat: /\(type \$_ue9_ \(struct \(field \$a \(mut i32\)\)\)\)/
// wat: /\(type \$_ue9__2 \(struct \(field \$b \(mut i32\)\)\)\)/
// a function type is its parameters and results, so the two that differ only in the type that is
// spelled the same are two types too
// wat: /\(type \$fn\.<?_ue9_\.to\.i32\S* \(func \(param \(ref \$_ue9_\)\)/
// wat: /\(type \$fn\.<?_ue9_\.to\.i32\S*_2 \(func \(param \(ref \$_ue9__2\)\)/
// a test or a cast names the renamed type too
// wat: /\(ref\.test \(ref \$_ue9__2\)/
interface é extends Struct {
	a: i32
}
interface _ue9_ extends Struct {
	b: i32
}

function first(x: é) {
	return struct.get(x, 'a')
}

function second(y: _ue9_) {
	return struct.get(y, 'b')
}

// test: both() => 12
export function both() {
	const f = first
	const g = second
	const x = Struct.create<é>({ a: i32.const(5) })
	const y = Struct.create<_ue9_>({ b: i32.const(7) })
	return i32.add(f(x), g(y))
}

// test: isSecond() => 1
export function isSecond() {
	const y = Struct.create<_ue9_>({ b: i32.const(7) })
	return ref.test<_ue9_>(y)
}
