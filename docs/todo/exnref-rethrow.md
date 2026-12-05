# Rethrow and `exnref`

`catch_ref` and `throw_ref` would allow `throw e` and passing a caught value around, which needs an `exnref` value type in the type system. Today the caught value can only be used as `Tag.is(e, T)` or `e.args[n]`.
