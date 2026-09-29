# 2. Concepts and invariants

There is a useful distinction between atomicity and freshness. The transaction boundary gives the mock store an all-or-nothing result. Cache invalidation then makes a later read converge on that committed result. If invalidation fails in a real cache system, the database can still be correct while readers are temporarily stale; this project models the ordering seam but does not model a distributed cache outage. Authorization at the service is a defense against accidental bypass, while authentication and actor identity provenance belong to the session layer. Keeping these boundaries explicit prevents a local test from becoming an exaggerated security or consistency claim.

Authorization answers whether an actor may attempt an operation. Validation answers whether the request has a meaningful shape. State transition logic answers whether the operation is legal now. These checks complement each other. A support viewer can read a config while seeing `auditTrail: []`, but cannot publish. An unknown role fails closed because the permission map has no matching grant. A malformed rule is rejected before it can become evaluator behavior.

The publish invariant is a conjunction: exactly one version is `ACTIVE`, the config pointer names that version, audit describes the transition, and readers do not observe a cache entry for the prior active version after commit. A transaction clone makes these writes atomic within this synchronous mock process. It does not claim a database transaction. The implementation deliberately rejects an async callback: a promise could schedule writes after the clone was committed and break the boundary.

Rollback preserves lineage by cloning a previously published document into a new version and setting `rollbackFromVersionId`. It does not simply move a pointer backward. The new clone becomes active, the former active record is retired, and an audit event records the source. Draft versions are not valid rollback targets. A wrong-config version is rejected by repository lookup filtered by both IDs, preventing a cross-config mix-up.

Numeric comparisons are deliberately narrow. `usageCount >= 0` is valid, but `country >= "0"` is not a numeric rule. The evaluator therefore avoids JavaScript `Number` coercion for arbitrary strings. Text operators remain text operations, and membership keeps its explicit array semantics. Stable rollout at 0 and 100 is tested as a boundary, while the version ID remains part of the existing bucket contract.

Error mapping is also an invariant: Zod or malformed JSON becomes a 400 response, known domain prefixes retain their status, and unexpected errors become a generic 500 message. The client must never receive a synthetic database password. Practice: write a one-sentence invariant for a failed publish. Solution: after the call throws, independent snapshots of configs, versions, and audit equal the pre-call snapshot and the old cached evaluation is still readable.

## A validation tightening is a migration

The schema now restricts `gte`/`lte` to a finite numeric `user.usageCount`, and
the evaluator no longer coerces with `Number()`. That is the right rule - a
threshold comparison against a string is a bug pretending to be a feature - but
it is also a **breaking change for data that already exists**, and the delivery
never said so.

Concretely, a rule document stored before this change with
`{ field: "user.usageCount", operator: "gte", value: "100" }` (a string):

- **Reads** keep working. Nothing re-validates a stored document on read, so the
  config still loads and the UI still shows it.
- **Evaluation** changes silently. The old evaluator coerced `"100"` with
  `Number()` and compared; the new one refuses a non-numeric value and the
  condition returns `false`. A rule that used to match now does not.
- **The next save fails.** `createVersionSchema` rejects the document, so the
  first person to edit that config gets a validation error on a rule they did
  not touch.

That last one is the classic shape of this problem: the breakage surfaces to
whoever next edits the record, not to whoever made the change. A migration for
this would be small and worth writing before shipping:

```ts
// one-off: coerce historical string thresholds, report the ones that cannot be
for (const version of featureConfigRepository.listAllVersions()) {
  for (const rule of version.document.rules) {
    for (const condition of rule.conditions) {
      if (condition.operator !== "gte" && condition.operator !== "lte") continue;
      if (typeof condition.value === "number") continue;
      const coerced = Number(condition.value);
      if (Number.isFinite(coerced)) condition.value = coerced;
      else report(`unconvertible threshold in ${version.id} rule ${rule.id}`);
    }
  }
}
```

The general rule: **tightening a validator is a data migration whenever stored
data already passed the looser one.** Ask "what is already in the table?"
before you ask "is the new rule correct?"
