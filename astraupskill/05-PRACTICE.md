# 5. Practice lab

For an extension, add cases for rollout percentages of zero and one hundred. Use two subject keys and inspect the returned explanation instead of assuming a random result. Then republish the same document under a new version and explain why a subject may move cohorts: the bucket input includes `versionId`. A correct solution documents that behavior as the current contract and avoids silently changing the hashing formula. Another extension sends an empty body to the route and checks for a safe validation failure with no repository mutation. These exercises connect schema, evaluator, route, and cache behavior without claiming browser or remote database coverage.

Use the actual project folder and imports. First, reset the fixture and inspect the seed config `cfg-checkout-upsell`. Identify its active version and a draft version. Predict the result of calling `featureConfigService.publishVersion` with the `SUPPORT_VIEWER` actor. Then run the focused suite and locate the matching test in [feature-platform.test.ts](../tests/feature-platform.test.ts).

Second, create a rule document with two conditions that share the same condition ID. Parse it with `createVersionSchema.safeParse`. Predict whether the schema accepts it. Repeat with `{ field: "user.usageCount", operator: "gte", value: 0 }`, then with a text field using `gte`. Record why each result follows the contract in [feature-config-schemas.ts](../src/lib/validation/feature-config-schemas.ts).

Third, stage a failure. Save `const before = structuredClone(getMockDb())`, write an old active evaluation with `writeCachedActiveVersion`, replace `auditService.record` with a throwing function, and call publish as an allowed release actor. Restore the method in `finally`. Compare `JSON.stringify(before)` to a fresh clone and read the cache. The expected result is a thrown error, identical stored state, and the old cached value.

Fourth, stage success after resetting state. Publish the draft and check that the returned version is `ACTIVE`, `getById(config).activeVersionId` equals its ID, and the active count is one. Repeat rollback against a published target and check that the returned ID is new and `rollbackFromVersionId` points at the target.

Fifth, exercise the HTTP contract by sending malformed JSON to the publish route and by calling `mapDomainError` with a named Zod-like error and an unexpected secret-bearing error. Capture status and JSON body. Do not claim this proves a network server, database durability, or a browser render; these are in-process checks.

Matched challenge: predict whether a cached value expires during a slow run. Solution: freeze the clock around the failure test, because cache freshness is a separate variable from transaction rollback. Keep the test fixture real and reset all mutated globals when finished.

## Red-first exercise: watch the guards fail

The snapshots in `astraupskill/original/` are the pre-change files. Use them to
restore after each step. Run `npm test` between steps and write down the first
failing assertion each time.

1. **Move the guard back to the route.** Delete
   `assertPermission(actor.role, "versions:publish")` from
   `publishVersion` in `src/services/feature-config-service.ts`. Expect
   `"support viewer cannot publish a draft version"` to keep passing (the route
   still guards) and the *service-level* denial test to fail. That gap is the
   whole thesis of the course: a route guard is not a trust boundary.
2. **Invalidate the cache too early.** Move `invalidateFeatureCache(config.key)`
   inside the `withMockTransaction` callback, above `return next`. Expect the
   rollback test to fail on the cache assertion
   (`readCachedActiveVersion(...)?.id === old.id`) - the stale entry is gone even
   though the transaction rolled back.
3. **Re-break the audit projection.** Restore
   `actor.role === "SUPPORT_VIEWER" ? [] : ...`. Expect
   `"the audit projection follows the permission map, not a role literal"` to
   fail on the invented `BILLING_VIEWER`, which now receives the full trail.
4. **Let a thenable through.** Remove the thenable rejection in
   `withMockTransaction` and pass an `async` callback. Predict what happens to
   the commit boundary *before* you run it, then run it.

Step 1 is the valuable one, for the same reason as always: a breakage that the
obvious test does not catch tells you what your suite is actually measuring.
