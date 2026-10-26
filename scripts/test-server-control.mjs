import { copyFileSync, existsSync, unlinkSync } from "node:fs";
import { networkInterfaces } from "node:os";
import { resolve } from "node:path";
import { spawn } from "node:child_process";

const root = resolve(import.meta.dirname, "..");
const testStore = resolve(root, "data", "control-panel-test-store.json");
const port = 4174;
let child;

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

async function waitForHealth() {
  for (let attempt = 0; attempt < 30; attempt += 1) {
    try {
      const response = await fetch(`http://127.0.0.1:${port}/api/health`, {
        signal: AbortSignal.timeout(1000)
      });
      if (response.ok) return response.json();
    } catch {}
    await new Promise((resolvePromise) => setTimeout(resolvePromise, 200));
  }
  throw new Error("Temporary server did not become healthy");
}

copyFileSync(resolve(root, "tests", "fixtures", "business-store.json"), testStore);

try {
  child = spawn(process.execPath, ["server.mjs", "--production"], {
    cwd: root,
    env: { ...process.env, DATA_PATH: testStore, PORT: String(port) },
    stdio: ["ignore", "pipe", "pipe"],
    windowsHide: true
  });

  let stderr = "";
  child.stderr.on("data", (chunk) => {
    stderr += chunk;
  });

  const health = await waitForHealth();
  assert(health.ok && health.mode === "production", "Health check failed");

  const statusResponse = await fetch(`http://127.0.0.1:${port}/api/server/status`);
  const status = await statusResponse.json();
  assert(statusResponse.ok && status.pid === child.pid, "Local status endpoint failed");
  assert(status.devices.count === 0, "Control panel requests must not count as connected devices");

  const deviceController = new AbortController();
  const deviceResponse = await fetch(`http://127.0.0.1:${port}/api/device/events`, {
    headers: { "user-agent": "Mozilla/5.0 (Windows NT 10.0) AppleWebKit/537.36 Chrome/126.0" },
    signal: deviceController.signal
  });
  assert(deviceResponse.ok && deviceResponse.headers.get("content-type")?.includes("text/event-stream"), "Device event stream failed");
  const connectedStatusResponse = await fetch(`http://127.0.0.1:${port}/api/server/status`);
  const connectedStatus = await connectedStatusResponse.json();
  assert(connectedStatus.devices.count === 1, "Connected device was not reported");
  assert(connectedStatus.devices.items[0].browser === "Chrome", "Device browser was not detected");

  const panelResponse = await fetch(`http://127.0.0.1:${port}/server-control`);
  const panel = await panelResponse.text();
  assert(panelResponse.ok && panel.includes("关闭网站服务") && panel.includes("当前连接设备"), "Control panel did not render");

  const externalAddress = Object.values(networkInterfaces()).flat()
    .find((item) => item?.family === "IPv4" && !item.internal)?.address;
  assert(externalAddress, "No non-loopback IPv4 address was found");
  const remoteResponse = await fetch(`http://${externalAddress}:${port}/server-control`, {
    signal: AbortSignal.timeout(3000)
  });
  assert(remoteResponse.status === 403, "Non-loopback control panel access was not rejected");

  deviceController.abort();
  await deviceResponse.body?.cancel().catch(() => {});

  const shutdownResponse = await fetch(`http://127.0.0.1:${port}/api/server/shutdown`, {
    method: "POST",
    headers: { "x-mijie-local-control": "server-panel" }
  });
  const shutdown = await shutdownResponse.json();
  assert(shutdownResponse.status === 202 && shutdown.shuttingDown, "Shutdown request was not accepted");

  const exitCode = await Promise.race([
    new Promise((resolvePromise) => child.once("exit", resolvePromise)),
    new Promise((_, rejectPromise) => setTimeout(() => rejectPromise(new Error("Server did not exit")), 8000))
  ]);
  assert(exitCode === 0, `Server exited with code ${exitCode}: ${stderr}`);

  console.log("PASS: local status, local control panel, remote rejection and graceful shutdown");
} finally {
  if (child && child.exitCode === null) child.kill();
  if (existsSync(testStore)) unlinkSync(testStore);
}
