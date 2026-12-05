import type { Symbol as TsSymbol } from 'typescript/unstable/sync'
import type {
	openProject,
	ArrayBindingPattern,
	CallExpression,
	Expression,
	FunctionDeclaration,
	Identifier,
	Node,
	PropertyAccessExpression,
	SourceFile,
	VariableDeclaration,
	VariableDeclarationList,
} from './ts/adapter'
import type { LaneShape, WasmType } from './intrinsics'

/** Diagnostic shape shared by TypeScript's diagnostics and our own */
export interface Diagnostic {
	/** Source file, if the diagnostic has a location */
	fileName?: string
	/** Start offset */
	pos: number
	/** End offset */
	end: number
	/** Message */
	text: string
}

/** What lowering produced for something it could not translate. It never reaches the printer. */
export type Invalid = { kind: 'invalid' }

/** A reference: the name of what it points to, e.g. `$Foo`, with a `?` after it when it can be null. */
export type RefType = `$${string}`

/** What a local, parameter or result can hold */
export type ValType = WasmType | RefType

/** The forms an expression can take. `type` is as described on `ValidExpr`. */
type ExprShape =
	| { kind: 'const'; type: ValType[]; value: number | bigint }
	| { kind: 'v128const'; type: ValType[]; shape: LaneShape; lanes: (number | bigint)[] }
	| { kind: 'local'; type: ValType[]; name: string }
	| { kind: 'global'; type: ValType[]; name: string }
	/** `new Point({ ... })`, with one operand per field in declaration order */
	| { kind: 'struct.new'; type: ValType[]; struct: string; args: Expr[] }
	| { kind: 'struct.get'; type: ValType[]; struct: string; field: string; obj: Expr }
	/**
	 * `null`, of the nullable reference type `type`. `struct` is the heap type, which may be
	 * `struct`.
	 */
	| { kind: 'null'; type: ValType[]; struct: string }
	/** The code of a function, for a closure value. It must be in `Module.refFuncs`. */
	| { kind: 'ref.func'; type: ValType[]; func: string }
	/** Cast a reference to the type in `type` */
	| { kind: 'ref.cast'; type: ValType[]; value: Expr }
	/**
	 * Call the function value `callee`: `closure` is its struct type, and `sig` the type of its code.
	 * `temp` is a local to keep the value in when evaluating `callee` twice is not an option.
	 */
	| {
			kind: 'call_ref'
			type: ValType[]
			sig: string
			closure: string
			callee: Expr
			args: Expr[]
			temp?: string
	  }
	/**
	 * `mem` names the memories an instruction uses, when it is not the default one, `attrs` are
	 * memory access attributes (`offset=8`), and `imms` are literals encoded in the instruction (lane
	 * indexes). All are printed before the operands, in that order.
	 */
	| {
			kind: 'op'
			type: ValType[]
			op: string
			mem?: string[]
			attrs?: string[]
			imms?: number[]
			args: Expr[]
	  }
	| { kind: 'call'; type: ValType[]; func: string; args: Expr[] }
	/** `cond ? a : b`. Both arms are values of `type`, or of a subtype of it. */
	| { kind: 'if'; type: ValType[]; cond: Expr; consequent: Expr; alternate: Expr }
	/** `[a, b]`. Only valid as a `return` value, where it becomes several results. */
	| { kind: 'tuple'; type: ValType[]; items: Expr[] }

/**
 * An expression. `type` is `[]` for void, one element for a value, and two or more for a
 * multi-value call.
 *
 * `node` is the source it was lowered from, so a check made after lowering can point at it. An
 * expression a feature makes up, such as the negation of a loop condition, has none.
 */
export type ValidExpr = ExprShape & { node?: Node }

export type Expr = ValidExpr | Invalid

/** A statement. Names are WAT identifiers, including the `$`. */
export type Stmt =
	| { kind: 'set'; scope: 'local' | 'global'; name: string; value: Expr }
	| { kind: 'expr'; expr: Expr }
	| { kind: 'struct.set'; struct: string; field: string; obj: Expr; value: Expr }
	/** `const [a, , c] = f()`. A `null` target is a hole, and its value is dropped. */
	| { kind: 'destructure'; targets: (string | null)[]; value: Expr }
	| { kind: 'return'; value?: Expr }
	| { kind: 'if'; cond: Expr; consequent: Stmt[]; alternate: Stmt[] }
	| { kind: 'block'; label: string; body: Stmt[] }
	| { kind: 'loop'; label: string; body: Stmt[] }
	| { kind: 'br'; label: string; cond?: Expr }
	| { kind: 'unreachable' }
	| { kind: 'throw'; tag: string; args: Expr[] }
	| {
			kind: 'try'
			/** Makes the labels the printer needs unique within the function */
			id: number
			body: Stmt[]
			/** In source order. Each one's `locals` receive the tag's payload. */
			handlers: { tag: string; locals: Param[]; body: Stmt[] }[]
			catchAll?: Stmt[]
	  }

export interface Param {
	name: string
	type: ValType
}

export interface Func {
	name: string
	/** Export name, if exported */
	exported?: string
	params: Param[]
	results: ValType[]
	/** Locals declared after the params */
	locals: Param[]
	/** The function type it is declared with, which a function used as a closure's code must be */
	type?: string
	body: Stmt[]
	/** For diagnostics */
	node?: Node
}

export interface Import {
	module: string
	field: string
	name: string
	params: ValType[]
	results: ValType[]
	node?: Node
}

export interface TagDecl {
	name: string
	params: ValType[]
	exported?: string
	node?: Node
}

/**
 * Limits are in 64 KiB pages. A memory with `from` is imported, and its limits are what the host's
 * memory must satisfy.
 */
export interface MemoryDecl {
	name: string
	min: number
	max?: number
	exported?: string
	from?: { module: string; field: string }
	/** True when declared in a `.d.ts` file; omitted from output if unused by the module. */
	ambient?: boolean
	node?: Node
}

/**
 * A function type, as a value. The value is a `closure` struct holding the code, which is a
 * function of type `name` whose first parameter is the captured environment, and the environment.
 */
export interface FuncSig {
	/** What the type name is built from */
	body: string
	/** The WAT function type, `$fn.i32.to.i32` */
	name: RefType
	/** The WAT struct type of the value, `$clo.i32.to.i32` */
	closure: string
	/** The type of a value */
	ref: RefType
	/** The parameters, without the environment */
	params: ValType[]
	result: ValType | 'void'
}

/** A struct type. Fields are listed in declaration order, which is their index. */
export interface StructDecl {
	name: string
	fields: { name: string; type: ValType; mutable: boolean }[]
	node?: Node
}

export interface Global {
	name: string
	type: ValType
	mutable: boolean
	exported?: string
	init: Expr
	node?: Node
}

/** One `.wa.ts` file */
export interface Module {
	structs: StructDecl[]
	/** The function types used as values */
	sigs: FuncSig[]
	/** Functions whose reference is taken with `ref.func`, which WASM wants declared */
	refFuncs: string[]
	imports: Import[]
	tags: TagDecl[]
	memories: MemoryDecl[]
	globals: Global[]
	funcs: Func[]
}

/** A WAT s-expression: a head followed by atoms and nested lists */
export type Sexp = string | Sexp[]

export type Project = ReturnType<typeof openProject>

export interface LocalInfo {
	name: string
	/** What the local holds: the value, or a reference to its box when `box` is set */
	type: ValType
	/** Set when the variable lives in a box, since a closure captured it and it is assigned */
	box?: { struct: string; value: ValType }
}

/** A variable of an enclosing function, copied into the environment of a closure */
export interface Capture {
	index: number
	/** The field of the environment */
	field: string
	/** What is stored: the value, or a reference to its box */
	type: ValType
	box?: { struct: string; value: ValType }
	/** How the enclosing function reaches it, to build the environment where the closure is made */
	outer: VarRef
}

/** How a function reaches a variable */
export type VarRef =
	| { kind: 'own'; info: LocalInfo }
	| { kind: 'capture'; fn: FnState; capture: Capture }

/** What `Hooks.resolve` returns for a variable that cannot be used; the error is already reported */
export type Unusable = { kind: 'unusable' }

/**
 * The parts of lowering that a feature replaces. The defaults are what the language does without
 * any feature: variables are plain locals, and function values are not supported.
 */
export interface Hooks {
	/** Look at a function before it is lowered */
	analyze(c: LowerContext, root: FunctionDeclaration): void
	/** A plain function used as a value */
	functionValue(c: LowerContext, decl: FunctionDeclaration, node: Node): Expr
	/** A call of a function value, or nothing if `call` does not call one */
	indirectCall(c: LowerContext, call: CallExpression): Expr | undefined
	/** Take a unique WAT name for a local or parameter */
	declare(c: LowerContext, id: Identifier, type: ValType, isParam: boolean): LocalInfo | undefined
	/** How `fn` reaches the variable with the symbol id `id` */
	resolve(c: LowerContext, fn: FnState, id: number, node: Node): VarRef | Unusable | undefined
	/** The value of a variable */
	read(ref: VarRef): ValidExpr
	/** Assign a variable */
	write(c: LowerContext, ref: VarRef, value: Expr, node: Node, out: Stmt[]): void
	/** The results of a function declared with a tuple return type, if it is one */
	tupleResults(c: LowerContext, decl: FunctionDeclaration, report?: boolean): ValType[] | undefined
	/** The value of a `return` in a function with a tuple return type */
	tupleReturn(c: LowerContext, node: Expression): Expr
	/** `const [a, b] = f()` */
	destructure(
		c: LowerContext,
		decl: VariableDeclaration,
		pattern: ArrayBindingPattern,
		out: Stmt[],
	): void
	/** A field of a struct read as a value, or nothing if `node` is not one */
	field(c: LowerContext, node: PropertyAccessExpression): Expr | undefined
	/** `p.x = value`. Returns false if the target is not a struct field, and nothing was lowered. */
	assignField(
		c: LowerContext,
		left: PropertyAccessExpression,
		right: Expression,
		out: Stmt[],
	): boolean
	/** `x === null` and `x !== null`, or nothing if `node` is not one */
	nullTest(c: LowerContext, node: Node): Expr | undefined
	/** The condition of an `if`, `while` or `for` when it is not a value, or nothing if it is not one */
	condition(c: LowerContext, node: Node): Expr | undefined
	/** A name that is not a variable, which a feature may give a meaning to */
	reference(c: LowerContext, node: Node, symbol: TsSymbol): Expr | undefined
	/** The options of a memory instruction, as WAT attributes and the memories it names */
	memoryOptions(
		c: LowerContext,
		arg: Node,
		spec: { memarg: readonly number[]; memories: readonly string[] },
	): { attrs: string[]; mem: string[] } | undefined
	/** An instruction that uses memory was called */
	memoryUse(c: LowerContext, call: CallExpression): void
	/** `declare const name: T`, which a feature may take for an import */
	declaredConst(
		c: LowerContext,
		list: VariableDeclarationList,
		decl: VariableDeclaration,
		name: Identifier,
		exported: boolean,
		namespace?: string,
	): void
	/** Checks that need the whole file, run once it is lowered */
	finish(c: LowerContext): void
}

/**
 * What a feature does with a call of a static such as `Tag.throw`, which is named `Class.method`.
 * Each way of using the call is optional; one that is left out is not supported.
 */
export interface CallForm {
	/** The call used as a value */
	value?(c: LowerContext, call: CallExpression): Expr
	/** The call used as a statement */
	effect?(c: LowerContext, call: CallExpression, out: Stmt[]): void
	/** A module-level variable initialized with the call */
	global?(
		c: LowerContext,
		list: VariableDeclarationList,
		decl: VariableDeclaration,
		name: Identifier,
		exported: boolean,
	): void
}

/** A part of the language that can be left out */
export interface Feature {
	name: string
	/** The features this one is built on */
	requires?: string[]
	/** Lowering of the expressions it adds, by `SyntaxKind` */
	expressions?: [number, (c: LowerContext, node: Node) => Expr][]
	/** Lowering of the statements it adds, by `SyntaxKind` */
	statements?: [number, (c: LowerContext, node: Node, out: Stmt[]) => void][]
	/** Lowering of the module-level declarations it adds, by `SyntaxKind` */
	declarations?: [number, (c: LowerContext, node: Node) => void][]
	/** The calls it gives a meaning to, by `Class.method` */
	calls?: [string, CallForm][]
	hooks?: Partial<Hooks>
}

/** State for the function being lowered */
export interface FnState {
	/** The WAT name of the function, which names the closures made in it */
	name: string
	/** The function this closure is made in */
	parent?: FnState
	/** Variables of enclosing functions, by symbol id, in the order of the environment */
	captures: Map<number, Capture>
	/**
	 * The environment of a closure: its struct, the type of a reference to it and the local holding
	 * it
	 */
	env?: { struct: RefType; local: string }
	/** Statements to run before the body, such as boxing parameters */
	prologue: Stmt[]
	/** Closures made so far, to name the next */
	lambdas: number
	/** WAT local names already taken, without the `$` */
	taken: Set<string>
	/** TS symbol id to the local it became */
	byId: Map<number, LocalInfo>
	locals: Param[]
	/** Catch bindings in scope, by symbol id */
	catchVars: Set<number>
	/** The handler being lowered for each catch binding, if any */
	caught: Map<number, { locals: Param[] }>
	/** The declared results, when the function returns a tuple */
	tuple?: ValType[]
	/** Types of the `return` statements seen, `'void'` for a bare return */
	returns: (ValType | 'void')[]
	/** Open loops, innermost last */
	loops: { brk: string; cont: string }[]
	labels: number
}

/** Everything the lowering functions share */
export interface LowerContext {
	project: Project
	file: SourceFile
	module: Module
	/** The function a plain function is wrapped in to be a value, by the plain function's name */
	thunks: Map<string, string>
	/** Imported functions from other `.wa.ts` files, keyed by their declaration */
	importedFuncs: Map<FunctionDeclaration, string>
	/** Nodes the syntax pass already reported, which lowering leaves alone */
	rejected: ReadonlyMap<Node, unknown>
	/** The fields of each struct class, read once from its declaration */
	structFields: Map<Node, StructDecl['fields']>
	/** The symbol at each node that asked for one */
	symbols: Map<Node, TsSymbol | undefined>
	/** The WASM type of each node that asked for one */
	types: Map<Node, ValType | 'void' | undefined>
	/** Memory instructions seen, so a missing memory is reported once the whole file is lowered */
	memoryUses: Node[]
	/** Memories named in instruction options, to check against the declared ones at the end */
	memoryRefs: { name: string; node: Node }[]
	/** Record a diagnostic and return an `invalid` node to carry on with */
	report: (node: Node, text: string) => Invalid
	/** How the expressions that features add are lowered, by `SyntaxKind` */
	expressions: Map<number, (c: LowerContext, node: Node) => Expr>
	/** How the statements that features add are lowered, by `SyntaxKind` */
	statements: Map<number, (c: LowerContext, node: Node, out: Stmt[]) => void>
	/** How the module-level declarations that features add are lowered, by `SyntaxKind` */
	declarations: Map<number, (c: LowerContext, node: Node) => void>
	/** What features do with calls of statics, by `Class.method` */
	calls: Map<string, CallForm>
	/** The parts of lowering that features replace */
	hooks: Hooks
	/** Symbol ids of variables that are captured by a closure and assigned, so they live in boxes */
	boxed: Set<number>
	/** Symbol ids of variables declared in a `for` header */
	loopVars: Set<number>
	/** Symbol ids of variables whose initializer is being lowered */
	initializing: Set<number>
	/** Set while lowering a function body */
	fn?: FnState
}
