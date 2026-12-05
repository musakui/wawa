export function statements(a: i32) {
	var v = i32.const(1) // error: `var`
	let u: i32 // error: needs an initializer
	// oxfmt-ignore
	switch (a) {} // error: `switch`
	// oxfmt-ignore
	try {} catch {} finally {} // error: `finally`
	do {} while (i32.eq(a, a)) // error: do-while loops
	// oxfmt-ignore
	for (const x of a) {} // error: for-of loops
	label: while (i32.eq(a, a)) {} // error: labels
	const fn = function named() {} // error: named function expressions
	const o = { a } // error: object literals
	const arr = [a] // error: array literals
	const str = 'x' // error: strings
	const tpl = `x` // error: template literals
	const t = a as i32 // error: type assertions
	const [d] = a // error: destructuring
	a // error: only calls and assignments
	while (i32.eq(a, a)) {
		break outer // error: labels
	}
	return a
}
