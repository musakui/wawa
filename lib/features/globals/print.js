import { exportClause, mutType } from '#/print/clauses.js'

/** @import {Printer} from '#/types.d.ts' */

/** @type {Printer} */
export const printer = {
	globals: (m, p) =>
		(m.globals ?? []).map((g) => [
			'global',
			g.name,
			...exportClause(g.exported),
			mutType(g.mutable, g.type, m.heapNames),
			p.expr(g.init),
		]),
}
