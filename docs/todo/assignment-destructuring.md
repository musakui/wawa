# Assignment destructuring

`[a, b] = [b, a]` is rejected. It would be a free swap, since both values are on the stack before either local is set. Needs the destructure statement to accept existing locals and globals, and a decision on boxed variables (a captured and reassigned variable cannot be a destructure target today).
