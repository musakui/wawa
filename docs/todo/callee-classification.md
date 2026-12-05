# Classify callees with `getResolvedSignature`

Calls are classified by AST shape plus `symbolOf`. `checker.getResolvedSignature` would be more direct, and would see through aliases.

The same question is asked in several places by hand: is this symbol an intrinsic, and which class
owns it. `core.js` (`intrinsicOwner`, and `symbol.name === 'const'` next to `isIntrinsic` in
`lowerCall`), `memory.js` (`Memory`) and `context.js` (`callKey`) each do their own version. A single
descriptor for "which intrinsic is this call", returned by one function, would replace them. Do it
together with the change above, since both decide what a call is.
