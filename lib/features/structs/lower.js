import * as ts from '#/ts/adapter.js'
import { SyntaxKind } from '#/ts/adapter.js'
import { asNullable, isNullable, isRef, nonNull, refType } from '#/refs.js'
import { bareName, isValue, wasmName } from '#/names.js'

import { wat } from '#/print/clauses.js'

import { lowerAll, lowerValue } from '#/lower/core.js'
import {
	INVALID,
	bare,
	isSubtype,
	sameRef,
	op,
	packedOf,
	raw,
	sigOf,
	stateOf,
	symbolOf,
	typeList,
	unsupported,
} from '#/lower/context.js'

import { printer } from './print.js'

/**
 * @import {
 *   Expr,
 *   Feature,
 *   Invalid,
 *   LowerContext,
 *   Packed,
 *   RefType,
 *   Stmt,
 *   ValidExpr,
 *   ValType
 * } from '#/types.d.ts'
 */

/** @typedef {{ name: string; type: ValType; mutable: boolean; packed?: Packed }} Field */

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
 * The fields of a struct: those of the struct it extends, then its own in the order they are
 * written. The result is kept, and what is wrong with the struct is only reported when asked.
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
		return { name: wasmName(symbol.name), fields: structFields(c, decl) }
	}
}

/**
 * `interface Point extends Struct { readonly x: i32; y: i32 }`
 *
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
	;(c.module.structs ??= []).push({
		name: wasmName(node.name.text),
		parent: parent && wasmName(parent.name.text),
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
 * A reference that is used where another type is wanted. `null` and a variable that may be null are
 * left alone, since what they are is not known until they are used.
 *
 * @param {LowerContext} c
 * @param {ts.Node} node
 * @param {ValidExpr} e
 * @returns {Expr | undefined}
 */
function checkRef(c, node, e) {
	if (e.kind === 'op' && e.op === 'ref.null') return e
	const read = e.kind === 'op' && e.op === 'local.get'
	const actual = e.type[0]
	// a value that is not a WASM type is for the core to report
	if (!isRef(actual) || sigOf(c, actual) || !ts.isExpression(node)) return
	if (!read && !c.project.typeOf(node)) return
	const context = c.project.checker.getContextualType(node)
	const expected = context && c.project.wasmTypeOf(context)
	if (!isRef(expected) || isSubtype(c, actual, expected)) return e
	return c.report(node, `type mismatch (${actual}, expected ${expected})`)
}

/**
 * A use that TypeScript has narrowed. Nothing lowers that, so it is reported where the module would
 * otherwise be invalid: a reference it knows is not null is still nullable in WASM, and one it
 * knows is a struct below the one it was lowered to still is the wider one.
 *
 * @param {LowerContext} c
 * @param {ts.Node} node
 * @param {ValidExpr} e What the use reads, with its declared type
 * @returns {Expr}
 */
function rejectNarrowing(c, node, e) {
	if (!ts.isExpression(node)) return e
	const [declared] = e.type
	const [type] = typeList(c.project.typeOf(node))
	if (!isRef(declared) || !isRef(type) || type === declared) return e
	const name = node.getText()
	if (isNullable(declared) && !isNullable(type) && nonNull(declared) === type) {
		return c.report(
			node,
			`narrowing is not supported: '${name}' is not null here, so write \`ref.as_non_null(${name})\``,
		)
	}
	if (lineage(c, nonNull(type)).slice(1).includes(nonNull(declared))) {
		const nn = /** @type {RefType} */ (nonNull(type))
		const display = bareName(c.project.heapNames.get(nn) ?? nn)
		return c.report(
			node,
			`narrowing is not supported: '${name}' is ${display} here, so write \`ref.cast<${display}>(${name})\``,
		)
	}
	return e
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
		c.report(node, `\`${form}\` needs the struct as a type argument: \`${form}<Name>(...)\``)
		return
	}
	// anything but a struct is TypeScript's to report, since the type parameter has to extend `Struct`
	const struct = c.project.structOf(c.project.checker.getTypeFromTypeNode(arg))
	if (!struct || struct.nullable) return
	const info = structInfo(c, node, struct.symbol)
	return info && { symbol: struct.symbol, info }
}

/**
 * `Struct.create<Point>({ x: ..., y: ... })`. The fields are written in the order they are
 * declared, since that is the order their operands are evaluated in, and every one is needed.
 *
 * @param {LowerContext} c
 * @param {ts.CallExpression} node
 * @returns {Expr}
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
			if (ok) {
				const after = info.fields[next - 1]
				c.report(
					prop,
					`fields must be in declaration order ('${prop.name.text}' comes before '${bareName(after.name)}')`,
				)
			}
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
 * `null`, which takes the nullable ref type of where it is used
 *
 * @param {LowerContext} c
 * @param {ts.Node} node
 * @returns {Expr}
 */
function lowerNull(c, node) {
	const expected = ts.isExpression(node) ? c.project.checker.getContextualType(node) : undefined
	const struct = c.project.refOf(expected)
	if (!struct?.nullable) {
		return c.report(node, '`null` needs a nullable ref')
	}
	const type = [refType(c.project.heapId(struct.symbol), true)]
	return { ...raw(type, 'ref.null', [], [wasmName(struct.symbol.name)]), constant: true }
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
 * The read of a field: `struct.get`. A packed field is read as its type says, unless `sign` says
 * how to extend it.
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
		return c.report(
			node,
			`'${bareName(field.name)}' is not a packed field, so read it with \`struct.get\``,
		)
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
 * @param {'s' | 'u' | undefined} sign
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

/**
 * The operands of a `ref.*` call, lowered
 *
 * @param {LowerContext} c
 * @param {ts.CallExpression} node
 * @returns {Expr[] | undefined} Nothing if one of them is not valid
 */
function refOperands(c, node) {
	return lowerAll(c, node.arguments)
}

/**
 * `ref.is_null(x)`, as a value
 *
 * @param {LowerContext} c
 * @param {ts.CallExpression} node
 * @returns {Expr}
 */
function lowerRefIsNull(c, node) {
	const args = refOperands(c, node)
	// the number of arguments is TypeScript's to report
	if (!args || args.length !== 1) return INVALID
	return { kind: 'op', type: ['i32'], op: 'ref.is_null', args }
}

/**
 * `ref.eq(a, b)`, as a value
 *
 * @param {LowerContext} c
 * @param {ts.CallExpression} node
 */
function lowerRefEq(c, node) {
	const args = refOperands(c, node)
	if (!args || args.length !== 2) return INVALID
	return sameRef(c, node, args[0], args[1])
}

/**
 * The operand of `ref.test` and `ref.cast`, and the struct it is tested for or cast to
 *
 * @param {LowerContext} c
 * @param {ts.CallExpression} node
 * @param {'test' | 'cast'} name
 */
function castOperands(c, node, name) {
	const target = structArgument(c, node, `ref.${name}`)
	const args = refOperands(c, node)
	// the number of arguments is TypeScript's to report
	if (!target || !args || args.length !== 1) return
	return { type: refType(c.project.heapId(target.symbol), false), obj: args[0] }
}

/**
 * `ref.cast<Dog>(a)`: `a` as a `Dog`, or a trap if it is null or not one
 *
 * @param {LowerContext} c
 * @param {ts.CallExpression} node
 * @returns {Expr}
 */
function lowerRefCast(c, node) {
	const cast = castOperands(c, node, 'cast')
	if (!cast) return INVALID
	// the operand has been cast already when TypeScript knows it to be that struct
	if (cast.obj.kind === 'op' && cast.obj.op === 'ref.cast' && cast.obj.type[0] === cast.type) {
		return cast.obj
	}
	return op([cast.type], 'ref.cast', [cast.obj], [wat(cast.type, c.project.heapNames)])
}

/**
 * `ref.test<Dog>(a)`: an `i32` for whether `a` is a `Dog`, which a null is not
 *
 * @param {LowerContext} c
 * @param {ts.CallExpression} node
 */
function lowerRefTestCall(c, node) {
	const test = castOperands(c, node, 'test')
	return test ? op(['i32'], 'ref.test', [test.obj], [wat(test.type, c.project.heapNames)]) : INVALID
}

/**
 * `ref.as_non_null(x)`: `x`, or a trap if it is null
 *
 * @param {LowerContext} c
 * @param {ts.CallExpression} node
 * @returns {Expr}
 */
function lowerRefAsNonNull(c, node) {
	const args = refOperands(c, node)
	if (!args || args.length !== 1) return INVALID
	const [first] = args
	if (first.kind === 'invalid') return first
	const [type] = first.type
	if (!isRef(type)) return c.report(node, '`ref.as_non_null` needs a struct reference')
	return { kind: 'op', type: [nonNull(type)], op: 'ref.as_non_null', args }
}

/**
 * A packed type (`u8`, `s8`, `u16`, `s16`) says how a value is stored, and is an `i32` everywhere
 * else, so one written anywhere else says something that is not so.
 *
 * @param {LowerContext} c
 */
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
	printer,
	declarations: [[SyntaxKind.InterfaceDeclaration, lowerStruct]],
	expressions: [[SyntaxKind.NullKeyword, lowerNull]],
	calls: [
		['Struct.create', { value: lowerCreate, constant: true }],
		['struct.get', { value: lowerGet(undefined) }],
		['struct.get_s', { value: lowerGet('s') }],
		['struct.get_u', { value: lowerGet('u') }],
		['struct.set', { value: lowerSet }],
		['ref.eq', { value: lowerRefEq }],
		['ref.cast', { value: lowerRefCast }],
		['ref.test', { value: lowerRefTestCall }],
		['ref.is_null', { value: lowerRefIsNull }],
		['ref.as_non_null', { value: lowerRefAsNonNull }],
	],
	hooks: {
		join: joinStructs,
		narrow: rejectNarrowing,
		value: checkRef,
		finish: rejectPackedUses,
		/** `p.x` is `struct.get(p, 'x')` */
		field(c, node) {
			const { expression: obj } = node
			if (c.project.structOfNode(obj)) return readField(c, node, obj, node.name.text)
		},
		/** `p.x = v` is `struct.set(p, 'x', v)` */
		assignField(c, left, right, out) {
			if (!c.project.structOfNode(left.expression)) return false
			const set = writeField(c, left, left.expression, left.name.text, right)
			if (set.kind !== 'invalid') out.push({ kind: 'expr', expr: set })
			return true
		},
	},
}
