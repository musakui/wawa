import { resultClause, wat } from '#/print/clauses.js'
import { isRef } from '#/refs.js'

/** @import {Printer} from '#/types.d.ts' */

/** @type {Printer} */
export const printer = {
	types: (m) => ({
		defs: (m.sigs ?? []).map((s) => [
			'type',
			s.name,
			[
				'func',
				...s.params.map((p) => ['param', wat(p, m.heapNames)]),
				...resultClause(s.results, m.heapNames),
			],
		]),
		linked: !!m.sigs?.some((s) => [...s.params, ...s.results].some(isRef)),
	}),
	// WASM wants the functions whose reference is taken to be declared
	elems: (m) => (m.refFuncs?.length ? [['elem', 'declare', 'func', ...m.refFuncs]] : []),
}
