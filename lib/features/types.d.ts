import type { Identifier, Node, SyntaxKind } from '#/ts/adapter.js'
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
}

/** What a feature does with a call of a static. */
export interface CallForm {
	/** The call used as a value */
	value?(c: LowerContext, call: CallExpression): Expr
	/** The call used as a statement */
	effect?(c: LowerContext, call: CallExpression, out: Stmt[]): void
}

/** How a feature reads one kind of argument */
export interface ArgKind<K extends keyof ArgKinds> {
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
