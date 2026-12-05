import { closures } from './closures.js'
import { exceptions } from './exceptions.js'
import { functionValues } from './function-values.js'
import { loops } from './loops.js'
import { memory } from './memory.js'
import { comparisons } from './comparisons.js'
import { conditional } from './conditional.js'
import { structs } from './structs.js'
import { tuples } from './tuples.js'

export const features = [
	loops,
	comparisons,
	conditional,
	tuples,
	memory,
	structs,
	exceptions,
	functionValues,
	closures, // must have fnValues
]

export { lower } from './core.js'
export { diagnosticAt } from './context.js'
