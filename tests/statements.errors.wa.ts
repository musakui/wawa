export function statements(a: i32) {
	var v = i32.const(1) // error: `var`
	let u: i32 // error: needs an initializer
	// oxfmt-ignore
	switch (a) {} // error: SwitchStatement
	do {} while (i32.const(0)) // error: DoStatement
	// oxfmt-ignore
	for (const x of a) {} // error: ForOfStatement
	const fn = function named() {} // error: FunctionExpression
	const o = { a } // error: ObjectLiteralExpression
	const arr = [a] // error: ArrayLiteralExpression
	const str = 'x' // error: StringLiteral
	const tpl = `x` // error: NoSubstitutionTemplateLiteral
	const t = a as i32 // error: AsExpression
	a // error: only calls and assignments
	return a
}
