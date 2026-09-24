import { chromium } from "playwright";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const baseUrl = "http://127.0.0.1:4174";
const taskTitle = `端到端测试任务 ${Date.now()}`;
const directMessage = `普通对话跨设备同步测试 ${Date.now()}`;
const taskMessage = `端到端私密任务消息 ${Date.now()}`;
const browser = await chromium.launch({ headless: true, executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe" });
const publisherContext = await browser.newContext({ viewport: { width: 1440, height: 960 } });
const providerContext = await browser.newContext({ viewport: { width: 1280, height: 900 } });
const publisher = await publisherContext.newPage();
const provider = await providerContext.newPage();
const errors = [];
for (const page of [publisher, provider]) page.on("console", (message) => {
  if (message.type() === "error" && !message.text().includes("Failed to load resource")) errors.push(message.text());
});
for (const page of [publisher, provider]) page.on("response", async (response) => {
  if (response.status() >= 500 && response.url().includes("/api/")) errors.push(`${response.status()} ${response.url()} ${await response.text()}`);
});

await publisher.goto(baseUrl);
await publisher.waitForLoadState("networkidle");
await publisher.locator("#auth-modal").waitFor({ state: "visible" });

await publisher.locator('[data-auth-tab="register"]').click();
await publisher.locator('#register-form input[name="name"]').fill("重复邮箱测试");
await publisher.locator('#register-form input[name="email"]').fill("publisher@mijie.demo");
await publisher.locator('#register-form input[name="password"]').fill("Demo123456");
await publisher.locator("#register-form").evaluate((form) => form.requestSubmit());
await publisher.getByText("该邮箱已经注册", { exact: true }).waitFor();

await publisher.locator('[data-auth-tab="login"]').click();
await publisher.locator('[data-demo-email="publisher@mijie.demo"]').click();
await publisher.getByRole("heading", { name: "发现需求，也让能力被发现" }).waitFor();

await provider.goto(baseUrl);
await provider.waitForLoadState("networkidle");
await provider.locator('[data-demo-email="provider@mijie.demo"]').click();
await provider.getByRole("heading", { name: "发现需求，也让能力被发现" }).waitFor();

await publisher.locator('[data-view="rooms"]').click();
await publisher.locator('[data-peer-id="seller-1"]').click();
await publisher.locator("#conversation-modal").waitFor({ state: "visible" });
await publisher.locator("#conversation-form").evaluate((form) => form.requestSubmit());
await publisher.getByText("普通对话已开启", { exact: true }).waitFor();

await provider.locator("#refresh-button").click();
await provider.locator('[data-view="rooms"]').click();
await provider.locator(".demand-item", { hasText: "与 林予安 的私聊" }).click();
await provider.locator("#message-form").waitFor({ state: "visible" });
await provider.locator("#message-input").fill(directMessage);
await provider.locator("#message-form").evaluate((form) => form.requestSubmit());
await provider.getByText(directMessage, { exact: true }).waitFor();

const replacementContext = await browser.newContext({ viewport: { width: 1024, height: 768 } });
const replacementProvider = await replacementContext.newPage();
await replacementProvider.goto(baseUrl);
await replacementProvider.waitForLoadState("networkidle");
await replacementProvider.locator('[data-demo-email="provider@mijie.demo"]').click();
await replacementProvider.getByRole("heading", { name: "发现需求，也让能力被发现" }).waitFor();
await replacementProvider.locator('[data-view="rooms"]').click();
await replacementProvider.locator(".demand-item", { hasText: "与 林予安 的私聊" }).click();
await replacementProvider.getByText(directMessage, { exact: true }).waitFor({ timeout: 6000 });
await replacementContext.close();

await publisher.locator('[data-view="market"]').click();
await publisher.locator("#new-demand-button").click();
await publisher.locator('#demand-form input[name="title"]').fill(taskTitle);
await publisher.locator('#demand-form textarea[name="description"]').fill("需要搭建一个带权限和引用来源的内部资料问答 Demo。");
await publisher.locator('#demand-form input[name="budget"]').fill("800");
await publisher.locator('#demand-form input[name="tags"]').fill("RAG, Python, 私有部署");
await publisher.locator("#demand-form").evaluate((form) => form.requestSubmit());
await publisher.waitForTimeout(1200);
if (errors.length) throw new Error(`发布任务阶段错误：${errors.join(" | ")}`);
await publisher.locator(".demand-item", { hasText: taskTitle }).waitFor({ timeout: 10000 });

await provider.locator('[data-view="market"]').click();
await provider.locator("#refresh-button").click();
await provider.locator(".demand-item", { hasText: taskTitle }).click();
await provider.locator("[data-accept-demand]").click();
await provider.locator("#conversation-modal").waitFor({ state: "visible" });
await provider.locator('[data-chat-mode="e2ee"]').click();
await provider.locator("#conversation-form").evaluate((form) => form.requestSubmit());
await provider.getByText("端到端私密对话已开启", { exact: true }).waitFor();
await provider.locator("#message-form").waitFor({ state: "visible" });
await provider.locator("#message-input").fill(taskMessage);
await provider.locator("#message-form").evaluate((form) => form.requestSubmit());
await provider.locator("#create-order-button").click();
await provider.locator("#quote-amount").fill("760");
await provider.locator("#quote-form").evaluate((form) => form.requestSubmit());
await provider.getByText("报价已提交给任务发布者", { exact: true }).waitFor();

await publisher.locator("#refresh-button").click();
await publisher.locator('[data-view="rooms"]').click();
await publisher.locator(".demand-item", { hasText: taskTitle }).click();
await publisher.getByText(taskMessage, { exact: true }).waitFor({ timeout: 6000 });
await publisher.locator("#create-order-button").click();
await publisher.getByText("订单已生成，等待托管付款", { exact: true }).waitFor();

await publisher.locator('[data-view="market"]').click();
await publisher.locator(".demand-item", { hasText: taskTitle }).click();
publisher.once("dialog", (dialog) => dialog.accept());
await publisher.locator("[data-delete-demand]").click();
await publisher.getByText("任务已删除", { exact: true }).waitFor();
if (await publisher.locator(".demand-item", { hasText: taskTitle }).count()) throw new Error("任务删除后仍显示在广场");

await publisher.screenshot({ path: resolve(root, "demo-desktop.png"), fullPage: true });
await publisher.setViewportSize({ width: 390, height: 844 });
await publisher.screenshot({ path: resolve(root, "demo-mobile.png"), fullPage: true });
if (!await publisher.locator("body").evaluate((element) => element.scrollWidth <= window.innerWidth)) throw new Error("手机视图横向溢出");

const stored = readFileSync(resolve(root, "data", "test-store.json"), "utf8");
if (!stored.includes(directMessage)) throw new Error("普通对话没有在服务端持久化");
if (stored.includes(taskMessage)) throw new Error("端到端私密消息在服务端出现明文");
if (!stored.includes('"mode": "standard"') || !stored.includes('"text"')) throw new Error("普通对话消息结构不完整");
if (!stored.includes('"mode": "e2ee"')) throw new Error("端到端消息缺少模式标记");
if (!stored.includes('"ciphertext"')) throw new Error("服务端没有保存加密消息");
if (!stored.includes('"keyVersion": 1') || !stored.includes('"senderPublicKey"') || !stored.includes('"recipientPublicKey"')) throw new Error("消息没有保存公钥版本");
if (errors.length) throw new Error(`浏览器控制台错误：${errors.join(" | ")}`);

console.log("PASS: registration, standard cross-device history, E2EE task chat, orders and deletion");
await browser.close();
