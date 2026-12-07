import type { State, Scope, Operation } from "../billing/contracts";
import { demoId, demoCompany, demoProperty } from "./occupancy";
export { demoId, demoCompany, demoProperty };
export const billingDate = "2026-11-01";
export const billingScope = (actor = "preparer"): Scope => ({
  companyId: demoCompany,
  actorId: demoId(actor === "verifier" ? 45 : 44),
  propertyIds: actor === "manager" ? [demoProperty] : [demoProperty, demoId(3)],
  active: actor !== "revoked",
  operations: (actor === "verifier"
    ? ["read", "verify", "post", "reverse"]
    : actor === "read-only"
      ? ["read"]
      : [
          "read",
          "configure-rate",
          "end-rate",
          "generate",
          "issue",
          "record-payment",
        ]) as Operation[],
});
export function billingFixtures(): State {
  return {
    revision: 0,
    units: [
      {
        id: demoId(20),
        companyId: demoCompany,
        propertyId: demoProperty,
        name: "E-101",
        active: true,
      },
      {
        id: demoId(21),
        companyId: demoCompany,
        propertyId: demoProperty,
        name: "W-201",
        active: true,
      },
      {
        id: demoId(22),
        companyId: demoCompany,
        propertyId: demoId(3),
        name: "G-01",
        active: true,
      },
    ],
    rates: [],
    invoices: [],
    lines: [],
    payments: [],
    allocations: [],
    receipts: [],
    reversals: [],
    audit: [],
    requests: [],
  };
}
