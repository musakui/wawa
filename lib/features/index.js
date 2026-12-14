import { namespaces } from './namespaces/lower.js'
import { imports } from './imports/lower.js'
import { control } from './control/lower.js'
import { tuples } from './tuples/lower.js'
import { memory } from './memory/lower.js'

/** @type {import('./types').Feature[]} */
export const features = [
	//
	namespaces,
	imports,
	memory,
	control,
	tuples,
]
