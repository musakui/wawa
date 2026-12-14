# Rethrow and `exnref`

This needs an `exnref` value type in the type system, which the source cannot write today. The caught value can only be used as `Tag.match(e, ...)`, `Tag.rethrow(e)` or `throw e`, and not stored, passed or returned, so:

- passing a caught exception to another function, or keeping it past the handler, which is what a logging or cleanup helper would want
- `exnref` in a function signature, a struct field or a tag payload

Without those, `exnref` is an implementation detail of the exceptions feature.
