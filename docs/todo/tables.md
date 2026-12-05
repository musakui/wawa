# Tables

The declaration syntax is undecided. Memories are a module-level `const` with limits as the type argument, so a table could follow that shape with an element type. It also needs `call_indirect` and `table.get`/`set`, and an answer for how it relates to function values, which already use `call_ref` and need no table.
