# Struct accessors for JS

Struct and function references cannot cross the JS boundary, so exported code can only use them inside. To let JS read or build one, generate or write exported functions that take and return scalars (a getter per field, a constructor that takes the fields).

Decide whether the compiler generates them (an opt-in marker on the class) or the author writes them. Depends on [exported-types.md](exported-types.md) for typing them.
