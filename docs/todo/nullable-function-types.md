# Nullable function types

`(() => i32) | null` is rejected. Only a struct can be `T | null`. A function type would need a nullable `$clo` reference, a null check as a condition, and a `ref.as_non_null` before a call. The closure environment is already nullable for closures that capture nothing, so `$clo.S` itself is the thing to make nullable.
