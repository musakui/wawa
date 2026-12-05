import { fileURLToPath } from 'node:url'
import {
	SyntaxKind,
	isClassDeclaration,
	isMethodDeclaration,
	isTypeReferenceNode,
} from 'typescript/unstable/ast'
import {
	API,
	SignatureKind,
	TypeFlags,
	isNumberLiteralType,
	isUnionType,
} from 'typescript/unstable/sync'
import { isRef, refType } from '#/names.js'
import { CONST, constShape, helperClasses, laneBases, namespaces, wasmTypes } from '#/intrinsics.js'

/**
 * @import {
 *   ClassDeclaration,
 *   Node,
 *   TypeNode
 * } from 'typescript/unstable/ast'
 */
/**
 * @import {
 *   Project,
 *   Symbol,
 *   Type
 * } from 'typescript/unstable/sync'
 */
/**
 * @import {
 *   Namespace,
 *   WasmType
 * } from '#/intrinsics.js'
 */
/**
 * @import {
 *   FuncSig,
 *   RefType,
 *   ValType
 * } from '#/types.js'
 */

/**
 * An immediate parameter: a literal at the call site, valid for `0` up to but excluding `count`
 *
 * @typedef {{ kind: 'immediate'; count: number }} Immediate
 */

/**
 * The trailing options literal of an instruction that uses memory. `memarg` lists the alignments in
 * bytes an `{ offset, align }` may use (none when it takes neither), and `memories` the options
 * that name a memory.
 *
 * @typedef {{ kind: 'memory'; memarg: readonly number[]; memories: readonly string[] }} MemArg
 */

/**
 * @typedef {object} Instruction
 * @property {(WasmType | Immediate | MemArg)[]} params The operands, in call order
 * @property {WasmType | 'void'} result What it leaves on the stack
 * @property {boolean} [memory] Whether it needs the module's memory
 */

/** @typedef {Record<Namespace, Record<string, Instruction>>} Instructions */

export * from 'typescript/unstable/ast'
export * from 'typescript/unstable/sync'

/** Absolute path of the intrinsic declarations, the source of truth for intrinsics */
export const intrinsicsPath = fileURLToPath(import.meta.resolve('../../types/intrinsics.d.ts'))
const globalsPath = fileURLToPath(import.meta.resolve('../../types/globals.d.ts'))

/**
 * @param {string} a
 * @param {string} b
 */
export const samePath = (a, b) => a.toLowerCase() === b.toLowerCase()

/**
 * @param {{ modifiers?: readonly Node[] }} n
 * @param {SyntaxKind} k
 */
export const hasModifier = (n, k) => !!n.modifiers?.some((m) => m.kind === k)

/**
 * The `extends` clause of a class
 *
 * @param {ClassDeclaration} decl
 */
export const extendsClause = (decl) =>
	decl.heritageClauses?.find((h) => h.token === SyntaxKind.ExtendsKeyword)

/**
 * The values of a number literal or a union of them, sorted. NaN stands for anything else.
 *
 * @param {Type} [type]
 */
const literalValues = (type) => {
	const members = type && isUnionType(type) ? type.getTypes() : [type]
	return members
		.map((t) => (t && isNumberLiteralType(t) ? t.value : Number.NaN))
		.toSorted((a, b) => a - b)
}

/**
 * Open a tsconfig project.
 *
 * @param {string} configPath Absolute path to the tsconfig.json
 * @param {string} [cwd]
 */
export const openProject = (configPath, cwd = process.cwd()) => {
	const api = new API({ cwd })
	/** @type {Project | undefined} */
	let project
	try {
		project = api.updateSnapshot({ openProjects: [configPath] }).getProjects()[0]
		if (!project) throw new Error(`could not open project: ${configPath}`)
	} catch (error) {
		api.close()
		throw error
	}

	const { program, checker, rootFiles } = project

	/** @type {WeakMap<Symbol, boolean>} */
	const intrinsicSymbols = new WeakMap()

	/** @type {WeakMap<Type, ValType | 'void' | undefined>} */
	const classified = new WeakMap()

	/** @type {WeakMap<Symbol, boolean>} */
	const structSymbols = new WeakMap()

	/**
	 * Whether a symbol is declared in `intrinsics.d.ts`
	 *
	 * @param {Symbol} [s]
	 */
	const isIntrinsic = (s) => {
		if (!s) return false
		let result = intrinsicSymbols.get(s)
		if (result === undefined) {
			result = s.declarations.some((d) => samePath(d.path, intrinsicsPath))
			intrinsicSymbols.set(s, result)
		}
		return result
	}

	/**
	 * Whether a symbol is a class that extends `Struct`
	 *
	 * @param {Symbol} symbol
	 */
	const isStruct = (symbol) => {
		let result = structSymbols.get(symbol)
		if (result === undefined) {
			result = symbol.declarations.some((handle) => {
				const decl = handle.resolve()
				if (!decl || !isClassDeclaration(decl)) return false
				const base = extendsClause(decl)?.types[0]?.expression
				return (
					!!base && isIntrinsic(checker.getSymbolAtLocation(base)) && base.getText() === 'Struct'
				)
			})
			structSymbols.set(symbol, result)
		}
		return result
	}

	/**
	 * The struct a type is a reference to, which is nullable when the type is `S | null`
	 *
	 * @param {Type} [type]
	 * @returns {{ symbol: Symbol; nullable: boolean } | undefined}
	 */
	const structOf = (type) => {
		if (!type) return
		if (isUnionType(type)) {
			const members = type.getTypes()
			const rest = members.filter((t) => !(t.flags & TypeFlags.Null))
			if (rest.length !== 1 || rest.length === members.length) return
			const inner = structOf(rest[0])
			return inner && { symbol: inner.symbol, nullable: true }
		}
		const symbol = type.getSymbol()
		return symbol && isStruct(symbol) ? { symbol, nullable: false } : undefined
	}

	/**
	 * The value type or `void` an intrinsic declares, which is never a reference
	 *
	 * @param {Type} [type]
	 * @returns {WasmType | 'void' | undefined}
	 */
	const intrinsicTypeOf = (type) => {
		if (!type) return
		if (type.flags & TypeFlags.Void) return 'void'
		const symbol = type.getSymbol()
		if (!symbol || !isIntrinsic(symbol)) return
		return wasmTypes.find((t) => t === symbol.name)
	}

	/**
	 * Function values by their reference type, which is how they appear in lowered code
	 *
	 * @type {Map<string, FuncSig>}
	 */
	const signatures = new Map()

	/**
	 * How a type is spelled in the name of a function type
	 *
	 * @param {ValType} t
	 */
	const spell = (t) => {
		const sig = signatures.get(t)
		if (sig) return `<${sig.body}>`
		return isRef(t) ? t.slice(1) : t
	}

	/**
	 * The function type a type is, if it is one: a single call signature that takes and gives WASM
	 * types. Every function value is a pair of its code and the environment it captured, whether it
	 * is a plain function (which captured nothing) or a closure.
	 *
	 * @param {Type} type
	 */
	const signatureOf = (type) => {
		if (!(type.flags & TypeFlags.Object)) return
		const calls = checker.getSignaturesOfType(type, SignatureKind.Call)
		if (calls.length !== 1 || checker.getSignaturesOfType(type, SignatureKind.Construct).length)
			return
		const [call] = calls
		if (call.hasRestParameter || call.getTypeParameters().length) return

		/** @type {ValType[]} */
		const params = []
		for (const param of call.getParameters()) {
			const t = wasmTypeOf(checker.getTypeOfSymbol(param))
			if (!t || t === 'void') return
			params.push(t)
		}
		const result = wasmTypeOf(checker.getReturnTypeOfSignature(call))
		if (!result) return

		const body = `${params.map(spell).join('.')}${params.length ? '.' : ''}to.${result === 'void' ? 'void' : spell(result)}`
		/** @type {RefType} */
		const ref = `$clo.${body}`
		let sig = signatures.get(ref)
		if (!sig) {
			sig = { body, name: `$fn.${body}`, closure: `$clo.${body}`, ref, params, result }
			signatures.set(ref, sig)
		}
		return sig
	}

	/** @param {Type} type */
	const classify = (type) => {
		const struct = structOf(type)
		if (struct) return refType(struct.symbol.name, struct.nullable)
		return intrinsicTypeOf(type) ?? signatureOf(type)?.ref
	}

	/** @param {Type} [t] */
	const wasmTypeOf = (t) => {
		if (!t) return
		if (!classified.has(t)) classified.set(t, classify(t))
		return classified.get(t)
	}

	/**
	 * The value of a number literal property of a type: `undefined` when the type has no such
	 * property, and `NaN` when it is not a number literal (like `number`)
	 *
	 * @param {Type} type
	 * @param {string} name
	 */
	const numberProperty = (type, name) => {
		const prop = checker.getPropertyOfType(type, name)
		if (!prop) return
		const t = checker.getTypeOfSymbol(prop)
		return t && isNumberLiteralType(t) ? t.value : Number.NaN
	}

	/**
	 * The value of an expression whose type is a number literal, such as `3`, `-1` or a `const` that
	 * holds one
	 *
	 * @param {Node} node
	 */
	const numberLiteralOf = (node) => {
		const t = checker.getTypeAtLocation(node)
		return t && isNumberLiteralType(t) ? t.value : undefined
	}

	/** @param {TypeNode} node */
	const wasmTypeOfNode = (node) => {
		const type = intrinsicTypeOf(checker.getTypeFromTypeNode(node))
		if (!type || type === 'void')
			throw new Error(`intrinsics.d.ts: '${node.getText()}' is not a WASM type`)
		return type
	}

	/**
	 * A parameter of an intrinsic: a WASM type, a `MemArg<...>`, or an immediate when it is a union
	 * of the number literals `0` up to some count
	 *
	 * @param {TypeNode} node
	 * @returns {WasmType | Immediate | MemArg}
	 */
	const paramOfNode = (node) => {
		const reference = isTypeReferenceNode(node) ? node.typeName.getText() : ''
		if (isTypeReferenceNode(node) && reference === 'MemArg') {
			const [arg] = node.typeArguments ?? []
			const aligns = literalValues(arg && checker.getTypeFromTypeNode(arg))
			if (!aligns.length || aligns.some((v) => !Number.isInteger(v) || v < 1)) {
				throw new Error(`intrinsics.d.ts: '${node.getText()}' needs the alignments it allows`)
			}
			return { kind: 'memory', memarg: aligns, memories: ['memory'] }
		}
		if (reference === 'MemRef') return { kind: 'memory', memarg: [], memories: ['memory'] }
		if (reference === 'MemCopy') {
			return { kind: 'memory', memarg: [], memories: ['dest', 'source'] }
		}

		const type = checker.getTypeFromTypeNode(node)
		if (!type || intrinsicTypeOf(type)) return wasmTypeOfNode(node)

		const values = literalValues(type)
		if (values.some((v, i) => v !== i)) {
			throw new Error(
				`intrinsics.d.ts: '${node.getText()}' is neither a WASM type nor the literals 0..n`,
			)
		}
		return { kind: 'immediate', count: values.length }
	}

	/**
	 * The result of an intrinsic: a WASM type or `void`
	 *
	 * @param {TypeNode} node
	 */
	const resultOfNode = (node) => {
		const type = intrinsicTypeOf(checker.getTypeFromTypeNode(node))
		if (!type) throw new Error(`intrinsics.d.ts: '${node.getText()}' is not a WASM type or void`)
		return type
	}

	const readInstructions = () => {
		const file = program.getSourceFile(intrinsicsPath)
		if (!file) throw new Error(`${intrinsicsPath} is not included by ${configPath}`)

		const result = /** @type {Instructions} */ (Object.fromEntries(namespaces.map((n) => [n, {}])))
		const declared = new Set()

		/** @type {Map<string, ClassDeclaration>} */
		const classes = new Map()
		for (const decl of file.statements) {
			const name = isClassDeclaration(decl) ? decl.name?.getText() : undefined
			if (isClassDeclaration(decl) && name) classes.set(name, decl)
		}

		/**
		 * The class a class extends, if it extends one
		 *
		 * @param {ClassDeclaration} decl
		 */
		const baseOf = (decl) => {
			return classes.get(extendsClause(decl)?.types[0]?.expression.getText() ?? '')
		}

		/**
		 * Read the static methods of a class into the namespace `t`
		 *
		 * @param {Namespace} t
		 * @param {ClassDeclaration} decl
		 */
		const readStatics = (t, decl) => {
			for (const member of decl.members) {
				if (!isMethodDeclaration(member) || !hasModifier(member, SyntaxKind.StaticKeyword)) continue
				const m = member.name.getText()
				if (m === CONST) {
					const { count } = constShape(t) ?? { count: 0 }
					if (member.parameters.length !== count) {
						throw new Error(`intrinsics.d.ts: ${t}.${m} must take ${count} literal(s)`)
					}
					continue
				}
				if (!member.type) throw new Error(`intrinsics.d.ts: ${t}.${m} needs a return type`)
				const params = member.parameters.map((p) => {
					if (p.type) return paramOfNode(p.type)
					throw new Error(`intrinsics.d.ts: ${t}.${m} has an untyped parameter`)
				})
				result[t][m] = {
					params,
					result: resultOfNode(member.type),
					memory:
						t === 'memory' || params.some((p) => typeof p === 'object' && p.kind === 'memory'),
				}
			}
		}

		for (const [n, decl] of classes) {
			if (helperClasses.some((h) => h === n) || laneBases.some((b) => b === n)) {
				declared.add(n)
				continue
			}
			const t = namespaces.find((ns) => ns === n)
			if (!t) {
				throw new Error(
					`intrinsics.d.ts: class '${n}' is not in wasmTypes, laneShapeNames or laneBases`,
				)
			}
			declared.add(t)

			// inherited statics first, so a class can override what it inherits
			/** @type {ClassDeclaration[]} */
			const chain = []
			/** @type {ClassDeclaration | undefined} */
			let cls = decl
			for (; cls && !chain.includes(cls); cls = baseOf(cls)) chain.unshift(cls)
			for (const link of chain) readStatics(t, link)
		}

		for (const name of [...namespaces, ...helperClasses, ...laneBases]) {
			if (!declared.has(name)) throw new Error(`intrinsics.d.ts: missing class '${name}'`)
		}
		return result
	}

	/** @type {Instructions} */
	let instructions
	try {
		instructions = readInstructions()
	} catch (error) {
		api.close()
		throw error
	}

	return {
		program,
		checker,
		instructions,
		isIntrinsic,
		wasmTypeOf,
		numberProperty,
		numberLiteralOf,
		structOf,
		isStruct,
		signatures,
		/** @param {Node} n */
		structOfNode: (n) => structOf(checker.getTypeAtLocation(n)),
		/** @param {Symbol} [s] */
		isConst: (s) => s?.name === CONST && isIntrinsic(s),
		/** @param {Node} n */
		typeOf: (n) => wasmTypeOf(checker.getTypeAtLocation(n)),
		/** Files in the project that are ours to compile (not declaration files) */
		sourceFiles: rootFiles.filter((f) => !f.endsWith('.d.ts')),
		/** Project declaration files (excluding built-in globals and intrinsics) */
		declarationFiles: rootFiles.filter(
			(f) => f.endsWith('.d.ts') && !samePath(f, intrinsicsPath) && !samePath(f, globalsPath),
		),
		getDiagnostics() {
			return [
				...program.getSyntacticDiagnostics(),
				...program.getSemanticDiagnostics(),
				...program.getGlobalDiagnostics(),
			]
		},
		close() {
			api.close()
		},
	}
}
