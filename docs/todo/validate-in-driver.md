# Validate in the driver

`WebAssembly.validate` runs in the tests, not in `compile()`. Running it in the driver (it is async, because `parse` is) would make a bad module an internal compiler error outside the tests too.
