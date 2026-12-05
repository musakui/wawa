# A conditional that returns a tuple

`cond ? a : b` works for one value (`conditional.js`, an `if` expression in the IR). It does not
work when the arms are tuples: `return c ? [a, b] : [d, e]`, or an arm that is a call returning a
tuple. That would lower to `(if (result i32 i32) ...)`.

- The arms go through `lowerValue`, which rejects a tuple. They would need to go through the
  `tupleReturn` hook instead, which `tuples.js` owns, so this is a change to that feature (or a way
  for the two to compose), not just to `conditional.js`.
- A `tuple` expression has no printed form of its own, only as a `return` value, so the printer
  would also need to spread the items of a tuple arm into the `then` and `else` bodies.
- Tuples of conditionals already work, since each item is a value: `return [c ? a : b, d]`.
- TypeScript narrows a class-typed condition, so in `x ? a : x` the `x` in the false arm has type
  `never`. Conditions that are comparisons are not affected. This is the same narrowing that
  `conditions.errors.wa.ts` notes for a bare `if (x)`.
