"use client";

import { createContext, useContext, useState, type ReactNode } from "react";
import {
  createMockBuildingRepository,
  type BuildingRepository,
  type DemoData,
} from "@/lib/demo/buildings";

const Context = createContext<{
  repository: BuildingRepository;
  data: DemoData;
  refresh: () => void;
  activity: { id: string; label: string; record: string; at: string }[];
} | null>(null);
export function DemoBuildingsProvider({ children }: { children: ReactNode }) {
  const [repository] = useState(createMockBuildingRepository);
  const [data, setData] = useState(() => repository.snapshot());
  const [activity, setActivity] = useState<
    { id: string; label: string; record: string; at: string }[]
  >([]);
  return (
    <Context.Provider
      value={{
        repository,
        data,
        refresh: () => {
          const next = repository.snapshot();
          const changes: {
            id: string;
            label: string;
            record: string;
            at: string;
          }[] = [];
          for (const kind of [
            "buildings",
            "blocks",
            "floors",
            "units",
          ] as const) {
            for (const row of next[kind]) {
              const previous = data[kind].find((r) => r.id === row.id);
              if (JSON.stringify(previous) !== JSON.stringify(row))
                changes.push({
                  id: crypto.randomUUID(),
                  label: `${previous ? "Updated" : "Added"} ${kind.slice(0, -1)}`,
                  record: row.name,
                  at: new Date().toISOString(),
                });
            }
          }
          if (changes.length)
            setActivity((events) => [...changes, ...events].slice(0, 100));
          setData(next);
        },
        activity,
      }}
    >
      {children}
    </Context.Provider>
  );
}
export function useDemoBuildings() {
  const value = useContext(Context);
  if (!value) throw new Error("Demo building provider is required.");
  return value;
}
