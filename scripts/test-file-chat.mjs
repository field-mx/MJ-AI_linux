import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { resolve } from "node:path";
import { spawn } from "node:child_process";

const root = resolve(import.meta.dirname, "..");
const testDir = resolve(root, "data", "file-chat-test");
const testStore = resolve(testDir, "store.json");
const port = 4176;
let child;
let childExited = false;

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function metadataHeader(metadata) {
  return Buffer.from(JSON.stringify(metadata), "utf8").toString("base64");
}

async function request(path, { cookie, method = "GET", json, body, headers = {} } = {}) {
  return fetch(`http://127.0.0.1:${port}${path}`, {
    method,
    headers: {
      ...(json ? { "content-type": "application/json" } : {}),
      ...(cookie ? { Cookie: cookie } : {}),
      ...headers
    },
    body: json ? JSON.stringify(json) : body
  });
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
    json: { email, password: "Demo123456" }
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
  throw new Error("Temporary file test server did not become healthy");
}

async function encryptBytes(bytes, key) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encrypted = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, bytes);
  return {
    bytes: Buffer.from(encrypted),
    iv: Buffer.from(iv).toString("base64")
  };
}

rmSync(testDir, { recursive: true, force: true });
mkdirSync(testDir, { recursive: true });
copyFileSync(resolve(root, "tests", "fixtures", "business-store.json"), testStore);

try {
  child = spawn(process.execPath, ["server.mjs", "--production"], {
    cwd: root,
    env: {
      ...process.env,
      DATA_PATH: testStore,
      PORT: String(port),
      FILE_MAX_BYTES: "100",
      FILE_LARGE_THRESHOLD_BYTES: "10",
      FILE_SMALL_RETENTION_DAYS: "7",
      FILE_LARGE_RETENTION_DAYS: "0.00002"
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

  const publisherCookie = await login("publisher@mijie.demo");
  const providerCookie = await login("provider@mijie.demo");
  const standardRoom = (await jsonRequest("/api/direct-rooms", {
    cookie: publisherCookie,
    method: "POST",
    json: { peerId: "seller-1", chatMode: "standard" }
  })).payload;

  const pdf = Buffer.from("%PDF-1.7", "utf8");
  const standardMessage = (await jsonRequest(`/api/rooms/${standardRoom.id}/files`, {
    cookie: publisherCookie,
    method: "POST",
    headers: {
      "x-mijie-file-metadata": metadataHeader({
        name: "需求说明.pdf",
        contentType: "application/pdf",
        size: pdf.length
      })
    },
    body: pdf
  })).payload;
  assert(standardMessage.kind === "file", "File message kind was not returned");
  assert(standardMessage.file.retentionDays === 7, "Small file did not receive 7-day retention");
  assert(standardMessage.file.available && !standardMessage.file.storageFile, "Storage path leaked or file unavailable");

  const standardDownload = await request(`/api/rooms/${standardRoom.id}/files/${standardMessage.id}`, {
    cookie: providerCookie
  });
  assert(standardDownload.ok, "Room peer could not download standard file");
  assert(standardDownload.headers.get("content-type") === "application/pdf", "Standard content type changed");
  assert(Buffer.from(await standardDownload.arrayBuffer()).equals(pdf), "Standard file content changed");
  assert((await request(`/api/rooms/${standardRoom.id}/files/${standardMessage.id}`)).status === 401, "Unauthenticated file download was allowed");

  const oversized = await request(`/api/rooms/${standardRoom.id}/files`, {
    cookie: publisherCookie,
    method: "POST",
    headers: {
      "x-mijie-file-metadata": metadataHeader({
        name: "too-large.zip",
        contentType: "application/zip",
        size: 101
      })
    },
    body: Buffer.from([1])
  });
  assert(oversized.status === 413, "Oversized file was not rejected");

  const e2eeRoom = (await jsonRequest("/api/direct-rooms", {
    cookie: publisherCookie,
    method: "POST",
    json: { peerId: "seller-1", chatMode: "e2ee" }
  })).payload;
  const privateFile = Buffer.from("private-archive-data", "utf8");
  const aesKey = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, true, ["encrypt", "decrypt"]);
  const encrypted = await encryptBytes(privateFile, aesKey);
  const publicKey = { kty: "EC", crv: "P-256", x: "test-x", y: "test-y" };
  const privateMessage = (await jsonRequest(`/api/rooms/${e2eeRoom.id}/files`, {
    cookie: publisherCookie,
    method: "POST",
    headers: {
      "x-mijie-file-metadata": metadataHeader({
        name: "资料包.zip",
        contentType: "application/zip",
        size: privateFile.length,
        iv: encrypted.iv,
        senderPublicKey: publicKey,
        recipientPublicKey: publicKey
      })
    },
    body: encrypted.bytes
  })).payload;
  assert(privateMessage.mode === "e2ee" && privateMessage.file.iv === encrypted.iv, "Private file metadata is incomplete");

  const encryptedDownload = await request(`/api/rooms/${e2eeRoom.id}/files/${privateMessage.id}`, {
    cookie: providerCookie
  });
  assert(encryptedDownload.headers.get("content-type") === "application/octet-stream", "Private file was served as plaintext");
  assert(Buffer.from(await encryptedDownload.arrayBuffer()).equals(encrypted.bytes), "Private file ciphertext changed");
  assert(!readFileSync(testStore, "utf8").includes(privateFile.toString("base64")), "Private file plaintext leaked into JSON");

  await new Promise((resolvePromise) => setTimeout(resolvePromise, 2500));
  const messages = (await jsonRequest(`/api/rooms/${e2eeRoom.id}/messages`, { cookie: publisherCookie })).payload;
  const expired = messages.find((message) => message.id === privateMessage.id);
  assert(expired && !expired.file.available && expired.file.expiredAt, "Expired file was not marked unavailable");
  const expiredDownload = await request(`/api/rooms/${e2eeRoom.id}/files/${privateMessage.id}`, {
    cookie: providerCookie
  });
  assert(expiredDownload.status === 410, "Expired file download was not rejected");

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

  console.log("PASS: standard files, size limit, E2EE ciphertext, authorization and timed expiration");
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
