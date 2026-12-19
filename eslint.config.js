import js from "@eslint/js";
import prettier from "eslint-config-prettier";
import globals from "globals";
import tseslint from "typescript-eslint";

export default tseslint.config(
  { ignores: ["**/dist/**", "**/coverage/**", "reports/**", "**/node_modules/**"] },
  js.configs.recommended,
  ...tseslint.configs.recommendedTypeChecked,
  {
    languageOptions: {
      parserOptions: {
        // Root config files sit outside every workspace tsconfig.
        projectService: { allowDefaultProject: ["vitest.config.ts"] },
        tsconfigRootDir: import.meta.dirname,
      },
      globals: { ...globals.node },
    },
  },
  {
    files: ["client/src/**/*.{ts,tsx}"],
    languageOptions: { globals: { ...globals.browser } },
  },
  {
    files: ["**/*.js", "**/*.mjs"],
    ...tseslint.configs.disableTypeChecked,
  },
  {
    // AGENTS.md rules 1 and 2: domain code is pure, so it may not touch frameworks, I/O, the clock or randomness.
    files: ["server/src/domain/**/*.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: [
                "express",
                "mongoose",
                "mongodb",
                "@octokit/*",
                "react",
                "react-dom",
                "pino*",
              ],
              message: "domain/ is pure: no frameworks or I/O libraries.",
            },
            {
              group: ["node:*", "fs", "fs/*", "http", "https", "net", "child_process", "crypto"],
              message: "domain/ is pure: no Node I/O.",
            },
            {
              group: [
                "**/services/**",
                "**/repositories/**",
                "**/gateways/**",
                "**/http/**",
                "**/cli/**",
              ],
              message: "domain/ may not import from outer layers.",
            },
          ],
        },
      ],
      "no-restricted-globals": [
        "error",
        ...["fetch", "process", "performance", "crypto", "require"].map((name) => ({
          name,
          message: "domain/ is pure: no I/O, environment, clock or randomness.",
        })),
        ...["setTimeout", "setInterval", "setImmediate", "queueMicrotask"].map((name) => ({
          name,
          message: "domain/ is synchronous and pure; scheduling belongs in services/.",
        })),
      ],
      "no-restricted-syntax": [
        "error",
        {
          selector: "ImportExpression",
          message: "domain/ uses static imports only, so the import rules above can see them.",
        },
        {
          selector: "CallExpression[callee.name='Date']",
          message: "domain/ takes time as a parameter; do not read the clock.",
        },
        {
          selector: "CallExpression[callee.object.name='Date'][callee.property.name='now']",
          message: "domain/ takes time as a parameter; do not read the clock.",
        },
        {
          selector: "NewExpression[callee.name='Date'][arguments.length=0]",
          message: "domain/ takes time as a parameter; do not read the clock.",
        },
        {
          selector: "CallExpression[callee.object.name='Math'][callee.property.name='random']",
          message: "domain/ must be deterministic; no randomness.",
        },
      ],
    },
  },
  {
    // AGENTS.md rule 1 (http -> services -> domain): a service may not reach back up into http/.
    files: ["server/src/services/**/*.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["**/http/**", "**/cli/**"],
              message: "services/ may not import from http/ or cli/ (they sit above it).",
            },
          ],
        },
      ],
    },
  },
  prettier,
);
