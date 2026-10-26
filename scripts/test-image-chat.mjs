import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { resolve } from "node:path";
import { spawn } from "node:child_process";

const root = resolve(import.meta.dirname, "..");
const testDir = resolve(root, "data", "image-chat-test");
const testStore = resolve(testDir, "store.json");
const port = 4175;
let child;
let childExited = false;

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

async function request(path, { cookie, method = "GET", body, headers = {} } = {}) {
  const response = await fetch(`http://127.0.0.1:${port}${path}`, {
    method,
    headers: {
      ...(body ? { "content-type": "application/json" } : {}),
      ...(cookie ? { Cookie: cookie } : {}),
      ...headers
    },
    body: body ? JSON.stringify(body) : undefined
  });
  return response;
}

async function jsonRequest(path, options) {
  const response = await request(path, options);
  const payload = await response.json();
  if (!response.ok) throw new Error(`${response.status} ${payload.error || path}`);
  return { response, payload };
}

async function login(email) {
  const { response } = await jsonRequest("/api/auth/login", {
    method: "POST",
    body: { email, password: "Demo123456" }
  });
  const cookieHeaders = [
    ...(response.headers.getSetCookie?.() || []),
    response.headers.get("set-cookie") || ""
  ];
  const cookie = cookieHeaders.map((value) => value.match(/mijie_session=[^;,\s]+/)?.[0]).find(Boolean);
  assert(cookie, "Login response did not include a session cookie");
  return cookie;
}

async function waitForHealth() {
  for (let attempt = 0; attempt < 30; attempt += 1) {
    try {
      const response = await request("/api/health");
      if (response.ok) return;
    } catch {}
    await new Promise((resolvePromise) => setTimeout(resolvePromise, 200));
  }
  throw new Error("Temporary image test server did not become healthy");
}

async function encryptBytes(bytes, key) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encrypted = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, bytes);
  return {
    base64: Buffer.from(encrypted).toString("base64"),
    iv: Buffer.from(iv).toString("base64")
  };
}

rmSync(testDir, { recursive: true, force: true });
mkdirSync(testDir, { recursive: true });
copyFileSync(resolve(root, "tests", "fixtures", "business-store.json"), testStore);

try {
  try {
    const existing = await request("/api/health");
    if (existing.ok) throw new Error(`Test port ${port} is already in use`);
  } catch (error) {
    if (error.message?.includes("already in use")) throw error;
  }

  child = spawn(process.execPath, ["server.mjs", "--production"], {
    cwd: root,
    env: {
      ...process.env,
      DATA_PATH: testStore,
      PORT: String(port),
      IMAGE_RETENTION_DAYS: "0.00002"
    },
    stdio: ["ignore", "pipe", "pipe"],
    windowsHide: true
  });
  let stderr = "";
  child.once("exit", () => {
    childExited = true;
  });
  child.stderr.on("data", (chunk) => {
    stderr += chunk;
  });
  await waitForHealth();
  const processStatus = await (await request("/api/server/status")).json();
  assert(processStatus.pid === child.pid, `Test port belongs to PID ${processStatus.pid}, expected ${child.pid}`);

  const publisherCookie = await login("publisher@mijie.demo");
  const providerCookie = await login("provider@mijie.demo");
  assert((await request("/api/auth/me", { cookie: publisherCookie })).status === 200, "Publisher session cookie was rejected");
  assert((await request("/api/auth/me", { cookie: providerCookie })).status === 200, "Provider session cookie was rejected");
  const standardRoom = (await jsonRequest("/api/direct-rooms", {
    cookie: publisherCookie,
    method: "POST",
    body: { peerId: "seller-1", chatMode: "standard" }
  })).payload;

  const fullJpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x11, 0x22, 0x33, 0xff, 0xd9]);
  const archiveJpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x44, 0x55, 0xff, 0xd9]);
  const standardMessage = (await jsonRequest(`/api/rooms/${standardRoom.id}/messages`, {
    cookie: publisherCookie,
    method: "POST",
    body: {
      kind: "image",
      image: {
        width: 1200,
        height: 800,
        originalBase64: fullJpeg.toString("base64"),
        archiveBase64: archiveJpeg.toString("base64")
      }
    }
  })).payload;
  assert(standardMessage.kind === "image" && !standardMessage.image.originalFile, "Image storage paths leaked");

  const fullResponse = await request(`/api/rooms/${standardRoom.id}/images/${standardMessage.id}`, {
    cookie: providerCookie
  });
  assert(fullResponse.ok, "Standard image could not be read by the room peer");
  assert(fullResponse.headers.get("x-mijie-image-variant") === "original", "Original image was not served initially");
  assert(Buffer.from(await fullResponse.arrayBuffer()).equals(fullJpeg), "Original standard image changed");

  const unauthenticated = await request(`/api/rooms/${standardRoom.id}/images/${standardMessage.id}`);
  assert(unauthenticated.status === 401, "Unauthenticated image access was not rejected");

  await new Promise((resolvePromise) => setTimeout(resolvePromise, 2500));
  await jsonRequest(`/api/rooms/${standardRoom.id}/messages`, { cookie: publisherCookie });
  const archivedResponse = await request(`/api/rooms/${standardRoom.id}/images/${standardMessage.id}`, {
    cookie: providerCookie
  });
  assert(archivedResponse.headers.get("x-mijie-image-variant") === "archive", "Expired image did not switch to archive");
  assert(Buffer.from(await archivedResponse.arrayBuffer()).equals(archiveJpeg), "Archived standard image changed");

  const e2eeRoom = (await jsonRequest("/api/direct-rooms", {
    cookie: publisherCookie,
    method: "POST",
    body: { peerId: "seller-1", chatMode: "e2ee" }
  })).payload;
  const aesKey = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, true, ["encrypt", "decrypt"]);
  const encryptedFull = await encryptBytes(fullJpeg, aesKey);
  const encryptedArchive = await encryptBytes(archiveJpeg, aesKey);
  const publicKey = { kty: "EC", crv: "P-256", x: "test-x", y: "test-y" };
  const e2eeMessage = (await jsonRequest(`/api/rooms/${e2eeRoom.id}/messages`, {
    cookie: publisherCookie,
    method: "POST",
    body: {
      kind: "image",
      senderPublicKey: publicKey,
      recipientPublicKey: publicKey,
      image: {
        width: 1200,
        height: 800,
        originalBase64: encryptedFull.base64,
        archiveBase64: encryptedArchive.base64,
        originalIv: encryptedFull.iv,
        archiveIv: encryptedArchive.iv
      }
    }
  })).payload;
  const encryptedResponse = await request(`/api/rooms/${e2eeRoom.id}/images/${e2eeMessage.id}`, {
    cookie: providerCookie
  });
  assert(encryptedResponse.headers.get("content-type") === "application/octet-stream", "Private image was served as plaintext");
  assert(Buffer.from(await encryptedResponse.arrayBuffer()).equals(Buffer.from(encryptedFull.base64, "base64")), "Private image ciphertext changed");
  const storedJson = readFileSync(testStore, "utf8");
  assert(!storedJson.includes(fullJpeg.toString("base64")), "Private image plaintext was written to the JSON store");

  const shutdown = await jsonRequest("/api/server/shutdown", {
    method: "POST",
    headers: { "x-mijie-local-control": "server-panel" }
  });
  assert(shutdown.payload.shuttingDown, "Temporary server shutdown was not accepted");
  const exitCode = await Promise.race([
    new Promise((resolvePromise) => child.once("exit", resolvePromise)),
    new Promise((_, rejectPromise) => setTimeout(() => rejectPromise(new Error("Temporary server did not exit")), 8000))
  ]);
  assert(exitCode === 0, `Temporary server exited with code ${exitCode}: ${stderr}`);

  console.log("PASS: standard images, E2EE ciphertext, authorization and timed archive");
} finally {
  if (child && !childExited) {
    child.kill();
    await new Promise((resolvePromise) => {
      child.once("exit", resolvePromise);
      setTimeout(resolvePromise, 3000);
    });
  }
  if (existsSync(testDir)) rmSync(testDir, { recursive: true, force: true });
}
