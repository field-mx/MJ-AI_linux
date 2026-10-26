import { copyFileSync, mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const testStore = resolve(root, "data", "test-store.json");
mkdirSync(dirname(testStore), { recursive: true });
copyFileSync(resolve(root, "tests", "fixtures", "business-store.json"), testStore);
process.env.DATA_PATH = testStore;
process.env.PORT = "4174";
await import("../server.mjs");
