// the imports are printed first, and a memory is named only when it is not the default
// wat: /\(import "env" "shared" \(memory \$shared 1\)\)[\s\S]*\(memory \$local \(export "local"\) 1\)/
// wat: /\(import "Host" "scratch" \(memory \$Host\.scratch 1 2\)\)/
// wat: /\(i32\.store \$local /
// wat: /\(i32\.store \$Host\.scratch offset=4 /
// wat: /\(memory\.copy \$local 0 /
// wat: /\(i32\.store \(local\.get \$a\) \(local\.get \$v\)\)/
declare const shared: Memory<{ min: 1 }>

declare namespace Host {
	const scratch: Memory<{ min: 1; max: 2 }>
}

export const local = Memory.create<{ min: 1 }>()

// without an option, the default memory is the first one: imports come first, so it is `shared`
export function poke(a: i32, v: i32) {
	i32.store(a, v)
}

export function peek(a: i32) {
	return i32.load(a)
}

export function poke_local(a: i32, v: i32) {
	i32.store(a, v, { memory: local })
}

export function peek_local(a: i32) {
	return i32.load(a, { memory: local })
}

export function poke_scratch(a: i32, v: i32) {
	i32.store(a, v, { memory: Host.scratch, offset: 4 })
}

export function peek_scratch(a: i32) {
	return i32.load(a, { memory: Host.scratch, offset: 4 })
}

// copies from the default memory into `local`
export function copy_in(n: i32) {
	memory.copy(i32.const(0), i32.const(0), n, { dest: local })
}

export function pages() {
	const scratch = memory.size({ memory: Host.scratch })
	return i32.add(
		memory.size(),
		i32.add(
			i32.mul(memory.size({ memory: local }), i32.const(10)),
			i32.mul(scratch, i32.const(100)),
		),
	)
}

export function grow_scratch() {
	return memory.grow(i32.const(1), { memory: Host.scratch })
}
