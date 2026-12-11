import { namespaces } from './namespaces/lower.js'
import { imports } from './imports/lower.js'
import { globals } from './globals/lower.js'
import { data } from './data/lower.js'
import { control } from './control/lower.js'
import { tuples } from './tuples/lower.js'
import { memory } from './memory/lower.js'
import { operators } from './operators/lower.js'
import { narrowing } from './narrowing/lower.js'
import { structs } from './structs/lower.js'
import { arrays } from './arrays/lower.js'
import { functionValues } from './function-values/lower.js'
import { exceptions } from './exceptions/lower.js'

/** @type {import('./types').Feature[]} */
export const features = [
	//
	namespaces,
	data,
	imports,
	globals,
	control,
	tuples,
	memory,
	operators,
	narrowing, // before `structs`
	structs,
	arrays,
	functionValues,
	exceptions,
]
