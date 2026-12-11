# Control flow

Instructions and statements WASM has that the language does not. Checked against the WebAssembly 3.0 core spec (instruction syntax and the instruction index) and against `types/` and `lib/`. Labeled `break` and `continue` are done (see "Labels" in [design.md](../design.md)), as are comparisons, `!` and `?:`. The rest are in order of how much work they are.

## Small

- **`select`.** A branch-free choice of two values, `[t t i32] -> [t]`, with a typed form (`select t`) and an untyped one for numeric and vector types. Both operands are always evaluated, unlike an `if`, where only the chosen arm runs. So it is only safe for operands that cannot trap or have effects.
  - **How.** It cannot be a static on `i32` and the other types, because every static there is registered as the instruction `<type>.<name>`, and `lib/intrinsics.test.js` assembles each one, so `i32.select` would fail. It is polymorphic anyway. Follow `ref` and `Struct`: a `declare const` object in `types/intrinsics/` outside `Instructions`, and a `calls` entry in `control` that checks both operands have the same type and prints `(select a b cond)`. A bare `declare function select` has no owner, so `callKey` could not match it.
  - **Open: the name.** Something like `flow.select(a, b, cond)`, since the call key needs an owner.
  - **Worth it?** Low priority. It is a micro-optimisation: engines often turn a simple value-producing `if` into a conditional move themselves. The one thing nothing else gives is a branchless integer `min`, `max`, `clamp` or `abs`, since WASM has no such instruction for integers (only `f32` and `f64`).
- **`unreachable`.** Not in the original list. The IR already has an `unreachable` statement (a function with a result gets one at its end), but there is no intrinsic to write one. The same size as `select`, and it needs the same kind of owner.

## Medium

- **`br_table`.** A `switch` over an `i32` with literal cases: `br_table l* l`, a list of labels and a default. `switch` is reported as unsupported syntax today.
  - **Rules.** No fall-through: every case ends in `break` or `return`. The default is the last label. Cases must be integer literals.
  - **Pieces.** A `br_table` IR statement and its printer, lowering to nested blocks (one per case, with the `br_table` in the innermost), and a literal check on the case values.
  - **The catch.** `break` currently finds its target with `fn.loops` (innermost entry that has a `cont`). A switch needs an entry of its own that `break` can leave and `continue` skips. Labeled statements already do this: an entry with only `brk` is a block that `break` can leave and an unlabeled `continue` passes over. A switch can reuse it, but an unlabeled `break` must then prefer the switch over the loop around it, so the entry needs to say that it takes an unlabeled `break`.
- **Tail calls.** `return_call`, `return_call_ref` and `return_call_indirect` are all in the 3.0 spec. A plain `return f(x)` should not change meaning silently, so the syntax would be an explicit marker, such as `return flow.tail(f(x))`.
  - **Pieces.** A `return_call` statement in the IR and the printer, and a `calls` entry for the marker that only accepts a direct call as its argument.
  - **Rules.** Reject it inside a `try ... finally`, because `hoistExits` in `exceptions/finally.js` would skip the cleanup (the call leaves the function before the cleanup could run). The callee's results must match the caller's.
  - **Risk.** An engine without tail calls rejects the whole module, not only the function. Node supports them.
  - `return_call_ref` can be done now that function values exist, and `return_call_indirect` waits on tables ([tables.md](tables.md)).

## Large

- **Branching on references.** `br_on_null`, `br_on_non_null`, `br_on_cast` and `br_on_cast_fail`. These change how existing patterns lower rather than add syntax, so there is no new surface for a user, only a nicer output.
  - **What each does.**
    - `br_on_null l` branches if the reference is null, and otherwise continues with the non-null reference on the stack.
    - `br_on_non_null l` branches with the non-null reference if there is one, and otherwise drops it and continues.
    - `br_on_cast l rt1 rt2` branches with the value typed as `rt2` if the cast succeeds, and `br_on_cast_fail` is the same with the two paths swapped.
    - Each of them tests and gives the typed value in one step, which `ref.is_null` plus `ref.as_non_null`, or `ref.test` plus `ref.cast`, takes two for.
  - **Not intrinsics.** They take a label, and what they leave on the stack differs between the two paths, so they cannot be a plain call like `ref.test`. They are a choice the compiler makes when it lowers something else.
  - The null checks would give a better lowering for `x === null` than `ref.is_null` plus `ref.as_non_null`. That belongs to the `narrowing` feature, and changes only the output.
  - The cast forms can be built on `ref.test` and `ref.cast`. A cast is always written (`ref.cast<T>(x)`) and `ref.test` is a plain `i32` call, so nothing has to agree with TypeScript's narrowing. A `br_on_cast` would be a peephole for the written pattern `if (ref.test<T>(x)) { … ref.cast<T>(x) … }`.
  - It is an optimisation, so it can wait.
