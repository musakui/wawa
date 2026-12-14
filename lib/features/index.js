import { namespaces } from './namespaces/lower.js'
import { imports } from './imports/lower.js'
import { control } from './control/lower.js'
import { tuples } from './tuples/lower.js'
import { memory } from './memory/lower.js'
import { globals } from './globals/lower.js'
import { data } from './data/lower.js'
import { operators } from './operators/lower.js'
import { refs } from './refs/lower.js'
import { structs } from './structs/lower.js'
import { arrays } from './arrays/lower.js'
import { functionValues } from './function-values/lower.js'
import { exceptions } from './exceptions/lower.js'

/** @type {import('./types').Feature[]} */
export const features = [
	//
	namespaces,
	imports,
	memory,
	data,
	exceptions,
	globals,
	control,
	tuples,
	operators, // before refs
	refs,
	structs,
	arrays,
	functionValues,
]
