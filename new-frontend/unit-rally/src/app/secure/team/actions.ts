"use server";
import { headers } from "next/headers";
import { ZodError } from "zod";
import { getAuth } from "@/server/auth/runtime";
import { resolvePrincipal } from "@/server/auth/session-contract";
import { getStaffRuntime } from "@/server/staff/runtime";
import { createStaffService } from "@/server/staff/service";
import { StaffError } from "@/server/staff/postgres-repository";
import {
  dashboardQuery,
  dashboardData,
  type StaffPage,
  type StaffReceipt,
  type DashboardData,
  type Result,
} from "@/lib/staff/contracts";
async function invoke<T>(
  input: unknown,
  operation: "list" | "mutate" | "overview",
): Promise<Result<T>> {
  const auth = getAuth();
  if (!auth)
    return {
      ok: false,
      code: "unavailable",
      message: "Live staff and dashboard security activation is pending.",
    };
  try {
    const principal = await resolvePrincipal(
        (q) => auth.api.getSession(q),
        await headers(),
      ),
      runtime = getStaffRuntime(principal);
    if (!runtime)
      return {
        ok: false,
        code: "unavailable",
        message: "Restricted database activation is required.",
      };
    const service = createStaffService(runtime);
    const value =
      operation === "overview"
        ? dashboardData.parse(
            await runtime.overview(dashboardQuery.parse(input)),
          )
        : await service[operation](input);
    return { ok: true, value: value as T };
  } catch (error) {
    if (error instanceof ZodError)
      return {
        ok: false,
        code: "invalid",
        message: "Review scope, record version and explicit dates.",
      };
    if (error instanceof StaffError)
      return { ok: false, code: error.code, message: error.message };
    return {
      ok: false,
      code: "denied",
      message:
        "Workspace unavailable. Sign in again or contact your administrator.",
    };
  }
}
export async function listStaff(input: unknown) {
  return invoke<StaffPage>(input, "list");
}
export async function changeStaff(input: unknown) {
  return invoke<StaffReceipt>(input, "mutate");
}
export async function getDashboard(input: unknown) {
  return invoke<DashboardData>(input, "overview");
}
