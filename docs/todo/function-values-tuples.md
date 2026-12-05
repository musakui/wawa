# Function values that return tuples

A function type whose result is a tuple is rejected, because the sig only models one result. A `$fn` type can have several results, and `call_ref` returns them, but the tuple rules (only destructured, returned or dropped) would have to apply to a call through a value.
