function compareNumber(n: i32) {
	if (n === null) {
		// error: only a ref can be compared with `null`
		return i32.const(1)
	}
	return i32.const(0)
}
