import type { Symbol as TsSymbol } from 'typescript/unstable/sync'

import type { WasmType } from './intrinsics'
import type { PackedType } from './lower/context'

import type { ArgKind, ArgKinds, CallForm, Feature, Hooks } from './features/types'
import type { openProject, Node, SourceFile, SyntaxKind } from './ts/adapter'

export * from './features/types'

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

/** A reference: the identity of what it points to, with a `?` after it when it can be null. */
export type RefType = `$${string}` | `@${string}`

/** What a local, parameter or result can hold */
export type ValType = WasmType | RefType

/** What is stored: a value type, or a packed `i8` or `i16` */
export type StorageType = ValType | PackedType

export type ValOrVoid = ValType | 'void'

/** An instruction in WASM. A feature adds what it needs by merging into this. */
export interface OpExpr {
	kind: 'op'
	op: string
	/** Other names the instruction takes, such as the local it reads */
	names?: string[]
	/** Attributes written after the names (e.g. `offset=8`) */
	attrs?: string[]
	/** Literal immediates encoded in the instruction (e.g. lane indexes) */
	imms?: (number | bigint)[]
	/** Allowed in a module-level initializer, as long as its operands are constants too */
	constant?: boolean
	args: Expr[]
}

/** The forms an expression can take, by `kind`. A feature adds its own by merging into this. */
export interface ExprKinds {
	op: OpExpr
}

type ExprShape = ExprKinds[keyof ExprKinds]

export type ValidExpr = ExprShape & {
	/** What it leaves on the stack: `[]` is nothing, one is a value, and more is multi-value */
	type: ValType[]
	/** Source node it was lowered from (omitted for synthesized expressions) */
	node?: Node
}

export type Expr = ValidExpr | Invalid

/** The forms a statement can take, by `kind`. A feature adds its own by merging into this. */
export interface StmtKinds {
	expr: { kind: 'expr'; expr: Expr }
	return: { kind: 'return'; value?: Expr }
}

/** A statement. Names are WAT identifiers, including the `$`. */
export type Stmt = StmtKinds[keyof StmtKinds]

/** What a printer is given to print what is inside what it prints */
export interface Printing {
	expr(e: Expr): Sexp
	/** One statement, which can be more than one instruction */
	stmt(s: Stmt): Sexp[]
	body(stmts: Stmt[]): Sexp[]
	/** A type as WAT spells it, with the names the module gives its defined types */
	type(t: StorageType): Sexp
	/** The `(result ...)` clause for these types, or nothing for none */
	results(types: readonly ValType[]): Sexp[]
}

/** A part of a module a printer prints */
export type Section = (m: Module, p: Printing) => Sexp[]

/** What a feature prints: the forms of IR it adds. */
export interface Printer {
	exprs?: { [K in ValidExpr['kind']]?: (e: Extract<ValidExpr, { kind: K }>, p: Printing) => Sexp }

	stmts?: { [K in Stmt['kind']]?: (s: Extract<Stmt, { kind: K }>, p: Printing) => Sexp[] }

	imports?: Section

	/** Type definitions, and whether they refer to each other, which needs a `rec` group */
	types?(m: Module): { defs: Sexp[]; linked: boolean }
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
	/** The function type it is declared as */
	type?: string
	body: Stmt[]
	/** For diagnostics */
	node?: Node
}

/** One `.wa.ts` file */
export interface Module {
	funcs: Func[]
	heapNames?: HeapNames
}

/** The WAT names of a module's defined types, unique within it */
export interface HeapNames {
	get(id: string): string | undefined
}

export interface Defined {
	/** What a type defines */
	kind(heap: string): 'struct' | 'array' | 'func' | undefined
	/** Extended type */
	parent?(heap: string): string | undefined
}

/** A WAT s-expression: a head followed by atoms and nested lists */
export type Sexp = string | Sexp[]

export type Project = ReturnType<typeof openProject>

export interface LocalInfo {
	name: string
	type: ValType
}

/** State for the function being lowered */
export interface FnState {
	/** The WAT name of the function */
	name: string
	/** WAT local names already taken, without the `$` */
	taken: Set<string>
	/** TS symbol id to the local it became */
	byId: Map<number, LocalInfo>
	locals: Param[]
	/** Types of the `return` statements seen, `'void'` for a bare return */
	returns: ValOrVoid[]
}

/** The literals that an intrinsic group makes, by a call of the function named `name` */
export interface Literal {
	/** The name of the function that makes it */
	name: 'const' | 'of'
	/** The type of each literal */
	lane: 'i32' | 'i64' | 'f32' | 'f64'
	/** How many literals the call takes */
	count: number
	/** Which lane shape it makes, for `of` */
	shape?: string
	/** Whether a literal must be a whole number (`Integer`) */
	int: boolean
	/** Whether a literal may be a bigint */
	big: boolean
	/** The min and max for a literal, if it is an integer */
	range?: readonly [bigint, bigint]
}

/** A call of an intrinsic: its group and name, and what it makes if it makes a literal */
export interface IntrinsicCall {
	owner: string | undefined
	name: string
	literal?: Literal
}

/** Everything the lowering functions share */
export interface LowerContext {
	project: Project
	file: SourceFile
	module: Module
	/** The parts of lowering that features replace */
	hooks: Hooks
	/** Record a diagnostic and return an `invalid` node to carry on with */
	report: (node: Node, text: string) => Invalid
	/** The WASM type of each node that asked for one */
	types: Map<Node, ValOrVoid | undefined>
	/** The symbol at each node that asked for one */
	symbols: Map<Node, TsSymbol | undefined>
	/** The intrinsic each call that asked for one is a call of */
	intrinsics: Map<Node, IntrinsicCall | undefined>
	/** How the expressions that features add are lowered */
	expressions: Map<SyntaxKind, (c: LowerContext, node: Node) => Expr>
	/** How the statements that features add are lowered */
	statements: Map<SyntaxKind, ((c: LowerContext, node: Node, out: Stmt[]) => boolean | void)[]>
	/** How the module-level declarations that features add are lowered */
	declarations: Map<SyntaxKind, ((c: LowerContext, node: Node) => boolean | void)[]>
	/** What each feature keeps while it lowers this file, by feature */
	state: Map<Feature, unknown>
	/** What features do with calls of statics, by `Class.method` */
	calls: Map<string, CallForm>
	/** How the features read the arguments that are not values, by kind */
	args: { [K in keyof ArgKinds]?: ArgKind<K> }
	/** Set while lowering a function body */
	fn?: FnState
}

/** A function type, as a value */
export interface FuncSig {
	id: RefType
	body: string
	params: ValType[]
	/** Empty for a function that gives nothing back, and two or more for a tuple */
	results: ValType[]
}
