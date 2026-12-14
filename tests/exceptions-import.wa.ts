// imports: { env: { fail: new WebAssembly.Tag({ parameters: ['i32'] }) }, Host: { finished: new WebAssembly.Tag({ parameters: [] }) } }
// wat: /\(import "env" "fail" \(tag \$fail \(param i32\)\)\)/
// wat: /\(import "Host" "finished" \(tag \$done\)\)/
// the module is "env" and the field is the variable's, unless they are given.
const fail = Tag.import<[code: i32]>()
const done = Tag.import<[]>('Host', 'finished')
// its own tag comes after the imported ones
const local = Tag.create<[code: i32]>()

function raise(x: i32) {
	if (i32.gt_s(x, i32.const(0))) {
		Tag.throw(fail, x)
	}
	return x
}

// test: caught(3) => 6
// test: caught(-3) => -3
export function caught(x: i32) {
	try {
		return raise(x)
	} catch (e) {
		return Tag.match(
			e,
			[fail, (code) => i32.mul(code, i32.const(2))],
			[Tag.otherwise(), () => i32.const(-1)],
		)
	}
}

// a tag made here is not the one that was imported, even with the same payload
// test: distinct() => 7
export function distinct() {
	try {
		Tag.throw(local, i32.const(7))
	} catch (e) {
		return Tag.match(e, [fail, () => i32.const(-1)], [local, (code) => code])
	}
	return i32.const(0)
}

export function finish() {
	Tag.throw(done)
}
