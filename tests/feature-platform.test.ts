import assert from "node:assert/strict";
import test, { beforeEach } from "node:test";
import { POST as publishVersionRoute } from "../src/app/api/feature-configs/[featureConfigId]/versions/[versionId]/publish/route";
import { POST as createConfigRoute } from "../src/app/api/feature-configs/route";
import { resetMockDb } from "../src/lib/data/mock-db";
import { auditService } from "../src/services/audit-service";
import { createVersionSchema } from "../src/lib/validation/feature-config-schemas";
import { featureConfigRepository } from "../src/repositories/feature-config-repository";
import { userRepository } from "../src/repositories/user-repository";
import { featureConfigService } from "../src/services/feature-config-service";
import { mapDomainError } from "../src/lib/http/api-response";
import { readCachedActiveVersion, writeCachedActiveVersion } from "../src/lib/cache/config-cache";

beforeEach(() => {
  resetMockDb();
});

test("support viewer cannot publish a draft version", async () => {
  // This is worth a test because UI-only permission checks are never enough.
  // It catches the production bug where a read-only user can still hit the endpoint directly and change live behavior.
  const request = new Request(
    "http://localhost/api/feature-configs/cfg-checkout-upsell/versions/ver-checkout-3/publish",
    {
      method: "POST",
      headers: {
        "x-demo-actor-id": "actor-support",
      },
    },
  );

  const response = await publishVersionRoute(request, {
    params: Promise.resolve({
      featureConfigId: "cfg-checkout-upsell",
      versionId: "ver-checkout-3",
    }),
  });

  assert.equal(response.status, 403);
});

test("version schema rejects array values for non-in conditions", () => {
  // This is worth a test because rule documents become dangerous when operator/value semantics drift.
  // It catches the production bug where malformed JSON passes validation and later fails deep inside the evaluator.
  const parsed = createVersionSchema.safeParse({
    changeSummary: "Bad rule shape that should never be accepted.",
    document: {
      defaultVariant: "disabled",
      rules: [
        {
          id: "rule-bad",
          name: "Broken rule",
          description: "This rule should fail because equals cannot take an array.",
          priority: 100,
          rolloutPercentage: 10,
          variant: "enabled",
          conditions: [
            {
              id: "cond-bad",
              field: "request.country",
              operator: "equals",
              value: ["US", "CA"],
            },
          ],
        },
      ],
    },
  });

  assert.equal(parsed.success, false);
});

test("rollback rejects draft versions as rollback targets", () => {
  // This is worth a test because rollback is a state transition with real operational risk.
  // It catches the production bug where an unfinished draft could accidentally become live during an incident.
  const actor = userRepository.getById("actor-admin");

  assert.ok(actor);
  assert.throws(
    () => featureConfigService.rollbackVersion(actor, "cfg-checkout-upsell", "ver-checkout-3"),
    /Draft versions cannot be rollback targets/,
  );
});

test("repository scopes version lists to the requested config", () => {
  // This is worth a test because scoping mistakes are one of the easiest ways to leak unrelated data.
  // It catches the production bug where a detail view mixes versions across configs because one filter went missing.
  const versions = featureConfigRepository.listVersionsForConfig("cfg-smart-search");

  assert.ok(versions.length > 0);
  assert.ok(versions.every((version) => version.featureConfigId === "cfg-smart-search"));
  assert.ok(versions.every((version) => !version.id.startsWith("ver-checkout")));
});

test("service denies support viewer and omits audit detail", () => {
  const actor = userRepository.getById("actor-support");
  assert.ok(actor);
  assert.throws(() => featureConfigService.createConfig(actor, { key: "new_config", name: "New Config", description: "A sufficiently descriptive config.", ownerTeam: "Core" }), /FORBIDDEN/);
  assert.deepEqual(featureConfigService.getConfigDetail("cfg-checkout-upsell", actor).auditTrail, []);
});

test("the audit projection follows the permission map, not a role literal", () => {
  // The old code compared actor.role to the string "SUPPORT_VIEWER". This test
  // is the reason that had to change: a role nobody has hard-coded anywhere
  // must still get an empty audit trail, purely because it lacks audit:read.
  const analyst = userRepository.getById("actor-analyst");
  assert.ok(analyst);
  assert.ok(
    featureConfigService.getConfigDetail("cfg-checkout-upsell", analyst).auditTrail.length > 0,
    "a role holding audit:read must still see the trail",
  );

  const futureRestrictedRole = { ...analyst, id: "actor-future", role: "BILLING_VIEWER" as never };
  assert.deepEqual(
    featureConfigService.getConfigDetail("cfg-checkout-upsell", futureRestrictedRole).auditTrail,
    [],
    "an unknown/unmapped role must fail closed to an empty trail",
  );
});

test("numeric thresholds accept zero and reject duplicate identifiers", () => {
  const valid = createVersionSchema.safeParse({ changeSummary: "A valid numeric rule change.", document: { defaultVariant: "disabled", rules: [{ id: "r0", name: "Zero", description: "A valid zero threshold.", priority: 1, rolloutPercentage: 100, variant: "enabled", conditions: [{ id: "c0", field: "user.usageCount", operator: "gte", value: 0 }] }] } });
  assert.equal(valid.success, true);
  const duplicate = createVersionSchema.safeParse({ changeSummary: "A duplicate rule change.", document: { defaultVariant: "disabled", rules: [{ id: "r1", name: "Duplicate", description: "A valid description here.", priority: 1, rolloutPercentage: 100, variant: "enabled", conditions: [{ id: "c1", field: "user.role", operator: "equals", value: "ANALYST" }, { id: "c1", field: "user.role", operator: "equals", value: "ADMIN" }] }, { id: "r1", name: "Duplicate", description: "A valid description here.", priority: 2, rolloutPercentage: 100, variant: "beta", conditions: [{ id: "c2", field: "user.role", operator: "equals", value: "ADMIN" }] }] } });
  assert.equal(duplicate.success, false);
});

test("publish audit failure rolls back staged state", () => {
  const actor = userRepository.getById("actor-admin");
  assert.ok(actor);
  const before = structuredClone(globalThis.__W24_MOCK_DB__ ?? resetMockDb());
  const old = featureConfigRepository.getVersionById("ver-checkout-2");
  assert.ok(old);
  writeCachedActiveVersion("checkout_upsell_banner", old);
  const original = auditService.record;
  try {
    auditService.record = (() => { throw new Error("synthetic audit failure"); }) as typeof original;
    assert.throws(() => featureConfigService.publishVersion(actor, "cfg-checkout-upsell", "ver-checkout-3"), /synthetic audit failure/);
  } finally {
    auditService.record = original;
  }
  assert.deepEqual(globalThis.__W24_MOCK_DB__, before);
  assert.equal(readCachedActiveVersion("checkout_upsell_banner")?.id, old.id);
  const published = featureConfigService.publishVersion(actor, "cfg-checkout-upsell", "ver-checkout-3");
  assert.equal(published.status, "ACTIVE");
  assert.equal(featureConfigRepository.getById("cfg-checkout-upsell")?.activeVersionId, published.id);
});

test("unexpected and validation errors use safe HTTP envelopes", async () => {
  const malformed = mapDomainError(Object.assign(new Error("bad input"), { name: "ZodError" }));
  assert.equal(malformed.status, 400);
  const secret = mapDomainError(new Error("database password=secret"));
  assert.equal(secret.status, 500);
  assert.match(await secret.text(), /Unexpected server error/);
});

test("production create route maps malformed JSON to 400 without mutation", async () => {
  const before = structuredClone(resetMockDb());
  const response = await createConfigRoute(new Request("http://localhost/api/feature-configs", { method: "POST", headers: { "x-demo-actor-id": "actor-admin", "content-type": "application/json" }, body: "{bad" }));
  assert.equal(response.status, 400);
  assert.deepEqual(globalThis.__W24_MOCK_DB__, before);
});
