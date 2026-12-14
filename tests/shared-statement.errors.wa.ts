const mem = Memory.create<{ min: 1 }>(),
	shared = i32.const(5) // error: a `const` statement cannot be shared

// one statement has one owner, the first feature of the two to claim a declarator
const other = Memory.create<{ min: 1 }>(),
	text = Data.passive('x') // error: a `const` statement cannot be shared
