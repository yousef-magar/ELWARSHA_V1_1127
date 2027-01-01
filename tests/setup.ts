import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

// Every test file gets its own database and uploads folder, never the real one.
process.env.DATA_DIR = mkdtempSync(path.join(tmpdir(), "elwarsha-test-"));
delete process.env.ANTHROPIC_API_KEY;
delete process.env.ANTHROPIC_AUTH_TOKEN;
delete process.env.AI_ENABLED;
