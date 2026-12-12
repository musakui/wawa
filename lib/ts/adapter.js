import { existsSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

import {
	SyntaxKind,
	isClassDeclaration,
	isFunctionDeclaration,
	isInterfaceDeclaration,
	isMethodDeclaration,
	isModuleBlock,
	isModuleDeclaration,
	isTypeReferenceNode,
} from 'typescript/unstable/ast'
import {
	API,
	ElementFlags,
	SignatureKind,
	TypeFlags,
	isNumberLiteralType,
	isUnionType,
} from 'typescript/unstable/sync'

import { isValue, wasmName } from '#/names.js'
import { isRef, refType } from '#/refs.js'
import { literalLayout, wasmTypes } from '#/intrinsics.js'

/**
 * @import {
 *   ClassDeclaration,
 *   FunctionDeclaration,
 *   MethodDeclaration,
 *   Node,
 *   TypeNode
 * } from 'typescript/unstable/ast'
 */
/**
 * @import {
 *   Project,
 *   Symbol,
 *   TupleType,
 *   Type,
 *   TypeReference
 * } from 'typescript/unstable/sync'
 */
/** @import {WasmType} from '#/intrinsics.js' */
/**
 * @import {
 *   FuncSig,
 *   Literal,
 *   RefType,
 *   ValOrVoid,
 *   ValType
 * } from '#/types.js'
 */

/**
 * A literal at the call site, valid for `0` up to but excluding `count`
 *
 * @typedef {{ kind: 'immediate'; count: number }} Immediate
 */

/**
 * Trailing options for a memory instruction
 *
 * @typedef {{ kind: 'memory'; memarg: readonly number[]; memories: readonly string[] }} MemArg
 */

/**
 * A parameter that names a passive data segment, which is written as the name of its `const`
 *
 * @typedef {{ kind: 'segment' }} Segment
 */

/**
 * @typedef {object} Instruction
 * @property {(WasmType | Immediate | MemArg | Segment)[]} params The operands, in call order
 * @property {WasmType | 'void'} result What it leaves on the stack
 * @property {('memory' | 'segment')[]} uses The kinds of argument it is called with
 */

/** @typedef {Record<string, Record<string, Instruction>>} Instructions The groups, by name */

export * from 'typescript/unstable/ast'
export * from 'typescript/unstable/sync'

const globalsPath = fileURLToPath(import.meta.resolve('../../types/globals.d.ts'))

/** Directory of the intrinsic declarations, the source of truth for intrinsics */
export const intrinsicsDir = fileURLToPath(import.meta.resolve('../../types/intrinsics/'))

/**
 * Whether paths that differ only in case are different files. TypeScript lowercases the paths it
 * hands out on a filesystem that is not, so a comparison has to as well.
 */
const caseSensitive = !existsSync(fileURLToPath(import.meta.url).toUpperCase())

/**
 * A path in the form two paths of one file have in common
 *
 * @param {string} path
 */
export const pathKey = (path) => (caseSensitive ? path : path.toLowerCase())

/**
 * @param {string} a
 * @param {string} b
 */
export const samePath = (a, b) => pathKey(a) === pathKey(b)

const intrinsicsKey = pathKey(intrinsicsDir)

/** @param {string} path */
export const isIntrinsicFile = (path) => pathKey(path).startsWith(intrinsicsKey)

/**
 * @param {{ modifiers?: readonly Node[] }} n
 * @param {SyntaxKind} k
 */
export const hasModifier = (n, k) => !!n.modifiers?.some((m) => m.kind === k)

/**
 * The value of a type that is a number literal, such as `3`
 *
 * @param {Type} [type]
 */
const numberValue = (type) => (type && isNumberLiteralType(type) ? type.value : undefined)

/**
 * The values of a number literal or a union of them, sorted. NaN stands for anything else.
 *
 * @param {Type} [type]
 */
const literalValues = (type) => {
	const members = type && isUnionType(type) ? type.getTypes() : [type]
	return members.map((t) => numberValue(t) ?? Number.NaN).toSorted((a, b) => a - b)
}

/**
 * Check that the parameters of a group's `const` or `of` are written as its literals are.
 *
 * @param {string} t
 * @param {string} m
 * @param {MethodDeclaration | FunctionDeclaration} member
 * @param {Literal} literal
 */
function checkLiteralParams(t, m, member, literal) {
	if (member.parameters.length !== literal.count) {
		throw new Error(`intrinsics: ${t}.${m} must take ${literal.count} literal(s)`)
	}
	const written = literal.big ? 'Integer | bigint' : literal.int ? 'Integer' : 'number'
	for (const p of member.parameters) {
		if (p.type?.getText() !== written) {
			throw new Error(`intrinsics: the literals of ${t}.${m} must be written as '${written}'`)
		}
	}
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

	/** @type {WeakMap<Type, ValOrVoid | undefined>} */
	const classified = new WeakMap()

	/**
	 * Defined heap identities by declaration symbol: `Symbol -> $t0`, `$t1`, ...
	 *
	 * @type {Map<Symbol, RefType>}
	 */
	const heapIds = new Map()

	/**
	 * WAT display names by defined heap identity: `$t0 -> $Name`.
	 *
	 * @type {Map<RefType, string>}
	 */
	const heapNames = new Map()

	/**
	 * Allocate or look up the canonical defined heap identity for a declaration symbol.
	 *
	 * @param {Symbol} symbol
	 * @returns {RefType}
	 */
	const heapId = (symbol) => {
		let id = heapIds.get(symbol)
		if (!id) {
			id = `$t${heapIds.size}`
			heapIds.set(symbol, id)
			heapNames.set(id, wasmName(symbol.name))
		}
		return id
	}

	/** @type {WeakMap<Symbol, boolean>} */
	const structSymbols = new WeakMap()

	/** @type {WeakMap<Symbol, boolean>} */
	const arraySymbols = new WeakMap()

	/**
	 * Function types by the name of the type, which is how they appear in lowered code.
	 *
	 * @type {Map<string, FuncSig>}
	 */
	const signatures = new Map()

	/**
	 * Structural interning table for function signatures
	 *
	 * @type {Map<string, FuncSig>}
	 */
	const sigByKey = new Map()

	/** @param {ValType} t */
	const spell = (t) => {
		const sig = signatures.get(t)
		return sig ? `<${sig.body}>` : isRef(t) ? t.slice(1) : t
	}

	/**
	 * Whether a symbol is declared in `types/intrinsics/`
	 *
	 * @param {Symbol} [s]
	 */
	const isIntrinsic = (s) => {
		if (!s) return false
		let result = intrinsicSymbols.get(s)
		if (result === undefined) {
			result = s.declarations.some((d) => isIntrinsicFile(d.path))
			intrinsicSymbols.set(s, result)
		}
		return result
	}

	/**
	 * The value type or `void` an intrinsic declares
	 *
	 * @param {Type} [type]
	 * @returns {WasmType | 'void' | undefined}
	 */
	const intrinsicTypeOf = (type) => {
		if (!type) return
		if (type.flags & TypeFlags.Void) return 'void'
		const sym = type.getSymbol()
		if (sym && isIntrinsic(sym)) return wasmTypes.find((t) => t === sym.name)
	}

	/**
	 * Whether a symbol is an interface that has one of the intrinsic `bases` in its `extends` chain
	 *
	 * @param {Symbol} symbol
	 * @param {WeakMap<Symbol, boolean>} cache What is known of the bases already
	 * @param {string[]} bases
	 * @returns {boolean}
	 */
	const extendsIntrinsic = (symbol, cache, bases) => {
		let result = cache.get(symbol)
		if (result === undefined) {
			// a cycle is TypeScript's to report, and is not one here
			cache.set(symbol, false)
			result = symbol.declarations.some((handle) => {
				const decl = handle.resolve()
				if (!decl || !isInterfaceDeclaration(decl)) return false
				const parents = decl.heritageClauses?.find((h) => h.token === SyntaxKind.ExtendsKeyword)
				return !!parents?.types.some((t) => {
					const parent = checker.getSymbolAtLocation(t.expression)
					if (!parent) return false
					return isIntrinsic(parent) && bases.includes(parent.name)
						? true
						: extendsIntrinsic(parent, cache, bases)
				})
			})
			cache.set(symbol, result)
		}
		return result
	}

	/** @param {Symbol} symbol */
	const isStruct = (symbol) => extendsIntrinsic(symbol, structSymbols, ['Struct'])

	/** @param {Symbol} symbol */
	const isArray = (symbol) =>
		!isIntrinsic(symbol) && extendsIntrinsic(symbol, arraySymbols, ['Arr', 'ConstArr'])

	/**
	 * A struct and the structs it extends, nearest first
	 *
	 * @param {Symbol} [symbol]
	 */
	const lineage = (symbol) => {
		/** @type {Symbol[]} */
		const chain = []
		for (let at = symbol; at && !chain.includes(at);) {
			chain.push(at)
			at = at.declarations
				.flatMap((handle) => {
					const decl = handle.resolve()
					const clause =
						decl &&
						isInterfaceDeclaration(decl) &&
						decl.heritageClauses?.find((h) => h.token === SyntaxKind.ExtendsKeyword)
					return clause ? clause.types.map((t) => checker.getSymbolAtLocation(t.expression)) : []
				})
				.find((parent) => parent && isStruct(parent))
		}
		return chain
	}

	/**
	 * The reference of a type, which is nullable when the type is `S | null`.
	 *
	 * @param {Type | undefined} type
	 * @param {(symbol: Symbol) => boolean} is Which kind of symbol to look for
	 * @returns {{ symbol: Symbol; nullable: boolean } | undefined}
	 */
	const heapOf = (type, is) => {
		if (!type) return
		if (isUnionType(type)) {
			const members = type.getTypes()
			// `undefined` is there when the type is that of an optional property.
			const rest = members.filter((t) => !(t.flags & (TypeFlags.Null | TypeFlags.Undefined)))
			const nullable = members.some((t) => t.flags & TypeFlags.Null)
			if (rest.length === 1 && !nullable) return
			const inner = rest.map((t) => heapOf(t, is))
			if (!rest.length || inner.some((s) => !s || s.nullable)) return
			const chains = inner.map((s) => lineage(s?.symbol))
			const symbol = chains[0].find((s) => chains.every((chain) => chain.includes(s)))
			return symbol && { symbol, nullable }
		}
		const symbol = type.getSymbol()
		return symbol && is(symbol) ? { symbol, nullable: false } : undefined
	}

	/** @param {Symbol} symbol */
	const isHeap = (symbol) => isStruct(symbol) || isArray(symbol)

	/** @param {Type} [type] */
	const refOf = (type) => heapOf(type, isHeap)

	/** @param {Type} [type] */
	const structOf = (type) => heapOf(type, isStruct)

	/** @param {Type} [type] */
	const arrayOf = (type) => heapOf(type, isArray)

	/** @param {Type} [type] */
	const resultsOf = (type) => {
		if (type && checker.isTupleType(type)) {
			const tref = /** @type {TypeReference} */ (type)
			const flags = /** @type {TupleType} */ (tref.getTarget()).elementFlags
			const elements = checker.getTypeArguments(tref)
			if (elements.length < 2 || flags.some((f) => f !== ElementFlags.Required)) return
			const values = elements.map(wasmTypeOf)
			return values.every(isValue) ? values : undefined
		}
		const result = wasmTypeOf(type)
		if (!result) return
		return result === 'void' ? [] : [result]
	}

	/** @param {Type} type */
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
			if (!isValue(t)) return
			params.push(t)
		}
		const results = resultsOf(checker.getReturnTypeOfSignature(call))
		if (!results) return

		const key = JSON.stringify([params, results])
		let sig = sigByKey.get(key)
		if (!sig) {
			const body = `${params.map(spell).join('.')}${params.length ? '.' : ''}to.${results.length ? results.map(spell).join('.') : 'void'}`
			/** @type {RefType} */
			const name = `$fn.${body}`
			sig = { body, name, params, results }
			sigByKey.set(key, sig)
			signatures.set(name, sig)
		}
		return sig
	}

	/** @param {Type} type */
	const classify = (type) => {
		const heap = refOf(type)
		return heap
			? refType(heapId(heap.symbol), heap.nullable)
			: (intrinsicTypeOf(type) ?? signatureOf(type)?.name)
	}

	/** @param {Type} [t] */
	const wasmTypeOf = (t) => {
		if (!t) return
		if (!classified.has(t)) {
			// a function type that mentions itself is not a WASM type, so while its parts are worked out
			// it is not one, which stops the parts from asking about it again
			classified.set(t, undefined)
			classified.set(t, classify(t))
		}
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
		return numberValue(checker.getTypeOfSymbol(prop)) ?? Number.NaN
	}

	/**
	 * The value of an expression whose type is a number literal
	 *
	 * @param {Node} node
	 */
	const numberLiteralOf = (node) => numberValue(checker.getTypeAtLocation(node))

	/**
	 * The WASM type of an intrinsic's type annotation
	 *
	 * @param {TypeNode} node
	 * @param {WasmType | 'void'} [known] What the annotation is, if that was already looked up
	 */
	const wasmTypeOfNode = (node, known) => {
		const k = known ?? intrinsicTypeOf(checker.getTypeFromTypeNode(node))
		if (!isValue(k)) throw new Error(`intrinsics: '${node.getText()}' is not a WASM type`)
		return k
	}

	/**
	 * A parameter of an intrinsic
	 *
	 * @param {TypeNode} node
	 * @returns {WasmType | Immediate | MemArg | Segment}
	 */
	const paramOfNode = (node) => {
		const reference = isTypeReferenceNode(node) ? node.typeName.getText() : ''
		if (isTypeReferenceNode(node) && reference === 'MemArg') {
			const [arg] = node.typeArguments ?? []
			const aligns = literalValues(arg && checker.getTypeFromTypeNode(arg))
			if (!aligns.length || aligns.some((v) => !Number.isInteger(v) || v < 1)) {
				throw new Error(`'${node.getText()}' needs the alignments it allows`)
			}
			return { kind: 'memory', memarg: aligns, memories: ['memory'] }
		}
		if (reference === 'MemRef') return { kind: 'memory', memarg: [], memories: ['memory'] }
		if (reference === 'MemCopy') return { kind: 'memory', memarg: [], memories: ['dest', 'source'] }
		if (reference === 'PassiveData') return { kind: 'segment' }

		const type = checker.getTypeFromTypeNode(node)
		const wasm = intrinsicTypeOf(type)
		if (!type || wasm) return wasmTypeOfNode(node, wasm)

		const values = literalValues(type)
		if (values.some((v, i) => v !== i)) {
			throw new Error(`intrinsics: '${node.getText()}' is neither a WASM type nor a literal`)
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
		if (!type) throw new Error(`intrinsics: '${node.getText()}' is not a WASM type or void`)
		return type
	}

	const readInstructions = () => {
		// in the program however they got there: listed by `include`, or pulled in through `types`
		const files = readdirSync(intrinsicsDir)
			.filter((f) => f.endsWith('.d.ts'))
			.map((f) => program.getSourceFile(`${intrinsicsDir}${f}`))
			.filter((f) => !!f)
		if (!files.length) {
			throw new Error(`no intrinsic declarations in the program of ${configPath}.`)
		}

		/** @type {Instructions} */
		const result = {}
		/** @type {Record<string, Literal>} */
		const literals = {}

		/** @type {Node[]} */
		const groups = []
		for (const file of files) {
			for (const decl of file.statements) {
				if (
					isModuleDeclaration(decl) &&
					decl.name.getText() === 'Instructions' &&
					decl.body &&
					isModuleBlock(decl.body)
				) {
					groups.push(...decl.body.statements)
				}
			}
		}

		/**
		 * Record one instruction signature into the group `t`
		 *
		 * @param {string} t
		 * @param {string} m
		 * @param {MethodDeclaration | FunctionDeclaration} member
		 */
		const readMember = (t, m, member) => {
			const literal = literalLayout(t)
			if (literal?.name === m) {
				checkLiteralParams(t, m, member, literal)
				literals[t] = literal
				return
			}
			if (!member.type) throw new Error(`intrinsics: ${t}.${m} needs a return type`)
			const params = member.parameters.map((p) => {
				if (p.type) return paramOfNode(p.type)
				throw new Error(`intrinsics: ${t}.${m} has an untyped parameter`)
			})
			/** @type {Instruction['uses']} */
			const uses = []
			// an instruction on a memory needs one even where it takes no options
			if (t === 'memory' || params.some((p) => typeof p === 'object' && p.kind === 'memory')) {
				uses.push('memory')
			}
			if (params.some((p) => typeof p === 'object' && p.kind === 'segment')) uses.push('segment')
			result[t][m] = { params, result: resultOfNode(member.type), uses }
		}

		/**
		 * Read static methods of `decl` into the group `t`
		 *
		 * @param {string} t
		 * @param {ClassDeclaration} decl
		 */
		const readStatics = (t, decl) => {
			for (const member of decl.members) {
				if (!isMethodDeclaration(member) || !hasModifier(member, SyntaxKind.StaticKeyword)) continue
				readMember(t, member.name.getText(), member)
			}
		}

		for (const decl of groups) {
			if (!isClassDeclaration(decl) && !isModuleDeclaration(decl)) continue
			const t = decl.name?.getText()
			if (!t) continue
			result[t] ??= {}
			if (isClassDeclaration(decl)) {
				readStatics(t, decl)
			} else if (decl.body && isModuleBlock(decl.body)) {
				for (const stmt of decl.body.statements) {
					if (isFunctionDeclaration(stmt) && stmt.name) readMember(t, stmt.name.getText(), stmt)
				}
			}
		}

		return { instructions: result, literals }
	}

	/** @type {ReturnType<typeof readInstructions>} */
	let registry
	try {
		registry = readInstructions()
	} catch (error) {
		api.close()
		throw error
	}

	return {
		program,
		checker,
		...registry,
		isIntrinsic,
		wasmTypeOf,
		numberProperty,
		numberLiteralOf,
		refOf,
		/** @param {Node} n */
		refOfNode: (n) => refOf(checker.getTypeAtLocation(n)),
		heapId,
		heapNames,
		structOf,
		isStruct,
		lineage,
		/** @param {Node} n */
		structOfNode: (n) => structOf(checker.getTypeAtLocation(n)),
		arrayOf,
		isArray,
		/** @param {Node} n */
		arrayOfNode: (n) => arrayOf(checker.getTypeAtLocation(n)),
		signatures,
		/** @param {Node} n */
		typeOf: (n) => wasmTypeOf(checker.getTypeAtLocation(n)),
		/** Files in the project that are ours to compile (not declaration files) */
		sourceFiles: rootFiles.filter((f) => !f.endsWith('.d.ts')),
		/** Project declaration files (excluding built-in globals and intrinsics) */
		declarationFiles: rootFiles.filter(
			(f) => f.endsWith('.d.ts') && !isIntrinsicFile(f) && !samePath(f, globalsPath),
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
