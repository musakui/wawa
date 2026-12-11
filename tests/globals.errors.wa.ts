const ok = i32.const(1)
let counter = i32.const(0)
export const exported = i32.const(2)

const bare = 5 // error: module-level values must be initialized with a constant
let computed = i32.add(ok, ok) // error: module-level values must be initialized with a constant

declare function pair(): [i32, i32]

export const [g1, g2] = pair() // error: unsupported syntax: destructuring
