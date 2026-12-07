"use client";
import { createContext, useContext, useState, type ReactNode } from "react";
import { createLocalOccupancyRepository } from "@/lib/occupancy/local-repository";
import {
  demoOccupancyScope,
  occupancyFixtures,
  demoProperty,
} from "@/lib/demo/occupancy";
import type {
  OccupancyCommand,
  OccupancySnapshot,
} from "@/lib/occupancy/contracts";
import { metrics } from "@/lib/occupancy/contracts";
function useModel() {
  const [session] = useState(() => {
    let current = demoOccupancyScope();
    return {
      repo: createLocalOccupancyRepository(occupancyFixtures(), () => current),
      setScope: (value: ReturnType<typeof demoOccupancyScope>) => {
        current = value;
      },
    };
  });
  const repo = session.repo;
  const [portfolio, setPortfolio] = useState<ReturnType<typeof metrics> | null>(
    null,
  );
  const [propertyId, setProperty] = useState(demoProperty),
    [snapshot, setSnapshot] = useState<OccupancySnapshot | null>(null),
    [error, setError] = useState(""),
    [pending, setPending] = useState(false),
    [notice, setNotice] = useState(""),
    [role, setRole] = useState("admin");
  async function load(id = propertyId) {
    setNotice("");
    setPortfolio(null);
    setSnapshot(null);
    setError("");
    setPending(true);
    try {
      setSnapshot(await repo.snapshot(id));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Demo could not load.");
    } finally {
      setPending(false);
    }
  }
  async function loadPortfolio(date: string) {
    setPortfolio(null);
    setError("");
    try {
      const ids =
        role === "admin" ? demoOccupancyScope().propertyIds : [demoProperty];
      const all = await Promise.all(ids.map((id) => repo.snapshot(id)));
      setPortfolio(
        metrics(
          {
            ...all[0]!,
            units: all.flatMap((s) => s.units),
            households: all.flatMap((s) => s.households),
            ownerships: all.flatMap((s) => s.ownerships),
          },
          date,
        ),
      );
    } catch {
      setError("Portfolio access unavailable.");
    }
  }
  async function mutate(c: OccupancyCommand) {
    setPortfolio(null);
    setPending(true);
    setError("");
    try {
      await repo.mutate(c);
      setSnapshot(await repo.snapshot(propertyId));
      setNotice("Demo-only change recorded. It will reset on refresh.");
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : "Demo change failed.");
      return false;
    } finally {
      setPending(false);
    }
  }
  function changeProperty(id: string) {
    setProperty(id);
    void load(id);
  }
  function changeRole(value: string) {
    setRole(value);
    session.setScope({
      ...demoOccupancyScope(),
      propertyIds:
        value === "admin" ? demoOccupancyScope().propertyIds : [demoProperty],
      active: value !== "revoked",
    });
    setProperty(demoProperty);
    void load(demoProperty);
  }
  return {
    propertyId,
    snapshot,
    error,
    pending,
    notice,
    role,
    load,
    mutate,
    changeProperty,
    changeRole,
    portfolio,
    loadPortfolio,
    invalidatePortfolio: () => setPortfolio(null),
    clearFeedback: () => {
      setError("");
      setNotice("");
    },
  };
}
const Context = createContext<ReturnType<typeof useModel> | null>(null);
export function OccupancyDemoProvider({ children }: { children: ReactNode }) {
  const model = useModel();
  return <Context.Provider value={model}>{children}</Context.Provider>;
}
export function useOccupancyDemo() {
  const v = useContext(Context);
  if (!v) throw Error("Missing isolated demo provider");
  return v;
}
