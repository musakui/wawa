import type {
	Identifier,
	Node,
	SyntaxKind,
	Symbol as TsSymbol,
	VariableDeclaration,
	VariableDeclarationList,
} from '#/ts/adapter.js'
import type { Expr, LocalInfo, LowerContext, Printer, Stmt, ValType } from '#/types.d.ts'

/** The parts of lowering that a feature replaces */
export interface Hooks {
	/** Take a unique WAT name for a local or parameter */
	declare(c: LowerContext, id: Identifier, type: ValType, isParam: boolean): LocalInfo | undefined

	/** A property read as a value, or nothing if `node` is not one that a feature lowers */
	field(c: LowerContext, node: PropertyAccessExpression): Expr | undefined
	/** `p.x = value`. Returns false if the target is not one, and nothing was lowered. */
	assignField(
		c: LowerContext,
		left: PropertyAccessExpression,
		right: Expression,
		out: Stmt[],
	): boolean

	/** Checks that need the whole file, run once it is lowered */
	finish(c: LowerContext): void
	/** A name that is not a variable, which a feature may give a meaning to */
	reference(c: LowerContext, node: Node, symbol: TsSymbol): Expr | undefined
}

/** A part of the language that can be left out */
export interface Feature {
	name: string
	hooks?: Partial<Hooks>
	printer?: Printer
	/** The features it cannot work without, by name */
	requires?: string[]
	/** The calls it gives a meaning to, by `Class.method` */
	calls?: [string, CallForm][]
	/** The kinds of argument it reads, which the registry's instructions and its own calls take */
	args?: { [K in keyof ArgKinds]?: ArgKind<K> }
	expressions?: [SyntaxKind, (c: LowerContext, node: Node) => Expr][]
	statements?: [SyntaxKind, (c: LowerContext, node: Node, out: Stmt[]) => boolean | void][]
	/** Lowering of the module-level declarations it adds, by `SyntaxKind`. Return `false` to pass. */
	declarations?: [SyntaxKind, (c: LowerContext, node: Node) => boolean | void][]
}

/** What a feature does with a call of a static. */
export interface CallForm {
	/** The call used as a value */
	value?(c: LowerContext, call: CallExpression): Expr
	/** The call used as a statement */
	effect?(c: LowerContext, call: CallExpression, out: Stmt[]): void
	/** The call may initialize a module-level `const` or `let` */
	constant?: boolean
}

/** Lowers one declarator of a module-level variable statement that a feature owns */
export type VariableLowerer = (
	c: LowerContext,
	list: VariableDeclarationList,
	decl: VariableDeclaration,
	name: Identifier,
	exported: boolean,
) => void

/** The variable lowerers of a feature, by the `Class.method` the variable is initialized with */
export type OwnedVariables = Record<string, VariableLowerer>

/** How a feature reads one kind of argument */
export interface ArgKind<K extends keyof ArgKinds> {
	/**
	 * The types the intrinsics write for this kind of argument, by name, each with what it makes of
	 * the numbers in its type arguments: `MemArg<4 | 8>` gives `[[4, 8]]`
	 */
	declared: Record<string, (typeArgs: number[][]) => ArgKinds[K]['spec']>
	/** The groups of instructions that use this kind, whether or not one takes an argument of it */
	groups?: string[]
	/** Read an argument, or report what is wrong with it and return nothing */
	parse(c: LowerContext, node: Node, spec: ArgKinds[K]['spec']): ArgKinds[K]['result'] | undefined
	/** An instruction with this kind of argument was called, whether or not the argument was given */
	use?(c: LowerContext, call: CallExpression): void
}

/** The arguments that are not values, which an instruction takes and a feature reads from the AST. */
export interface ArgKinds {
	//
}

/** What an argument adds to the instruction it is in, in the order WAT writes it. */
export interface ArgResult {
	//
}
