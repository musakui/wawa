# Tables

**Table operations.** `table.get`, `table.set`, `table.size`, `table.grow`, `table.fill`, `table.copy`, `table.init`, `elem.drop`, element segments (active, passive and declarative) and `call_indirect`

Not started. A table's element type is `funcref` or `externref`, and neither exists as a value type yet ([host-references.md](host-references.md)), so that comes first.

The declaration syntax is undecided. Memories are a module-level `const` with limits as the type argument, so a table could follow that shape with an element type. It also needs `call_indirect` and `table.get`/`set`, and an answer for how it relates to function values, which use `call_ref` and need no table.
