import { exportClause, resultClause, wat } from '#/print/clauses.js'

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
 * One `try` becomes nested blocks, since `try_table` clauses branch to a label with the payload on
 * the stack.
 *
 * @param {Extract<Stmt, { kind: 'try' }>} s
 * @param {Printing} p
 * @returns {Sexp}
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
		const types = h.exn ? [...h.locals.map((l) => l.type), 'exnref'] : h.locals.map((l) => l.type)
		// the last value is on top of the stack, so store them in reverse
		const store = [...(h.exn ? [h.exn] : []), ...h.locals.toReversed().map((l) => l.name)]
		seq = [
			['block', label(k), ...resultClause(/** @type {ValType[]} */ (types)), ...seq],
			...store.map((name) => ['local.set', name]),
			...p.body(h.body),
			['br', after],
		]
	}

	if (all) {
		seq = [
			['block', catchAllLabel, ...resultClause(all.exn ? ['exnref'] : []), ...seq],
			...(all.exn ? [['local.set', all.exn]] : []),
			...p.body(all.body),
		]
	}

	return ['block', after, ...seq]
}

/** @type {Printer} */
export const printer = {
	tags: (m) =>
		(m.tags ?? []).map((t) => [
			'tag',
			t.name,
			...exportClause(t.exported),
			...(t.params.length ? [['param', ...t.params.map((p) => wat(p))]] : []),
		]),
	stmts: {
		try: (s, p) => [printTry(s, p)],
	},
}
