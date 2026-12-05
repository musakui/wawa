# Small cleanups in `lib/`

From a `/simplify` pass over `lib/`, checked against the code after the split into `lib/lower/`.
None changes behaviour. Run `npm test`, `npx oxlint`, `npx tsc -p . --noEmit` and
`npx oxfmt --check` after each.

- **A `kind` on every parameter of an instruction.** `core.js` tells the parts of
  `c.project.instructions` apart with `typeof param === 'object'` and then `param.kind`, because a
  plain value type is a bare string. Giving it `{ kind: 'value', type }` would make the check one
  `switch`, but it changes `types.d.ts`, the adapter and `intrinsics.test.js`.
- **Look sigs and structs up in a `Map`.** `context.js` (`module.sigs`) and `closures.js`
  (`module.structs`) check for a duplicate with `some(... .name === name)` before pushing. A keyed
  map on the module would do it in one lookup, but `print.js` and the tests read both as arrays, so
  it only pays off if the module is changed anyway.
