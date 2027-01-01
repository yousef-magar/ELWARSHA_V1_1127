import next from "eslint-config-next/core-web-vitals";
import ts from "eslint-config-next/typescript";

const config = [
  ...next,
  ...ts,
  {
    rules: {
      "@typescript-eslint/no-unused-vars": ["warn", { argsIgnorePattern: "^_", varsIgnorePattern: "^_", destructuredArrayIgnorePattern: "^_" }],
      // Sign-in, sign-out and expired sessions reload on purpose, to drop every cached page.
      "@next/next/no-location-assign-relative-destination": "off",
    },
  },
  { ignores: [".next/**", "data/**", "drizzle/**"] },
];
export default config;
