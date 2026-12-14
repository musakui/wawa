# Branching on references

`br_on_null`, `br_on_non_null`, `br_on_cast` and `br_on_cast_fail`. These change how existing patterns lower rather than add syntax, so there is no new surface for a user, only a nicer output. It is an optimisation, so it can wait.

## What each does

- `br_on_null l` branches if the reference is null, and otherwise continues with the non-null reference on the stack.
- `br_on_non_null l` branches with the non-null reference if there is one, and otherwise drops it and continues.
- `br_on_cast l rt1 rt2` branches with the value typed as `rt2` if the cast succeeds, and `br_on_cast_fail` is the same with the two paths swapped.
- Each of them tests and gives the typed value in one step, which `ref.is_null` plus `ref.as_non_null`, or `ref.test` plus `ref.cast`, takes two for.

## Not intrinsics

They take a label, and what they leave on the stack differs between the two paths, so they cannot be a plain call like `ref.test`. They are a choice the compiler makes when it lowers something else.

## The two groups

- **Null checks.** They would give a better lowering for `x === null` than `ref.is_null` plus `ref.as_non_null`. That belongs to the `narrowing` feature, and changes only the output.
- **Cast forms.** They can be built on `ref.test` and `ref.cast`. A cast is always written (`ref.cast<T>(x)`) and `ref.test` is a plain `i32` call, so nothing has to agree with TypeScript's narrowing. A `br_on_cast` would be a peephole for the written pattern `if (ref.test<T>(x)) { … ref.cast<T>(x) … }`.
