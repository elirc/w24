# 7. Trace lab: one request in time

Add the error mapper as a fifth box when tracing malformed input. Parsing or schema validation produces a recognizable validation error. The route catches it and asks `mapDomainError` for the public envelope; the service never mutates state. For an unexpected exception, the mapper drops the original message from the response. This gives clients a stable shape while preserving a place for server logs. Distinguish a returned 400 or 403 from a thrown exception: the route translates domain behavior into HTTP, while the service remains useful to jobs and tests.

Trace `POST /api/feature-configs/cfg-checkout-upsell/versions/ver-checkout-3/publish` in this order. The route parses the URL parameters and request body, resolves the current actor, and invokes the service. The service checks `versions:publish`, verifies that both IDs belong together, and confirms the target is a draft. No cache is changed during these checks.

At the transaction boundary, the mock database is cloned. The old active version is changed to its retired state; the draft receives `ACTIVE`, publisher, and timestamp fields; the config’s `activeVersionId` pointer is updated; and the audit repository records the event. The callback returns the new version, so the clone becomes current. Only then does `invalidateFeatureCache` remove the active entry. A later evaluation repopulates it from the new pointer.

Now branch at the audit write. The repository changes exist only in the clone. `auditService.record` throws, so `withMockTransaction` restores the previous global state and rethrows. The service never reaches cache invalidation. A reader can still receive the old cached evaluation. This sequence is the concrete reason cache invalidation belongs after commit.

Rollback traces similarly, but first loads a published target and clones its document into a new version. The new version records `rollbackFromVersionId`; the pointer and audit change in the same boundary. A draft target stops before the boundary with `INVALID_STATE`. A version belonging to another config cannot pass `ensureVersionExists`.

Practice: draw four boxes labelled route, service, transaction, cache and put the audit write in the correct box. Solution: route handles transport; service handles authorization and business rules; transaction covers repository plus audit writes; cache follows commit. Link back to [the map](01-CODEBASE-MAP.md) and compare the source lines in [feature-config-service.ts](../src/services/feature-config-service.ts). Remember that the version ID participates in rollout bucketing, so a new rollback version can select a different cohort even when its document is identical.

## The publish path, boxed

Read `src/services/feature-config-service.ts:152` against your four boxes. The permission and state checks are outside the transaction, the retire/activate/pointer/audit writes are inside it, and `invalidateFeatureCache` is the line *after* it.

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
        featureConfigRepository.updateVersion({ ...currentlyActive, status: "ROLLED_BACK" });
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
  },
```

