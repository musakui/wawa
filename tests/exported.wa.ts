// a struct can be returned from an export. JS holds it as an opaque reference.
interface Pt extends Struct {
	x: i32
}

export function origin(): Pt {
	return Struct.create<Pt>({ x: i32.const(0) })
}
