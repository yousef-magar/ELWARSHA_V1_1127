import base from "../../vitest.config.mts";

// Meant for the real data folder, so it must run this one file only: merging configs would add the test suite.
const config = { ...base, test: { environment: "node", include: ["scripts/demo/run.test.ts"] } };
export default config;
