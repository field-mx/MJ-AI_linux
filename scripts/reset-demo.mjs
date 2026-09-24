import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

const storePath = resolve(import.meta.dirname, "..", "data", "store.json");
const uploadsPath = join(dirname(storePath), "uploads");
const store = JSON.parse(readFileSync(storePath, "utf8"));

for (const user of store.users) user.publicKey = null;
store.rooms = [];
store.messages = [];
store.orders = [];

writeFileSync(storePath, `${JSON.stringify(store, null, 2)}\n`, "utf8");
rmSync(uploadsPath, { recursive: true, force: true });
mkdirSync(uploadsPath, { recursive: true });
console.log("Demo data reset: rooms, messages, orders, uploaded images/files and public keys cleared.");
