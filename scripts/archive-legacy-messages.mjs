import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const storePath = resolve(root, "data", "store.json");
const archivePath = resolve(root, "data", "legacy-message-archive.json");
const store = JSON.parse(readFileSync(storePath, "utf8"));
const testDemandIds = new Set(store.demands.filter((demand) => demand.title === "测试任务").map((demand) => demand.id));
const testRoomIds = new Set(store.rooms.filter((room) => testDemandIds.has(room.demandId)).map((room) => room.id));
const archived = store.messages.filter((message) => testRoomIds.has(message.roomId) && !message.keyVersion);

if (archived.length) {
  writeFileSync(archivePath, `${JSON.stringify({ archivedAt: new Date().toISOString(), messages: archived }, null, 2)}\n`, "utf8");
  const archivedIds = new Set(archived.map((message) => message.id));
  store.messages = store.messages.filter((message) => !archivedIds.has(message.id));
  writeFileSync(storePath, `${JSON.stringify(store, null, 2)}\n`, "utf8");
}

console.log(`Archived ${archived.length} legacy test messages.`);
