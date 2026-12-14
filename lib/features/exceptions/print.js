import { exportClause } from '#/print/clauses.js'
import { EXN_REF } from '#/refs.js'

/**
 * @import {
 *   Printer,
 *   Printing,
 *   Sexp,
 *   Stmt,
 *   ValType
 * } from '#/types.d.ts'
 */

/**
 * @param {Extract<Stmt, { kind: 'try' }>} s
 * @param {Printing} p
 */
function printTry(s, p) {
	const after = `$after${s.id}`
	const catchAllLabel = `$catchall${s.id}`

	/** @param {number} k */
	const label = (k) => `$catch${s.id}_${k}`

	// a handler that rethrows takes the exception as well, as an `exnref` after the payload
	/** @type {Sexp[]} */
	const clauses = s.handlers.map((h, k) => [h.exn ? 'catch_ref' : 'catch', h.tag, label(k)])

	const all = s.catchAll
	if (all) clauses.push([all.exn ? 'catch_all_ref' : 'catch_all', catchAllLabel])

	/** @type {Sexp[]} */
	let seq = [
		['try_table', ...clauses, ...p.body(s.body)],
		['br', after],
	]

	for (const [k, h] of s.handlers.entries()) {
		const types = h.exn ? [...h.locals.map((l) => l.type), EXN_REF] : h.locals.map((l) => l.type)
		// the last value is on top of the stack, so store them in reverse
		const store = [...(h.exn ? [h.exn] : []), ...h.locals.toReversed().map((l) => l.name)]
		seq = [
			['block', label(k), ...p.results(/** @type {ValType[]} */ (types)), ...seq],
			...store.map((name) => ['local.set', name]),
			...p.body(h.body),
			['br', after],
		]
	}

	if (all) {
		seq = [
			['block', catchAllLabel, ...p.results(all.exn ? [EXN_REF] : []), ...seq],
			...(all.exn ? [['local.set', all.exn]] : []),
			...p.body(all.body),
		]
	}

	return /** @type {Sexp} */ (['block', after, ...seq])
}

/**
 * The payload of a tag as a `param` clause, if it has one
 *
 * @param {{ params: ValType[] }} tag
 * @param {Printing} p
 */
const payload = (tag, p) =>
	tag.params.length ? [['param', ...tag.params.map((type) => p.type(type))]] : []

/** @type {Printer} */
export const printer = {
	imports: (m, p) =>
		(m.tags ?? []).flatMap((t) =>
			t.from
				? [
						[
							'import',
							JSON.stringify(t.from.module),
							JSON.stringify(t.from.field),
							['tag', t.name, ...payload(t, p)],
						],
					]
				: [],
		),
	tags: (m, p) =>
		(m.tags ?? []).flatMap((t) =>
			t.from ? [] : [['tag', t.name, ...exportClause(t.exported), ...payload(t, p)]],
		),
	stmts: {
		try: (s, p) => [printTry(s, p)],
	},
}
