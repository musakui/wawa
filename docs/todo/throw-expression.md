# `Tag.throw` as an expression

`throw` is stack-polymorphic, so it could appear in operand position (`const x = ok ? v : Tag.throw(...)`). It is restricted to statements for now, which keeps the IR's typing simple. Needs the type of a throw in an expression to be bottom.
