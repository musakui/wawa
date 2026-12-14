import { exportClause, mutType } from '#/print/clauses.js'

/** @import {Printer} from '#/types.d.ts' */

/** @type {Printer} */
export const printer = {
	imports: (m) =>
		(m.globals ?? []).flatMap((g) =>
			g.from
				? [
						[
							'import',
							JSON.stringify(g.from.module),
							JSON.stringify(g.from.field),
							['global', g.name, mutType(g.mutable, g.type, m.heapNames)],
						],
					]
				: [],
		),
	globals: (m, p) =>
		(m.globals ?? []).flatMap((g) =>
			g.from || !g.init
				? []
				: [
						[
							'global',
							g.name,
							...exportClause(g.exported),
							mutType(g.mutable, g.type, m.heapNames),
							p.expr(g.init),
						],
					],
		),
}
