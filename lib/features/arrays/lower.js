import * as ts from '#/ts/adapter.js'
import { SyntaxKind } from '#/ts/adapter.js'
import { isNullable, isRef, refType } from '#/refs.js'
import { isValue, wasmName } from '#/names.js'

import { lowerAll } from '#/lower/core.js'
import {
	INVALID,
	bare,
	fitsSegment,
	op,
	packedOf,
	parseArg,
	symbolOf,
	unsupported,
} from '#/lower/context.js'

import { printer } from './print.js'

/**
 * @import {
 *   Expr,
 *   Feature,
 *   LowerContext,
 *   Packed,
 *   ValType
 * } from '#/types.d.ts'
 */

/**
 * The element of an array, and whether it can be assigned, read from the `Arr<E>` or `ConstArr<E>`
 *
 * @param {LowerContext} c
 * @param {ts.InterfaceDeclaration} decl
 * @param {boolean} [report] Whether to report what is wrong with it.
 * @returns {{ elem: ValType; packed?: Packed; mutable: boolean }}
 */
function elementOf(c, decl, report = false) {
	const clause = decl.heritageClauses?.find((h) => h.token === SyntaxKind.ExtendsKeyword)
	const base = clause?.types[0]
	const baseSymbol = base && symbolOf(c, base.expression)
	if (!base || !baseSymbol || !c.project.isIntrinsic(baseSymbol)) {
		if (report) c.report(clause ?? decl, 'an array extends `Arr<E>` or `ConstArr<E>` directly')
		return { elem: 'i32', mutable: true }
	}
	const mutable = baseSymbol.name === 'Arr'

	const arg = base.typeArguments?.[0]
	// `u8` and the rest are `i32` to TypeScript, and what was written says how they are stored
	const packed = packedOf(c, arg)
	if (packed) return { elem: 'i32', packed, mutable }

	const type = arg && c.project.checker.getTypeFromTypeNode(arg)
	const elem = c.project.wasmTypeOf(type)
	if (isValue(elem)) return { elem, mutable }
	if (report) {
		const shown = type ? c.project.checker.typeToString(type) : 'unknown'
		c.report(arg ?? base, `element type '${shown}' is not a WASM type`)
	}
	return { elem: 'i32', mutable }
}

/**
 * The array a symbol names, read from its declaration
 *
 * @param {LowerContext} c
 * @param {ts.Node} node Where to report an array that cannot be used
 * @param {ts.Symbol} symbol
 */
function arrayInfo(c, node, symbol) {
	for (const handle of symbol.declarations) {
		const decl = handle.resolve()
		if (!decl || !ts.isInterfaceDeclaration(decl)) continue
		if (decl.getSourceFile().fileName !== c.file.fileName) {
			unsupported(c, node, 'using arrays from other files')
			return
		}
		return { name: wasmName(symbol.name), ...elementOf(c, decl) }
	}
}

/**
 * `interface Bytes extends Arr<u8> {}`
 *
 * @param {LowerContext} c
 * @param {ts.Node} decl
 */
function lowerArray(c, decl) {
	const node = /** @type {ts.InterfaceDeclaration} */ (decl)
	const symbol = symbolOf(c, node.name)
	// what is not an array is for the feature that owns the interface to report
	if (!symbol || !c.project.isArray(symbol)) return false
	if (ts.hasModifier(node, SyntaxKind.ExportKeyword)) c.report(node, 'an array cannot be exported')
	if (ts.hasModifier(node, SyntaxKind.DeclareKeyword)) unsupported(c, node, 'declared arrays')
	if (node.typeParameters) unsupported(c, node, 'generic arrays')
	if (node.members.length)
		c.report(node.members[0], 'an array has no members: write `extends Arr<E> {}`')
	const { elem, packed, mutable } = elementOf(c, node, true)
	;(c.module.arrays ??= []).push({ name: wasmName(node.name.text), elem, packed, mutable, node })
}

/**
 * The array a call is about, from its explicit type argument: `array.new_default<Bytes>(n)`
 *
 * @param {LowerContext} c
 * @param {ts.CallExpression} node
 * @param {string} form How the call is written, to say what is missing
 */
function arrayArgument(c, node, form) {
	const [arg] = node.typeArguments ?? []
	if (!arg) {
		c.report(node, `\`${form}\` needs the array as a type argument: \`${form}<Name>(...)\``)
		return
	}
	// anything but an array is TypeScript's to report, since the type parameter has to be one
	const array = c.project.arrayOf(c.project.checker.getTypeFromTypeNode(arg))
	if (!array || array.nullable) return
	const info = arrayInfo(c, node, array.symbol)
	return info && { symbol: array.symbol, info }
}

/**
 * The array an argument is, as `array.get(a, i)` takes one
 *
 * @param {LowerContext} c
 * @param {ts.CallExpression} node
 * @param {number} at Which argument
 */
function arrayOperand(c, node, at) {
	const arg = node.arguments[at]
	// a missing or wrong argument is TypeScript's to report
	const array = arg && c.project.arrayOfNode(arg)
	return array && arrayInfo(c, arg, array.symbol)
}

/**
 * `array.new_default<Bytes>(length)`
 *
 * @param {LowerContext} c
 * @param {ts.CallExpression} node
 */
function lowerNewDefault(c, node) {
	const target = arrayArgument(c, node, 'array.new_default')
	const args = lowerAll(c, node.arguments)
	// the number of arguments is TypeScript's to report
	if (!target || !args || args.length !== 1) return INVALID
	const { symbol, info } = target
	if (isRef(info.elem) && !isNullable(info.elem)) {
		return c.report(node, 'the elements cannot be null, so they have no default: use `Arr.create`')
	}
	const type = [refType(c.project.heapId(symbol), false)]
	return op(type, 'array.new_default', [args[0]], [info.name])
}

/**
 * `Arr.create<Bytes>(value, length)`, which is `array.new`: `new` cannot be a name
 *
 * @param {LowerContext} c
 * @param {ts.CallExpression} node
 */
function lowerCreate(c, node) {
	const target = arrayArgument(c, node, 'Arr.create')
	const args = lowerAll(c, node.arguments)
	if (!target || !args || args.length !== 2) return INVALID
	const type = [refType(c.project.heapId(target.symbol), false)]
	return op(type, 'array.new', args, [target.info.name])
}

/**
 * `array.new_fixed<Bytes>(a, b, c)`
 *
 * @param {LowerContext} c
 * @param {ts.CallExpression} node
 */
function lowerNewFixed(c, node) {
	const target = arrayArgument(c, node, 'array.new_fixed')
	const args = lowerAll(c, node.arguments)
	if (!target || !args) return INVALID
	const type = [refType(c.project.heapId(target.symbol), false)]
	return op(type, 'array.new_fixed', args, [target.info.name, String(args.length)])
}

/**
 * `array.get(a, i)`. A packed element is read zero-extended or sign-extended, as its type says.
 *
 * @param {LowerContext} c
 * @param {ts.CallExpression} node
 * @returns {Expr}
 */
function lowerGet(c, node) {
	const info = arrayOperand(c, node, 0)
	const args = lowerAll(c, node.arguments)
	if (!info || !args || args.length !== 2) return INVALID
	const sign = info.packed ? `_${info.packed.sign}` : ''
	return op([info.elem], `array.get${sign}`, [bare(args[0]), args[1]], [info.name])
}

/**
 * `array.set(a, i, value)`
 *
 * @param {LowerContext} c
 * @param {ts.CallExpression} node
 * @returns {Expr}
 */
function lowerSet(c, node) {
	const info = arrayOperand(c, node, 0)
	const args = lowerAll(c, node.arguments)
	if (!info || !args || args.length !== 3) return INVALID
	const [obj, index, value] = args
	return op([], 'array.set', [bare(obj), index, value], [info.name])
}

/**
 * `array.fill(a, i, value, count)`
 *
 * @param {LowerContext} c
 * @param {ts.CallExpression} node
 * @returns {Expr}
 */
function lowerFill(c, node) {
	const info = arrayOperand(c, node, 0)
	const args = lowerAll(c, node.arguments)
	if (!info || !args || args.length !== 4) return INVALID
	const [obj, index, value, length] = args
	return op([], 'array.fill', [bare(obj), index, value, length], [info.name])
}

/**
 * `array.copy(dest, destIndex, source, sourceIndex, count)`
 *
 * @param {LowerContext} c
 * @param {ts.CallExpression} node
 * @returns {Expr}
 */
function lowerCopy(c, node) {
	const dest = arrayOperand(c, node, 0)
	const source = arrayOperand(c, node, 2)
	const args = lowerAll(c, node.arguments)
	if (!dest || !source || !args || args.length !== 5) return INVALID
	// `Arr<u8>` and `Arr<i32>` are the same type to TypeScript, but not to WASM. The sign is only
	// how an element is read, so `Arr<u8>` and `Arr<s8>` copy between each other.
	if (dest.elem !== source.elem || dest.packed?.storage !== source.packed?.storage) {
		return c.report(node, '`array.copy` needs arrays whose elements are stored the same way')
	}
	const [destObj, destIndex, sourceObj, sourceIndex, length] = args
	return op(
		[],
		'array.copy',
		[bare(destObj), destIndex, bare(sourceObj), sourceIndex, length],
		[dest.name, source.name],
	)
}

/**
 * The number of elements of an array: `array.len`
 *
 * @param {LowerContext} c
 * @param {ts.Expression} obj
 */
export function lengthOf(c, obj) {
	const array = c.project.arrayOfNode(obj)
	const info = array && arrayInfo(c, obj, array.symbol)
	const args = lowerAll(c, [obj])
	if (!info || !args) return INVALID
	return op(['i32'], 'array.len', [bare(args[0])])
}

/**
 * `array.len(a)`
 *
 * @param {LowerContext} c
 * @param {ts.CallExpression} node
 */
function lowerLen(c, node) {
	// the number of arguments is TypeScript's to report
	return node.arguments.length === 1 ? lengthOf(c, node.arguments[0]) : INVALID
}

/**
 * The bytes an element takes in a segment
 *
 * @type {Partial<Record<ValType, number>>}
 */
const WIDTHS = { i32: 4, f32: 4, i64: 8, f64: 8, v128: 16 }

/**
 * The bytes of one element, or nothing if the array cannot be read from a segment
 *
 * @param {LowerContext} c
 * @param {ts.Node} node
 * @param {{ elem: ValType; packed?: Packed }} info
 */
function elementSize(c, node, info) {
	if (info.packed) return info.packed.storage === 'i8' ? 1 : 2
	const width = Object.hasOwn(WIDTHS, info.elem) ? WIDTHS[info.elem] : undefined
	if (!width) c.report(node, 'a segment holds bytes, so the elements cannot be references')
	return width
}

/**
 * `array.new_data<Bytes>(segment, offset, length)`
 *
 * @param {LowerContext} c
 * @param {ts.CallExpression} node
 */
function lowerFromData(c, node) {
	const target = arrayArgument(c, node, 'array.new_data')
	const [segmentArg, offsetArg, lengthArg] = node.arguments
	if (!target || !segmentArg || !offsetArg || !lengthArg) return INVALID
	const segment = parseArg(c, 'segment', segmentArg, {})
	const args = lowerAll(c, [offsetArg, lengthArg])
	const size = elementSize(c, node, target.info)
	if (!segment || !args || !size) return INVALID
	const [offset, length] = args
	if (!fitsSegment(c, node, segment, offset, length, size)) return INVALID
	const type = [refType(c.project.heapId(target.symbol), false)]
	return op(type, 'array.new_data', [offset, length], [target.info.name, segment.name])
}

/**
 * `array.init_data(a, index, segment, offset, count)`
 *
 * @param {LowerContext} c
 * @param {ts.CallExpression} node
 * @returns {Expr}
 */
function lowerInitData(c, node) {
	const info = arrayOperand(c, node, 0)
	const [arrayArg, indexArg, segmentArg, offsetArg, countArg] = node.arguments
	if (!info || !arrayArg || !indexArg || !segmentArg || !offsetArg || !countArg) return INVALID
	const segment = parseArg(c, 'segment', segmentArg, {})
	const args = lowerAll(c, [arrayArg, indexArg, offsetArg, countArg])
	const size = elementSize(c, node, info)
	if (!segment || !args || !size) return INVALID
	const [obj, index, offset, length] = args
	if (!fitsSegment(c, node, segment, offset, length, size)) return INVALID
	return op([], 'array.init_data', [bare(obj), index, offset, length], [info.name, segment.name])
}

/** @type {Feature} */
export const arrays = {
	name: 'arrays',
	printer,
	// `null`, `ref.is_null` and the narrowing of a nullable reference are the structs' for both
	requires: ['structs'],
	declarations: [[SyntaxKind.InterfaceDeclaration, lowerArray]],
	calls: [
		['Arr.create', { value: lowerCreate, constant: true }],
		['array.new_fixed', { value: lowerNewFixed, constant: true }],
		['array.new_default', { value: lowerNewDefault, constant: true }],
		['array.new_data', { value: lowerFromData }],
		['array.init_data', { value: lowerInitData }],
		['array.len', { value: lowerLen }],
		['array.get', { value: lowerGet }],
		['array.set', { value: lowerSet }],
		['array.fill', { value: lowerFill }],
		['array.copy', { value: lowerCopy }],
	],
	hooks: {
		/** `a.length` is `array.len(a)` */
		field(c, node) {
			const { expression: obj } = node
			if (node.name.text === 'length' && c.project.arrayOfNode(obj)) return lengthOf(c, obj)
		},
	},
}
