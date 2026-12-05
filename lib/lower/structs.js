import * as ts from '#/ts/adapter.js'
import { SyntaxKind } from '#/ts/adapter.js'
import { bareName, isRef, nonNull, refType, wasmName } from '#/names.js'
import { INVALID, NO_REF_ACROSS, symbolOf, unsupported } from './context.js'
import { lowerValue } from './core.js'

/**
 * Structs: a class that extends `Struct<{ ... }>`, `new`, fields, `null` and `Struct.eq`.
 *
 * A struct is a GC reference. As a type it is non-null, and `P | null` is nullable. A null check is
 * only accepted as a condition, so that TypeScript's narrowing and lowering agree about when a
 * reference is non-null.
 */

/** @import {Symbol} from 'typescript/unstable/sync' */
/**
 * @import {
 *   Expr,
 *   Feature,
 *   Invalid,
 *   LowerContext,
 *   Stmt,
 *   ValType
 * } from '../types'
 */

/**
 * The fields of a struct class: the type literal in `extends Struct<{ ... }>`. Whatever is wrong
 * with a field is reported only when `report` is set, since uses of a struct read it again. A field
 * that is wrong still counts, as an `i32`, so the others keep their place.
 *
 * @param {LowerContext} c
 * @param {ts.ClassDeclaration} decl
 * @param {boolean} [report]
 */
function structFields(c, decl, report = false) {
	const { checker } = c.project
	const arg = ts.extendsClause(decl)?.types[0]?.typeArguments?.[0]
	const literal = arg && checker.getTypeFromTypeNode(arg)
	if (!arg || !literal) {
		if (report)
			c.report(decl, 'a struct needs its fields, e.g. `class P extends Struct<{ x: i32 }> {}`')
		return []
	}

	/** @type {{ name: string; type: ValType; mutable: boolean }[]} */
	const fields = []
	for (const prop of checker.getPropertiesOfType(literal)) {
		const member = prop.declarations[0]?.resolve()
		const name = wasmName(prop.name)
		if (!member || !ts.isPropertySignatureDeclaration(member) || member.postfixToken) {
			if (report)
				c.report(member ?? arg, 'a struct field must be written `name: Type`, with no `?`')
			fields.push({ name, type: 'i32', mutable: false })
			continue
		}

		const mutable = !ts.hasModifier(member, SyntaxKind.ReadonlyKeyword)
		const propType = checker.getTypeOfSymbol(prop)
		const type = c.project.wasmTypeOf(propType)
		if (!type || type === 'void') {
			if (report) {
				const shown = propType ? checker.typeToString(propType) : 'unknown'
				c.report(member.type ?? member, `field type '${shown}' is not a WASM type`)
			}
			fields.push({ name, type: 'i32', mutable })
		} else {
			fields.push({ name, type, mutable })
		}
	}
	return fields
}

/**
 * The struct a class symbol names, read from its declaration
 *
 * @param {LowerContext} c
 * @param {ts.Node} node Where to report a struct that cannot be used
 * @param {Symbol} symbol
 */
function structInfo(c, node, symbol) {
	for (const handle of symbol.declarations) {
		const decl = handle.resolve()
		if (!decl || !ts.isClassDeclaration(decl)) continue
		if (decl.getSourceFile().fileName !== c.file.fileName) {
			unsupported(c, node, 'using structs from other files')
			return
		}
		let fields = c.structFields.get(decl)
		if (!fields) c.structFields.set(decl, (fields = structFields(c, decl)))
		return { name: wasmName(symbol.name), fields }
	}
}

/**
 * `class Point extends Struct<{ x: i32; y: i32 }> {}`
 *
 * @param {LowerContext} c
 * @param {ts.Node} decl
 */
function lowerStruct(c, decl) {
	const node = /** @type {ts.ClassDeclaration} */ (decl)
	const symbol = node.name && symbolOf(c, node.name)
	if (!node.name || !symbol || !c.project.isStruct(symbol)) {
		unsupported(c, node, 'classes; a struct is `class Name extends Struct<{ ... }> {}`')
		return
	}
	if (ts.hasModifier(node, SyntaxKind.ExportKeyword)) {
		c.report(node, `a struct cannot be exported, since ${NO_REF_ACROSS.toLowerCase()}`)
	}
	if (ts.hasModifier(node, SyntaxKind.DeclareKeyword)) unsupported(c, node, 'declared structs')
	if (node.typeParameters) unsupported(c, node, 'generic structs')
	for (const clause of node.heritageClauses ?? []) {
		if (clause.token !== SyntaxKind.ExtendsKeyword) unsupported(c, clause, '`implements`')
	}
	for (const member of node.members) {
		c.report(member, 'a struct has no members; its fields go in the `Struct<{ ... }>` type')
	}
	c.module.structs.push({
		name: wasmName(node.name.text),
		fields: structFields(c, node, true),
		node,
	})
}

/**
 * `new Point({ x: ..., y: ... })`. The fields are written in the order they are declared, since
 * that is the order their operands are evaluated in.
 *
 * @param {LowerContext} c
 * @param {ts.Node} expr
 * @returns {Expr}
 */
function lowerNew(c, expr) {
	const node = /** @type {ts.NewExpression} */ (expr)
	const symbol = symbolOf(c, node.expression)
	if (!symbol || !c.project.isStruct(symbol))
		return unsupported(c, node, '`new` on anything but a struct')
	const [arg, ...rest] = node.arguments ?? []
	if (!arg || rest.length || !ts.isObjectLiteralExpression(arg)) {
		return c.report(
			node,
			'a struct is made from an object literal, e.g. `new P({ x: ..., y: ... })`',
		)
	}
	const info = structInfo(c, node, symbol)
	if (!info) return INVALID

	let ok = true
	/** @type {Expr[]} */
	const args = []
	arg.properties.forEach((prop, i) => {
		if (!ts.isPropertyAssignment(prop) || !ts.isIdentifier(prop.name)) {
			c.report(prop, 'write each field as `name: value`')
			ok = false
			return
		}
		const field = info.fields[i]
		if (!field || field.name !== wasmName(prop.name.text)) {
			const want = field ? `'${bareName(field.name)}'` : 'nothing more'
			c.report(prop, `fields are given once each, in declaration order (expected ${want})`)
			ok = false
		}
		const value = lowerValue(c, prop.initializer)
		if (value.kind === 'invalid') ok = false
		else args.push(value)
	})
	// a field left out is TypeScript's to report, since the argument must fit the fields' type
	if (!ok) return INVALID
	return { kind: 'struct.new', type: [refType(symbol.name, false)], struct: info.name, args }
}

/**
 * `null`, which takes the nullable struct type of where it is used
 *
 * @param {LowerContext} c
 * @param {ts.Node} node
 * @returns {Expr}
 */
function lowerNull(c, node) {
	const expected = ts.isExpression(node) ? c.project.checker.getContextualType(node) : undefined
	const struct = c.project.structOf(expected)
	if (!struct?.nullable) {
		return c.report(
			node,
			'`null` needs a nullable struct type to go with, e.g. `let p: P | null = null`',
		)
	}
	return {
		kind: 'null',
		type: [refType(struct.symbol.name, true)],
		struct: wasmName(struct.symbol.name),
	}
}

/**
 * A field of a struct, as read or written: `p.x`. Nothing when `p` is not a struct.
 *
 * @param {LowerContext} c
 * @param {ts.PropertyAccessExpression} node
 * @returns {Invalid
 * 	| { struct: string; field: { name: string; type: ValType; mutable: boolean }; obj: Expr }
 * 	| undefined}
 */
function fieldTarget(c, node) {
	const struct = c.project.structOfNode(node.expression)
	if (!struct) return
	const info = structInfo(c, node, struct.symbol)
	if (!info) return INVALID
	const name = wasmName(node.name.getText())
	const field = info.fields.find((f) => f.name === name)
	if (!field)
		return c.report(node.name, `'${node.name.getText()}' is not a field of ${struct.symbol.name}`)

	let obj = lowerValue(c, node.expression)
	if (obj.kind === 'invalid') return obj
	// the struct instructions take a nullable reference, and trap on null
	if (obj.kind === 'op' && obj.op === 'ref.as_non_null') obj = obj.args[0]
	return { struct: info.name, field, obj }
}

/**
 * `p.x`
 *
 * @param {LowerContext} c
 * @param {ts.PropertyAccessExpression} node
 * @returns {Expr | undefined}
 */
function lowerField(c, node) {
	const target = fieldTarget(c, node)
	if (!target) return
	if ('kind' in target) return target
	const { struct, field, obj } = target
	return { kind: 'struct.get', type: [field.type], struct, field: field.name, obj }
}

/**
 * `p.x = value`. Nothing is lowered, and false is returned, if `left` is not a struct field.
 *
 * @param {LowerContext} c
 * @param {ts.PropertyAccessExpression} left
 * @param {ts.Expression} right
 * @param {Stmt[]} out
 */
function lowerFieldSet(c, left, right, out) {
	if (!c.project.structOfNode(left.expression)) return false
	const target = fieldTarget(c, left)
	const value = lowerValue(c, right)
	if (!target || 'kind' in target || value.kind === 'invalid') return true
	if (!target.field.mutable) {
		c.report(
			left,
			`field '${left.name.getText()}' is \`readonly\`; remove the modifier from the struct to assign it`,
		)
		return true
	}
	out.push({
		kind: 'struct.set',
		struct: target.struct,
		field: target.field.name,
		obj: target.obj,
		value,
	})
	return true
}

/**
 * `x === null` and `x !== null`, the one comparison a reference has. It is a condition and not a
 * value, so that TypeScript's narrowing of `x` follows it.
 *
 * @param {LowerContext} c
 * @param {ts.Node} node
 * @returns {Expr | undefined}
 */
function lowerNullTest(c, node) {
	while (ts.isParenthesizedExpression(node)) node = node.expression
	if (!ts.isBinaryExpression(node)) return
	const { kind } = node.operatorToken
	const negate =
		kind === SyntaxKind.ExclamationEqualsEqualsToken || kind === SyntaxKind.ExclamationEqualsToken
	if (
		!negate &&
		kind !== SyntaxKind.EqualsEqualsEqualsToken &&
		kind !== SyntaxKind.EqualsEqualsToken
	)
		return
	const leftNull = node.left.kind === SyntaxKind.NullKeyword
	if (leftNull === (node.right.kind === SyntaxKind.NullKeyword)) return

	const subject = lowerValue(c, leftNull ? node.right : node.left)
	if (subject.kind === 'invalid') return subject
	if (!isRef(subject.type[0]))
		return c.report(node, 'only a struct reference can be compared with `null`')

	/** @type {Expr} */
	const isNull = { kind: 'op', type: ['i32'], op: 'ref.is_null', args: [subject] }
	return negate ? { kind: 'op', type: ['i32'], op: 'i32.eqz', args: [isNull] } : isNull
}

/**
 * `Struct.eq(a, b)`: whether two references are the same struct, not whether they hold equal
 * fields. `a === b` is not used for this, since it would be a second reading of `===` on structs.
 *
 * @param {LowerContext} c
 * @param {ts.CallExpression} node
 * @returns {Expr}
 */
function lowerStructEq(c, node) {
	// the number of arguments is TypeScript's to report
	if (node.arguments.length !== 2) return INVALID
	const [left, right] = node.arguments
	let ok = true
	/** @type {Expr[]} */
	const args = []
	for (const arg of [left, right]) {
		const isNull = arg.kind === SyntaxKind.NullKeyword
		if (!isNull && !c.project.structOfNode(arg)) {
			c.report(arg, '`Struct.eq` compares structs, and this is not one')
			ok = false
			continue
		}
		const value = lowerValue(c, arg)
		if (value.kind === 'invalid') ok = false
		else args.push(value)
	}
	if (!ok) return INVALID
	// the two may differ in nullability, but not in the struct they refer to
	if (args[0].kind === 'invalid' || args[1].kind === 'invalid') return INVALID
	if (nonNull(args[0].type[0]) !== nonNull(args[1].type[0])) {
		return c.report(node, '`Struct.eq` compares two references to the same struct type')
	}
	return { kind: 'op', type: ['i32'], op: 'ref.eq', args }
}

/** @type {Feature} */
export const structs = {
	name: 'structs',
	declarations: [[SyntaxKind.ClassDeclaration, lowerStruct]],
	expressions: [
		[SyntaxKind.NewExpression, lowerNew],
		[SyntaxKind.NullKeyword, lowerNull],
	],
	calls: [['Struct.eq', { value: lowerStructEq }]],
	hooks: {
		field: lowerField,
		assignField: lowerFieldSet,
		nullTest: lowerNullTest,
	},
}
