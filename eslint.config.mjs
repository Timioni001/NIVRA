import next from "eslint-config-next/core-web-vitals";
import typescript from "eslint-config-next/typescript";

const config = [
  { ignores: [".next/**", "next-env.d.ts", "video/**", "packages/*/dist/**"] },
  ...next, ...typescript,
  { files: ["tests/**"], rules: { "@typescript-eslint/no-explicit-any": "off" } },
];

export default config;
