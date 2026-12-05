import { ENV, isRef, wat } from './names.js'

/**
 * @import {
 *   Expr,
 *   Module,
 *   Sexp,
 *   Stmt
 * } from './types'
 */

const WIDTH = 80

/** Lists that always break across lines when they have nested lists */
const BLOCKS = new Set([
	'module',
	'func',
	'block',
	'loop',
	'if',
	'then',
	'else',
	'try_table',
	'rec',
])

/** Nested lists that stay on their parent's first line */
const INLINE = new Set(['export', 'type', 'param', 'result', 'local', 'catch', 'catch_all'])

/** Lists whose nested lists are always on their own lines, even ones that could stay inline */
const STACKED = new Set(['module', 'rec'])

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
 * @param {Stmt[]} stmts
 * @returns {Sexp[]}
 */
const body = (stmts) => stmts.flatMap(stmt)

/** @param {{ min: number; max?: number }} mem */
const limits = (mem) => [String(mem.min), ...(mem.max === undefined ? [] : [String(mem.max)])]

/** @param {string} name */
const exportName = (name) => ['export', JSON.stringify(name)]

/**
 * Print a module as folded WAT
 *
 * @param {Module} m
 */
export function printModule(m) {
	const tree = [
		'module',
		...typeDefinitions(m),
		...m.imports.map((i) => [
			'import',
			JSON.stringify(i.module),
			JSON.stringify(i.field),
			[
				'func',
				i.name,
				...i.params.map((t) => ['param', wat(t)]),
				...(i.results.length ? [['result', ...i.results.map(wat)]] : []),
			],
		]),
		...m.memories
			.filter((mem) => mem.from)
			.map((mem) => [
				'import',
				JSON.stringify(mem.from?.module),
				JSON.stringify(mem.from?.field),
				['memory', mem.name, ...limits(mem)],
			]),
		...m.memories
			.filter((mem) => !mem.from)
			.map((mem) => [
				'memory',
				mem.name,
				...(mem.exported ? [exportName(mem.exported)] : []),
				...limits(mem),
			]),
		...m.tags.map((t) => [
			'tag',
			t.name,
			...(t.exported ? [exportName(t.exported)] : []),
			...(t.params.length ? [['param', ...t.params.map(wat)]] : []),
		]),
		...m.globals.map((g) => [
			'global',
			g.name,
			...(g.exported ? [exportName(g.exported)] : []),
			g.mutable ? ['mut', wat(g.type)] : wat(g.type),
			expr(g.init),
		]),
		...m.funcs.map((f) => [
			'func',
			f.name,
			...(f.exported ? [exportName(f.exported)] : []),
			...(f.type ? [['type', f.type]] : []),
			...f.params.map((p) => ['param', p.name, wat(p.type)]),
			...(f.results.length ? [['result', ...f.results.map(wat)]] : []),
			...f.locals.map((l) => ['local', l.name, wat(l.type)]),
			...body(f.body),
		]),
		...(m.refFuncs.length ? [['elem', 'declare', 'func', ...m.refFuncs]] : []),
	]
	return `${format(tree)}\n`
}

/**
 * The type definitions. When any type refers to a type they all share one `rec` group, since a type
 * can only refer to itself or to a later one from inside the group it is in.
 *
 * @param {Module} m
 * @returns {Sexp[]}
 */
function typeDefinitions(m) {
	const types = [
		...m.structs.map((s) => [
			'type',
			s.name,
			[
				'struct',
				...s.fields.map((f) => ['field', f.name, f.mutable ? ['mut', wat(f.type)] : wat(f.type)]),
			],
		]),
		...m.sigs.flatMap((s) => [
			[
				'type',
				s.name,
				[
					'func',
					['param', wat(ENV)],
					...s.params.map((p) => ['param', wat(p)]),
					...(s.result === 'void' ? [] : [['result', wat(s.result)]]),
				],
			],
			['type', s.closure, ['struct', ['field', '$f', wat(s.name)], ['field', '$env', wat(ENV)]]],
		]),
	]
	const linked = m.sigs.length || m.structs.some((s) => s.fields.some((f) => isRef(f.type)))
	return linked ? [['rec', ...types]] : types
}

/**
 * @param {Expr} e
 * @returns {Sexp}
 */
function expr(e) {
	switch (e.kind) {
		case 'struct.new':
			return ['struct.new', e.struct, ...e.args.map(expr)]
		case 'struct.get':
			return ['struct.get', e.struct, e.field, expr(e.obj)]
		case 'null':
			return ['ref.null', e.struct]
		case 'ref.func':
			return ['ref.func', e.func]
		case 'ref.cast':
			return ['ref.cast', wat(e.type[0]), expr(e.value)]
		case 'call_ref': {
			// the environment is passed first and the code comes last, so the value is used twice
			const value = e.temp ? ['local.tee', e.temp, expr(e.callee)] : expr(e.callee)
			const again = e.temp ? ['local.get', e.temp] : expr(e.callee)
			return [
				'call_ref',
				e.sig,
				['struct.get', e.closure, '$env', value],
				...e.args.map(expr),
				['struct.get', e.closure, '$f', again],
			]
		}
		case 'const':
			return [`${e.type[0]}.const`, number(e.value)]
		case 'v128const':
			return ['v128.const', e.shape, ...e.lanes.map(number)]
		case 'local':
			return ['local.get', e.name]
		case 'global':
			return ['global.get', e.name]
		case 'op':
			return [
				e.op,
				...(e.mem ?? []),
				...(e.attrs ?? []),
				...(e.imms ?? []).map(String),
				...e.args.map(expr),
			]
		case 'call':
			return ['call', e.func, ...e.args.map(expr)]
		case 'if':
			return [
				'if',
				['result', ...e.type.map(wat)],
				expr(e.cond),
				['then', expr(e.consequent)],
				['else', expr(e.alternate)],
			]
		case 'tuple':
			throw new Error('internal error: a tuple can only be returned')
		case 'invalid':
			throw new Error('internal error: invalid IR reached the printer')
	}
}

/**
 * One statement is one instruction, except where several values are on the stack at once. Those are
 * the only places the output is not purely tree-shaped.
 *
 * @param {Stmt} s
 * @returns {Sexp[]}
 */
function stmt(s) {
	switch (s.kind) {
		case 'destructure':
			// the last result is on top of the stack, so take them off in reverse
			return [
				expr(s.value),
				...s.targets.toReversed().map((t) => (t ? ['local.set', t] : ['drop'])),
			]
		case 'expr': {
			// values nobody uses have to come off the stack
			if (s.expr.kind === 'invalid') return [expr(s.expr)]
			const { length } = s.expr.type
			if (length === 1) return [['drop', expr(s.expr)]]
			return [expr(s.expr), ...Array.from({ length }, () => ['drop'])]
		}
		default:
			return [stmtOne(s)]
	}
}

/**
 * @param {Exclude<Stmt, { kind: 'destructure' | 'expr' }>} s
 * @returns {Sexp}
 */
function stmtOne(s) {
	switch (s.kind) {
		case 'set':
			return [`${s.scope}.set`, s.name, expr(s.value)]
		case 'struct.set':
			return ['struct.set', s.struct, s.field, expr(s.obj), expr(s.value)]
		case 'return':
			if (!s.value) return ['return']
			return s.value.kind === 'tuple'
				? ['return', ...s.value.items.map(expr)]
				: ['return', expr(s.value)]
		case 'if':
			return [
				'if',
				expr(s.cond),
				['then', ...body(s.consequent)],
				...(s.alternate.length ? [['else', ...body(s.alternate)]] : []),
			]
		case 'loop':
		case 'block':
			return [s.kind, s.label, ...body(s.body)]
		case 'br':
			return s.cond ? ['br_if', s.label, expr(s.cond)] : ['br', s.label]
		case 'unreachable':
			return ['unreachable']
		case 'throw':
			return ['throw', s.tag, ...s.args.map(expr)]
		case 'try': {
			// One `try` becomes nested blocks, since `try_table` clauses branch
			// to a label with the payload on the stack.

			const after = `$after${s.id}`
			const catchAllLabel = `$catchall${s.id}`

			/** @param {number} k */
			const label = (k) => `$catch${s.id}_${k}`

			/** @type {Sexp[]} */
			const clauses = s.handlers.map((h, k) => ['catch', h.tag, label(k)])

			if (s.catchAll) clauses.push(['catch_all', catchAllLabel])

			/** @type {Sexp[]} */
			let seq = [
				['try_table', ...clauses, ...body(s.body)],
				['br', after],
			]

			s.handlers.forEach((h, k) => {
				const result = h.locals.length ? [['result', ...h.locals.map((l) => wat(l.type))]] : []
				// the last payload value is on top of the stack, so store them in reverse
				const store = h.locals.toReversed().map((l) => ['local.set', l.name])
				seq = [['block', label(k), ...result, ...seq], ...store, ...body(h.body), ['br', after]]
			})

			if (s.catchAll) seq = [['block', catchAllLabel, ...seq], ...body(s.catchAll)]

			return ['block', after, ...seq]
		}
	}
}

/**
 * Lay an s-expression out as indented folded WAT
 *
 * @param {Sexp} node
 * @param {string} indent
 * @returns {string}
 */
function format(node, indent = '') {
	if (isStr(node)) return node
	const [head, ...rest] = node
	const forced = isStr(head) && BLOCKS.has(head) && rest.some(Array.isArray)
	const one = forced ? undefined : flatWithin(node, WIDTH - indent.length * 4)
	if (one !== undefined) return one

	const lead = isStr(head) ? [head] : []
	let i = 0
	for (; i < rest.length; i++) {
		const child = rest[i]
		if (isStr(child)) {
			lead.push(child)
		} else if (isStr(child[0]) && INLINE.has(child[0]) && !(isStr(head) && STACKED.has(head))) {
			lead.push(flat(child))
		} else {
			break
		}
	}
	const inner = `${indent}\t`
	const lines = rest.slice(i).map((child) => `${inner}${format(child, inner)}`)
	return lines.length
		? `(${lead.join(' ')}\n${lines.join('\n')}\n${indent})`
		: `(${lead.join(' ')})`
}

/**
 * A node on one line, or undefined if that takes more than `room` characters. It stops measuring as
 * soon as the room runs out, so a long subtree is not flattened just to find out it is long.
 *
 * @param {Sexp} node
 * @param {number} room
 * @returns {string | undefined}
 */
function flatWithin(node, room) {
	if (isStr(node)) return node.length <= room ? node : undefined
	let out = '('
	for (let i = 0; i < node.length; i++) {
		const sep = i ? 1 : 0
		// keep a character for the closing paren
		const part = flatWithin(node[i], room - out.length - sep - 1)
		if (part === undefined) return
		out += (sep ? ' ' : '') + part
	}
	out += ')'
	return out.length <= room ? out : undefined
}
