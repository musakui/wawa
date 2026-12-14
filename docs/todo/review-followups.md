# Follow-ups from the review of the control, namespaces, memory and structs commits

## Decided, no code change

- [x] `condition` (and any `first` hook) stops at the first result that is not `undefined`, so a feature that returns `INVALID` hides the ones after it. This is right: `INVALID` means "mine, and wrong, already reported", and going on would report twice or let another feature accept what the first rejected. The rule is that a feature returns `undefined` for "not mine" and anything else, `INVALID` included, ends the chain. The two `condition` owners, `operators` and `narrowing`, only return `INVALID` after they have claimed a node.
  - Optional: say the rule in the doc comment of `MERGE` in `lib/lower/compose.js`, and add a `compose.test.js` with two hand-built features where the first returns `INVALID` and the second must not run. The same file can test the other merge modes, the unique-key errors, `requires`, and the error for an exclusive hook that two features define.

## Waits on a second user

- [ ] `destructure` returns `void`, so it cannot say "not mine" and stays exclusive. Nothing needs this until a second feature claims it, such as assignment destructuring ([assignment-destructuring.md](assignment-destructuring.md)). The change:
  - Return `true` when the hook took the declaration, and `undefined` when it did not. Not `false`, since `firstHook` only skips `undefined`.
  - Add it to `MERGE` as `first`. That mode never consults the default hook, so the default becomes `() => undefined` and the "unsupported" report moves to the call site, `lowerDestructure` in `core.js`.
  - `tuples` `destructure` returns `undefined` for what it does not take, and its message (`only a call that returns a tuple can be destructured`) moves to the fallback.
