/** @import {Printer} from '#/types.d.ts' */

/** @type {Printer} */
export const printer = {
	exprs: {
		tuple() {
			throw new Error('internal error: a tuple can only be returned')
		},
	},
	stmts: {
		// the last result is on top of the stack, so take them off in reverse
		destructure: (s, p) => [
			p.expr(s.value),
			...s.targets.toReversed().map((t) => (t ? ['local.set', t] : ['drop'])),
		],
	},
}
