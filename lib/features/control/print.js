/** @import {Printer} from '#/types.d.ts' */

/** @type {Printer} */
export const printer = {
	stmts: {
		if: (s, p) => [
			[
				'if',
				p.expr(s.cond),
				['then', ...p.body(s.consequent)],
				...(s.alternate.length ? [['else', ...p.body(s.alternate)]] : []),
			],
		],
		br: (s, p) => [s.cond ? ['br_if', s.label, p.expr(s.cond)] : ['br', s.label]],
	},
}
