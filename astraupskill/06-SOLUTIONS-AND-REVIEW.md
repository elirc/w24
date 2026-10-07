# 6. Solutions and review rubric

Changed-file completeness matters as much as the diff. Compare every staged file with the immutable baseline and list each changed source, configuration, test, and original snapshot. Generated build folders, dependencies, databases, and environment files obscure what another engineer must review and reproduce. A good review answers three questions quickly: which behavior changed, which executable test proves it, and which production property remains outside the harness. The manifest and course link those answers, while the the lead reviewer performs guarded apply only after independent review.

The permission solution is to call `assertPermission(actor.role, permission)` at the first line of each service entry point that can mutate or evaluate protected data. Route checks remain valuable, but service checks prevent direct callers from bypassing them. Unknown roles receive no implicit grant. For detail reads, pass the actor through and return an empty audit trail for the support viewer contract; do not fetch and then accidentally render restricted audit data.

The validation solution is a schema refinement rather than evaluator guesswork. Duplicate rule IDs and condition IDs are rejected during parsing. `gte` and `lte` are permitted only for `user.usageCount`, and the value must be a finite number. The evaluator still handles text operators and membership explicitly. This keeps a string such as `""` from becoming numeric zero through coercion.

The transaction solution stages every relevant repository write, including the audit write, inside `withMockTransaction`. Its callback must be synchronous. A cache invalidation call follows the successful return. A review should reject code that invalidates before the audit write, catches and suppresses audit errors, or claims that a mock clone is equivalent to a database transaction. It should also verify that rollback creates a new lineage record.

The error solution distinguishes known failures from unexpected ones. [api-response.ts](../src/lib/http/api-response.ts) recognizes validation and malformed JSON as 400, permission as 403, and domain prefixes such as `NOT_FOUND:` or `INVALID_STATE:` according to the existing envelope. An unknown error receives a safe generic message. The original error can still be logged server-side by a caller, but its secrets do not become response text.

Review practice: mark each statement as proven, inferred, or untested. “Audit failure leaves mock state unchanged” is proven by the test. “Two workers cannot publish concurrently” is untested because there is no database or process lock. “Suspense fallback prevents startup streaming failure” is supported by the source/build path, while browser interaction needs a browser check. The honest limit is part of a high-quality review, not an apology.

## Senior-review findings outside the fixed paths

Found by reading the code during the documentation refinement; none of these were executed.

1. **Anonymous requests are PLATFORM_ADMIN.** `resolveRequestActor` falls back to `"actor-admin"`
   when neither the `x-demo-actor-id` header nor the `asActorId` query parameter is present
   (`src/lib/auth/session.ts:24`). A plain `curl -X POST .../publish` with no identity at all passes
   every permission check. The browser hook makes the same choice (`src/hooks/use-actor-id.ts:7`).
   For a demo the switcher is fine; the fallback should be "unauthenticated" (`throw`), not the most
   privileged actor. Classify: **proven by reading**, **untested**.
2. **Identity from a query string.** `asActorId` (`session.ts:23`) lets any link carry an identity,
   which ends up in browser history, logs and `Referer` headers.
3. **Create paths are not transactional.** `createConfig` and `createVersion` write the record and
   then the audit entry without `withMockTransaction` (`src/services/feature-config-service.ts:105-113`
   and `:139-147`). Inject the same audit failure used for publish and the record stays while the
   audit is missing — the opposite of the publish guarantee.
4. **Check-then-create on config keys.** `createConfig` checks `getByKey` (line 88) and then
   inserts (line 105). In this single-threaded mock that is safe; with a real database it needs the
   unique constraint the Prisma schema already declares (`prisma/schema.prisma:53`) and a mapped
   conflict error.
5. **Rollback to the current version is allowed.** `rollbackVersion` rejects only DRAFT targets
   (lines 205-207), so rolling back to the version that is already ACTIVE marks it ROLLED_BACK and
   creates an identical new ACTIVE clone — a no-op that reshuffles rollout cohorts because the
   bucket hashes the version id (`src/lib/runtime/evaluator.ts:47-56`).
6. **Fixed conflict message.** `mapDomainError` answers every `CONFLICT:` error with "A config with
   that key already exists." (`src/lib/http/api-response.ts:47-49`), so any future conflict type
   will be mislabelled.
7. **Actor directory exposed.** `GET /api/feature-configs` returns every actor's name, email and
   role to any `configs:read` caller (`src/app/api/feature-configs/route.ts:20-23`).

## What the "transaction" actually is

Before reviewing anyone's transaction solution, read the thing being reviewed: `src/lib/data/mock-db.ts:228`. It clones the whole mock database, restores the previous one on a throw, and rejects a callback that returns a promise — which is the source of the "callback must be synchronous" rule.

```ts
export function withMockTransaction<T>(callback: () => T): T {
  const previous = getMockDb();
  globalThis.__W24_MOCK_DB__ = structuredClone(previous);
  try {
    const result = callback();
    if (result && typeof (result as unknown as { then?: unknown }).then === "function") {
      throw new Error("INVALID_STATE:Mock transactions must be synchronous.");
    }
    return result;
  } catch (error) {
    globalThis.__W24_MOCK_DB__ = previous;
    throw error;
  }
}
```

