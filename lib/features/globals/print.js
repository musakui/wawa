import { exportClause, mutType } from '#/print/clauses.js'

/** @import {Printer} from '#/types.d.ts' */

/** @type {Printer} */
export const printer = {
	globals: (m, p) =>
		(m.globals ?? []).map((g) => [
			'global',
			g.name,
			...exportClause(g.exported),
			mutType(g.mutable, g.type),
			p.expr(g.init),
		]),
}
