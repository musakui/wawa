# Control flow

Instructions and statements WASM has that the language does not. Checked against the WebAssembly 3.0 core spec (instruction syntax and the instruction index) and against `types/` and `lib/`. Labeled `break` and `continue` are done (see "Labels" in [design.md](../design.md)), as are comparisons, `!` and `?:`. The rest are in order of how much work they are.

## Small

- **Tail calls.** `return_call`, `return_call_ref` and `return_call_indirect` are all in the 3.0 spec. There is no syntax: a `return` whose whole operand is a call lowers to the tail form, so it is a peephole in `return` lowering. It changes the stack depth (deep recursion stops overflowing) and drops the caller's frame from a stack trace, and nothing else a program can observe, unless a handler is around the `return` (see below).
  - **Pieces.** A `return_call` statement in the IR and the printer, and the check in `return` lowering. `return_call_ref` is for a call through a function value, which can be done now, and `return_call_indirect` waits on tables ([tables.md](tables.md)).
  - **Rules.**
    - The call must be the whole operand: `return f(x) + 1` is not a tail call.
    - The callee's results must match the caller's, which for tuples and references means they are the same types. Otherwise it is a plain `call` and `return`.
  - **Not inside a `try`.** The call leaves the function, so a `catch` or a `finally` around the `return` would never see an exception from the callee or run its cleanup. A `return` inside a `try` has to stay a plain `call` and `return`. There is no `try` yet, so this is a note for when it lands: `hoistExits` in `exceptions/finally.js` is where the `finally` case is handled, and the function state is where the check would read whether a handler is open.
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
