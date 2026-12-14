import type { Identifier, Node, SyntaxKind } from '#/ts/adapter.js'
import type { Expr, LocalInfo, LowerContext, Printer, Stmt, ValType } from '#/types.d.ts'

/** The parts of lowering that a feature replaces */
export interface Hooks {
	/** Take a unique WAT name for a local or parameter */
	declare(c: LowerContext, id: Identifier, type: ValType, isParam: boolean): LocalInfo | undefined
}

/** A part of the language that can be left out */
export interface Feature {
	name: string
	hooks?: Partial<Hooks>
	printer?: Printer
	/** The features it cannot work without, by name */
	requires?: string[]
	expressions?: [SyntaxKind, (c: LowerContext, node: Node) => Expr][]
	statements?: [SyntaxKind, (c: LowerContext, node: Node, out: Stmt[]) => boolean | void][]
	/** Lowering of the module-level declarations it adds, by `SyntaxKind`. Return `false` to pass. */
	declarations?: [SyntaxKind, (c: LowerContext, node: Node) => boolean | void][]
}
