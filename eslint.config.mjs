import { dirname } from "path";
import { fileURLToPath } from "url";
import { FlatCompat } from "@eslint/eslintrc";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const compat = new FlatCompat({ baseDirectory: __dirname });

const eslintConfig = [
  ...compat.extends("next/core-web-vitals", "next/typescript"),
  {
    rules: {
      "@typescript-eslint/no-explicit-any": "error",
      // SPEC §12.0 rule 4: no next/image optimizer
      "@next/next/no-img-element": "off",
      "no-restricted-imports": [
        "error",
        { paths: [{ name: "next/image", message: "SPEC §12.0: use a plain <img>; next/image breaks static export." }] },
      ],
    },
  },
  {
    ignores: ["node_modules/**", ".next/**", ".next-build/**", ".next-e2e/**", ".next-turbo/**", "test-results/**", "playwright-report/**", "out/**", "build/**", "next-env.d.ts", "public/sw.js", "drizzle/migrations/**"],
  },
];

export default eslintConfig;
