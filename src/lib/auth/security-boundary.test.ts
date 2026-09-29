import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { hasPermission } from "./permissions";
import { evaluationService } from "@/services/evaluation-service";

const analyst = { id: "a", name: "Analyst", email: "a@example.com", role: "ANALYST" as const };

describe("security boundaries", () => {
  it("fails closed for an unknown runtime role", () => {
    assert.equal(hasPermission("UNKNOWN" as never, "evaluations:debug"), false);
  });

  it("enforces debug permission at the direct service entry point", () => {
    assert.throws(() => evaluationService.debugEvaluate({ ...analyst, role: "SUPPORT_VIEWER" }, "missing", {}), /FORBIDDEN:evaluations:debug/);
  });
});
