"use server";
import { headers } from "next/headers";
import { ZodError } from "zod";
import { getAuth } from "@/server/auth/runtime";
import { resolvePrincipal } from "@/server/auth/session-contract";
import { getBuildingRepository } from "@/server/buildings/runtime";
import { createBuildingService } from "@/server/buildings/service";
import { BuildingOperationError } from "@/server/buildings/postgres-repository";
import type {
  BuildingPage,
  BuildingRecord,
  BuildingResult,
} from "@/lib/buildings/contracts";

async function invoke<T>(
  input: unknown,
  operation: "list" | "mutate",
): Promise<BuildingResult<T>> {
  const auth = getAuth();
  if (!auth)
    return {
      ok: false,
      code: "unavailable",
      message:
        "Persistent building access is not activated. Demo records remain separate.",
    };
  try {
    const principal = await resolvePrincipal(
      (request) => auth.api.getSession(request),
      await headers(),
    );
    const repository = getBuildingRepository(principal);
    if (!repository)
      return {
        ok: false,
        code: "unavailable",
        message: "Database security activation is required.",
      };
    const service = createBuildingService(repository);
    return { ok: true, value: (await service[operation](input)) as T };
  } catch (error) {
    if (error instanceof ZodError)
      return {
        ok: false,
        code: "invalid",
        message: "Review the fields, parent selection and record version.",
      };
    if (error instanceof BuildingOperationError)
      return { ok: false, code: error.code, message: error.message };
    return {
      ok: false,
      code: "denied",
      message:
        "Workspace unavailable. Sign in again or contact your administrator.",
    };
  }
}
export async function listBuildings(input: unknown) {
  return invoke<BuildingPage>(input, "list");
}
export async function mutateBuilding(input: unknown) {
  return invoke<BuildingRecord>(input, "mutate");
}
