import { copyFileSync, constants } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

export function setupEnvironment(directory) {
  try {
    copyFileSync(
      resolve(directory, ".env.example"),
      resolve(directory, ".env.local"),
      constants.COPYFILE_EXCL,
    );
    return "Created .env.local with empty placeholders. Edit it privately; never commit it.";
  } catch (error) {
    if (error?.code === "EEXIST") {
      return "Existing .env.local preserved unchanged. Edit it privately if needed.";
    }
    throw new Error(
      "Could not create .env.local. Check the template and directory permissions.",
    );
  }
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  try {
    console.log(setupEnvironment(process.cwd()));
  } catch {
    console.error(
      "Environment setup failed. Check .env.example and directory permissions. No credential values are logged.",
    );
    process.exitCode = 1;
  }
}
