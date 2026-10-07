# Testing Rationale

`tests/feature-platform.test.ts` is intentionally small and boundary-focused because the current build uses mock persistence. The goal is to lock the behaviors most likely to cause production incidents when a real database is introduced.

Test: `support viewer cannot publish a draft version`
File: `tests/feature-platform.test.ts`
Why this matters: This verifies that the backend rejects a protected action even if the caller bypasses the UI. It protects against the classic bug where read-only users can still mutate state by calling the route directly.
What a more thorough production suite would add: Route tests for every protected endpoint, plus session-expiry and malformed-actor scenarios.

Test: `version schema rejects array values for non-in conditions`
File: `tests/feature-platform.test.ts`
Why this matters: Dynamic config systems fail dangerously when malformed JSON sneaks past the validation boundary and only crashes during live evaluation. This test keeps the rule-document contract honest.
What a more thorough production suite would add: Table-driven tests for every operator, plus fixtures that assert exact error messages returned by the API layer.

Test: `rollback rejects draft versions as rollback targets`
File: `tests/feature-platform.test.ts`
Why this matters: Rollback is a state transition, not just a write. This test guards against the operationally risky bug where an unfinished draft can become active during an incident response.
What a more thorough production suite would add: Publish-then-rollback lifecycle tests, concurrent publish simulations, and checks that audit entries and cache invalidation happen together.

Test: `repository scopes version lists to the requested config`
File: `tests/feature-platform.test.ts`
Why this matters: Data scoping bugs are easy to miss in CRUD systems because the UI still “looks” fine until someone notices mixed records. This test keeps the repository filter explicit.
What a more thorough production suite would add: End-to-end detail-page tests, database-level query assertions once Prisma is wired, and tenant-scoping tests if multi-tenancy is added later.

Test: `service denies support viewer and omits audit detail`
File: `tests/feature-platform.test.ts` (line 94)
Why this matters: It calls `featureConfigService.createConfig()` directly, without a route, and expects `FORBIDDEN`; and it confirms `getConfigDetail()` returns an empty `auditTrail` for a role without `audit:read`. Together they prove the service, not just the route, owns the policy.

Test: `the audit projection follows the permission map, not a role literal`
File: `tests/feature-platform.test.ts` (line 101)
Why this matters: An ANALYST (holds `audit:read`) sees the trail; an invented role sees none. This guards the change from a hard-coded `"SUPPORT_VIEWER"` comparison to `hasPermission()` in `getConfigDetail()`.

Test: `numeric thresholds accept zero and reject duplicate identifiers`
File: `tests/feature-platform.test.ts` (line 120)
Why this matters: `gte 0` is a legitimate rule and must not be rejected as falsy; duplicate rule or condition ids would make evaluation traces ambiguous.

Test: `publish audit failure rolls back staged state`
File: `tests/feature-platform.test.ts` (line 127)
Why this matters: It replaces `auditService.record` with a throwing stub, publishes, and asserts the whole mock database equals its earlier snapshot and the cached active version is still the old one. This is the executable form of the "publish is one visible transition" rule. It says nothing about SQL durability or concurrent publishers.

Test: `unexpected and validation errors use safe HTTP envelopes`
File: `tests/feature-platform.test.ts` (line 148)
Why this matters: A `ZodError`-named error maps to `400`; an arbitrary error containing a secret maps to a generic `500` body.

Test: `production create route maps malformed JSON to 400 without mutation`
File: `tests/feature-platform.test.ts` (line 156)
Why this matters: It drives the real route handler with a broken body and checks both the status and that the mock database did not change.

Tests: `fails closed for an unknown runtime role` and `enforces debug permission at the direct service entry point`
File: `src/lib/auth/security-boundary.test.ts`
Why this matters: `hasPermission()` returns `false` for a role missing from the map, and `evaluationService.debugEvaluate()` throws `FORBIDDEN:evaluations:debug` for SUPPORT_VIEWER even when called without a route.

Not covered: the `actor-admin` fallback for identity-less requests (`src/lib/auth/session.ts:24`), the non-transactional `createConfig()`/`createVersion()` audit path, and rollback to the currently active version.
