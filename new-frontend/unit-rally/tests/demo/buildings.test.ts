import test from "node:test";
import assert from "node:assert/strict";
import {
  createMockBuildingRepository,
  identifierKey,
  type Draft,
} from "../../src/lib/demo/buildings";
const draft: Draft = { name: "", location: "", blockId: "", floorId: "" };

test("unit identifiers are building-wide on create and edit, across blocks/floors", () => {
  const repo = createMockBuildingRepository();
  assert.throws(
    () =>
      repo.save("unit", "gulmohar", {
        ...draft,
        name: " e-101 ",
        floorId: "g-west",
      }),
    /already exists/,
  );
  assert.throws(
    () =>
      repo.save(
        "unit",
        "gulmohar",
        { ...draft, name: "E-101", floorId: "g-west" },
        "w101",
      ),
    /already exists/,
  );
  repo.save("unit", "margalla", {
    ...draft,
    name: "E-101",
    floorId: "m-ground",
  });
  repo.save(
    "unit",
    "gulmohar",
    { ...draft, name: "E-101", floorId: "g-east" },
    "e101",
  );
  assert.equal(identifierKey(" É-01 "), identifierKey("e\u0301-01"));
  assert.notEqual(identifierKey("01"), identifierKey("1"));
  assert.notEqual(identifierKey("A-1"), identifierKey("A1"));
});
test("mandatory floors and same-building parent links cannot be bypassed", () => {
  const repo = createMockBuildingRepository();
  assert.throws(
    () => repo.save("unit", "gulmohar", { ...draft, name: "002" }),
    /label/,
  );
  assert.throws(
    () =>
      repo.save("unit", "gulmohar", {
        ...draft,
        name: "002",
        floorId: "m-ground",
      }),
    /floor in this building/,
  );
  assert.throws(
    () =>
      repo.save("floor", "margalla", { ...draft, name: "2", blockId: "east" }),
    /block in this building/,
  );
  const floor = repo.save("floor", "canal", { ...draft, name: "Ground" });
  repo.save("unit", "canal", { ...draft, name: "001", floorId: floor });
  assert.throws(
    () => repo.save("floor", "canal", { ...draft, name: " ground " }),
    /already exists/,
  );
});
test("mock repositories are isolated; snapshots and reset cannot mutate other sessions", () => {
  const a = createMockBuildingRepository();
  const b = createMockBuildingRepository();
  a.save("building", "", { ...draft, name: "Synthetic test building" });
  assert.equal(a.snapshot().buildings.length, 4);
  assert.equal(b.snapshot().buildings.length, 3);
  a.snapshot().buildings.length = 0;
  assert.equal(a.snapshot().buildings.length, 4);
  a.reset();
  assert.equal(a.snapshot().buildings.length, 3);
});
