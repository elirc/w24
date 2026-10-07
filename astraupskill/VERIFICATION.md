# Verification and limits

Evidence labels are exact because a historical command record is useful only when command, working directory, exit code, and output agree. The manifest points at local records rather than claiming a count inferred from source annotations. If a future change modifies source after these checks, regenerate the manifest and rerun commands. A reader can inspect JSON, open the paired log, and reproduce from the project root. That chain is the boundary between a teaching example and an auditable handoff.

The delivery was checked in the isolated stage folder with these exact commands and records under `astra-remaining-improvements/checks/38cbd0ab05af/`:

```text
node --conditions=react-server --import tsx --test tests/feature-platform.test.ts
npm run lint
npx tsc --noEmit
npm run build
```

**That first command runs 9 of the delivered tests, not all of them.** The
delivery ships 11: 9 in `tests/feature-platform.test.ts` and 2 in
`src/lib/auth/security-boundary.test.ts`, and only the later
`w24_tests_final_20260913` record covers both. There is now a script, so the
whole suite has one name:

```json
"test": "node --conditions=react-server --import tsx --test tests/feature-platform.test.ts src/lib/auth/security-boundary.test.ts"
```

```bash
# macOS / Linux / Windows
npm test
```

The latest lint record is `w24_lint_delivery_20260913.json` with a passing exit code. Existing passing records are `w24_typecheck_final_20260913.json` and `w24_build_final_20260913.json`; their paired `.log` files contain terminal output. For the tests, cite **`w24_tests_final_20260913`** (all 11 tests across both files), not `w24_tests_20260913i.json` - that earlier record's log reads `# tests 9` because its command named only `tests/feature-platform.test.ts`. The build is a Next production build. The source references in this course point to the same staged files used for those checks.

The test harness uses the real service, repositories, in-process cache, and global mock fixture. It verifies authorization at service entry, safe errors, schema boundaries, publish and rollback invariants, audit-failure restoration, cache preservation, and malformed-JSON handling on the create route (`tests/feature-platform.test.ts:156-161`). No current test inspects startup or page source structure. It does not establish SQL transaction durability, concurrent writer isolation, multi-process cache coherence, production authentication, or browser interaction. The mock transaction is synchronous by design and rejects thenables. Identifier counters can have gaps after failed attempts. Rollout bucketing includes version ID and may reshuffle cohorts after publish or rollback.

To reproduce from the delivered project, install dependencies with the existing lockfile, then run the commands above from the project root. Do not copy generated `.next`, `node_modules`, databases, or private environment files into a source delivery. For a source review, begin with [README](README.md), inspect [the actual test](../tests/feature-platform.test.ts), and follow the links in [the codebase map](01-CODEBASE-MAP.md).

Practice: replace “the system is transaction-safe” with a precise evidence statement. Solution: “The synchronous mock transaction restores cloned repository state after an injected audit failure, and the test confirms the old cache remains; database durability and concurrency remain untested.”

## Re-verified by the review-fix pass (2026-09-17)

```text
npm test   ->   # tests 12 / # pass 12 / # fail 0
```

Twelve, not eleven, because this pass added
`"the audit projection follows the permission map, not a role literal"` to
`tests/feature-platform.test.ts` alongside the `getConfigDetail` change. Say
"12 tests in two files" from here on, and check the number yourself - three
different counts for this suite have been in circulation, which is exactly the
habit chapter 06 warns about (mark each statement proven, inferred, or
untested).

`npm run lint` and `npx tsc --noEmit` were re-run in this pass and both exit 0.
`npm run build` was not re-run; the delivered `w24_build_final_20260913` record
still describes it, and the changes since are confined to
`src/services/feature-config-service.ts`, `tests/feature-platform.test.ts` and
`package.json` scripts.
