import * as ts from '#/ts/adapter.js'
import { SyntaxKind } from '#/ts/adapter.js'
import { asNullable, isNullable, nonNull, refType } from '#/refs.js'
import { bareName, isValue, wasmName } from '#/names.js'
import { lowerAll, lowerValue } from '#/lower/core.js'
import {
	INVALID,
	bare,
	heapNameIn,
	op,
	packedOf,
	stateOf,
	symbolOf,
	unsupported,
} from '#/lower/context.js'

import { printer } from './print.js'

/**
 * @import {Field} from '#/features/refs/types.d.ts'
 * @import {
 *   Expr,
 *   Feature,
 *   LowerContext,
 *   RefType,
 *   ValType
 * } from '#/types.d.ts'
 */

/**
 * What structs keeps while it lowers a file
 *
 * @param {LowerContext} c
 */
const used = (c) =>
	stateOf(c, structs, () => ({
		/** The fields of each struct class, read once from its declaration */
		fields: /** @type {Map<ts.Node, Field[]>} */ (new Map()),
		/** The struct of each type name in the file, found when first asked for */
		named: /** @type {Map<string, ts.Symbol> | undefined} */ (undefined),
		/** `lineage` of each type name, once worked out */
		chains: /** @type {Map<string, string[]>} */ (new Map()),
	}))

/**
 * The declaration of the struct an interface extends, if it extends one.
 *
 * @param {LowerContext} c
 * @param {ts.InterfaceDeclaration} decl
 */
function parentsOf(c, decl) {
	/** @type {ts.InterfaceDeclaration[]} */
	const parents = []
	const clause = decl.heritageClauses?.find((h) => h.token === SyntaxKind.ExtendsKeyword)
	for (const type of clause?.types ?? []) {
		const symbol = symbolOf(c, type.expression)
		if (!symbol || !c.project.isStruct(symbol)) continue
		for (const handle of symbol.declarations) {
			const parent = handle.resolve()
			if (parent && ts.isInterfaceDeclaration(parent)) parents.push(parent)
		}
	}
	return parents
}

/**
 * The fields of a struct: those of the struct it extends, then its own
 *
 * @param {LowerContext} c
 * @param {ts.InterfaceDeclaration} decl
 * @param {boolean} [report]
 */
function structFields(c, decl, report = false) {
	const cached = used(c).fields.get(decl)
	if (cached && !report) return cached
	const { checker } = c.project

	const [parent, ...others] = parentsOf(c, decl)
	if (report && others.length) {
		c.report(decl.heritageClauses?.[0] ?? decl, 'a struct extends at most one other struct')
	}
	/** @type {Field[]} */
	const fields = parent ? [...structFields(c, parent)] : []
	const inherited = new Set(fields.map((f) => f.name))

	for (const member of decl.members) {
		if (!ts.isPropertySignatureDeclaration(member)) {
			if (report) c.report(member, 'a struct has only fields: write `name: Type`')
			continue
		}
		const readonly = ts.hasModifier(member, SyntaxKind.ReadonlyKeyword)
		const name = ts.isIdentifier(member.name) ? wasmName(member.name.text) : '$'
		if (report) {
			if (!ts.isIdentifier(member.name)) {
				c.report(member, 'a struct field must be a plain `name: Type`')
			} else if (member.postfixToken) {
				c.report(member, 'a struct field cannot be optional')
			} else if (inherited.has(name)) {
				c.report(member, `'${member.name.text}' is already a field of the struct it extends`)
			}
		}

		// the written type, so that an optional field does not include `undefined`
		const fieldType = member.type && checker.getTypeFromTypeNode(member.type)
		const type = c.project.wasmTypeOf(fieldType)
		if (isValue(type)) {
			fields.push({ name, type, mutable: !readonly, packed: packedOf(c, member.type) })
		} else {
			if (report) {
				const shown = fieldType ? checker.typeToString(fieldType) : 'unknown'
				c.report(member.type ?? member, `field type '${shown}' is not a WASM type`)
			}
			fields.push({ name, type: 'i32', mutable: !readonly })
		}
	}
	used(c).fields.set(decl, fields)
	return fields
}

/**
 * The struct a symbol names, read from its declaration
 *
 * @param {LowerContext} c
 * @param {ts.Node} node Where to report a struct that cannot be used
 * @param {ts.Symbol} symbol
 */
function structInfo(c, node, symbol) {
	for (const handle of symbol.declarations) {
		const decl = handle.resolve()
		if (!decl || !ts.isInterfaceDeclaration(decl)) continue
		if (decl.getSourceFile().fileName !== c.file.fileName) {
			unsupported(c, node, 'using structs from other files')
			return
		}
		return { name: heapNameIn(c, c.project.heapId(symbol)), fields: structFields(c, decl) }
	}
}

/**
 * @param {LowerContext} c
 * @param {ts.Node} decl
 */
function lowerStruct(c, decl) {
	const node = /** @type {ts.InterfaceDeclaration} */ (decl)
	const symbol = symbolOf(c, node.name)
	if (symbol && c.project.isArray(symbol)) return false
	if (!symbol || !c.project.isStruct(symbol)) {
		unsupported(c, node, 'interfaces')
		return
	}
	if (ts.hasModifier(node, SyntaxKind.ExportKeyword)) {
		c.report(node, 'a struct cannot be exported')
	}
	if (ts.hasModifier(node, SyntaxKind.DeclareKeyword)) unsupported(c, node, 'declared structs')
	if (node.typeParameters) unsupported(c, node, 'generic structs')
	const [parent] = parentsOf(c, node)
	if (parent && parent.getSourceFile().fileName !== c.file.fileName) {
		unsupported(c, node, 'extending a struct from another file')
	}
	const parentSymbol = parent && symbolOf(c, parent.name)
	;(c.module.structs ??= []).push({
		name: heapNameIn(c, c.project.heapId(symbol)),
		parent: parentSymbol && heapNameIn(c, c.project.heapId(parentSymbol)),
		fields: structFields(c, node, true),
		node,
	})
}

/**
 * A struct and the structs it extends, nearest first
 *
 * @param {LowerContext} c
 * @param {string} name The type name of a struct. Another type extends nothing.
 */
function lineage(c, name) {
	const state = used(c)
	if (!state.named) {
		state.named = new Map()
		for (const statement of c.file.statements) {
			if (!ts.isInterfaceDeclaration(statement)) continue
			const symbol = symbolOf(c, statement.name)
			if (symbol && c.project.isStruct(symbol)) state.named.set(c.project.heapId(symbol), symbol)
		}
	}
	let chain = state.chains.get(name)
	if (!chain) {
		const symbol = state.named.get(name)
		chain = symbol ? c.project.lineage(symbol).map((s) => c.project.heapId(s)) : [name]
		state.chains.set(name, chain)
	}
	return chain
}

/**
 * The nearest struct that both references are, which is nullable if either is
 *
 * @param {LowerContext} c
 * @param {ValType} a
 * @param {ValType} b
 * @returns {ValType | undefined}
 */
function joinStructs(c, a, b) {
	const down = lineage(c, nonNull(b))
	const common = /** @type {RefType | undefined} */ (
		lineage(c, nonNull(a)).find((name) => down.includes(name))
	)
	if (!common) return
	return isNullable(a) || isNullable(b) ? asNullable(common) : common
}

/**
 * The struct a call is about, from its explicit type argument: `Struct.create<Point>(...)`
 *
 * @param {LowerContext} c
 * @param {ts.CallExpression} node
 * @param {string} form How the call is written, to say what is missing
 */
function structArgument(c, node, form) {
	const [arg] = node.typeArguments ?? []
	if (!arg) {
		c.report(node, `\`${form}\` needs the type argument: \`${form}<Name>(...)\``)
		return
	}
	// anything but a struct is TypeScript's to report, since the type parameter has to extend `Struct`
	const struct = c.project.structOf(c.project.checker.getTypeFromTypeNode(arg))
	if (!struct || struct.nullable) return
	const info = structInfo(c, node, struct.symbol)
	return info && { symbol: struct.symbol, info }
}

/**
 * @param {LowerContext} c
 * @param {ts.CallExpression} node
 */
function lowerCreate(c, node) {
	const target = structArgument(c, node, 'Struct.create')
	if (!target) return INVALID
	// no argument is only for a struct with no fields. More than one is TypeScript's to report.
	const [arg] = node.arguments
	if (arg && !ts.isObjectLiteralExpression(arg)) {
		return c.report(arg, 'a struct is made from an object literal')
	}
	const { symbol, info } = target

	let ok = true
	/** @type {(Expr | undefined)[]} */
	const given = info.fields.map(() => undefined)
	let next = 0
	for (const prop of arg?.properties ?? []) {
		// `{ x: value }` and the shorthand `{ x }`
		const shorthand = ts.isShorthandPropertyAssignment(prop)
		if (!(shorthand || ts.isPropertyAssignment(prop)) || !ts.isIdentifier(prop.name)) {
			c.report(prop, 'write each field as `name: value`')
			ok = false
			continue
		}
		const name = wasmName(prop.name.text)
		const at = info.fields.findIndex((f) => f.name === name)
		// a name that is no field is TypeScript's to report
		if (at >= 0 && at < next) {
			// once is enough: after one is out of place the ones after it are too
			if (ok) c.report(prop, `fields must be in declaration order`)
			ok = false
		} else if (at >= 0) {
			next = at + 1
		}
		const value = lowerValue(c, shorthand ? prop.name : prop.initializer)
		if (value.kind === 'invalid') {
			ok = false
		} else if (at >= 0 && !given[at]) {
			given[at] = value
		}
	}
	if (!ok) return INVALID

	const args = given.filter((e) => e !== undefined)
	const missing = info.fields.find((_, i) => !given[i])
	if (missing) {
		return c.report(arg ?? node, `'${bareName(missing.name)}' is missing: every field is needed`)
	}
	return op([refType(c.project.heapId(symbol), false)], 'struct.new', args, [info.name])
}

/**
 * The struct of an expression and one of its fields.
 *
 * @param {LowerContext} c
 * @param {ts.Node} node Where to report
 * @param {ts.Expression} obj
 * @param {string} fieldName
 */
function fieldTarget(c, node, obj, fieldName) {
	const struct = c.project.structOfNode(obj)
	const info = struct && structInfo(c, node, struct.symbol)
	const name = wasmName(fieldName)
	const field = info?.fields.find((f) => f.name === name)
	return info && field && { struct: info.name, field }
}

/**
 * The read of a field: `struct.get`
 *
 * @param {LowerContext} c
 * @param {ts.Node} node Where to report
 * @param {ts.Expression} obj
 * @param {string} fieldName
 * @param {'s' | 'u'} [sign]
 */
export function readField(c, node, obj, fieldName, sign) {
	const target = fieldTarget(c, node, obj, fieldName)
	const value = target && lowerValue(c, obj)
	if (!target || !value || value.kind === 'invalid') return INVALID
	const { struct, field } = target
	if (sign && !field.packed) {
		return c.report(node, `'${bareName(field.name)}' is not a packed field`)
	}
	const extend = sign ?? field.packed?.sign
	return op(
		[field.type],
		`struct.get${extend ? `_${extend}` : ''}`,
		[bare(value)],
		[struct, field.name],
	)
}

/**
 * The write of a field: `struct.set`
 *
 * @param {LowerContext} c
 * @param {ts.Node} node Where to report
 * @param {ts.Expression} obj
 * @param {string} fieldName
 * @param {ts.Expression} valueNode
 */
export function writeField(c, node, obj, fieldName, valueNode) {
	const target = fieldTarget(c, node, obj, fieldName)
	const args = lowerAll(c, [obj, valueNode])
	if (!target || !args) return INVALID
	const [value, assigned] = args
	return op([], 'struct.set', [bare(value), assigned], [target.struct, target.field.name])
}

/**
 * The field a `struct.get` or `struct.set` names.
 *
 * @param {LowerContext} c
 * @param {ts.CallExpression} node
 */
function fieldNameOf(c, node) {
	const [obj, nameArg] = node.arguments
	// a missing argument, or one that is not a struct, is TypeScript's to report
	if (!obj || !nameArg || !c.project.structOfNode(obj)) return
	if (ts.isStringLiteral(nameArg) || ts.isNoSubstitutionTemplateLiteral(nameArg)) {
		return nameArg.text
	}
	c.report(nameArg, 'the field is written as a string literal: `struct.get(p, "x")`')
}

/**
 * `struct.get(p, 'x')`. `struct.get_s` and `struct.get_u` read a packed field
 *
 * @param {'s' | 'u'} [sign]
 * @returns {(c: LowerContext, node: ts.CallExpression) => Expr}
 */
const lowerGet = (sign) => (c, node) => {
	const name = fieldNameOf(c, node)
	// the number of arguments is TypeScript's to report
	if (name === undefined || node.arguments.length !== 2) return INVALID
	return readField(c, node, node.arguments[0], name, sign)
}

/**
 * `struct.set(p, 'x', value)`
 *
 * @param {LowerContext} c
 * @param {ts.CallExpression} node
 */
function lowerSet(c, node) {
	const name = fieldNameOf(c, node)
	if (name === undefined || node.arguments.length !== 3) return INVALID
	return writeField(c, node, node.arguments[0], name, node.arguments[2])
}

/** @param {LowerContext} c */
function rejectPackedUses(c) {
	/** @param {ts.Node} node */
	const visit = (node) => {
		if (ts.isTypeReferenceNode(node) && packedOf(c, node)) {
			const p = node.parent
			const field = p.kind === SyntaxKind.PropertySignature && ts.isInterfaceDeclaration(p.parent)
			const element = ts.isExpressionWithTypeArguments(p) && ts.isHeritageClause(p.parent)
			if (!field && !element) {
				c.report(node, `'${node.getText()}' is not valid as a value`)
			}
		}
		node.forEachChild(visit)
	}
	visit(c.file)
}

/** @type {Feature} */
export const structs = {
	name: 'structs',
	requires: ['refs'],
	printer,
	declarations: [[SyntaxKind.InterfaceDeclaration, lowerStruct]],
	calls: [
		['Struct.create', { value: lowerCreate, constant: true }],
		['struct.get', { value: lowerGet(undefined) }],
		['struct.get_s', { value: lowerGet('s') }],
		['struct.get_u', { value: lowerGet('u') }],
		['struct.set', { value: lowerSet }],
	],
	hooks: {
		join: joinStructs,
		finish: rejectPackedUses,
		field(c, node) {
			const obj = node.expression
			if (c.project.structOfNode(obj)) return readField(c, node, obj, node.name.text)
		},
		assignField(c, left, right, out) {
			if (!c.project.structOfNode(left.expression)) return false
			const expr = writeField(c, left, left.expression, left.name.text, right)
			if (expr.kind !== 'invalid') out.push({ kind: 'expr', expr })
			return true
		},
	},
}
