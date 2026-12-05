# Recursive closures

A closure that refers to the variable it is being assigned to is rejected, because the binding does not exist until the closure does. A recursive function can be a declared function. If recursion through a closure is wanted, the environment would need a back-reference to the closure itself (a box set after creation), with a clear rule for which declarations qualify.
