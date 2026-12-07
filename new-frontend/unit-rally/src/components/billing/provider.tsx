"use client";
import { createContext, useContext, useState, type ReactNode } from "react";
import { createBillingRepository } from "@/lib/billing/repository";
import {
  billingFixtures,
  billingScope,
  billingDate,
  demoProperty,
} from "@/lib/demo/billing";
import type { Snapshot, Command, Operation } from "@/lib/billing/contracts";
function useModel() {
  const [role, setRole] = useState("preparer"),
    [propertyId, setProperty] = useState(demoProperty),
    [snapshot, setSnapshot] = useState<Snapshot | null>(null),
    [pending, setPending] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  const [session] = useState(() => {
    let scope = billingScope();
    return {
      repo: createBillingRepository(
        billingFixtures(),
        () => scope,
        () => {},
        () => billingDate,
      ),
      setScope: (v: ReturnType<typeof billingScope>) => {
        scope = v;
      },
    };
  });
  async function load(property = propertyId) {
    setSnapshot(null);
    setPending(true);
    setError("");
    setNotice("");
    try {
      setSnapshot(await session.repo.snapshot(property));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Demo unavailable.");
    } finally {
      setPending(false);
    }
  }
  async function mutate(command: Command) {
    if (pending) return false;
    setPending(true);
    setError("");
    setNotice("");
    try {
      await session.repo.mutate(command);
      setSnapshot(await session.repo.snapshot(propertyId));
      setNotice("Demo-only change recorded. Resets on refresh.");
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : "Demo change failed.");
      return false;
    } finally {
      setPending(false);
    }
  }
  return {
    role,
    propertyId,
    snapshot,
    pending,
    error,
    notice,
    load,
    mutate,
    can: (op: Operation) =>
      role !== "revoked" && billingScope(role).operations.includes(op),
    changeProperty: (id: string) => {
      setProperty(id);
      void load(id);
    },
    changeRole: (value: string) => {
      setRole(value);
      session.setScope(billingScope(value));
      setProperty(demoProperty);
      void load(demoProperty);
    },
    clear: () => {
      setError("");
      setNotice("");
    },
  };
}
const Context = createContext<ReturnType<typeof useModel> | null>(null);
export function BillingDemoProvider({ children }: { children: ReactNode }) {
  const model = useModel();
  return <Context.Provider value={model}>{children}</Context.Provider>;
}
export function useBillingDemo() {
  const v = useContext(Context);
  if (!v) throw Error("Missing billing demo provider.");
  return v;
}
