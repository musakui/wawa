/** @import {Printer} from '#/types.d.ts' */

/** @type {Printer} */
export const printer = {
	stmts: {
		if: (s, p) => [
			[
				'if',
				p.expr(s.cond),
				['then', ...p.body(s.then_s)],
				...(s.else_s.length ? [['else', ...p.body(s.else_s)]] : []),
			],
		],
		br: (s, p) => [s.cond ? ['br_if', s.label, p.expr(s.cond)] : ['br', s.label]],
	},
}
