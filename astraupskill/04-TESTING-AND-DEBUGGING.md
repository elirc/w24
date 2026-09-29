# 4. Testing and debugging

The Node test runner executes the TypeScript test through `tsx` with server conditions, so imports resolve to the real route and service modules. This differs from a console script that duplicates the publish algorithm: a duplicate can pass while the route imports a different repository. Place new cases beside the fixture helpers, reset global state in setup, and assert positive and negative outcomes. Keep error injection narrow and restore the original method even when an assertion fails, or later cases will inherit the fake failure.

Run the focused suite from the project directory:

```powershell
node --conditions=react-server --import tsx --test tests/feature-platform.test.ts
```

The test file imports the real publish route, service, repositories, audit service, error mapper, and cache. It resets the global mock fixture between cases. This catches wiring errors that a standalone function test misses. The audit failure case uses an independent `structuredClone` snapshot before replacing `auditService.record`; after the throw it restores the method in a `finally` block. It also reads the cached old version, so the assertion covers both persistence and reader behavior.

The suite exercises permission denial for a support viewer, draft rollback rejection, cross-config lookup, zero numeric threshold validation, transaction rollback, successful publish, malformed input, and secret-safe error mapping. A positive assertion matters: an “all records are active” assertion over an empty array would pass without proving a publish happened. The successful test checks the returned status, the config pointer, and the one-active-version count.

When debugging a failure, first print the exact actor role and IDs at the route boundary, then inspect repository filters. If state appears to leak between tests, call `resetMockDb()` and clear cache globals; `clearAllMocks()` clears call history but does not restore persistent mock implementations. Freeze `Date.now` when cache expiry could make a slow test ambiguous. If a test unexpectedly sees a promise, inspect the transaction callback: `withMockTransaction` rejects thenables to preserve its synchronous contract.

Error tests should call [mapDomainError](../src/lib/http/api-response.ts) with an object that resembles the actual failure. A `ZodError` or malformed JSON maps to 400. A synthetic `Error("database password=secret")` maps to the generic 500 envelope without exposing its message. This test is about the client contract, not logging policy.

Practice: explain why a passing lint run does not prove rollback. Solution: lint checks static rules only; the test must execute a real failure after writes and compare independent before and after state snapshots. The delivery’s [verification record](VERIFICATION.md) names each command and its local terminal evidence.
