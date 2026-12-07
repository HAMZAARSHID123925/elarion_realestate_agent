import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTypescript from "eslint-config-next/typescript";
import prettier from "eslint-config-prettier/flat";

export default defineConfig([
  ...nextVitals,
  ...nextTypescript,
  prettier,
  {
    files: ["src/components/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["@/server", "@/server/**", "@/lib/db", "@/lib/db/**"],
              message:
                "UI components receive data through props. Keep domain/database access in server-only modules.",
            },
          ],
        },
      ],
    },
  },
  globalIgnores([
    ".unitrally/**",
    ".next/**",
    "out/**",
    "build/**",
    ".cache/**",
    ".npm-cache/**",
    "next-env.d.ts",
    "playwright-report/**",
    "test-results/**",
  ]),
]);
