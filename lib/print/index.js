import { exportClause, resultClause, typeClause, wat } from './clauses.js'

/**
 * @import {
 *   Expr,
 *   Feature,
 *   Module,
 *   Printer,
 *   Printing,
 *   Sexp,
 *   Stmt
 * } from '#/types.d.ts'
 */

/** @param {unknown} v */
const isStr = (v) => typeof v === 'string'

/**
 * @param {Sexp} node
 * @returns {string}
 */
const flat = (node) => (isStr(node) ? node : `(${node.map(flat).join(' ')})`)

/** @param {number | bigint} value */
const number = (value) => (Object.is(value, -0) ? '-0' : String(value))

/**
 * The type definitions of the features, in a `rec` group when they refer to each other
 *
 * @param {Printer[]} printers
 * @param {Module} m
 * @returns {Sexp[]}
 */
function typeDefinitions(printers, m) {
	const parts = printers.flatMap((p) => p.types?.(m) ?? [])
	const defs = parts.flatMap((part) => part.defs)
	return parts.some((part) => part.linked) ? [['rec', ...defs]] : defs
}

/**
 * What prints the nodes of the core, and the nodes that the features add
 *
 * @param {Feature[]} features
 */
function printersOf(features) {
	/** @type {Printer[]} */
	const printers = features.flatMap((f) => f.printer ?? [])

	/** @type {Map<string, (e: any, p: Printing) => Sexp>} */
	const exprPrinters = new Map(printers.flatMap((p) => Object.entries(p.exprs ?? {})))

	/** @type {Map<string, (s: any, p: Printing) => Sexp[]>} */
	const stmtPrinters = new Map(printers.flatMap((p) => Object.entries(p.stmts ?? {})))

	/** @type {Printing} */
	const printing = { expr, stmt, body }

	/**
	 * @param {Stmt[]} stmts
	 * @returns {Sexp[]}
	 */
	function body(stmts) {
		return stmts.flatMap(stmt)
	}

	/**
	 * @param {Expr} e
	 * @returns {Sexp}
	 */
	function expr(e) {
		switch (e.kind) {
			case 'op':
				return [
					e.op,
					...(e.mem ?? []),
					...(e.names ?? []),
					...(e.attrs ?? []),
					...(e.imms ?? []).map(number),
					...e.args.map(expr),
				]
		}
		const print = exprPrinters.get(e.kind)
		if (!print) throw new Error(`internal error: nothing prints '${e.kind}'`)
		return print(e, printing)
	}

	/**
	 * One statement is one instruction, except where several values are on the stack at once.
	 *
	 * @param {Stmt} s
	 * @returns {Sexp[]}
	 */
	function stmt(s) {
		switch (s.kind) {
			case 'expr': {
				// values nobody uses have to come off the stack
				if (s.expr.kind === 'invalid') return [expr(s.expr)]
				const { length } = s.expr.type
				if (length === 1) return [['drop', expr(s.expr)]]
				return [expr(s.expr), ...Array.from({ length }, () => ['drop'])]
			}
			case 'return':
				if (!s.value) return [['return']]
				if (s.value.kind === 'tuple') return [['return', ...s.value.items.map(expr)]]
				return [['return', expr(s.value)]]
			case 'loop':
			case 'block':
				return [[s.kind, s.label, ...body(s.body)]]
		}
		const print = stmtPrinters.get(s.kind)
		if (!print) throw new Error(`internal error: nothing prints '${s.kind}'`)
		return print(s, printing)
	}

	return { printers, printing }
}

/** @type {WeakMap<Feature[], ReturnType<typeof printersOf>>} */
const cache = new WeakMap()

/**
 * Print a module as folded WAT, with what the features that are on print
 *
 * @param {Module} m
 * @param {Feature[]} features
 */
export function printModule(m, features) {
	let found = cache.get(features)
	if (!found) cache.set(features, (found = printersOf(features)))
	const { printers, printing } = found

	/** @param {Exclude<keyof Printer, 'exprs' | 'stmts' | 'types'>} name */
	const section = (name) => printers.flatMap((p) => p[name]?.(m, printing) ?? [])

	const tree = [
		'module',
		...typeDefinitions(printers, m),
		...(m.imports ?? []).map((i) => [
			'import',
			JSON.stringify(i.module),
			JSON.stringify(i.field),
			[
				'func',
				i.name, // imported name
				...typeClause(i.type),
				...i.params.map((t) => ['param', wat(t, m.heapNames)]),
				...resultClause(i.results, m.heapNames),
			],
		]),
		...section('tags'),
		...section('imports'),
		...section('memories'),
		...section('globals'),
		...section('elems'),
		...m.funcs.map((f) => [
			'func',
			f.name,
			...exportClause(f.exported),
			...typeClause(f.type),
			...f.params.map((p) => ['param', p.name, wat(p.type, m.heapNames)]),
			...resultClause(f.results, m.heapNames),
			...f.locals.map((l) => ['local', l.name, wat(l.type, m.heapNames)]),
			...printing.body(f.body),
		]),
		...section('data'),
	]
	return `${flat(tree)}\n`
}
