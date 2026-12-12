import { wat } from '#/print/clauses.js'

/** @import {Printer} from '#/types.d.ts' */

/** @type {Printer} */
export const printer = {
	exprs: {
		cond: (e, p) => [
			'if',
			['result', ...e.type.map((t) => wat(t))],
			p.expr(e.cond),
			['then', p.expr(e.consequent)],
			['else', p.expr(e.alternate)],
		],
	},
}
