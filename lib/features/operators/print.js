/** @import {Printer} from '#/types.d.ts' */

/** @type {Printer} */
export const printer = {
	exprs: {
		cond: (e, p) => [
			'if',
			...p.results(e.type),
			p.expr(e.cond),
			['then', p.expr(e.then_e)],
			['else', p.expr(e.else_e)],
		],
	},
}
