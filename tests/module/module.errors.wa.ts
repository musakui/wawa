import { x } from './other' // error: imports and re-exports

export { x } // error: imports and re-exports

const ok = i32.const(1)
let counter = i32.const(0)
export const exported = i32.const(2)

const bare = 5 // error: module-level values must be initialized with a constant
let computed = i32.add(ok, ok) // error: module-level values must be initialized with a constant
const [a] = ok // error: destructuring

class C {} // error: classes
enum E {} // error: enums
interface I {} // error: interfaces
