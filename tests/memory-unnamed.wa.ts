// imports: { env: { memory: new WebAssembly.Memory({ initial: 1 }) } }
// an import with no name is the default memory, and is printed under its module and field
// wat: /\(import "env" "memory" \(memory \$env\.memory 1\)\)/
Memory.import<{ min: 1 }>('env', 'memory')

// test: roundtrip(8, 123) => 123
export function roundtrip(addr: i32, v: i32) {
	i32.store(addr, v)
	return i32.load(addr)
}
