# A looser catch chain

A `catch (e)` must be one `if` / `else if` / `else` chain with an explicit final `else`, so an unmatched exception never propagates by accident. Statements after the chain could be allowed as an implicit catch-all. Only worth doing if the strict form proves annoying.
