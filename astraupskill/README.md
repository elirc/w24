# w24 upskill course

This course follows the implemented feature configuration platform from a request at the API boundary through permissions, validation, version state, cache behavior, and evaluation. Read the chapters in order: [codebase map](01-CODEBASE-MAP.md), [concepts](02-CONCEPTS.md), [worked change](03-WORKED-CHANGE.md), [testing and debugging](04-TESTING-AND-DEBUGGING.md), [practice](05-PRACTICE.md), [solutions](06-SOLUTIONS-AND-REVIEW.md), [trace lab](07-TRACE-LAB.md), and [verification](VERIFICATION.md).

The examples refer to the actual files in this delivery. Source excerpts are copied from the tested stage and include their imports or enough surrounding placement to locate them. Commands are intended to run from the project folder: `npm test` (which runs both test files - see [verification](VERIFICATION.md)), `npm run lint`, and `npx tsc --noEmit`. The test suite uses the in-process mock database, repositories, cache, and service. It demonstrates application invariants and rollback at the mock boundary; it does not prove SQL durability, multi-process locking, or browser behavior.

The central exercise is to reason about a publish as one visible state transition. A successful publish has one active version, a matching config pointer, an audit entry, and an invalidated cache. A failed audit must leave the previous database snapshot and cached evaluation available. The same service owns authorization at entry so a caller cannot bypass a route guard by importing the service directly.

Keep the course honest while extending it. `withMockTransaction` rejects thenable callbacks because an asynchronous callback would escape its synchronous clone-and-commit boundary. ID counters may advance after a failed attempt; that is an acceptable identifier gap, while stored records remain unchanged. Rollout bucketing includes the version ID, so publishing or rolling back can reshuffle cohorts under the existing contract.

For a short review loop, start with [the test fixture](../tests/feature-platform.test.ts), compare the corresponding implementation in [feature-config-service.ts](../src/services/feature-config-service.ts), then inspect [mock-db.ts](../src/lib/data/mock-db.ts) and [config-cache.ts](../src/lib/cache/config-cache.ts). Finish with [VERIFICATION.md](VERIFICATION.md), which records the exact local evidence labels.

Every chapter contains a matched practice prompt and an answer or expected observation. The prompts use names that exist in this project, so learners can run them against the same fixture instead of copying an imaginary framework. When adapting the lessons to a production database, preserve the invariant and replace the mechanism only after adding adapter-level tests. The source links are relative to this course folder and are checked by the delivery preparation script. A reader should be able to begin with the map, make a prediction, run one command, and explain why the observed state follows from the code.

The course also models disciplined evidence. A passing static check says that the source is acceptable to the configured linter. A passing Node test says that selected application paths behaved correctly in process. A production build says that the Next application compiled. None of these records silently expands into a claim about network deployment, SQL locking, or browser usability. Those boundaries are repeated because reliable engineering depends on matching language to what was actually executed.

Use the links as a navigation graph. The map names the load-bearing modules, the concepts chapter states the invariants, the worked change shows placement and ordering, and the testing chapter explains why the fixture is meaningful. The practice chapter asks you to operate the real service. The solution chapter gives a review rubric. The trace lab lets you reconstruct one request, while verification closes the loop with local terminal records and reproducible commands. This sequence turns a diff into a learnable system without hiding its limits.

## Before you start

**Prerequisites.** TypeScript and React basics. No database is needed and none
is used: despite `@prisma/client` sitting in `package.json` and a `prisma/`
directory existing, **every "transaction" in this project is a
`structuredClone` of an in-memory object** (`src/lib/data/mock-db.ts`). If you
came here for Prisma transaction practice, this is not that project - the
lesson is about *ordering and boundaries*, which transfers to SQL, not about
SQL itself.

**Toolchain.** Node 22.x, npm 10.x, Next 16.2.3. `npm ci`, then `npm test`.

**Time estimate (about half a day).**

| Chapter | Budget |
|---|---|
| 01-CODEBASE-MAP | 20 min |
| 02-CONCEPTS | 40 min |
| 03-WORKED-CHANGE | 45 min |
| 04-TESTING-AND-DEBUGGING | 30 min |
| 05-PRACTICE | 90 min |
| 06-SOLUTIONS-AND-REVIEW | 30 min |
| 07-TRACE-LAB + VERIFICATION | 30 min |

## Glossary

| Term | What it means here |
|---|---|
| **Actor** | The user making the request, carrying a `role`. Passed explicitly into every service method rather than read from ambient state. |
| **Permission vs role** | `"audit:read"` is a permission; `ANALYST` is a role. `rolePermissions` maps one to the other. Code should ask about permissions, never compare role names. |
| **Fail closed** | When the answer is unknown, deny. `(rolePermissions[role] ?? []).includes(...)` returns `false` for an unknown role instead of throwing or allowing. |
| **Service entry point** | The first line of a service method. Guarding *here* rather than only in the route means an internal importer cannot bypass the check. |
| **`withMockTransaction`** | Clone the whole mock database, run a **synchronous** callback, keep the clone only if it returns, restore on throw. It rejects a thenable because a promise could schedule writes after the clone was committed. |
| **Cache invalidation ordering** | `invalidateFeatureCache` runs *after* the transaction returns. Invalidate before commit and a reader can repopulate the cache from state that then rolls back. |
| **Version status** | `DRAFT` -> `ACTIVE` -> `ROLLED_BACK`. Only a draft can be published; only a non-draft can be a rollback target. |
| **Rollback = new version** | Restoring an old config creates a *new* `ACTIVE` version carrying `rollbackFromVersionId`, so the history stays append-only and auditable. |
| **Rollout bucketing** | Deciding which users see a variant. It hashes the version ID, so publishing reshuffles cohorts - a documented property, not a bug. |
| **Proven / inferred / untested** | The review vocabulary from chapter 06. Attach one of these three labels to every claim you make about a system. |
