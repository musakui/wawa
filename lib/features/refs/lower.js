import * as ts from '#/ts/adapter.js'
import {
	ANY_REF,
	EXTERN_REF,
	FUNC_REF,
	I31_REF,
	isNullable,
	isRef,
	nonNull,
	refType,
} from '#/refs.js'
import { bareName } from '#/names.js'
import { wat } from '#/print/clauses.js'
import { lowerAll } from '#/lower/core.js'
import {
	INVALID,
	heapNameIn,
	isSubtype,
	op,
	otherFile,
	raw,
	sameRef,
	showType,
	sigOf,
	typeList,
} from '#/lower/context.js'

/**
 * @import {
 *   Expr,
 *   Feature,
 *   LowerContext,
 *   RefType,
 *   ValidExpr
 * } from '#/types.d.ts'
 */

/**
 * A reference that is used where another type is wanted.
 *
 * @param {LowerContext} c
 * @param {ts.Node} node
 * @param {ValidExpr} e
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
	return c.report(node, `type mismatch (${showType(c, actual)}, expected ${showType(c, expected)})`)
}

/**
 * `null`, which takes the nullable ref type of where it is used
 *
 * @param {LowerContext} c
 * @param {ts.Node} node
 */
function lowerNull(c, node) {
	const expected = ts.isExpression(node) ? c.project.checker.getContextualType(node) : undefined
	const heap = c.project.refOf(expected)
	const builtin = c.project.builtinRefOf(expected)
	const id = heap?.nullable
		? c.project.heapId(heap.symbol)
		: builtin?.nullable
			? builtin.id
			: undefined
	if (!id) return c.report(node, '`null` needs a nullable ref')
	return /** @type {Expr} */ ({
		...raw([refType(id, true)], 'ref.null', [], [heapNameIn(c, id)]),
		constant: true,
	})
}

/**
 * The operands of a `ref.*` call, lowered
 *
 * @param {LowerContext} c
 * @param {ts.CallExpression} node
 */
function refOperands(c, node) {
	return lowerAll(c, node.arguments)
}

/**
 * `ref.is_null(x)`, as a value
 *
 * @param {LowerContext} c
 * @param {ts.CallExpression} node
 */
function lowerRefIsNull(c, node) {
	const args = refOperands(c, node)
	// the number of arguments is TypeScript's to report
	if (!args || args.length !== 1) return INVALID
	return op(['i32'], 'ref.is_null', args)
}

/**
 * @param {string} instruction
 * @param {RefType | 'i32'} result
 * @returns {(c: LowerContext, node: ts.CallExpression) => Expr}
 */
const lowerI31 = (instruction, result) => (c, node) => {
	const args = refOperands(c, node)
	if (!args || args.length !== 1) return INVALID
	return op([result], instruction, args)
}

/**
 * A reference as a reference to a heap type above its own, which needs no instruction
 *
 * @param {RefType} heap
 * @param {string} form How the call is written, to say what is missing
 * @returns {(c: LowerContext, node: ts.CallExpression) => Expr}
 */
const lowerFrom = (heap, form) => (c, node) => {
	const args = refOperands(c, node)
	if (!args || args.length !== 1) return INVALID
	const [arg] = args
	if (arg.kind !== 'op') return c.report(node, `\`${form}\` needs a reference`)
	return { ...arg, type: [refType(heap, isNullable(arg.type[0]))] }
}

/**
 * A conversion between `anyref` and `externref`, which leaves a null a null
 *
 * @param {RefType} heap What it converts to
 * @param {string} instruction
 * @returns {(c: LowerContext, node: ts.CallExpression) => Expr}
 */
const lowerConvert = (heap, instruction) => (c, node) => {
	const args = refOperands(c, node)
	if (!args || args.length !== 1) return INVALID
	const [arg] = args
	return op([refType(heap, isNullable(arg.type[0]))], instruction, args)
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
 * The type a `ref.test` or `ref.cast` is about, from its explicit type argument: `ref.cast<Dog>(a)`
 *
 * @param {LowerContext} c
 * @param {ts.CallExpression} node
 * @param {string} form How the call is written, to say what is missing
 */
function castTarget(c, node, form) {
	const [arg] = node.typeArguments ?? []
	if (!arg) {
		c.report(node, `\`${form}\` needs the type argument: \`${form}<Name>(...)\``)
		return
	}
	// anything but a reference type is TypeScript's to report, since the type parameter has to be one
	const type = c.project.checker.getTypeFromTypeNode(arg)
	// a test or a cast is for a reference that is not null, as a null is nothing of any type
	const wasm = c.project.wasmTypeOf(type)
	if (wasm === I31_REF) return I31_REF
	// a function type is a reference type of its own
	const sig = sigOf(c, wasm)
	if (sig) return sig.id
	const heap = c.project.refOf(type)
	if (!heap || heap.nullable) return
	for (const handle of heap.symbol.declarations) {
		const decl = handle.resolve()
		if (decl && otherFile(c, decl, node, 'types')) return
	}
	return refType(c.project.heapId(heap.symbol), false)
}

/**
 * The operand of `ref.test` and `ref.cast`, and the type it is tested for or cast to
 *
 * @param {LowerContext} c
 * @param {ts.CallExpression} node
 * @param {'test' | 'cast'} name
 */
function castOperands(c, node, name) {
	const type = castTarget(c, node, `ref.${name}`)
	const args = refOperands(c, node)
	// the number of arguments is TypeScript's to report
	if (!type || !args || args.length !== 1) return
	return { type, obj: args[0] }
}

/**
 * `ref.cast<Dog>(a)`: `a` as a `Dog`, or a trap if it is null or not one
 *
 * @param {LowerContext} c
 * @param {ts.CallExpression} node
 */
function lowerRefCast(c, node) {
	const cast = castOperands(c, node, 'cast')
	if (!cast) return INVALID
	// the operand has been cast already when TypeScript knows it to be that type
	if (cast.obj.kind === 'op' && cast.obj.op === 'ref.cast' && cast.obj.type[0] === cast.type) {
		return cast.obj
	}
	return op([cast.type], 'ref.cast', [cast.obj], [wat(cast.type, c.module.heapNames)])
}

/**
 * `ref.test<Dog>(a)`: an `i32` for whether `a` is a `Dog`, which a null is not
 *
 * @param {LowerContext} c
 * @param {ts.CallExpression} node
 */
function lowerRefTest(c, node) {
	const test = castOperands(c, node, 'test')
	return test ? op(['i32'], 'ref.test', [test.obj], [wat(test.type, c.module.heapNames)]) : INVALID
}

/**
 * `ref.as_non_null(x)`: `x`, or a trap if it is null
 *
 * @param {LowerContext} c
 * @param {ts.CallExpression} node
 */
function lowerRefAsNonNull(c, node) {
	const args = refOperands(c, node)
	if (!args || args.length !== 1) return INVALID
	const [t] = args[0].type
	if (!isRef(t)) return c.report(node, '`ref.as_non_null` needs a reference')
	return op([nonNull(t)], 'ref.as_non_null', args)
}

/** @type {Feature} */
export const refs = {
	name: 'refs',
	expressions: [[ts.SyntaxKind.NullKeyword, lowerNull]],
	calls: [
		['ref.eq', { value: lowerRefEq }],
		['ref.cast', { value: lowerRefCast }],
		['ref.test', { value: lowerRefTest }],
		['ref.is_null', { value: lowerRefIsNull }],
		['ref.as_non_null', { value: lowerRefAsNonNull }],
		['externref.convert_any', { value: lowerConvert(EXTERN_REF, 'extern.convert_any') }],
		['anyref.convert_extern', { value: lowerConvert(ANY_REF, 'any.convert_extern') }],
		['anyref.from', { value: lowerFrom(ANY_REF, 'anyref.from') }],
		['funcref.from', { value: lowerFrom(FUNC_REF, 'funcref.from') }],
		['i31ref.from', { value: lowerI31('ref.i31', I31_REF), constant: true }],
		['i31ref.get_s', { value: lowerI31('i31.get_s', 'i32') }],
		['i31ref.get_u', { value: lowerI31('i31.get_u', 'i32') }],
	],
	hooks: {
		value: checkRef,
		/** Reject narrowing while unsupported */
		narrow(c, node, e) {
			if (!ts.isExpression(node)) return e
			const [declared] = e.type
			const [type] = typeList(c.project.typeOf(node))
			if (!isRef(declared) || !isRef(type) || type === declared) return e
			const name = node.getText()
			if (isNullable(declared) && !isNullable(type) && nonNull(declared) === type) {
				return c.report(node, `narrowing is not supported: use \`ref.as_non_null(${name})\``)
			}
			if (nonNull(type) !== nonNull(declared) && isSubtype(c, type, declared)) {
				const nn = nonNull(type)
				const display = bareName(c.project.heapNames.get(nn) ?? nn)
				return c.report(node, `narrowing is not supported: use \`ref.cast<${display}>(${name})\``)
			}
			return e
		},
	},
}
