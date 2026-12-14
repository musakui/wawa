export const mem = Memory.create<{ min: 10 }>()
const imp = Memory.import<{ min: 1 }>()

// the default memory is the imported one, which starts with 1 page, and not the defined one
Data.active(i32.const(100000), 'hi') // error: past the 1 page(s)
