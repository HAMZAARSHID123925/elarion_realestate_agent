import type { BoundClient } from "../auth/transaction";
/** Every DEVELOPMENT checkout must reach the approved branch, not merely neondb. */
export async function assertDevelopmentDatabaseTarget(
  client: Pick<BoundClient, "query">,
) {
  const rows = (
    await client.query(
      "SELECT current_database() database,current_setting('neon.project_id',true) project,current_setting('neon.branch_id',true) branch",
    )
  ).rows;
  if (
    rows.length !== 1 ||
    rows[0]?.database !== "neondb" ||
    rows[0]?.project !== "damp-sun-42828904" ||
    rows[0]?.branch !== "br-solitary-dawn-b400xlnv"
  )
    throw new Error("Unapproved development database target");
}
