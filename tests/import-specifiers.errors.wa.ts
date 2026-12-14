function local(a: i32) {
	return a
}

export { local } // error: unsupported syntax: imports and re-exports between files
