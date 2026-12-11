import { imports } from './imports/lower.js'
import { globals } from './globals/lower.js'
import { control } from './control/lower.js'
import { tuples } from './tuples/lower.js'

/** @type {import('./types').Feature[]} */
export const features = [
	//
	imports,
	globals,
	control,
	tuples,
]
