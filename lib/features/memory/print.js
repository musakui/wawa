import { exportClause } from '#/print/clauses.js'

/** @import {Printer} from '#/types.d.ts' */

/** @param {{ min: number; max?: number }} mem */
const limits = (mem) => [String(mem.min), ...(mem.max === undefined ? [] : [String(mem.max)])]

/** @type {Printer} */
export const printer = {
	imports: (mod) =>
		(mod.memories ?? []).flatMap((m) =>
			m.from
				? [
						[
							'import',
							JSON.stringify(m.from.module),
							JSON.stringify(m.from.field),
							['memory', m.name, ...limits(m)],
						],
					]
				: [],
		),
	memories: (mod) =>
		(mod.memories ?? []).flatMap((m) =>
			m.from ? [] : [['memory', m.name, ...exportClause(m.exported), ...limits(m)]],
		),
}
