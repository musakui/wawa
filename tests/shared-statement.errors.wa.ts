const mem = Memory.create<{ min: 1 }>(),
	shared = i32.const(5) // error: cannot share a `const` statement
