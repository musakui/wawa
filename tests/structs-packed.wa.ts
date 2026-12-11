interface Pixel extends Struct {
	r: u8
	g: s8
	readonly w: u16
	h: s16
	n: i32
}
interface Tagged extends Pixel {
	a: s8
}

// the field is stored in 8 or 16 bits, and the name says how it is read back
// wat: /\(field \$r \(mut i8\)\)/
// wat: /\(field \$g \(mut i8\)\)/
// wat: /\(field \$w i16\)/
// wat: /\(field \$h \(mut i16\)\)/
// wat: /\(field \$n \(mut i32\)\)/
// wat: /struct\.get_u \$Pixel \$r/
// wat: /struct\.get_s \$Pixel \$g/
// wat: /struct\.get_s \$Pixel \$h/
// a write keeps the low bits: 511 is 0x1ff, 255 as s8 is -1, 131071 is 0x1ffff and 65535 as s16 is -1
// test: channels() => [255, -1, 65535, -1]
export function channels(): [i32, i32, i32, i32] {
	const p = Struct.create<Pixel>({
		r: i32.const(511),
		g: i32.const(255),
		w: i32.const(131071),
		h: i32.const(65535),
		n: i32.const(0),
	})
	return [struct.get(p, 'r'), struct.get(p, 'g'), struct.get(p, 'w'), struct.get(p, 'h')]
}

// test: assigned() => [44, -128]
export function assigned(): [i32, i32] {
	const p = Struct.create<Pixel>({
		r: i32.const(0),
		g: i32.const(0),
		w: i32.const(0),
		h: i32.const(0),
		n: i32.const(0),
	})
	struct.set(p, 'r', i32.const(300))
	struct.set(p, 'g', i32.const(128))
	return [struct.get(p, 'r'), struct.get(p, 'g')]
}

// an i32 field next to the packed ones is read plainly
// wat: /struct\.get \$Pixel \$n/
// test: wide() => 70000
export function wide() {
	const p = Struct.create<Pixel>({
		r: i32.const(0),
		g: i32.const(0),
		w: i32.const(0),
		h: i32.const(0),
		n: i32.const(70000),
	})
	return struct.get(p, 'n')
}

// the fields of the struct it extends keep how they are stored and read
// test: inherited() => [255, -1, -3]
export function inherited(): [i32, i32, i32] {
	const t = Struct.create<Tagged>({
		r: i32.const(255),
		g: i32.const(-1),
		w: i32.const(0),
		h: i32.const(0),
		n: i32.const(0),
		a: i32.const(253),
	})
	return [struct.get(t, 'r'), struct.get(t, 'g'), struct.get(t, 'a')]
}
