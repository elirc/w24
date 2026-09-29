# 3. Worked change: publish and rollback

Review the preconditions before reading the transaction body. Loading the config and target first avoids creating a partial record for a missing ID. The target must belong to the requested config, and only a draft can enter publish. Inside the callback, do not call an asynchronous repository or return a promise. A future SQL adapter would replace the mock wrapper with a database transaction, but it should preserve the same externally visible ordering and tests. Keeping this logic in one service makes direct callers and HTTP callers observe the same invariant.

The key implementation is in [feature-config-service.ts](../src/services/feature-config-service.ts).
This is the **literal current body** of `publishVersion`, copied from the file -
read it beside the file itself, not instead of it:

```ts
publishVersion(actor: Actor, featureConfigId: string, versionId: string): FeatureConfigVersion {
  assertPermission(actor.role, "versions:publish");
  const config = ensureConfigExists(featureConfigId);
  const targetVersion = ensureVersionExists(featureConfigId, versionId);

  if (targetVersion.status !== "DRAFT") {
    throw new Error("INVALID_STATE:Only draft versions can be published.");
  }

  const currentlyActive = featureConfigRepository.getActiveVersionForConfig(featureConfigId);

  const publishedVersion = withMockTransaction(() => {
    if (currentlyActive) {
      featureConfigRepository.updateVersion({
        ...currentlyActive,
        status: "ROLLED_BACK",
      });
    }

    const next = featureConfigRepository.updateVersion({
      ...targetVersion,
      status: "ACTIVE",
      publishedById: actor.id,
      publishedAt: new Date().toISOString(),
    });

    featureConfigRepository.updateConfig({
      ...config,
      activeVersionId: next.id,
      updatedAt: new Date().toISOString(),
    });

    auditService.record({
      action: "VERSION_PUBLISHED",
      actor,
      featureConfigId,
      versionId: next.id,
      summary: `Published v${next.versionNumber} for ${config.key}.`,
      metadata: { previousActiveVersionId: currentlyActive?.id ?? null },
    });

    return next;
  });
  invalidateFeatureCache(config.key);

  return publishedVersion;
}
```

Note the repository API, because an earlier draft of this chapter got it wrong
and a junior copying that draft would have written code that does not compile:

| What it is | What it is **not** |
|---|---|
| `featureConfigRepository.updateVersion(version)` - one whole version object, spread-and-override | `updateVersion(id, patch)` |
| `featureConfigRepository.updateConfig(config)` - one whole config object | `update(id, patch)` |
| There is no "retire all active versions" helper; the previous active version is fetched first (`getActiveVersionForConfig`) and set to `ROLLED_BACK` inside the boundary | `retireActiveVersions(featureConfigId)` |
| The audit action is `"VERSION_PUBLISHED"` and `record` takes `actor` (the whole actor) | `"PUBLISHED"` / `actorId` |

This "whole object in, whole object out" repository style is a deliberate
choice worth recognizing: it makes every write a complete replacement, so a
caller cannot accidentally leave a record half-updated. The price is that you
must spread the current record (`...currentlyActive`) or you will blank the
fields you did not mention.

The critical ordering is visible in the body above: all repository and audit writes happen inside the synchronous boundary; cache invalidation is after it. If `auditService.record` throws, the callback throws, the cloned state is discarded, and invalidation is never reached. If it returns, the clone is committed and then readers are told to reload.

Rollback follows the same boundary but constructs a new version from the selected published target. The new record carries `rollbackFromVersionId`, then the config pointer and audit are updated together. This lineage is useful to operators because “restore” remains an auditable new release.

Matched practice: modify a naive implementation that calls `invalidateFeatureCache` before `auditService.record`. Solution: move invalidation after `withMockTransaction` returns. Add a test that stubs `auditService.record` to throw, freezes time, snapshots state with `structuredClone`, writes an old cached entry, and asserts all three are unchanged. This is a real in-process test using the project’s imports, not a copied algorithm.

## Two things this pass changed in the code

**1. The audit projection no longer hard-codes a role.** `getConfigDetail` used
to read:

```ts
auditTrail: actor && actor.role === "SUPPORT_VIEWER" ? [] : auditService.listByFeatureConfigId(featureConfigId),
```

In a file that imports a permission map, that is policy drift waiting to
happen: add a `BILLING_VIEWER` role tomorrow and it silently gets the full
audit trail, because it is not the one role somebody remembered to name. It now
reads:

```ts
auditTrail:
  actor && hasPermission(actor.role, "audit:read")
    ? auditService.listByFeatureConfigId(featureConfigId)
    : [],
```

`SUPPORT_VIEWER` is the only role without `audit:read` in
`src/lib/auth/permissions.ts`, so observable behavior is identical today - and
`hasPermission` already returns `false` for a role that is not in the map at
all (`(rolePermissions[role] ?? []).includes(...)`), so an unknown role fails
closed here too. The new test
`"the audit projection follows the permission map, not a role literal"` proves
both halves: an `ANALYST` still sees the trail, and an invented
`BILLING_VIEWER` gets `[]`. This is the chapter's own fail-closed lesson
applied to the chapter's own code.

**2. The publish and rollback bodies were reformatted.** The transaction
refactor had left `if (currentlyActive) featureConfigRepository.updateVersion({`
as a one-line body and the `auditService.record({...})` block at the
pre-refactor indentation. Braces are restored and the blocks are re-indented.
No behavior changed - but the centerpiece file of a teaching course should not
read like a botched merge.
