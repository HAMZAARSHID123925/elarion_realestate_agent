import type { OccupancyState, OccupancyScope } from "../occupancy/contracts";
export const demoId = (n: number) =>
  `82000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
export const demoCompany = demoId(1),
  demoProperty = demoId(2);
export const demoOccupancyScope = (): OccupancyScope => ({
  actor: "SYNTHETIC DEMO ADMIN",
  companyId: demoCompany,
  propertyIds: [demoProperty, demoId(3)],
  active: true,
  operations: [
    "read",
    "save-person",
    "archive-person",
    "restore-person",
    "assign-owner",
    "end-ownership",
    "move-in",
    "move-out",
  ],
});
export function occupancyFixtures(): OccupancyState {
  return {
    revision: 0,
    people: [
      {
        id: demoId(10),
        companyId: demoCompany,
        propertyIds: [demoProperty],
        name: "Synthetic Ayesha Khan",
        email: "ayesha@example.invalid",
        phone: "",
        resident: true,
        owner: false,
        archived: false,
      },
      {
        id: demoId(11),
        companyId: demoCompany,
        propertyIds: [demoProperty],
        name: "Synthetic Bilal Khan",
        email: "",
        phone: "",
        resident: true,
        owner: false,
        archived: false,
      },
      {
        id: demoId(12),
        companyId: demoCompany,
        propertyIds: [demoProperty],
        name: "Synthetic Sana Malik",
        email: "sana@example.invalid",
        phone: "",
        resident: false,
        owner: true,
        archived: false,
      },
      {
        id: demoId(13),
        companyId: demoCompany,
        propertyIds: [demoId(3)],
        name: "Synthetic Hamza Ali",
        email: "",
        phone: "",
        resident: true,
        owner: true,
        archived: false,
      },
    ],
    units: [
      {
        id: demoId(20),
        companyId: demoCompany,
        propertyId: demoProperty,
        name: "E-101",
        building: "Gulmohar Heights · Karachi",
        active: true,
      },
      {
        id: demoId(21),
        companyId: demoCompany,
        propertyId: demoProperty,
        name: "W-201",
        building: "Gulmohar Heights · Karachi",
        active: true,
      },
      {
        id: demoId(22),
        companyId: demoCompany,
        propertyId: demoId(3),
        name: "G-01",
        building: "Margalla Residences · Islamabad",
        active: true,
      },
    ],
    ownerships: [
      {
        id: demoId(30),
        companyId: demoCompany,
        propertyId: demoProperty,
        unitId: demoId(20),
        personId: demoId(12),
        start: "2026-01-01",
        end: null,
      },
    ],
    households: [
      {
        id: demoId(40),
        companyId: demoCompany,
        propertyId: demoProperty,
        unitId: demoId(20),
        personIds: [demoId(10), demoId(11)],
        primaryPersonId: demoId(10),
        start: "2026-02-01",
        end: null,
      },
    ],
    movements: [],
    audit: [],
  };
}
