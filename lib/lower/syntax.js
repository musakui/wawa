import * as ts from '#/ts/adapter.js'
import { SyntaxKind } from '#/ts/adapter.js'

/**
 * @typedef {object} Rejection
 * @property {ts.Node} n Where to report it
 * @property {string} msg What is not supported
 */

/** Nouns for the "unsupported syntax" message */
const UNSUPPORTED = new Map([
	[SyntaxKind.ThisKeyword, '`this`'],
	[SyntaxKind.EnumDeclaration, 'enums'],
	[SyntaxKind.ClassDeclaration, 'classes'],
	[SyntaxKind.InterfaceDeclaration, 'interfaces'],
	[SyntaxKind.ThrowStatement, '`throw` (use `Tag.throw`)'],
	[SyntaxKind.TryStatement, '`try`'],
	[SyntaxKind.NullKeyword, '`null`'],
	[SyntaxKind.LabeledStatement, 'labels'],
	[SyntaxKind.SwitchStatement, '`switch`'],
	[SyntaxKind.WhileStatement, '`while` loops'],
	[SyntaxKind.ForStatement, '`for` loops'],
	[SyntaxKind.BreakStatement, '`break`'],
	[SyntaxKind.ContinueStatement, '`continue`'],
	[SyntaxKind.DoStatement, 'do-while loops'],
	[SyntaxKind.ForOfStatement, 'for-of loops'],
	[SyntaxKind.ForInStatement, 'for-in loops'],
	[SyntaxKind.StringLiteral, 'strings'],
	[SyntaxKind.TemplateExpression, 'template literals'],
	[SyntaxKind.ArrayLiteralExpression, 'array literals'],
	[SyntaxKind.ObjectLiteralExpression, 'object literals'],
	[SyntaxKind.NoSubstitutionTemplateLiteral, 'template literals'],
	[SyntaxKind.NewExpression, '`new`'],
	[SyntaxKind.ArrowFunction, 'closures'],
	[SyntaxKind.FunctionExpression, 'closures'],
	[SyntaxKind.AwaitExpression, '`await`'],
	[SyntaxKind.YieldExpression, '`yield`'],
	[SyntaxKind.AsExpression, 'type assertions'],
	[SyntaxKind.SatisfiesExpression, '`satisfies`'],
	[SyntaxKind.NonNullExpression, 'non-null assertions'],
	[SyntaxKind.TypeAssertionExpression, 'type assertions'],
	[SyntaxKind.ElementAccessExpression, 'element access'],
	[SyntaxKind.ConditionalExpression, 'the conditional operator (use `if`)'],
])

/** @param {ts.Node} n */
export const isLambda = (n) => ts.isArrowFunction(n) || ts.isFunctionExpression(n)

/** @param {ts.Node} n */
export const isFnLike = (n) => isLambda(n) || ts.isFunctionDeclaration(n)

/** @typedef {(node: ts.Node) => Rejection | null | undefined} Rule */

/**
 * The rules that look at each kind of node, in the order they were written
 *
 * @type {Map<SyntaxKind, Rule[]>}
 */
const RULES = new Map()

/**
 * Syntax that the language does not have, whatever surrounds it.
 *
 * Each rule looks at one node and nothing else: no checker, no lowering state, no other rule. So
 * the rules can be listed in any order, and one can be added, moved or removed without affecting
 * the rest. A rule that needs more than the node does not belong here. A rule names the kinds of
 * node it looks at, so a node is only given to the rules that can reject it.
 *
 * Syntax that is only unsupported in some places, such as `new` (fine on a struct) or type
 * arguments (fine on an intrinsic), is decided during lowering instead.
 *
 * @param {SyntaxKind[]} kinds
 * @param {Rule} check
 */
const rule = (kinds, check) => {
	for (const kind of kinds) {
		const rules = RULES.get(kind)
		if (rules) {
			rules.push(check)
		} else {
			RULES.set(kind, [check])
		}
	}
}

/** Every kind of node that `isFnLike` accepts */
const FN_LIKE = [
	SyntaxKind.ArrowFunction,
	SyntaxKind.FunctionExpression,
	SyntaxKind.FunctionDeclaration,
]

// optional chaining
rule([SyntaxKind.PropertyAccessExpression, SyntaxKind.CallExpression], (n) =>
	(ts.isPropertyAccessExpression(n) || ts.isCallExpression(n)) && n.questionDotToken
		? { n, msg: 'optional chaining' }
		: null,
)

// `finally`
rule([SyntaxKind.TryStatement], (n) =>
	ts.isTryStatement(n) && n.finallyBlock ? { n: n.finallyBlock, msg: '`finally`' } : null,
)

// `var`
rule([SyntaxKind.VariableDeclarationList], (n) =>
	ts.isVariableDeclarationList(n) && !(n.flags & (ts.NodeFlags.Const | ts.NodeFlags.Let))
		? { n, msg: '`var`' }
		: null,
)

// labels
rule([SyntaxKind.BreakStatement, SyntaxKind.ContinueStatement], (n) =>
	(ts.isBreakStatement(n) || ts.isContinueStatement(n)) && n.label ? { n, msg: 'labels' } : null,
)

// functions are declared at the top level, or in a `declare namespace`
rule([SyntaxKind.FunctionDeclaration], (n) =>
	ts.isFunctionDeclaration(n) && !ts.isSourceFile(n.parent) && !ts.isModuleBlock(n.parent)
		? { n, msg: 'nested function declarations (use an arrow fn)' }
		: null,
)

// exports and non-ESM imports between files (ImportDeclaration is checked in core.js)
rule(
	[SyntaxKind.ExportDeclaration, SyntaxKind.ExportAssignment, SyntaxKind.ImportEqualsDeclaration],
	(n) => ({ n, msg: 'imports and re-exports between files' }),
)

// the parts of a function that are not a plain `name: Type`
rule([SyntaxKind.Parameter], (n) => {
	if (!ts.isParameterDeclaration(n) || !isFnLike(n.parent)) return
	if (n.dotDotDotToken || n.questionToken || n.initializer) {
		return { n, msg: 'rest, optional and default parameters' }
	}
	if (!ts.isIdentifier(n.name)) return { n, msg: 'destructured parameters' }
})

rule(FN_LIKE, (n) =>
	isFnLike(n) && ts.hasModifier(n, SyntaxKind.AsyncKeyword) ? { n, msg: 'async functions' } : null,
)

rule(FN_LIKE, (n) => (isFnLike(n) && n.asteriskToken ? { n, msg: 'generators' } : null))

rule(FN_LIKE, (n) => (isFnLike(n) && n.typeParameters ? { n, msg: 'generic functions' } : null))

rule([SyntaxKind.FunctionDeclaration], (n) =>
	ts.isFunctionDeclaration(n) && ts.hasModifier(n, SyntaxKind.DefaultKeyword)
		? { n, msg: 'default exports' }
		: null,
)

rule([SyntaxKind.FunctionDeclaration], (n) =>
	ts.isFunctionDeclaration(n) && !n.name ? { n, msg: 'anonymous functions' } : null,
)

rule([SyntaxKind.FunctionExpression], (n) =>
	ts.isFunctionExpression(n) && n.name ? { n, msg: 'named function expressions' } : null,
)

/** @param {ts.Node} file */
export function rejectedSyntax(file) {
	/** @type {Map<ts.Node, Rejection[]>} */
	const rejected = new Map()
	/** @param {ts.Node} node */
	const visit = (node) => {
		for (const check of RULES.get(node.kind) ?? []) {
			const found = check(node)
			if (!found) continue
			const list = rejected.get(node)
			if (list) {
				list.push(found)
			} else {
				rejected.set(node, [found])
			}
		}
		node.forEachChild(visit)
	}
	visit(file)
	return rejected
}

/** @param {ts.Node} n */
export function unsupportedMessage(n) {
	return UNSUPPORTED.get(n.kind) ?? SyntaxKind[n.kind]
}
