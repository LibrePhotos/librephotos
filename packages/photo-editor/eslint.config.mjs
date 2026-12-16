import web from "../../apps/frontend/eslint.config.mjs";

export default [
  ...web,
  {
    files: ["**/*.{ts,tsx}"],
    languageOptions: { parserOptions: { project: "./tsconfig.json", tsconfigRootDir: import.meta.dirname } },
  },
];
