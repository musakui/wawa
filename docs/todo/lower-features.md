# More features out of `lib/lower/core.js`

Status: loops, comparisons and operator hints are done. Module-level constants are not started.

## Where things stand

`closures.js`, `loops.js`, `comparisons.js`, `tuples.js`, `structs.js`, `exceptions.js` and
`memory.js` are features (see "Features" in `docs/contributing.md`). Module-level constants are what
is left that fits the same pattern. Run `npm test`, `npx oxlint`, `npx tsc -p . --noEmit` and
`npx oxfmt --check` after each change; all pass today (61 tests).

## Module-level constants

Move the non-form half of `lowerGlobals` (`const g = i32.const(1)`, mutable globals, `export const`)
into `lib/lower/globals.js`.

- It touches two other core paths, so it needs two small hooks, with defaults in `defaultHooks`:
  - a global read, the last branch of `lowerReference` (`{ kind: 'global', ... }`);
  - a global write, the `target.kind === 'global'` branch of `lowerAssign`.
- The `calls` forms `Tag.create` and `Memory.create` are module-level too, and go through
  `lowerGlobals` first. Keep that dispatch in core (or `topLevel`), and let the feature handle only
  the plain constant.
- `declare const` goes through the `declaredConst` hook, which `memory.js` owns. Do not take it.
- Keep the `NO_V128_ACROSS` check on exported globals with it.
- Less clean than loops was: decide whether the two hooks are worth it before starting.

## Considered and left for later

- **Instruction lowering as `instructions.js`** (`lowerIntrinsicCall`, `lowerConstCall`,
  `literalArg`, `immediateArg`, `intrinsicOwner`, about 190 lines). A file split, not a feature, and
  the first time `core.js` would import a sibling that imports it back. Consider after module-level
  constants.
- **`Feature.nouns`** so a feature supplies its own "unsupported syntax" nouns instead of the table
  in `syntax.js`. It does not work as is: the noun is only shown when the feature is off, and `lower`
  only receives the features that are on. It would need a registry of every feature in `index.js`
  passed to `lower`.
- **Arithmetic operators** (`+`, `*`, ...) as a feature of their own, next to `comparisons.js`. They
  are rejected today with the hint in `hints.js`, and TypeScript itself rejects them on `i32`.
- **Imports and `declare namespace`** and **SIMD**: leave in core. Imports are woven into
  `lowerFunction`, and SIMD is driven by the adapter's registry, not by lowering code.
