const bad1 = Memory.create<{ min: 1; max: 0 }>() // error: `max` cannot be less than `min`
const bad3 = Memory.create<{ min: 65537 }>() // error: between 0 and 65536
const bad4 = Memory.create<{ min: number }>() // error: must be an integer literal
const bad6 = Memory.create<{ min: 1.5 }>() // error: must be an integer literal
const bad7 = Memory.create() // error: needs its limits
export const fine = Memory.create<{ min: 0 }>()
