import {communityUnreadCount} from './server/domain/community-discussion.mjs';
import{createTradeService}from'./server/trades/service.mjs';
import{createTradeRoutes}from'./server/trades/routes.mjs';
import{createPaymentCapability}from'./server/trades/payments.mjs';
import{createSourceImageCollector} from './server/content/source-images.mjs';
import {publicJourneyRefs} from './server/domain/journey-context.mjs';
import {handleProviders} from './server/routes/providers.mjs';
import {validateExamples,rejectExampleReferences} from './server/domain/portal-examples.mjs';
import {requireRealOperator} from './server/security/production-policy.mjs';
import {clientAddress,isDirectLocalRequest} from './server/security/request-context.mjs';
import { createServer } from "node:http";
import {createCanonicalSitePolicy} from './server/security/canonical-site.mjs';
import { createReadStream, createWriteStream, existsSync, mkdirSync, readFileSync, renameSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import {open, stat} from 'node:fs/promises';
import {chooseEncoding, createStaticCache, fileStamp, matchesETag} from './server/static-cache.mjs';
import { basename, dirname, extname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { createHmac, randomBytes, randomUUID, scrypt, scryptSync, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { connect as tlsConnect } from "node:tls";
import { networkInterfaces } from "node:os";
import { Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { createBusinessStore } from "./server/storage/business-store.mjs";
import { createContentStore } from "./server/storage/content-store.mjs";
import {createNewsRefresh} from './server/content/news-refresh.mjs';
import {createCapitalReader} from './server/content/learn-capital.mjs';
import {createTimelineRefresh} from './server/content/timeline.mjs';
import {createLandscapeRefresh} from './server/content/landscape.mjs';
import {createCompanyRefresh} from './server/content/company-refresh.mjs';
import {createDirectionsRefresh} from './server/content/directions-refresh.mjs';
import {createApplicationsRefresh} from './server/content/applications-refresh.mjs';
import { handleRedesign,warmLatestNews } from "./server/routes/redesign.mjs";
import {handleCreators} from './server/routes/creators.mjs';
import {handleFollows} from './server/routes/follows.mjs';
import {handleFriends} from './server/routes/friends.mjs';
import {handlePoints} from './server/routes/points.mjs';
import {handleAdminConsole} from './server/routes/admin-console.mjs';
import {isOwnerAdmin} from './server/domain/admin-runtime-config.mjs';
import {publicCaseSearch} from './server/domain/case-search.mjs';
import {publicApplications} from './server/domain/applications.mjs';
import {handleWorkComments} from './server/routes/work-comments.mjs';
import {handleWorks} from './server/routes/works.mjs';
import {handleWorkEmbed} from './server/routes/work-embed.mjs';
import {handleEasyWrite, handleEasyWriteApi, isEasyWriteAuthorAvatar} from './server/routes/easywrite.mjs';
import {createEasyWriteStore} from './server/storage/easywrite-store.mjs';
import {handlePrivateSource} from './server/routes/private-source.mjs';
import {handleDirectRequests} from './server/routes/direct-requests.mjs';
import {findStandardDirectRoom, isActiveCreator} from './server/domain/creator-profile.mjs';
import {communityAvatarUrl} from './server/domain/community.mjs';
import { handleEditorial } from "./server/routes/editorial.mjs";
import { SANDBOX_CSP, createBoundedWindowLimiter, decodePathParam, requireSameOrigin, safeDecodeURIComponent, safeDownloadContentType, validateResumeMagic } from "./server/security/http-guard.mjs";
import {handleCommunity} from './server/routes/community.mjs';
import {handleCommunityPeople} from './server/routes/community-people.mjs';
import {handleCommunityAuthoring} from './server/routes/community-authoring.mjs';
import {handleCommunityDiscussion} from './server/routes/community-discussion.mjs';
import {handleCommunityInteractions} from './server/routes/community-interactions.mjs';
import {handleArticleInteractions} from './server/routes/article-interactions.mjs';
import {handlePublicReferences} from './server/routes/public-references.mjs';
import {createEventsStore} from './server/events/store.mjs';
import {handleEvents} from './server/routes/events.mjs';
import {loadAgentMatrix,buildAgentMatrixPayload} from './server/content/agent-matrix.mjs';
import {buildPresentStories} from './server/content/present-stories.mjs';
import {isSmsAuthConfigured,sendAliyunVerifySms} from './server/auth/aliyun-sms.mjs';
import {createPhoneVerificationStore,maskPhone,normalizeChinaPhone} from './server/auth/phone-verification.mjs';
import {communityPlatformRole} from './server/domain/community-editorial-identity.mjs';
import {startCommunityEditorialJobs} from './server/content/community-editorial-jobs.mjs';
import {messageIntent,commitChatMessage} from './server/domain/chat-messages.mjs';

const scryptAsync = promisify(scrypt);
const root = resolve(import.meta.dirname);
const production = process.argv.includes("--production");
const bindHost = process.env.HOST || (production ? "127.0.0.1" : "0.0.0.0");
const publicRoot = production && process.env.STATIC_ROOT ? resolve(process.env.STATIC_ROOT) : join(root, production ? "dist" : "src");
const buildId = (() => {
  if(!production)return undefined;
  try {
    const {buildId:id}=JSON.parse(readFileSync(join(publicRoot,'build-manifest.json'),'utf8'));
    return typeof id==='string'&&/^[a-zA-Z0-9._-]{1,128}$/.test(id)?id:null;
  } catch {return null;}
})();
const storePath = process.env.DATA_PATH ? resolve(process.env.DATA_PATH) : join(root, "data", "store.json");
const dataDir = dirname(storePath);
const contentDataPath = process.env.CONTENT_DATA_PATH ? resolve(process.env.CONTENT_DATA_PATH) : join(dataDir, "content-store.json");
const { readStore, writeStore, mutateBusinessStore } = createBusinessStore(storePath);
const readContent = createContentStore(contentDataPath);
const agentMatrixPath=join(dirname(contentDataPath),'agent-model-matrix.json');
const sourcesConfigPath=process.env.CONTENT_SOURCES_PATH?resolve(process.env.CONTENT_SOURCES_PATH):join(root,'config/content-sources.json');
const newsSources=JSON.parse(readFileSync(sourcesConfigPath,'utf8'));
const newsMediaDir=join(dirname(process.env.CONTENT_DATA_PATH || join(dataDir,'content-store.json')),'news-media');
const newsRefresh = createNewsRefresh({onPublished:warmLatestNews,collectImages:createSourceImageCollector({sources:newsSources,cacheDir:newsMediaDir}),outputPath:process.env.CONTENT_DATA_PATH || join(dataDir,'content-store.json'),sources:newsSources});
const timelineConfig=JSON.parse(readFileSync(process.env.TIMELINE_CONFIG_PATH||join(root,'config/ai-timeline.json'),'utf8'));
const timelineRefresh=createTimelineRefresh({config:timelineConfig,outputPath:process.env.CONTENT_DATA_PATH||join(dataDir,'content-store.json')});
const companyConfig=JSON.parse(readFileSync(process.env.COMPANY_CONFIG_PATH||join(root,'config/ai-companies.json'),'utf8'));
const companyRefresh=createCompanyRefresh({config:companyConfig,outputPath:process.env.CONTENT_DATA_PATH||join(dataDir,'content-store.json')});
const landscapeConfig=JSON.parse(readFileSync(process.env.LANDSCAPE_CONFIG_PATH||join(root,'config/ai-landscape.json'),'utf8'));
landscapeConfig.valuations=JSON.parse(readFileSync(join(root,'config/ai-valuations.json'),'utf8'));
const readCapital=createCapitalReader(contentDataPath,{valuations:landscapeConfig.valuations,sourceNames:new Map(newsSources.map(({id,name})=>[id,name]))});
const landscapeRefresh=createLandscapeRefresh({config:landscapeConfig,outputPath:process.env.CONTENT_DATA_PATH||join(dataDir,'content-store.json')});
const directionsRefresh=createDirectionsRefresh({config:companyConfig,outputPath:process.env.CONTENT_DATA_PATH||join(dataDir,'content-store.json')});
const applicationConfig=JSON.parse(readFileSync(process.env.APPLICATIONS_CONFIG_PATH||join(root,'config/ai-applications.json'),'utf8'));
const applicationSearchConfig=JSON.parse(readFileSync(process.env.APPLICATION_SEARCH_CONFIG_PATH||join(root,'config/application-search.json'),'utf8'));
const applicationsRefresh=createApplicationsRefresh({config:applicationConfig,outputPath:process.env.CONTENT_DATA_PATH||join(dataDir,'content-store.json')});
const uploadsDir = join(dataDir, "uploads");
const tradeService=createTradeService({dbPath:join(dataDir,'trades.sqlite')});
const tradeRoutes=createTradeRoutes({service:tradeService,evidenceDir:join(dataDir,'trade-evidence'),payments:createPaymentCapability()});
const eventsStore=createEventsStore({dbPath:join(dataDir,'events.sqlite')});
const easyWriteStore=createEasyWriteStore(join(dataDir,'easywrite.sqlite'));
const phoneVerifyStore=createPhoneVerificationStore({filePath:join(dataDir,'phone-verification.json')});
const port = Number(process.env.PORT || 4173);
const secureCookies = process.env.COOKIE_SECURE === "1";
const imageRetentionDays = Math.max(0, Number(process.env.IMAGE_RETENTION_DAYS ?? 7));
const imageRetentionMs = imageRetentionDays * 24 * 60 * 60 * 1000;
const maxFileBytes = Math.max(1, Number(process.env.FILE_MAX_BYTES ?? 200 * 1024 * 1024));
const largeFileThresholdBytes = Math.max(0, Number(process.env.FILE_LARGE_THRESHOLD_BYTES ?? 50 * 1024 * 1024));
const smallFileRetentionDays = Math.max(0, Number(process.env.FILE_SMALL_RETENTION_DAYS ?? 7));
const largeFileRetentionDays = Math.max(0, Number(process.env.FILE_LARGE_RETENTION_DAYS ?? 3));
const maxResumeBytes = 10 * 1024 * 1024;
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_SESSIONS = Math.max(10, Number(process.env.MAX_SESSIONS || 10_000));
const DEVICE_TTL_MS = 24 * 60 * 60 * 1000;
const MAX_DEVICES = Math.max(10, Number(process.env.MAX_DEVICES || 2_000));
const MAX_SSE_PER_DEVICE = Math.max(1, Number(process.env.MAX_SSE_PER_DEVICE || 4));
const MAX_SSE_PER_IP = Math.max(1, Number(process.env.MAX_SSE_PER_IP || 8));
const MAX_SSE_GLOBAL = Math.max(1, Number(process.env.MAX_SSE_GLOBAL || 500));
const sessions = new Map();
const devices = new Map();
const deviceConnections = new Map();
const sseByIp = new Map();
let totalSseConnections = 0;
const loginIpLimiter = createBoundedWindowLimiter({ windowMs: 15 * 60 * 1000, maxAttempts: Math.max(1, Number(process.env.LOGIN_IP_MAX_FAILURES || 20)), maxEntries: 5000 });
const loginAccountLimiter = createBoundedWindowLimiter({ windowMs: 15 * 60 * 1000, maxAttempts: Math.max(1, Number(process.env.LOGIN_ACCOUNT_MAX_FAILURES || 25)), maxEntries: 5000 });
const authCodeIpLimiter = createBoundedWindowLimiter({ windowMs: 15 * 60 * 1000, maxAttempts: Math.max(1, Number(process.env.AUTH_CODE_IP_MAX || 15)), maxEntries: 5000 });
const DUMMY_SALT = "00000000000000000000000000000000";
const DUMMY_HASH = Buffer.alloc(64);
let shutdownRequested = false;

function siteOriginFor(url) {
  return process.env.PUBLIC_SITE_URL ? new URL(process.env.PUBLIC_SITE_URL).origin : url.origin;
}

function pruneRuntimeState() {
  const now = Date.now();
  for (const [token, entry] of sessions) {
    if (!entry || entry.expiresAt <= now) sessions.delete(token);
  }
  for (const [deviceId, device] of devices) {
    if (!deviceConnections.has(deviceId) && now - device.lastSeen > DEVICE_TTL_MS) {
      devices.delete(deviceId);
    }
  }
  for (const [email, entry] of emailCodes) {
    if (!entry || entry.expiresAt <= now) emailCodes.delete(email);
  }
  loginIpLimiter.prune(now);
  loginAccountLimiter.prune(now);
  authCodeIpLimiter.prune(now);
}

const mime = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".otf": "font/otf",
  ".ttf": "font/ttf",
  ".eot": "application/vnd.ms-fontobject",
  ".js": "text/javascript; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".png": "image/png",
  ".webp": "image/webp",
  ".jpg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".ico": "image/vnd.microsoft.icon"
};

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
function validatedAmount(value) {
  const amount=Number(value);
  if(typeof value==='boolean'||!Number.isFinite(amount)||amount<1||amount>1000000||Math.abs(amount*100-Math.round(amount*100))>1e-6)throw new HttpError(400,'金额需为1—1,000,000元，最多两位小数');
  return Math.round(amount*100)/100;
}

function storedFilePath(fileName) {
  if (!/^[a-f0-9-]+\.(?:full|archive|file|upload)$/i.test(fileName || "")) {
    throw new HttpError(400, "文件存储标识无效");
  }
  return join(uploadsDir, fileName);
}

const imageFilePath = storedFilePath;

function decodeBase64Payload(value, maxBytes, encrypted = false) {
  if (typeof value !== "string" || !value || value.length > Math.ceil(maxBytes * 4 / 3) + 8) {
    throw new HttpError(400, "图片数据无效或超过大小限制");
  }
  const buffer = Buffer.from(value, "base64");
  if (!buffer.length || buffer.length > maxBytes) throw new HttpError(400, "图片数据无效或超过大小限制");
  if (!encrypted && !(buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff)) {
    throw new HttpError(400, "图片必须转换为 JPEG 格式");
  }
  return buffer;
}

function validIv(value) {
  if (typeof value !== "string") return false;
  return Buffer.from(value, "base64").length === 12;
}

function deleteStoredAttachment(message) {
  const fileNames = message?.kind === "image" && message.image
    ? [message.image.originalFile, message.image.archiveFile]
    : message?.kind === "file" && message.file ? [message.file.storageFile] : [];
  for (const fileName of fileNames) {
    if (!fileName) continue;
    const file = storedFilePath(fileName);
    if (existsSync(file)) unlinkSync(file);
  }
}

function cleanupExpiredAttachments() {
  const store = readStore();
  const now = Date.now();
  let changed = false;
  for (const message of store.messages || []) {
    if (message.kind === "image" && message.image?.originalFile
      && new Date(message.image.originalExpiresAt).getTime() <= now) {
      const original = imageFilePath(message.image.originalFile);
      if (existsSync(original)) unlinkSync(original);
      message.image.originalFile = null;
      message.image.archivedAt = new Date().toISOString();
      changed = true;
    }
    if (message.kind === "file" && message.file?.storageFile
      && new Date(message.file.expiresAt).getTime() <= now) {
      const file = storedFilePath(message.file.storageFile);
      if (existsSync(file)) unlinkSync(file);
      message.file.storageFile = null;
      message.file.expiredAt = new Date().toISOString();
      changed = true;
    }
  }
  if (changed) writeStore(store);
}

function publicMessage(message) {
  if (message.kind === "image" && message.image) {
    const originalAvailable = Boolean(message.image.originalFile)
      && existsSync(imageFilePath(message.image.originalFile))
      && new Date(message.image.originalExpiresAt).getTime() > Date.now();
    return {
      ...message,
      image: {
        contentType: message.image.contentType,
        width: message.image.width,
        height: message.image.height,
        originalBytes: message.image.originalBytes,
        archiveBytes: message.image.archiveBytes,
        originalIv: message.image.originalIv || null,
        archiveIv: message.image.archiveIv || null,
        originalExpiresAt: message.image.originalExpiresAt,
        archivedAt: message.image.archivedAt || null,
        originalAvailable
      }
    };
  }
  if (message.kind === "file" && message.file) {
    const available = Boolean(message.file.storageFile)
      && existsSync(storedFilePath(message.file.storageFile))
      && new Date(message.file.expiresAt).getTime() > Date.now();
    return {
      ...message,
      file: {
        name: message.file.name,
        contentType: message.file.contentType,
        size: message.file.size,
        storedBytes: message.file.storedBytes,
        iv: message.file.iv || null,
        retentionDays: message.file.retentionDays,
        expiresAt: message.file.expiresAt,
        expiredAt: message.file.expiredAt || null,
        available
      }
    };
  }
  return message;
}

function parseFileMetadata(req) {
  const encoded = req.headers["x-mijie-file-metadata"];
  if (typeof encoded !== "string" || !encoded || encoded.length > 12_000) {
    throw new HttpError(400, "文件信息无效");
  }
  try {
    return JSON.parse(Buffer.from(encoded, "base64").toString("utf8"));
  } catch {
    throw new HttpError(400, "文件信息无效");
  }
}

function normalizeFileName(value) {
  const name = String(value || "").trim().replace(/[\\/\u0000-\u001f\u007f]/g, "_").slice(0, 180);
  if (!name || name === "." || name === "..") throw new HttpError(400, "文件名无效");
  return name;
}

function normalizeContentType(value) {
  const contentType = String(value || "").trim().slice(0, 120);
  return /^[\w!#$&^_.+-]+\/[\w!#$&^_.+-]+$/.test(contentType) ? contentType : "application/octet-stream";
}

async function receiveFileUpload(req, temporaryFile, maxStoredBytes, limitMessage = "文件超过 200 MB 限制") {
  let receivedBytes = 0;
  const limiter = new Transform({
    transform(chunk, encoding, callback) {
      receivedBytes += chunk.length;
      if (receivedBytes > maxStoredBytes) callback(new HttpError(413, limitMessage));
      else callback(null, chunk);
    }
  });
  try {
    await pipeline(req, limiter, createWriteStream(temporaryFile, { flags: "wx" }));
    return receivedBytes;
  } catch (error) {
    if (existsSync(temporaryFile)) unlinkSync(temporaryFile);
    throw error;
  }
}

function downloadDisposition(fileName) {
  const encoded = encodeURIComponent(fileName).replace(/['()*]/g, (character) => `%${character.charCodeAt(0).toString(16).toUpperCase()}`);
  return `attachment; filename="download"; filename*=UTF-8''${encoded}`;
}

function normalizeChatMode(value) {
  return value === "standard" ? "standard" : "e2ee";
}

function ensureStoreSchema() {
  const store = readStore();
  let changed = false;

  if (!Array.isArray(store.portfolios)) {
    store.portfolios = [];
    changed = true;
  }

  for (const key of ['follows', 'workStars', 'friendRequests', 'friendships']) {
    if (store[key] == null) {
      store[key] = [];
      changed = true;
    }
  }

  for (const room of store.rooms || []) {
    if (!room.chatMode) {
      room.chatMode = "e2ee";
      changed = true;
    }
  }

  for (const message of store.messages || []) {
    if (!message.mode) {
      message.mode = typeof message.text === "string" ? "standard" : "e2ee";
      changed = true;
    }
    if (!message.kind) {
      message.kind = "text";
      changed = true;
    }
  }

  if (changed) writeStore(store);
}

function sendJson(res, status, data, headers = {}) {
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    "x-content-type-options": "nosniff",
    ...headers
  });
  res.end(JSON.stringify(data));
}

function sendHtml(res, status, html) {
  res.writeHead(status, {
    "content-type": "text/html; charset=utf-8",
    "cache-control": "no-store",
    "x-content-type-options": "nosniff",
    "x-frame-options": "DENY",
    "referrer-policy": "no-referrer"
  });
  res.end(html);
}

function appendSetCookie(res, cookie) {
  const current = res.getHeader("set-cookie");
  if (!current) res.setHeader("set-cookie", cookie);
  else if (Array.isArray(current)) res.setHeader("set-cookie", [...current, cookie]);
  else res.setHeader("set-cookie", [current, cookie]);
}

function requireLocalControl(req) {
  if (!isDirectLocalRequest(req)) throw new HttpError(403, "服务器控制功能只能在服务器本机使用");
}

function normalizeRemoteAddress(value = "") {
  return value.startsWith("::ffff:") ? value.slice(7) : value || "未知";
}

function describeUserAgent(userAgent = "") {
  let browser = "未知浏览器";
  if (/MicroMessenger/i.test(userAgent)) browser = "微信内置浏览器";
  else if (/Edg\/([\d.]+)/i.test(userAgent)) browser = "Microsoft Edge";
  else if (/Chrome\/([\d.]+)/i.test(userAgent)) browser = "Chrome";
  else if (/Firefox\/([\d.]+)/i.test(userAgent)) browser = "Firefox";
  else if (/Safari\/([\d.]+)/i.test(userAgent) && /Version\/([\d.]+)/i.test(userAgent)) browser = "Safari";

  let operatingSystem = "未知系统";
  if (/Windows NT/i.test(userAgent)) operatingSystem = "Windows";
  else if (/Android\s+([\d.]+)/i.test(userAgent)) operatingSystem = `Android ${RegExp.$1}`;
  else if (/iPhone OS ([\d_]+)/i.test(userAgent)) operatingSystem = `iOS ${RegExp.$1.replaceAll("_", ".")}`;
  else if (/iPad.*OS ([\d_]+)/i.test(userAgent)) operatingSystem = `iPadOS ${RegExp.$1.replaceAll("_", ".")}`;
  else if (/Mac OS X ([\d_]+)/i.test(userAgent)) operatingSystem = `macOS ${RegExp.$1.replaceAll("_", ".")}`;
  else if (/Linux/i.test(userAgent)) operatingSystem = "Linux";

  const deviceType = /iPad|Tablet/i.test(userAgent)
    ? "平板"
    : /Mobile|Android|iPhone/i.test(userAgent) ? "手机" : "电脑";
  return { browser, operatingSystem, deviceType };
}

function trackableRequest(path) {
  if (path === "/server-control" || path === "/api/health" || path.startsWith("/api/server/")) return false;
  return path.startsWith("/api/") || path === "/" || !extname(path);
}

function trackDevice(req, res, path) {
  if (!trackableRequest(path)) return null;
  const cookies = parseCookies(req);
  let deviceId = cookies.mijie_device;
  if (!/^[a-f0-9-]{36}$/i.test(deviceId || "")) {
    deviceId = randomUUID();
    const secure = secureCookies ? "; Secure" : "";
    appendSetCookie(res, `mijie_device=${deviceId}; HttpOnly; SameSite=Lax; Path=/; Max-Age=31536000${secure}`);
  }

  const now = Date.now();
  const sessionEntry = cookies.mijie_session ? sessions.get(cookies.mijie_session) : null;
  const userId = sessionEntry && sessionEntry.expiresAt > now ? sessionEntry.userId : null;
  const description = describeUserAgent(req.headers["user-agent"] || "");
  const existing = devices.get(deviceId);
  if (existing) {
    devices.delete(deviceId);
  } else if (devices.size >= MAX_DEVICES) {
    for (const [candidateId] of devices) {
      if (!deviceConnections.has(candidateId)) {
        devices.delete(candidateId);
        if (devices.size < MAX_DEVICES) break;
      }
    }
    if (devices.size >= MAX_DEVICES) {
      const oldest = devices.keys().next().value;
      if (oldest !== undefined && !deviceConnections.has(oldest)) devices.delete(oldest);
    }
  }
  devices.set(deviceId, {
    id: deviceId,
    ipAddress: normalizeRemoteAddress(clientAddress(req)),
    ...description,
    userId,
    connectedAt: existing?.connectedAt || now,
    lastSeen: now
  });
  req.mijieDeviceId = deviceId;
  return deviceId;
}

function openDeviceConnection(req, res) {
  const ip = normalizeRemoteAddress(clientAddress(req));
  const deviceId = req.mijieDeviceId || trackDevice(req, res, "/api/device/events");
  const currentIpCount = sseByIp.get(ip) || 0;
  const currentDeviceCount = deviceConnections.get(deviceId)?.size || 0;
  if (totalSseConnections >= MAX_SSE_GLOBAL || currentIpCount >= MAX_SSE_PER_IP || currentDeviceCount >= MAX_SSE_PER_DEVICE) {
    return sendJson(res, 429, { error: "实时连接数已达上限，请关闭多余标签页后重试" }, { "retry-after": "30" });
  }

  const connectionId = randomUUID();
  let connections = deviceConnections.get(deviceId);
  const isNewConnectionSession = !connections?.size;
  if (!connections) {
    connections = new Map();
    deviceConnections.set(deviceId, connections);
  }
  connections.set(connectionId, res);
  sseByIp.set(ip, currentIpCount + 1);
  totalSseConnections += 1;

  const device = devices.get(deviceId);
  if (device && isNewConnectionSession) device.connectedAt = Date.now();

  res.writeHead(200, {
    "content-type": "text/event-stream; charset=utf-8",
    "cache-control": "no-cache, no-store",
    "connection": "keep-alive",
    "x-accel-buffering": "no"
  });
  res.write(`event: connected\ndata: {"ok":true}\n\n`);

  const heartbeat = setInterval(() => {
    const device = devices.get(deviceId);
    if (device) device.lastSeen = Date.now();
    res.write(`: heartbeat ${Date.now()}\n\n`);
  }, 20_000);
  heartbeat.unref();

  let cleaned = false;
  const cleanup = () => {
    if (cleaned) return;
    cleaned = true;
    clearInterval(heartbeat);
    const active = deviceConnections.get(deviceId);
    active?.delete(connectionId);
    if (!active?.size) deviceConnections.delete(deviceId);
    const nextIpCount = (sseByIp.get(ip) || 1) - 1;
    if (nextIpCount <= 0) sseByIp.delete(ip);
    else sseByIp.set(ip, nextIpCount);
    totalSseConnections = Math.max(0, totalSseConnections - 1);
    const device = devices.get(deviceId);
    if (device) device.lastSeen = Date.now();
  };
  req.on("close", cleanup);
  res.on("close", cleanup);
}

function currentDevices(store) {
  const now = Date.now();
  for (const [deviceId, device] of devices) {
    if (!deviceConnections.has(deviceId) && now - device.lastSeen > 24 * 60 * 60 * 1000) devices.delete(deviceId);
  }
  return [...deviceConnections.entries()].map(([deviceId, connections]) => {
    const device = devices.get(deviceId);
    const user = device?.userId ? store.users.find((item) => item.id === device.userId) : null;
    return {
      id: deviceId.slice(0, 8),
      ipAddress: device?.ipAddress || "未知",
      deviceType: device?.deviceType || "未知设备",
      browser: device?.browser || "未知浏览器",
      operatingSystem: device?.operatingSystem || "未知系统",
      connectedAt: new Date(device?.connectedAt || now).toISOString(),
      lastSeen: new Date(device?.lastSeen || now).toISOString(),
      connectionCount: connections.size,
      user: user ? {
        name: user.name,
        email: user.email || null,
        company: user.company || null
      } : null
    };
  }).sort((a, b) => b.lastSeen.localeCompare(a.lastSeen));
}

function serverStatus() {
  const store = readStore();
  const file = statSync(storePath);
  const memory = process.memoryUsage();
  const uptimeSeconds = Math.floor(process.uptime());
  const connectedDevices = currentDevices(store);
  return {
    ok: true,
    mode: production ? "production" : "development",
    pid: process.pid,
    port,
    bindAddress: bindHost,
    uptimeSeconds,
    startedAt: new Date(Date.now() - uptimeSeconds * 1000).toISOString(),
    memory: {
      rssBytes: memory.rss,
      heapUsedBytes: memory.heapUsed
    },
    data: {
      sizeBytes: file.size,
      updatedAt: file.mtime.toISOString(),
      users: store.users.length,
      demands: store.demands.length,
      rooms: store.rooms.length,
      messages: store.messages.length,
      orders: store.orders.length
    },
    startup: {
      taskName: "MijieAI-Demo-4173",
      enabled: true
    },
    devices: {
      count: connectedDevices.length,
      items: connectedDevices
    }
  };
}

function controlPanelHtml() {
  return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>觅解 AI · 服务器监控</title>
  <style>
    :root { color-scheme: dark; font-family: Inter, "Microsoft YaHei", sans-serif; background: #08111f; color: #e8f0ff; }
    * { box-sizing: border-box; }
    body { margin: 0; min-height: 100vh; background: radial-gradient(circle at top, #17345d 0, #08111f 44%); }
    main { width: min(980px, calc(100% - 32px)); margin: 0 auto; padding: 48px 0; }
    header { display: flex; align-items: flex-start; justify-content: space-between; gap: 24px; margin-bottom: 28px; }
    h1 { margin: 8px 0; font-size: clamp(28px, 5vw, 46px); }
    p { color: #9fb1cc; line-height: 1.7; }
    .eyebrow { margin: 0; color: #67e8f9; font-size: 12px; font-weight: 800; letter-spacing: .18em; }
    .status { display: inline-flex; align-items: center; gap: 8px; padding: 10px 14px; border: 1px solid #28547a; border-radius: 999px; background: #0d2035; }
    .dot { width: 9px; height: 9px; border-radius: 50%; background: #34d399; box-shadow: 0 0 14px #34d399; }
    .grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 14px; }
    .card { padding: 20px; border: 1px solid #203a58; border-radius: 18px; background: rgba(10, 26, 45, .86); box-shadow: 0 18px 55px rgba(0,0,0,.2); }
    .card span { display: block; color: #8498b5; font-size: 13px; }
    .card strong { display: block; margin-top: 10px; font-size: 25px; }
    .wide { grid-column: span 2; }
    .details { margin-top: 14px; display: grid; grid-template-columns: 1fr 1fr; gap: 14px; }
    dl { margin: 0; display: grid; grid-template-columns: 130px 1fr; gap: 12px; }
    dt { color: #8498b5; }
    dd { margin: 0; overflow-wrap: anywhere; }
    .actions { margin-top: 14px; display: flex; align-items: center; justify-content: space-between; gap: 18px; }
    button, a { border-radius: 12px; padding: 12px 18px; font: inherit; font-weight: 750; }
    a { color: #07111e; background: #67e8f9; text-decoration: none; }
    button { border: 1px solid #ef4444; color: #fecaca; background: #3b1118; cursor: pointer; }
    button:hover { background: #58151e; }
    button:disabled { opacity: .55; cursor: wait; }
    #message { min-height: 24px; margin: 0; color: #fcd34d; }
    .devices { margin-top: 14px; }
    .section-heading { display: flex; justify-content: space-between; align-items: baseline; gap: 18px; margin-bottom: 14px; }
    .section-heading h2 { margin: 0; font-size: 20px; }
    .section-heading p { margin: 0; font-size: 13px; }
    .table-wrap { overflow-x: auto; }
    table { width: 100%; border-collapse: collapse; min-width: 820px; }
    th, td { padding: 13px 12px; border-bottom: 1px solid #203a58; text-align: left; vertical-align: top; }
    th { color: #8498b5; font-size: 12px; font-weight: 700; }
    td { font-size: 14px; }
    tbody tr:last-child td { border-bottom: 0; }
    .device-name, .account-name { display: block; color: #e8f0ff; font-weight: 750; }
    .device-meta { display: block; margin-top: 4px; color: #8498b5; font-size: 12px; }
    .online-badge { display: inline-flex; align-items: center; gap: 7px; color: #6ee7b7; font-weight: 750; }
    .online-badge::before { content: ""; width: 7px; height: 7px; border-radius: 50%; background: #34d399; box-shadow: 0 0 10px #34d399; }
    .empty-devices { padding: 24px 12px; color: #8498b5; text-align: center; }
    @media (max-width: 720px) { .grid, .details { grid-template-columns: 1fr 1fr; } .wide { grid-column: span 2; } header, .actions { align-items: stretch; flex-direction: column; } }
  </style>
</head>
<body>
  <main>
    <header>
      <div><p class="eyebrow">LOCAL SERVER CONTROL</p><h1>觅解 AI 服务器监控</h1><p>本页面和关闭接口仅允许在服务器本机通过 localhost 使用。</p></div>
      <div class="status"><span class="dot"></span><b id="health">运行中</b></div>
    </header>
    <section class="grid">
      <article class="card"><span>运行时间</span><strong id="uptime">--</strong></article>
      <article class="card"><span>进程 PID</span><strong id="pid">--</strong></article>
      <article class="card"><span>内存占用</span><strong id="memory">--</strong></article>
      <article class="card"><span>数据文件</span><strong id="data-size">--</strong></article>
      <article class="card"><span>用户</span><strong id="users">--</strong></article>
      <article class="card"><span>需求</span><strong id="demands">--</strong></article>
      <article class="card"><span>会话 / 消息</span><strong id="chats">--</strong></article>
      <article class="card"><span>订单</span><strong id="orders">--</strong></article>
      <article class="card"><span>当前连接设备</span><strong id="device-count">--</strong></article>
    </section>
    <section class="details">
      <article class="card wide">
        <dl>
          <dt>运行模式</dt><dd id="mode">--</dd>
          <dt>监听地址</dt><dd id="listen">--</dd>
          <dt>启动时间</dt><dd id="started">--</dd>
          <dt>开机任务</dt><dd id="task">--</dd>
          <dt>数据更新时间</dt><dd id="updated">--</dd>
        </dl>
      </article>
      <article class="card wide">
        <p>关闭后，当前网站会立即停止，但开机自启配置保持不变；下次启动 Windows 时会再次运行。</p>
        <div class="actions">
          <a href="/" target="_blank" rel="noreferrer">打开网站</a>
          <button id="shutdown" type="button">关闭网站服务</button>
        </div>
        <p id="message"></p>
      </article>
    </section>
    <section class="card devices">
      <div class="section-heading">
        <h2>当前连接设备</h2>
        <p>同一浏览器的多个标签页合并为一台设备</p>
      </div>
      <div class="table-wrap">
        <table>
          <thead><tr><th>状态 / 设备</th><th>网络地址</th><th>浏览器 / 系统</th><th>登录账号</th><th>连接时间</th><th>最近活动</th></tr></thead>
          <tbody id="device-list"><tr><td colspan="6" class="empty-devices">正在读取设备信息……</td></tr></tbody>
        </table>
      </div>
    </section>
  </main>
  <script>
    const byId = (id) => document.getElementById(id);
    const escapeHtml = (value = "") => String(value).replace(/[&<>'"]/g, (character) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;"
    })[character]);
    const formatBytes = (value) => {
      if (value < 1024) return value + " B";
      if (value < 1024 * 1024) return (value / 1024).toFixed(1) + " KB";
      return (value / 1024 / 1024).toFixed(1) + " MB";
    };
    const formatUptime = (seconds) => {
      const days = Math.floor(seconds / 86400);
      const hours = Math.floor((seconds % 86400) / 3600);
      const minutes = Math.floor((seconds % 3600) / 60);
      return (days ? days + "天 " : "") + hours + "小时 " + minutes + "分";
    };
    const formatTime = (value) => new Date(value).toLocaleString("zh-CN", { hour12: false });
    function renderDevices(devices) {
      byId("device-count").textContent = devices.count;
      byId("device-list").innerHTML = devices.items.length ? devices.items.map((device) => {
        const account = device.user
          ? '<span class="account-name">' + escapeHtml(device.user.name) + '</span><span class="device-meta">'
            + escapeHtml([device.user.email, device.user.company].filter(Boolean).join(" · ")) + '</span>'
          : '<span class="device-meta">未登录</span>';
        return '<tr>'
          + '<td><span class="online-badge">在线</span><span class="device-name">' + escapeHtml(device.deviceType)
          + '</span><span class="device-meta">设备 ' + escapeHtml(device.id)
          + (device.connectionCount > 1 ? ' · ' + device.connectionCount + ' 个页面' : '') + '</span></td>'
          + '<td>' + escapeHtml(device.ipAddress) + '</td>'
          + '<td><span class="device-name">' + escapeHtml(device.browser) + '</span><span class="device-meta">'
          + escapeHtml(device.operatingSystem) + '</span></td>'
          + '<td>' + account + '</td>'
          + '<td>' + escapeHtml(formatTime(device.connectedAt)) + '</td>'
          + '<td>' + escapeHtml(formatTime(device.lastSeen)) + '</td>'
          + '</tr>';
      }).join("") : '<tr><td colspan="6" class="empty-devices">当前没有其他设备连接网站</td></tr>';
    }
    async function refresh() {
      try {
        const response = await fetch("/api/server/status", { cache: "no-store" });
        if (!response.ok) throw new Error("HTTP " + response.status);
        const status = await response.json();
        byId("health").textContent = "运行中";
        byId("uptime").textContent = formatUptime(status.uptimeSeconds);
        byId("pid").textContent = status.pid;
        byId("memory").textContent = formatBytes(status.memory.rssBytes);
        byId("data-size").textContent = formatBytes(status.data.sizeBytes);
        byId("users").textContent = status.data.users;
        byId("demands").textContent = status.data.demands;
        byId("chats").textContent = status.data.rooms + " / " + status.data.messages;
        byId("orders").textContent = status.data.orders;
        renderDevices(status.devices);
        byId("mode").textContent = status.mode;
        byId("listen").textContent = status.bindAddress + ":" + status.port;
        byId("started").textContent = new Date(status.startedAt).toLocaleString("zh-CN");
        byId("task").textContent = status.startup.taskName + "（下次开机仍会启动）";
        byId("updated").textContent = new Date(status.data.updatedAt).toLocaleString("zh-CN");
      } catch {
        byId("health").textContent = "连接中断";
      }
    }
    byId("shutdown").addEventListener("click", async () => {
      if (!confirm("确定关闭觅解 AI 网站服务吗？下次开机仍会自动启动。")) return;
      const button = byId("shutdown");
      button.disabled = true;
      byId("message").textContent = "正在关闭服务……";
      try {
        const response = await fetch("/api/server/shutdown", {
          method: "POST",
          headers: { "x-mijie-local-control": "server-panel" }
        });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || "关闭失败");
        byId("message").textContent = "关闭指令已接受，网站服务正在停止。";
        byId("health").textContent = "正在关闭";
      } catch (error) {
        byId("message").textContent = error.message;
        button.disabled = false;
      }
    });
    refresh();
    setInterval(refresh, 3000);
  </script>
</body>
</html>`;
}

async function readBody(req, maxLength = 1_000_000) {
  let raw = "";
  for await (const chunk of req) {
    raw += chunk;
    if (raw.length > maxLength) throw new HttpError(413, "请求内容过大");
  }
  try {
    return raw ? JSON.parse(raw) : {};
  } catch {
    throw new HttpError(400, "请求内容不是有效 JSON");
  }
}

function requireFields(body, fields) {
  for (const field of fields) {
    if (body[field] === undefined || body[field] === null || body[field] === "") {
      throw new HttpError(400, `缺少字段：${field}`);
    }
  }
}

function normalizeEmail(value) {
  return String(value || "").trim().toLowerCase();
}

function validEmail(value) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

function hashPassword(password, salt = randomBytes(16).toString("hex")) {
  return { salt, passwordHash: scryptSync(password, salt, 64).toString("hex") };
}

async function hashPasswordAsync(password, salt = randomBytes(16).toString("hex")) {
  const derived = await scryptAsync(password, salt, 64);
  return { salt, passwordHash: derived.toString("hex") };
}

async function verifyPasswordAsync(password, user) {
  if (!user?.passwordHash || !user?.passwordSalt) {
    const dummy = await scryptAsync(password, DUMMY_SALT, 64);
    timingSafeEqual(DUMMY_HASH, dummy);
    return false;
  }
  const expected = Buffer.from(user.passwordHash, "hex");
  const actual = await scryptAsync(password, user.passwordSalt, 64);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

// ---------- 邮箱验证码（SMTP 直发 + 限流防刷） ----------
const mailConfigPath = join(dataDir, "mail-config.json");
const mailLimitsPath = join(dataDir, "email-verification.json");
const emailCodes = new Map();
const CODE_TTL_MS = 10 * 60 * 1000;
const CODE_COOLDOWN_MS = 60 * 1000;
const CODE_MAX_ATTEMPTS = 5;
const DAILY_LIMIT_PER_EMAIL = 10;
const DAILY_LIMIT_PER_IP = 5;

function loadMailConfig() {
  try {
    return JSON.parse(readFileSync(mailConfigPath, "utf8"));
  } catch {
    return null;
  }
}

function loadMailLimits() {
  const today = new Date().toISOString().slice(0, 10);
  try {
    const saved = JSON.parse(readFileSync(mailLimitsPath, "utf8"));
    if (saved.date === today) return saved;
  } catch { /* 首次运行 */ }
  return { date: today, ips: {}, emails: {} };
}

function saveMailLimits(limits) {
  const tmp = `${mailLimitsPath}.tmp`;
  writeFileSync(tmp, JSON.stringify(limits), "utf8");
  renameSync(tmp, mailLimitsPath);
}

function smtpSend({ host, port, user, pass, from, to, subject, text }) {
  const b64 = (value) => Buffer.from(value, "utf8").toString("base64");
  return new Promise((resolve, reject) => {
    const socket = tlsConnect(port, host, { servername: host });
    let buffer = "";
    const queue = [];
    const fail = (error) => { socket.destroy(); reject(error); };
    socket.setTimeout(20000, () => fail(new Error("SMTP 连接超时")));
    socket.on("error", fail);
    const expect = (code) => new Promise((res, rej) => queue.push({ code, res, rej }));
    socket.on("data", (chunk) => {
      buffer += chunk.toString();
      let idx;
      while ((idx = buffer.indexOf("\r\n")) >= 0) {
        const line = buffer.slice(0, idx);
        buffer = buffer.slice(idx + 2);
        if (/^\d{3}-/.test(line)) continue;
        const pending = queue.shift();
        if (pending) {
          if (line.slice(0, 3) === pending.code) pending.res(line);
          else pending.rej(new Error(`SMTP 期望 ${pending.code}，收到: ${line}`));
        }
      }
    });
    const send = (line) => socket.write(`${line}\r\n`);
    (async () => {
      await expect("220");
      send("EHLO mijie.local"); await expect("250");
      send("AUTH LOGIN"); await expect("334");
      send(b64(user)); await expect("334");
      send(b64(pass)); await expect("235");
      send(`MAIL FROM:<${from}>`); await expect("250");
      send(`RCPT TO:<${to}>`); await expect("250");
      send("DATA"); await expect("354");
      const message = [
        `From: =?UTF-8?B?${b64("觅解 AI")}?= <${from}>`,
        `To: <${to}>`,
        `Subject: =?UTF-8?B?${b64(subject)}?=`,
        "MIME-Version: 1.0",
        "Content-Type: text/plain; charset=utf-8",
        "Content-Transfer-Encoding: base64",
        "",
        b64(text).replace(/.{76}/g, "$&\r\n"),
        "."
      ].join("\r\n");
      send(message); await expect("250");
      send("QUIT");
      socket.end();
      resolve();
    })().catch(fail);
  });
}

async function sendVerificationCode(email, ip, purpose='注册') {
  const config = loadMailConfig();
  if (!config) throw new HttpError(503, "邮件服务未配置，请联系管理员");
  const limits = loadMailLimits();
  const now = Date.now();
  const existing = emailCodes.get(email);
  if (existing && now - existing.sentAt < CODE_COOLDOWN_MS) throw new HttpError(429, "发送过于频繁，请 1 分钟后再试");
  if ((limits.emails[email] || 0) >= DAILY_LIMIT_PER_EMAIL) throw new HttpError(429, "该邮箱今日发送次数已达上限");
  if ((limits.ips[ip] || 0) >= DAILY_LIMIT_PER_IP) throw new HttpError(429, "当前网络环境发送次数过多，请明天再试");
  const code = String(randomBytes(3).readUIntBE(0, 3) % 1000000).padStart(6, "0");
  try {
    await smtpSend({
      ...config, to: email,
      subject: `觅解 AI ${purpose}验证码`,
      text: `【觅解 AI】你的${purpose}验证码是：${code}\n\n10 分钟内有效，请勿泄露给他人。\n若非本人操作，请忽略本邮件。`
    });
  } catch (error) {
    throw new HttpError(502, `验证码发送失败：${error.message}`);
  }
  emailCodes.set(email, { code, expiresAt: now + CODE_TTL_MS, attempts: 0, sentAt: now });
  limits.emails[email] = (limits.emails[email] || 0) + 1;
  limits.ips[ip] = (limits.ips[ip] || 0) + 1;
  saveMailLimits(limits);
}

function verifyEmailCode(email, code) {
  const entry = emailCodes.get(email);
  if (!entry || entry.expiresAt < Date.now()) throw new HttpError(400, "验证码已过期或未发送，请先获取验证码");
  if (entry.attempts >= CODE_MAX_ATTEMPTS) {
    emailCodes.delete(email);
    throw new HttpError(400, "错误次数过多，验证码已作废，请重新获取");
  }
  if (entry.code !== String(code || "").trim()) {
    entry.attempts += 1;
    throw new HttpError(400, `验证码不正确（还可试 ${CODE_MAX_ATTEMPTS - entry.attempts} 次）`);
  }
  entry.verified = true;
}

function consumeVerifiedEmail(email) {
  const entry = emailCodes.get(email);
  if (!entry || entry.expiresAt < Date.now()) throw new HttpError(400, "邮箱验证已过期，请重新验证");
  if (!entry.verified) throw new HttpError(400, "请先完成邮箱验证");
  emailCodes.delete(email);
}

// ---------- 用户头像 ----------
const avatarsDir = join(dataDir, "avatars");
if (!existsSync(avatarsDir)) mkdirSync(avatarsDir, { recursive: true });

function publicUser(user) {
  return {
    id: user.id,
    email: user.email || null,
    phoneMasked: user.phone ? maskPhone(user.phone) : null,
    hasPhone: Boolean(user.phone),
    hasEmail: Boolean(user.email),
    name: user.name,
    company: user.company,
    memberType: user.memberType || "member",
    isAdmin: Boolean(user.isAdmin),
    canAccessAdminConsole: isOwnerAdmin(user),
    emailVerified: Boolean(user.emailVerifiedAt),
    isDemo: Boolean(user.isDemo),
    hasPublicKey: Boolean(user.publicKey),
    hasAvatar: Boolean(user.avatarAt),
    avatarAt: user.avatarAt || null
  };
}

function publicDirectoryUser(user) {
  return {
    id: user.id,
    name: user.name,
    company: user.company,
    memberType: user.memberType || "member",
    hasPublicKey: Boolean(user.publicKey),
    hasAvatar: Boolean(user.avatarAt),
    avatarAt: user.avatarAt || null
  };
}

function validPublicKey(value) {
  return value && typeof value === "object" && value.kty === "EC" && value.crv === "P-256"
    && typeof value.x === "string" && typeof value.y === "string" && !value.d;
}

function parseCookies(req) {
  const result = {};
  for (const rawPart of (req.headers.cookie || "").split(";")) {
    const part = rawPart.trim();
    if (!part) continue;
    const index = part.indexOf("=");
    if (index <= 0) continue;
    const name = safeDecodeURIComponent(part.slice(0, index));
    const value = safeDecodeURIComponent(part.slice(index + 1));
    if (name !== null && value !== null) result[name] = value;
  }
  return result;
}

function sessionUser(req, store) {
  const token = parseCookies(req).mijie_session;
  if (!token) return null;
  const entry = sessions.get(token);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    sessions.delete(token);
    return null;
  }
  return store.users.find((item) => item.id === entry.userId && !communityPlatformRole(item)) || null;
}

function requireAuth(req, store) {
  const user = sessionUser(req, store);
  if (!user) throw new HttpError(401, "请先登录");
  return user;
}

function createSession(res, userId) {
  const now = Date.now();
  if (sessions.size >= MAX_SESSIONS) {
    for (const [key, item] of sessions) {
      if (!item || item.expiresAt <= now) sessions.delete(key);
    }
    while (sessions.size >= MAX_SESSIONS) {
      const oldest = sessions.keys().next().value;
      if (oldest === undefined) break;
      sessions.delete(oldest);
    }
  }
  const token = randomBytes(32).toString("hex");
  sessions.set(token, { userId, createdAt: now, expiresAt: now + SESSION_TTL_MS });
  const secure = secureCookies ? "; Secure" : "";
  appendSetCookie(res, `mijie_session=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=604800${secure}`);
}

function clearSession(req, res) {
  const token = parseCookies(req).mijie_session;
  if (token) sessions.delete(token);
  const secure = secureCookies ? "; Secure" : "";
  appendSetCookie(res, `mijie_session=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0${secure}`);
}

function ensureSellerProfile(store, user) {
  let seller = store.sellers.find((item) => item.id === user.id);
  if (!seller) {
    seller = {
      id: user.id,
      name: user.name,
      company: user.company,
      title: "AI 服务成员 / 待完善能力档案",
      skills: ["AI 工具", "远程协助"],
      projects: [],
      basePrice: 200,
      responseHours: 8,
      rating: 5,
      verified: false,
      completed: 0,
      lanes: ["quick", "expert"]
    };
    store.sellers.push(seller);
  }
  return seller;
}

function normalizeExternalUrl(value) {
  const raw = String(value || "").trim();
  if (!raw) return "";
  const candidate = /^[a-z][a-z\d+.-]*:/i.test(raw) ? raw : `https://${raw}`;
  try {
    const url = new URL(candidate);
    return ["http:", "https:"].includes(url.protocol) ? url.href : "";
  } catch {
    return "";
  }
}

function normalizePortfolioBody(body) {
  const projects = Array.isArray(body.projects) ? body.projects.slice(0, 6).map((project) => ({
    id: String(project.id || randomUUID()).slice(0, 80),
    title: String(project.title || "").trim().slice(0, 70),
    role: String(project.role || "").trim().slice(0, 50),
    period: String(project.period || "").trim().slice(0, 40),
    description: String(project.description || "").trim().slice(0, 240),
    url: normalizeExternalUrl(project.url)
  })).filter((project) => project.title) : [];
  const links = Array.isArray(body.links) ? body.links.slice(0, 6).map((link) => ({
    id: String(link.id || randomUUID()).slice(0, 80),
    label: String(link.label || "").trim().slice(0, 40),
    url: normalizeExternalUrl(link.url)
  })).filter((link) => link.url) : [];
  return {
    headline: String(body.headline || "").trim().slice(0, 60),
    summary: String(body.summary || "").trim().slice(0, 300),
    projects,
    links
  };
}

function portfolioForUser(store, userId) {
  return store.portfolios?.find((item) => item.userId === userId) || null;
}

function publicPortfolio(store, userId) {
  const portfolio = portfolioForUser(store, userId);
  if (!portfolio) {
    return { headline: "", summary: "", projects: [], links: [], resume: null, updatedAt: null };
  }
  const resumeAvailable = Boolean(portfolio.resume?.storageFile)
    && existsSync(storedFilePath(portfolio.resume.storageFile));
  return {
    headline: portfolio.headline || "",
    summary: portfolio.summary || "",
    projects: portfolio.projects || [],
    links: portfolio.links || [],
    resume: portfolio.resume ? {
      name: portfolio.resume.name,
      contentType: portfolio.resume.contentType,
      size: portfolio.resume.size,
      updatedAt: portfolio.resume.updatedAt,
      available: resumeAvailable
    } : null,
    updatedAt: portfolio.updatedAt || null
  };
}

function ensureDemoAccounts() {
  if (production || process.env.ENABLE_DEMO_ACCOUNTS !== "1") return;
  const store = readStore();
  const accounts = [
    { id: "buyer-1", email: "publisher@mijie.demo", name: "林予安", company: "澄明制造", memberType: "publisher" },
    { id: "seller-1", email: "provider@mijie.demo", name: "梁工", company: "工业智能实验室", memberType: "provider" }
  ];
  let changed = false;
  for (const account of accounts) {
    let user = store.users.find((item) => item.id === account.id);
    if (!user) {
      user = { id: account.id, publicKey: null };
      store.users.push(user);
    }
    Object.assign(user, account, { role: "member", isDemo: true, isAdmin: false });
    if (!user.passwordHash || !user.passwordSalt) {
      const hashed = hashPassword("Demo123456");
      user.passwordSalt = hashed.salt;
      user.passwordHash = hashed.passwordHash;
    }
    ensureSellerProfile(store, user);
    changed = true;
  }
  if (changed) writeStore(store);
}

function scoreSeller(seller, demand) {
  const overlap = seller.skills.filter((skill) => (demand.tags || []).includes(skill)).length;
  const skill = Math.min(40, overlap * 10);
  const priceGap = Math.abs(seller.basePrice - demand.budget);
  const budget = Math.max(0, 20 - Math.round((priceGap / Math.max(demand.budget, 100)) * 20));
  const experience = Math.min(18, seller.projects.length * 4 + (seller.verified ? 4 : 0));
  const response = Math.max(4, 12 - seller.responseHours * 2);
  const trust = Math.round(seller.rating * 2);
  const lane = seller.lanes.includes(demand.lane) ? 0 : -18;
  return Math.max(28, Math.min(99, skill + budget + experience + response + trust + lane));
}

function roomActivity(store, room) {
  const latest = store.messages
    .filter((message) => message.roomId === room.id)
    .reduce((current, message) => !current || new Date(message.createdAt) > new Date(current.createdAt) ? message : current, null);
  if (!latest) return { latestMessageAt: null, latestMessageSenderId: null, latestMessagePreview: "还没有消息" };
  let preview = "新消息";
  if (latest.kind === "image") preview = "图片";
  else if (latest.kind === "file") preview = `文件 · ${latest.file?.name || "附件"}`;
  else if (latest.mode !== "standard") preview = "私密消息";
  else if (latest.text) preview = String(latest.text).replace(/\s+/g, " ").trim().slice(0, 64);
  return {
    latestMessageAt: latest.createdAt,
    latestMessageSenderId: latest.senderId,
    latestMessagePreview: preview
  };
}

function notifyRoom(room){
 const participants=new Set([room.buyerId,room.sellerId]);
 for(const [deviceId,connections] of deviceConnections){
  if(!participants.has(devices.get(deviceId)?.userId))continue;
  for(const response of connections.values()){
   if(response.destroyed||response.writableEnded)continue;
   try{response.write('event: room-activity\ndata: '+JSON.stringify({roomId:room.id})+'\n\n');}catch{/* Normal polling also recovers the persisted unread state. */}
  }
 }
}

function bootstrap(store, user) {
  const rooms = store.rooms
    .filter((room) => room.buyerId === user.id || room.sellerId === user.id)
    .map((room) => {
      const peer=store.users.find(item=>item.id===(room.buyerId===user.id?room.sellerId:room.buyerId));
      return {...room,...roomActivity(store,room),...(room.kind==='direct_dm'?{title:'私信',peer:peer?{...publicDirectoryUser(peer),avatarUrl:communityAvatarUrl(peer)}:null}:{})};
    })
    .sort((a, b) => new Date(b.latestMessageAt || b.createdAt || 0) - new Date(a.latestMessageAt || a.createdAt || 0));
  const roomIds = new Set(rooms.map((room) => room.id));
  return {
    user: publicUser(user),
    users: store.users.filter((item) => item.email||isActiveCreator(item)).map(publicDirectoryUser),
    demands: store.demands.map(d=>{if(d.buyerId===user.id)return d;const {requestFingerprint,requestId,...visible}=d;return {...visible,journeyContext:publicJourneyRefs(d.journeyContext)};}),
    sellers: store.sellers,
    rooms,
    orders: store.orders.filter((order) => order.buyerId === user.id || order.sellerId === user.id),
    portfolio: publicPortfolio(store, user.id),
    stats: {
      openDemands: store.demands.filter((item) => item.status === "matching").length,
      activeRooms: rooms.length,
      totalMessages: store.messages.filter((message) => roomIds.has(message.roomId)).length,
      protectedMessages: store.messages.filter((message) => roomIds.has(message.roomId) && message.mode !== "standard").length
    }
  };
}

function roomForUser(store, roomId, userId) {
  const room = store.rooms.find((item) => item.id === roomId);
  if (!room || ![room.buyerId, room.sellerId].includes(userId)) throw new HttpError(403, "无权访问该会话");
  return room;
}

async function handleAuth(req, res, url) {
  const path = url.pathname;
  const store = readStore();
  if (req.method === "GET" && path === "/api/auth/me") {
    const user = sessionUser(req, store);
    if (!user) throw new HttpError(401, "未登录");
    return sendJson(res, 200, { user: publicUser(user) });
  }
  const siteOrigin = siteOriginFor(url);
  if (!["GET", "HEAD"].includes(req.method)) {
    requireSameOrigin(req, url, siteOrigin, {
      requireJson: path !== "/api/auth/logout",
      message: "账号操作需要来自本站"
    });
  }
  if (req.method === "PATCH" && path === "/api/auth/me") {
    const user = requireAuth(req, store);
    const body = await readBody(req);
    const name = String(body.name || "").trim().slice(0, 30);
    const company = String(body.company || "").trim().slice(0, 50);
    if (!name) throw new HttpError(400, "姓名不能为空");
    user.name = name;
    user.company = company || "个人用户";
    const seller = store.sellers.find((item) => item.id === user.id);
    if (seller) {
      seller.name = user.name;
      seller.company = user.company;
    }
    writeStore(store);
    return sendJson(res, 200, { user: publicUser(user) });
  }
  if (req.method === "POST" && path === "/api/auth/send-code") {
    const ip = normalizeRemoteAddress(clientAddress(req));
    const ipCheck = authCodeIpLimiter.check(ip);
    if (!ipCheck.allowed) {
      return sendJson(res, 429, { error: "请求过于频繁，请稍后再试" }, { "retry-after": String(ipCheck.retryAfterSeconds) });
    }
    authCodeIpLimiter.hit(ip);
    const body = await readBody(req);
    requireFields(body, ["email"]);
    const email = normalizeEmail(body.email);
    if (!validEmail(email)) throw new HttpError(400, "请输入有效邮箱");
    if (store.users.some((item) => normalizeEmail(item.email) === email)) {
      throw new HttpError(400, "无法向该邮箱发送注册验证码，请检查邮箱或直接登录");
    }
    await sendVerificationCode(email, ip);
    return sendJson(res, 200, { ok: true, cooldown: 60 });
  }
  if (req.method === "POST" && path === "/api/auth/verify-code") {
    const ip = normalizeRemoteAddress(clientAddress(req));
    const ipCheck = authCodeIpLimiter.check(ip);
    if (!ipCheck.allowed) {
      return sendJson(res, 429, { error: "请求过于频繁，请稍后再试" }, { "retry-after": String(ipCheck.retryAfterSeconds) });
    }
    authCodeIpLimiter.hit(ip);
    const body = await readBody(req);
    requireFields(body, ["email", "code"]);
    const email = normalizeEmail(body.email);
    if (!validEmail(email)) throw new HttpError(400, "请输入有效邮箱");
    if (store.users.some((item) => normalizeEmail(item.email) === email)) {
      throw new HttpError(400, "验证码无效或该邮箱不可注册");
    }
    verifyEmailCode(email, body.code);
    return sendJson(res, 200, { ok: true, expiresInMinutes: 10 });
  }
  if(req.method==='POST'&&['/api/auth/operator/send-code','/api/auth/operator/verify-email'].includes(path)){
    const body=await readBody(req),fresh=readStore(),member=requireAuth(req,fresh);
    if(!member.isAdmin||member.isDemo||!validEmail(member.email||''))throw new HttpError(403,'仅已授权的真实管理员可验证运营邮箱');
    const ownEmail=normalizeEmail(member.email);
    if(path.endsWith('/send-code')){await sendVerificationCode(ownEmail,clientAddress(req),'后台安全验证');return sendJson(res,200,{ok:true,cooldown:60});}
    verifyEmailCode(ownEmail,body.code);consumeVerifiedEmail(ownEmail);
    const updated=mutateBusinessStore(current=>{const operator=requireAuth(req,current);if(operator.id!==member.id||normalizeEmail(operator.email)!==ownEmail||!operator.isAdmin||operator.isDemo)throw new HttpError(403,'账号状态已改变，请重新登录');operator.emailVerifiedAt=new Date().toISOString();return operator;});
    return sendJson(res,200,{user:publicUser(updated)});
  }
  if (req.method === "POST" && path === "/api/auth/register") {
    const body = await readBody(req);
    requireFields(body, ["email", "password", "name", "code"]);
    const email = normalizeEmail(body.email);
    if (!validEmail(email)) throw new HttpError(400, "请输入有效邮箱");
    if (String(body.password).length < 8) throw new HttpError(400, "密码至少需要 8 位");
    if (store.users.some((item) => normalizeEmail(item.email) === email)) throw new HttpError(409, "该邮箱已经注册");
    consumeVerifiedEmail(email);
    const hashed = await hashPasswordAsync(String(body.password));
    const user = {
      id: randomUUID(), email, name: String(body.name).trim().slice(0, 30),
      company: String(body.company || "个人用户").trim().slice(0, 50),
      role: "member", memberType: body.memberType === "provider" ? "provider" : "publisher",
      passwordSalt: hashed.salt, passwordHash: hashed.passwordHash,
      publicKey: null, isAdmin: false, createdAt: new Date().toISOString()
    };
    store.users.push(user);
    ensureSellerProfile(store, user);
    writeStore(store);
    createSession(res, user.id);
    return sendJson(res, 201, { user: publicUser(user) });
  }
  if (req.method === "GET" && path === "/api/auth/capabilities") {
    return sendJson(res, 200, { smsEnabled: isSmsAuthConfigured(), emailEnabled: true });
  }
  if (req.method === "POST" && path === "/api/auth/sms/send-code") {
    requireSameOrigin(req, url, siteOriginFor(url), { requireJson: true });
    if (!isSmsAuthConfigured()) throw new HttpError(503, "短信服务尚未配置");
    const body = await readBody(req);
    const purpose = String(body?.purpose || "").trim();
    const phone = normalizeChinaPhone(body?.phone);
    if (!phone) throw new HttpError(400, "仅支持中国大陆 +86 手机号");
    const existing = store.users.find((u) => u.phone === phone);
    if (purpose === "register" && existing) throw new HttpError(409, "该手机号已注册，请直接登录");
    if (purpose === "bind") {
      requireAuth(req, store);
      if (existing) throw new HttpError(409, "该手机号已被其他账号绑定");
    }
    if ((purpose === "login" || purpose === "reset") && !existing) {
      throw new HttpError(404, "该手机号尚未注册，请先注册");
    }
    const ip = normalizeRemoteAddress(clientAddress(req));
    const issued = phoneVerifyStore.checkAndIssue({ phone, ip, purpose });
    await sendAliyunVerifySms({ phone: issued.phone, code: issued.code });
    return sendJson(res, 200, { ok: true, expiresInSeconds: issued.expiresInSeconds });
  }
  if (req.method === "POST" && path === "/api/auth/register-phone") {
    requireSameOrigin(req, url, siteOriginFor(url), { requireJson: true });
    const body = await readBody(req);
    const phone = normalizeChinaPhone(body?.phone);
    if (!phone) throw new HttpError(400, "仅支持中国大陆 +86 手机号");
    const password = String(body?.password || "");
    if (password.length < 8) throw new HttpError(400, "密码至少需要 8 位");
    const name = String(body?.name || "").trim().slice(0, 40) || `用户${phone.slice(-4)}`;
    phoneVerifyStore.verifyAndConsume({ phone, code: body?.code, purpose: "register" });
    if (store.users.some((u) => u.phone === phone)) throw new HttpError(409, "该手机号已注册");
    const { salt, passwordHash } = hashPassword(password);
    const user = {
      id: randomUUID(),
      email: null,
      phone,
      phoneVerifiedAt: new Date().toISOString(),
      name,
      company: String(body?.company || "").trim().slice(0, 60),
      memberType: ["publisher", "provider"].includes(body?.memberType) ? body.memberType : "member",
      role: "member",
      isAdmin: false,
      isDemo: false,
      publicKey: null,
      passwordSalt: salt,
      passwordHash,
      createdAt: new Date().toISOString()
    };
    store.users.push(user);
    writeStore(store);
    createSession(res, user.id);
    return sendJson(res, 201, { user: publicUser(user) });
  }
  if (req.method === "POST" && path === "/api/auth/login-sms") {
    requireSameOrigin(req, url, siteOriginFor(url), { requireJson: true });
    const ip = normalizeRemoteAddress(clientAddress(req));
    const ipCheck = loginIpLimiter.check(ip);
    if (!ipCheck.allowed) return sendJson(res, 429, { error: "登录尝试过于频繁，请稍后再试" }, { "retry-after": String(ipCheck.retryAfterSeconds) });
    const body = await readBody(req);
    const phone = normalizeChinaPhone(body?.phone);
    if (!phone) throw new HttpError(400, "仅支持中国大陆 +86 手机号");
    const accountCheck = loginAccountLimiter.check(phone);
    if (!accountCheck.allowed) return sendJson(res, 429, { error: "该账号登录尝试过多，请稍后再试" }, { "retry-after": String(accountCheck.retryAfterSeconds) });
    const user = store.users.find((u) => u.phone === phone && !communityPlatformRole(u));
    if (!user) throw new HttpError(404, "该手机号尚未注册，请先注册");
    try {
      phoneVerifyStore.verifyAndConsume({ phone, code: body?.code, purpose: "login" });
    } catch (err) {
      loginIpLimiter.hit(ip);
      loginAccountLimiter.hit(phone, { lockAfterFailures: 5 });
      throw err;
    }
    loginAccountLimiter.reset(phone);
    createSession(res, user.id);
    return sendJson(res, 200, { user: publicUser(user) });
  }
  if (req.method === "POST" && path === "/api/auth/reset-password-sms") {
    requireSameOrigin(req, url, siteOriginFor(url), { requireJson: true });
    const body = await readBody(req);
    const phone = normalizeChinaPhone(body?.phone);
    if (!phone) throw new HttpError(400, "仅支持中国大陆 +86 手机号");
    const newPassword = String(body?.newPassword || "");
    if (newPassword.length < 8) throw new HttpError(400, "新密码至少需要 8 位");
    const user = store.users.find((u) => u.phone === phone && !communityPlatformRole(u));
    if (!user) throw new HttpError(404, "该手机号尚未注册");
    phoneVerifyStore.verifyAndConsume({ phone, code: body?.code, purpose: "reset" });
    const { salt, passwordHash } = hashPassword(newPassword);
    user.passwordSalt = salt;
    user.passwordHash = passwordHash;
    writeStore(store);
    for (const [sid, sess] of sessions) {
      if (sess?.userId === user.id) sessions.delete(sid);
    }
    return sendJson(res, 200, { ok: true });
  }
  if (req.method === "POST" && path === "/api/auth/bind-phone") {
    requireSameOrigin(req, url, siteOriginFor(url), { requireJson: true });
    const actor = requireAuth(req, store);
    const body = await readBody(req);
    const phone = normalizeChinaPhone(body?.phone);
    if (!phone) throw new HttpError(400, "仅支持中国大陆 +86 手机号");
    if (store.users.some((u) => u.phone === phone && u.id !== actor.id)) {
      throw new HttpError(409, "该手机号已被其他账号绑定");
    }
    phoneVerifyStore.verifyAndConsume({ phone, code: body?.code, purpose: "bind" });
    actor.phone = phone;
    actor.phoneVerifiedAt = new Date().toISOString();
    writeStore(store);
    return sendJson(res, 200, { user: publicUser(actor) });
  }
  if (req.method === "POST" && path === "/api/auth/login") {
    const ip = normalizeRemoteAddress(clientAddress(req));
    const ipCheck = loginIpLimiter.check(ip);
    if (!ipCheck.allowed) {
      return sendJson(res, 429, { error: "登录尝试过于频繁，请稍后再试" }, { "retry-after": String(ipCheck.retryAfterSeconds) });
    }
    const body = await readBody(req);
    const rawIdentifier = String(body?.identifier ?? body?.email ?? "").trim();
    if (!rawIdentifier || !body?.password) throw new HttpError(400, "请填写账号和密码");
    const phone = normalizeChinaPhone(rawIdentifier);
    const email = phone ? null : normalizeEmail(rawIdentifier);
    const rateKey = phone || email;
    const accountCheck = loginAccountLimiter.check(rateKey);
    if (!accountCheck.allowed) {
      return sendJson(res, 429, { error: "该账号登录尝试过多，请稍后再试" }, { "retry-after": String(accountCheck.retryAfterSeconds) });
    }
    const user = phone
      ? store.users.find((item) => item.phone === phone)
      : store.users.find((item) => item.email && normalizeEmail(item.email) === email);
    const ok = Boolean(user && !communityPlatformRole(user) && await verifyPasswordAsync(String(body.password), user));
    if (!ok) {
      loginIpLimiter.hit(ip);
      loginAccountLimiter.hit(rateKey, { lockAfterFailures: 5 });
      throw new HttpError(401, "账号或密码错误");
    }
    loginAccountLimiter.reset(rateKey);
    createSession(res, user.id);
    return sendJson(res, 200, { user: publicUser(user) });
  }
  if (req.method === "POST" && path === "/api/auth/logout") {
    clearSession(req, res);
    return sendJson(res, 200, { ok: true });
  }
  throw new HttpError(404, "接口不存在");
}

function themePreviewSignature(req, path) {
  const token = parseCookies(req).mijie_session;
  if (!token || typeof token !== 'string') return null;
  return createHmac('sha256', token).update('work-theme-preview\n' + path).digest('hex');
}

function worksContext(url) {
  return {readStore,sessionUser,requireAuth,mutateBusinessStore,readBody,sendJson,easyWriteAuthorId:()=>easyWriteStore.read().authorId,themePreviewSignature,siteOrigin:siteOriginFor(url),
    communityMediaDir:join(dataDir,'community-media'),workMediaDir:join(dataDir,'work-media'),themeMediaDir:join(dataDir,'work-theme-media'),workSandboxDir:join(dataDir,'work-sandbox')};
}

async function handleApi(req, res, url) {
  const path = url.pathname;
  if (req.method === "GET" && path === "/api/health") {
    return sendJson(res, 200, { ok: true, mode: production ? "production" : "development", buildId });
  }
  if(/^\/api\/(?:me|admin)\/points(?:\/|$)/.test(path)){
    return handlePoints(req,res,url,{readStore,mutateBusinessStore,requireAuth,readBody,sendJson,siteOrigin:siteOriginFor(url)});
  }
  if(path.startsWith('/api/admin/console/')){
    return handleAdminConsole(req,res,url,{readStore,requireAuth,readBody,sendJson,siteOrigin:siteOriginFor(url),
      withStats:store=>store,countContracts:()=>tradeService.countContracts()});
  }
  if(path==='/api/me/session'){
    if(req.method!=='GET')return sendJson(res,405,{error:'仅支持读取会话状态'},{allow:'GET'});
    const store=readStore();
    const user=sessionUser(req,store);
    const headers={'cache-control':'private, no-store'};
    if(!user||user.disabledAt)return sendJson(res,200,{user:null,messageActivity:[],discussionUnread:0},headers);
    const latest=new Map(store.rooms.filter(room=>room.buyerId===user.id||room.sellerId===user.id).map(room=>[room.id,null]));
    for(const message of store.messages){
      if(!latest.has(message.roomId))continue;
      const previous=latest.get(message.roomId);
      if(!previous||Date.parse(message.createdAt)>Date.parse(previous.createdAt))latest.set(message.roomId,message);
    }
    const messageActivity=[...latest].flatMap(([roomId,message])=>message&&message.senderId!==user.id
      ?[{roomId,latestAt:message.createdAt}]:[]);
    const avatarUrl=user.avatarAt&&/^[a-zA-Z0-9-]{1,64}$/.test(user.id)
      ?'/api/avatar/'+user.id+'?v='+encodeURIComponent(user.avatarAt):null;
    return sendJson(res,200,{
      user:{id:user.id,name:user.name,avatarUrl,isDemo:Boolean(user.isDemo),...(isOwnerAdmin(user)?{canAccessAdminConsole:true}:{})},
      messageActivity,discussionUnread:communityUnreadCount(store,user.id)
    },headers);
  }
  if(path==='/api/public/case-search'){
    if(req.method!=='GET')return sendJson(res,405,{error:'仅支持读取'},{allow:'GET'});
    const user=sessionUser(req,readStore());
    const result=await publicCaseSearch(req,url,user,()=>({
      store:readStore(),
      applications:publicApplications(readContent(),applicationConfig).items
    }));
    return sendJson(res,200,result,{'cache-control':'no-store'});
  }
  if(path==='/api/public/rankings/agent-matrix'){
    if(req.method!=='GET')return sendJson(res,405,{error:'仅支持读取原生支持关系'},{allow:'GET'});
    const scope=url.searchParams.get('scope')||'global';
    return sendJson(res,200,buildAgentMatrixPayload({scope,contentSnapshot:readContent(),matrix:loadAgentMatrix({overridePath:agentMatrixPath})}),{'cache-control':'no-store'});
  }
  if(path==='/api/public/present-stories'){
    if(req.method!=='GET')return sendJson(res,405,{error:'仅支持读取首页资讯'},{allow:'GET'});
    eventsStore.ensureBootstrapped({timelineConfig,contentPath:contentDataPath});
    return sendJson(res,200,buildPresentStories({contentSnapshot:readContent(),eventStore:eventsStore}),{'cache-control':'no-store'});
  }
  if(path==='/api/public/learn-capital'){
    if(req.method!=='GET')return sendJson(res,405,{error:'仅支持读取资本动态'},{allow:'GET'});
    return sendJson(res,200,readCapital(readContent()),{'cache-control':'public, max-age=60'});
  }
  if(await handleCommunityPeople(req,res,url,{readStore,readContent,sessionUser,mutateBusinessStore,requireAuth,sendJson,avatarsDir,siteOrigin:siteOriginFor(url),
   easyWriteAuthorAvatar:(store,id)=>isEasyWriteAuthorAvatar(store,easyWriteStore.read(),id)}))return;
  if(await handleCommunityInteractions(req,res,url,{readStore,mutateBusinessStore,requireAuth,sendJson,siteOrigin:process.env.PUBLIC_SITE_URL?new URL(process.env.PUBLIC_SITE_URL).origin:url.origin}))return;
  if(await handleCommunityDiscussion(req,res,url,{readStore,mutateBusinessStore,requireAuth,sendJson,siteOrigin:process.env.PUBLIC_SITE_URL?new URL(process.env.PUBLIC_SITE_URL).origin:url.origin}))return;
  if(await handleCommunityAuthoring(req,res,url,{readStore,readContent,applicationConfig,mutateBusinessStore,requireAuth,sendJson,communityMediaDir:join(dataDir,'community-media'),siteOrigin:process.env.PUBLIC_SITE_URL?new URL(process.env.PUBLIC_SITE_URL).origin:url.origin}))return;
  if(await handleCommunity(req,res,url,{readStore,readContent,mutateBusinessStore,requireAuth,sendJson,communityMediaDir:join(dataDir,'community-media')}))return;
  if(await tradeRoutes(req,res,url,{readStore,requireAuth,readBody,sendJson}))return;
  if(req.method==='POST'&&(path==='/api/orders'||/^\/api\/orders\/[^/]+\/advance$/.test(path))){requireAuth(req,readStore());throw new HttpError(409,'旧版模拟付款已停用，请从会话创建并确认交易合同');}
  if(path==='/api/public/news/status'&&req.method==='GET')return sendJson(res,200,newsRefresh.status(readContent()),{'cache-control':'no-store'});
  if(path==='/api/public/news/refresh'){
    if(req.method!=='POST')return sendJson(res,405,{error:'请使用POST刷新资讯'},{allow:'POST'});
    let origin;try{origin=new URL(req.headers.origin).origin;}catch{throw new HttpError(403,'刷新请求需要来自本站');}
    const expected=process.env.PUBLIC_SITE_URL?new URL(process.env.PUBLIC_SITE_URL).origin:url.origin;
    if(origin!==expected||req.headers['sec-fetch-site']==='cross-site')throw new HttpError(403,'刷新请求需要来自本站');
    if(!String(req.headers['content-type']||'').startsWith('application/json'))throw new HttpError(415,'请使用JSON请求');
    const body=await readBody(req);if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).length)throw new HttpError(400,'仅支持刷新已配置的资讯来源');
    const state=newsRefresh.trigger();return sendJson(res,state.status==='running'?202:200,state,{'cache-control':'no-store'});
  }
  if(path==='/api/public/examples'&&req.method==='GET')return sendJson(res,200,validateExamples(JSON.parse(readFileSync(join(root,'config/portal-examples.json'),'utf8'))));
  if(path.split('/').some(p=>p.startsWith('example_')))throw new HttpError(400,'示例不能执行真实业务操作');
  const siteOrigin = siteOriginFor(url);
  if(await handleEasyWriteApi(req,res,url,{...worksContext(url),easyWriteStore,
   publicWorksStore:store=>store}))return;
  if(await handlePrivateSource(req,res,url,{readStore,requireAuth,siteOrigin,
   directory:join(dataDir,'work-private-source'),easyWriteAuthorId:()=>easyWriteStore.read().authorId}))return;
  if(await handleArticleInteractions(req,res,url,{readStore,readContent,sessionUser,requireAuth,mutateBusinessStore,sendJson,siteOrigin}))return;
  if(await handleEditorial(req,res,url,{readContent,contentPath:contentDataPath,agentMatrixPath,requireOperator:r=>requireRealOperator(requireAuth(r,readStore())),readBody,sendJson,siteOrigin}))return;
  if(await handlePublicReferences(req,res,url,{readStore,readContent,applicationConfig,sendJson}))return;
  if(await handleEvents(req,res,url,{eventsStore,timelineConfig,contentPath:contentDataPath,sendJson}))return;
  if(await handleFollows(req,res,url,{requireAuth,mutateBusinessStore,sendJson,siteOrigin}))return;
  if(await handleFriends(req,res,url,{readStore,sessionUser,requireAuth,mutateBusinessStore,readBody,sendJson,siteOrigin,easyWriteStore}))return;
  if(await handleCreators(req,res,url,{readStore,sessionUser,requireAuth,mutateBusinessStore,readBody,sendJson,siteOrigin,notifyRoom,easyWriteStore,
   publicWorksStore:store=>store}))return;
  if(handleWorkEmbed(req,res,url,readStore))return;
  if(await handleWorkComments(req,res,url,worksContext(url)))return;
  if(await handleWorks(req,res,url,worksContext(url)))return;
  if(await handleDirectRequests(req,res,url,{readStore,requireAuth,mutateBusinessStore,readBody,sendJson,siteOrigin,notifyRoom}))return;
  if(await handleProviders(req,res,url,{readStore,readContent,mutateBusinessStore,requireAuth,requireOperator:r=>requireRealOperator(requireAuth(r,readStore())),readBody,sendJson,siteOrigin}))return;
  if (path.startsWith('/api/public/') || path.startsWith('/api/me/') || path === '/api/admin/company-directions' || (path === '/api/demands' && req.method === 'POST') || /^\/api\/demands\/[^/]+\/status$/.test(path)) {
    if (await handleRedesign(req, res, url, { readStore, readContent, newsRefresh, timelineConfig, timelineRefresh, companyConfig, companyRefresh, landscapeConfig, landscapeRefresh, directionsRefresh, applicationConfig, applicationsRefresh, applicationSearchConfig, newsSources, mutateBusinessStore, sendJson, readBody, sessionUser, requireAuth, requireOperator:r=>requireRealOperator(requireAuth(r,readStore())), siteOrigin, avatarsDir })) return;
  }
  if (req.method === "GET" && path === "/api/device/events") {
    openDeviceConnection(req, res);
    return;
  }
  if (req.method === "GET" && path === "/api/server/status") {
    requireLocalControl(req);
    return sendJson(res, 200, serverStatus());
  }
  if (req.method === "POST" && path === "/api/server/shutdown") {
    requireLocalControl(req);
    if (req.headers["x-mijie-local-control"] !== "server-panel") {
      throw new HttpError(403, "无效的本机控制请求");
    }
    if (shutdownRequested) return sendJson(res, 202, { ok: true, shuttingDown: true });
    shutdownRequested = true;
    sendJson(res, 202, { ok: true, shuttingDown: true });
    console.log("已从本机监控面板请求关闭网站服务。");
    setTimeout(() => {
      server.close(() => process.exit(0));
      setTimeout(() => process.exit(0), 5000).unref();
    }, 250);
    return;
  }
  if (path.startsWith("/api/auth/")) return handleAuth(req, res, url);

  const store = readStore();
  const user = requireAuth(req, store);

  if (!["GET", "HEAD"].includes(req.method)) {
    const isBinaryOrBodyless = req.method === "DELETE"
      || (req.method === "POST" && (path === "/api/profile/resume" || /^\/api\/rooms\/[^/]+\/files$/.test(path)));
    requireSameOrigin(req, url, siteOrigin, {
      requireJson: !isBinaryOrBodyless,
      message: "业务操作需要来自本站"
    });
  }

  if (req.method === "GET" && path.startsWith("/api/avatar/")) {
    const targetId = decodePathParam(path.slice("/api/avatar/".length), "头像编号无效");
    const file = join(avatarsDir, `${targetId}.jpg`);
    if (!/^[a-zA-Z0-9-]{1,64}$/.test(targetId) || !existsSync(file)) throw new HttpError(404, "头像不存在");
    res.writeHead(200, { "Content-Type": "image/jpeg", "Cache-Control": "private, max-age=60", "X-Content-Type-Options": "nosniff", "Cross-Origin-Resource-Policy": "same-origin" });
    createReadStream(file).pipe(res);
    return;
  }

  if (req.method === "GET" && path === "/api/bootstrap") {
    return sendJson(res, 200, bootstrap(store, user));
  }

  if (req.method === "POST" && path === "/api/profile/avatar") {
    const body = await readBody(req, 3_000_000);
    requireFields(body, ["image"]);
    const buffer = decodeBase64Payload(body.image, 2 * 1024 * 1024);
    writeFileSync(join(avatarsDir, `${user.id}.jpg`), buffer);
    user.avatarAt = new Date().toISOString();
    writeStore(store);
    return sendJson(res, 200, { ok: true, avatarAt: user.avatarAt });
  }

  if (req.method === "PUT" && path === "/api/profile/portfolio") {
    const body = await readBody(req);
    const normalized = normalizePortfolioBody(body);
    let portfolio = portfolioForUser(store, user.id);
    if (!portfolio) {
      portfolio = { userId: user.id, resume: null };
      store.portfolios.push(portfolio);
    }
    Object.assign(portfolio, normalized, { updatedAt: new Date().toISOString() });
    const seller = ensureSellerProfile(store, user);
    if (portfolio.headline) seller.title = portfolio.headline;
    seller.projects = portfolio.projects.map((project) => project.title);
    writeStore(store);
    return sendJson(res, 200, { portfolio: publicPortfolio(store, user.id) });
  }

  if (req.method === "POST" && path === "/api/profile/resume") {
    const metadata = parseFileMetadata(req);
    const name = normalizeFileName(metadata.name);
    const contentType = normalizeContentType(metadata.contentType);
    const size = Number(metadata.size);
    const extension = extname(name).toLowerCase();
    if (![".pdf", ".doc", ".docx"].includes(extension)) {
      throw new HttpError(400, "简历仅支持 PDF、DOC 或 DOCX");
    }
    if (!Number.isSafeInteger(size) || size < 1) throw new HttpError(400, "简历文件大小无效");
    if (size > maxResumeBytes) throw new HttpError(413, "简历文件不能超过 10 MB");

    const id = randomUUID();
    const temporaryName = `${id}.upload`;
    const storageFile = `${id}.file`;
    const temporaryFile = storedFilePath(temporaryName);
    const receivedBytes = await receiveFileUpload(req, temporaryFile, size, "简历文件不能超过 10 MB");
    if (receivedBytes !== size) {
      if (existsSync(temporaryFile)) unlinkSync(temporaryFile);
      throw new HttpError(400, "简历内容长度与文件信息不一致");
    }
    if (!validateResumeMagic(temporaryFile, extension)) {
      if (existsSync(temporaryFile)) unlinkSync(temporaryFile);
      throw new HttpError(400, "简历文件内容与格式不符，请上传有效的 PDF、DOC 或 DOCX 文件");
    }
    renameSync(temporaryFile, storedFilePath(storageFile));

    try {
      const freshStore = readStore();
      let portfolio = portfolioForUser(freshStore, user.id);
      if (!portfolio) {
        portfolio = {
          userId: user.id,
          headline: "",
          summary: "",
          projects: [],
          links: [],
          resume: null
        };
        freshStore.portfolios.push(portfolio);
      }
      const previousStorageFile = portfolio.resume?.storageFile || null;
      portfolio.resume = {
        name,
        contentType,
        size,
        storageFile,
        updatedAt: new Date().toISOString()
      };
      portfolio.updatedAt = portfolio.resume.updatedAt;
      writeStore(freshStore);
      if (previousStorageFile) {
        const previousFile = storedFilePath(previousStorageFile);
        if (existsSync(previousFile)) unlinkSync(previousFile);
      }
      return sendJson(res, 201, { resume: publicPortfolio(freshStore, user.id).resume });
    } catch (error) {
      const file = storedFilePath(storageFile);
      if (existsSync(file)) unlinkSync(file);
      throw error;
    }
  }

  if (req.method === "GET" && path === "/api/profile/resume") {
    const resume = portfolioForUser(store, user.id)?.resume;
    if (!resume?.storageFile) throw new HttpError(404, "还没有上传简历");
    const file = storedFilePath(resume.storageFile);
    if (!existsSync(file)) throw new HttpError(410, "简历文件不存在，请重新上传");
    res.writeHead(200, {
      "content-type": safeDownloadContentType(resume.contentType),
      "content-length": statSync(file).size,
      "content-disposition": downloadDisposition(resume.name),
      "cache-control": "private, no-store",
      "x-content-type-options": "nosniff",
      "content-security-policy": SANDBOX_CSP
    });
    const stream = createReadStream(file);
    stream.on("error", () => res.destroy());
    stream.pipe(res);
    return;
  }

  if (req.method === "DELETE" && path === "/api/profile/resume") {
    const portfolio = portfolioForUser(store, user.id);
    if (portfolio?.resume?.storageFile) {
      const file = storedFilePath(portfolio.resume.storageFile);
      if (existsSync(file)) unlinkSync(file);
      portfolio.resume = null;
      portfolio.updatedAt = new Date().toISOString();
      writeStore(store);
    }
    return sendJson(res, 200, { ok: true });
  }

  if (req.method === "POST" && path === "/api/demands") {
    const body = await readBody(req);
    requireFields(body, ["title", "description", "budget", "deadline", "lane"]);
    const demand = {
      id: randomUUID(), buyerId: user.id,
      title: String(body.title).trim().slice(0, 80),
      description: String(body.description).trim().slice(0, 2000),
      budget: Math.max(1, Number(body.budget)), deadline: String(body.deadline).slice(0, 40),
      lane: body.lane === "quick" ? "quick" : "expert",
      tags: Array.isArray(body.tags) ? body.tags.slice(0, 8).map(String) : [],
      status: "matching", createdAt: new Date().toISOString()
    };
    store.demands.unshift(demand);
    writeStore(store);
    return sendJson(res, 201, demand);
  }

  const demandRoute = path.match(/^\/api\/demands\/([^/]+)$/);
  if (req.method === "DELETE" && demandRoute) {
    const demand = store.demands.find((item) => item.id === demandRoute[1]);
    if (!demand) throw new HttpError(404, "需求不存在");
    if (demand.buyerId !== user.id) throw new HttpError(403, "只能删除自己发布的需求");
    if(tradeService.hasTask(demand.id)||store.orders.some(o=>store.rooms.some(r=>r.id===o.roomId&&r.demandId===demand.id)))throw new HttpError(409,'任务有关联交易记录，不能删除。请关闭招募，合同和证据将继续保留。');
    const roomIds = store.rooms.filter((room) => room.demandId === demand.id).map((room) => room.id);
    const removedMessages = store.messages.filter((message) => roomIds.includes(message.roomId));
    for (const message of removedMessages) deleteStoredAttachment(message);
    store.demands = store.demands.filter((item) => item.id !== demand.id);
    store.rooms = store.rooms.filter((room) => room.demandId !== demand.id);
    store.messages = store.messages.filter((message) => !roomIds.includes(message.roomId));
    store.orders = store.orders.filter((order) => !roomIds.includes(order.roomId));
    writeStore(store);
    return sendJson(res, 200, { ok: true });
  }

  const matchRoute = path.match(/^\/api\/demands\/([^/]+)\/matches$/);
  if (req.method === "GET" && matchRoute) {
    const demand = store.demands.find((item) => item.id === matchRoute[1]);
    if (!demand) throw new HttpError(404, "需求不存在");
    const matches = store.sellers.filter((seller) => seller.id !== demand.buyerId && store.users.some((item) => item.id === seller.id && item.email))
      .map((seller) => ({ ...seller, score: scoreSeller(seller, demand) }))
      .sort((a, b) => b.score - a.score);
    return sendJson(res, 200, matches);
  }

  const acceptRoute = path.match(/^\/api\/demands\/([^/]+)\/accept$/);
  if (req.method === "POST" && acceptRoute) {
    const body = await readBody(req);
    const chatMode = normalizeChatMode(body.chatMode);
    const room = mutateBusinessStore(fresh => {
      const member = requireAuth(req, fresh);
      const demand = fresh.demands.find(item => item.id === acceptRoute[1]);
      if (!demand) throw new HttpError(404, "需求不存在");
      if (demand.buyerId === member.id) throw new HttpError(400, "不能接取自己发布的需求");
      let existing = fresh.rooms.find(item => item.demandId === demand.id && item.sellerId === member.id && item.chatMode === chatMode);
      if (existing) return existing;
      if (demand.status !== 'matching') throw new HttpError(409, '该任务已关闭招募');
      ensureSellerProfile(fresh, member);
      existing = { id: randomUUID(), type: "task", chatMode, demandId: demand.id,
        buyerId: demand.buyerId, sellerId: member.id, status: "negotiating", createdAt: new Date().toISOString() };
      fresh.rooms.unshift(existing); return existing;
    });
    return sendJson(res, 201, room);
  }

  if (req.method === "POST" && path === "/api/rooms") {
    const body = await readBody(req);
    requireFields(body, ["demandId", "sellerId"]);
    const chatMode = normalizeChatMode(body.chatMode);
    const room = mutateBusinessStore(fresh => {
      const member = requireAuth(req, fresh);
      const demand = fresh.demands.find(item => item.id === body.demandId);
      if (!demand) throw new HttpError(404, "需求不存在");
      if (demand.buyerId !== member.id) throw new HttpError(403, "只有发布者可以邀请服务商");
      if (body.sellerId === member.id) throw new HttpError(400, "不能邀请自己");
      if (!fresh.users.some(item => item.id === body.sellerId)) throw new HttpError(404, "服务商不存在");
      let existing = fresh.rooms.find(item => item.demandId === demand.id && item.sellerId === body.sellerId && item.chatMode === chatMode);
      if (existing) return existing;
      if (demand.status !== 'matching') throw new HttpError(409, '该任务已关闭招募');
      existing = { id: randomUUID(), type: "task", chatMode, demandId: demand.id,
        buyerId: member.id, sellerId: body.sellerId, status: "negotiating", createdAt: new Date().toISOString() };
      fresh.rooms.unshift(existing); return existing;
    });
    return sendJson(res, 201, room);
  }

  if (req.method === "POST" && path === "/api/direct-rooms") {
    const body = await readBody(req);
    requireFields(body, ["peerId"]);
    const chatMode = normalizeChatMode(body.chatMode);
    const room = mutateBusinessStore(fresh => {
    const member = requireAuth(req, fresh);
    if (body.peerId === member.id) throw new HttpError(400, "不能和自己私聊");
    const peer = fresh.users.find((item) => item.id === body.peerId && (
      isActiveCreator(item)
      || (item.isDemo && !item.disabledAt && !item.deletedAt && item.active !== false && !["disabled", "deleted", "suspended"].includes(item.status))
    ));
    if (!peer) throw new HttpError(404, "用户不存在");
    const directKey = [member.id, peer.id].sort().join(":");
    let room;
    if (chatMode === "standard") {
      room = findStandardDirectRoom(fresh, member.id, peer.id);
      if (room) {
        room.kind = "direct_dm";
        room.directKey = directKey;
      } else {
        room = {
          id: randomUUID(), kind: "direct_dm", directKey, type: "direct", chatMode: "standard", demandId: null,
          buyerId: member.id, sellerId: peer.id, status: "chatting",
          createdAt: new Date().toISOString()
        };
        fresh.rooms.unshift(room);
      }
    } else {
      room = fresh.rooms.find((item) => item.type === "direct" && item.chatMode === chatMode && !item.demandId
        && [item.buyerId, item.sellerId].includes(member.id) && [item.buyerId, item.sellerId].includes(peer.id));
      if (!room) {
        room = {
          id: randomUUID(), type: "direct", chatMode, demandId: null,
          buyerId: member.id, sellerId: peer.id, status: "chatting",
          createdAt: new Date().toISOString()
        };
        fresh.rooms.unshift(room);
      }
    }
    return room;
    });
    return sendJson(res, 201, room);
  }

  const keyRoute = path.match(/^\/api\/users\/([^/]+)\/public-key$/);
  if (req.method === "PUT" && keyRoute) {
    if (keyRoute[1] !== user.id) throw new HttpError(403, "只能更新自己的公钥");
    const body = await readBody(req);
    requireFields(body, ["publicKey"]);
    if (!validPublicKey(body.publicKey)) throw new HttpError(400, "公钥格式无效");
    user.publicKey = body.publicKey;
    writeStore(store);
    return sendJson(res, 200, { ok: true });
  }

  const peerKeyRoute = path.match(/^\/api\/rooms\/([^/]+)\/peer-key$/);
  if (req.method === "GET" && peerKeyRoute) {
    const room = roomForUser(store, peerKeyRoute[1], user.id);
    if (room.chatMode !== "e2ee") throw new HttpError(400, "普通对话不使用端到端密钥");
    const peerId = room.buyerId === user.id ? room.sellerId : room.buyerId;
    const peer = store.users.find((item) => item.id === peerId);
    return sendJson(res, 200, { peerId, publicKey: peer?.publicKey || null });
  }

  const imageRoute = path.match(/^\/api\/rooms\/([^/]+)\/images\/([^/]+)$/);
  if (req.method === "GET" && imageRoute) {
    const room = roomForUser(store, imageRoute[1], user.id);
    cleanupExpiredAttachments();
    const freshStore = readStore();
    const message = freshStore.messages.find((item) => item.id === imageRoute[2] && item.roomId === room.id && item.kind === "image");
    if (!message?.image) throw new HttpError(404, "图片消息不存在");
    const useOriginal = Boolean(message.image.originalFile) && existsSync(imageFilePath(message.image.originalFile));
    const variant = useOriginal ? "original" : "archive";
    const fileName = useOriginal ? message.image.originalFile : message.image.archiveFile;
    const file = imageFilePath(fileName);
    if (!existsSync(file)) throw new HttpError(404, "图片文件不存在");
    const content = readFileSync(file);
    res.writeHead(200, {
      "content-type": room.chatMode === "standard" ? "image/jpeg" : "application/octet-stream",
      "content-length": content.length,
      "cache-control": "private, max-age=60",
      "x-content-type-options": "nosniff",
      "x-mijie-image-variant": variant
    });
    res.end(content);
    return;
  }

  const fileDownloadRoute = path.match(/^\/api\/rooms\/([^/]+)\/files\/([^/]+)$/);
  if (req.method === "GET" && fileDownloadRoute) {
    cleanupExpiredAttachments();
    const freshStore = readStore();
    const freshRoom = roomForUser(freshStore, fileDownloadRoute[1], user.id);
    const message = freshStore.messages.find((item) => (
      item.id === fileDownloadRoute[2] && item.roomId === freshRoom.id && item.kind === "file"
    ));
    if (!message?.file) throw new HttpError(404, "文件消息不存在");
    if (!message.file.storageFile || new Date(message.file.expiresAt).getTime() <= Date.now()) {
      throw new HttpError(410, "文件已过期");
    }
    const file = storedFilePath(message.file.storageFile);
    if (!existsSync(file)) throw new HttpError(410, "文件已过期或已被清理");
    const storedSize = statSync(file).size;
    res.writeHead(200, {
      "content-type": freshRoom.chatMode === "standard" ? safeDownloadContentType(message.file.contentType) : "application/octet-stream",
      "content-length": storedSize,
      "content-disposition": downloadDisposition(message.file.name),
      "cache-control": "private, no-store",
      "x-content-type-options": "nosniff",
      "content-security-policy": SANDBOX_CSP
    });
    const stream = createReadStream(file);
    stream.on("error", () => res.destroy());
    stream.pipe(res);
    return;
  }

  const fileUploadRoute = path.match(/^\/api\/rooms\/([^/]+)\/files$/);
  if (req.method === "POST" && fileUploadRoute) {
    const room = roomForUser(store, fileUploadRoute[1], user.id);
    const metadata = parseFileMetadata(req);
    const name = normalizeFileName(metadata.name);
    const contentType = normalizeContentType(metadata.contentType);
    const size = Number(metadata.size);
    if (!Number.isSafeInteger(size) || size < 1) throw new HttpError(400, "文件大小无效");
    if (size > maxFileBytes) throw new HttpError(413, "文件不能超过 200 MB");

    const encrypted = room.chatMode === "e2ee";
    if (encrypted) {
      if (!validPublicKey(metadata.senderPublicKey) || !validPublicKey(metadata.recipientPublicKey)) {
        throw new HttpError(400, "文件密钥格式无效");
      }
      if (!validIv(metadata.iv)) throw new HttpError(400, "文件加密随机向量无效");
    }

    const id = randomUUID();
    const temporaryName = `${id}.upload`;
    const storageFile = `${id}.file`;
    const temporaryFile = storedFilePath(temporaryName);
    const expectedStoredBytes = size + (encrypted ? 16 : 0);
    const receivedBytes = await receiveFileUpload(req, temporaryFile, expectedStoredBytes);
    if (receivedBytes !== expectedStoredBytes) {
      if (existsSync(temporaryFile)) unlinkSync(temporaryFile);
      throw new HttpError(400, "文件内容长度与文件信息不一致");
    }

    const retentionDays = size > largeFileThresholdBytes ? largeFileRetentionDays : smallFileRetentionDays;
    const createdAt = new Date();
    const message = {
      id,
      roomId: room.id,
      senderId: user.id,
      mode: room.chatMode,
      kind: "file",
      keyVersion: encrypted ? 1 : undefined,
      senderPublicKey: encrypted ? metadata.senderPublicKey : undefined,
      recipientPublicKey: encrypted ? metadata.recipientPublicKey : undefined,
      file: {
        name,
        contentType,
        size,
        storedBytes: receivedBytes,
        storageFile,
        iv: encrypted ? metadata.iv : undefined,
        retentionDays,
        expiresAt: new Date(createdAt.getTime() + retentionDays * 24 * 60 * 60 * 1000).toISOString(),
        expiredAt: null
      },
      createdAt: createdAt.toISOString()
    };

    renameSync(temporaryFile, storedFilePath(storageFile));
    try {
      mutateBusinessStore(fresh => {
        const member = requireAuth(req, fresh);
        roomForUser(fresh, room.id, member.id);
        fresh.messages.push(message);
      });
    } catch (error) {
      deleteStoredAttachment(message);
      throw error;
    }
    return sendJson(res, 201, publicMessage(message));
  }

  const messagesRoute = path.match(/^\/api\/rooms\/([^/]+)\/messages$/);
  if (messagesRoute) {
    const room = roomForUser(store, messagesRoute[1], user.id);
    if (req.method === "GET") {
      cleanupExpiredAttachments();
      const freshStore = readStore();
      return sendJson(res, 200, freshStore.messages.filter((item) => item.roomId === room.id).map(publicMessage));
    }
    if (req.method === "POST") {
      const body = await readBody(req, 5_000_000);
      const commit = message => {
        const intent = messageIntent(body, message);
        const saved=mutateBusinessStore(fresh => {
          const member = requireAuth(req, fresh);
          roomForUser(fresh, room.id, member.id);
          if (member.id !== message.senderId) throw new HttpError(403, '消息所属账号已变化');
          return commitChatMessage(fresh, message, intent);
        });
        if(room.kind==='direct_dm')notifyRoom(room);
        return saved;
      };
      if (body.kind === "image") {
        requireFields(body, ["image"]);
        const width = Math.max(1, Math.min(4096, Math.round(Number(body.image.width))));
        const height = Math.max(1, Math.min(4096, Math.round(Number(body.image.height))));
        if (!Number.isFinite(width) || !Number.isFinite(height)) throw new HttpError(400, "图片尺寸无效");
        const encrypted = room.chatMode === "e2ee";
        const original = decodeBase64Payload(body.image.originalBase64, 2_200_000, encrypted);
        const archive = decodeBase64Payload(body.image.archiveBase64, 700_000, encrypted);
        if (encrypted) {
          requireFields(body, ["senderPublicKey", "recipientPublicKey"]);
          if (!validPublicKey(body.senderPublicKey) || !validPublicKey(body.recipientPublicKey)) {
            throw new HttpError(400, "消息密钥格式无效");
          }
          if (!validIv(body.image.originalIv) || !validIv(body.image.archiveIv)) {
            throw new HttpError(400, "图片加密随机向量无效");
          }
        }

        const id = randomUUID();
        const originalFile = `${id}.full`;
        const archiveFile = `${id}.archive`;
        const createdAt = new Date();
        const message = {
          id, roomId: room.id, senderId: user.id,
          mode: room.chatMode, kind: "image",
          keyVersion: encrypted ? 1 : undefined,
          senderPublicKey: encrypted ? body.senderPublicKey : undefined,
          recipientPublicKey: encrypted ? body.recipientPublicKey : undefined,
          image: {
            contentType: "image/jpeg",
            width, height,
            originalFile, archiveFile,
            originalBytes: original.length,
            archiveBytes: archive.length,
            originalIv: encrypted ? body.image.originalIv : undefined,
            archiveIv: encrypted ? body.image.archiveIv : undefined,
            originalExpiresAt: new Date(createdAt.getTime() + imageRetentionMs).toISOString(),
            archivedAt: null
          },
          createdAt: createdAt.toISOString()
        };

        try {
          writeFileSync(imageFilePath(originalFile), original);
          writeFileSync(imageFilePath(archiveFile), archive);
          // Image bytes have separate names on a retry; remove only the newly
          // staged files if the transaction finds the original committed row.
          const saved = commit(message);
          if (saved.id !== message.id) deleteStoredAttachment(message);
          return sendJson(res, 201, publicMessage(saved));
        } catch (error) {
          deleteStoredAttachment(message);
          throw error;
        }
      }

      if (room.chatMode === "standard") {
        requireFields(body, ["text"]);
        const text = String(body.text).trim();
        if (!text) throw new HttpError(400, "消息不能为空");
        if (text.length > 1000) throw new HttpError(400, "消息不能超过 1000 字");
        const message = {
          id: randomUUID(), roomId: room.id, senderId: user.id,
          mode: "standard", kind: "text", text, createdAt: new Date().toISOString()
        };
        return sendJson(res, 201, publicMessage(commit(message)));
      }

      requireFields(body, ["ciphertext", "iv", "senderPublicKey", "recipientPublicKey"]);
      if (!validPublicKey(body.senderPublicKey) || !validPublicKey(body.recipientPublicKey)) {
        throw new HttpError(400, "消息密钥格式无效");
      }
      const message = {
        id: randomUUID(), roomId: room.id, senderId: user.id,
        mode: "e2ee", kind: "text",
        ciphertext: String(body.ciphertext), iv: String(body.iv),
        keyVersion: 1,
        senderPublicKey: body.senderPublicKey,
        recipientPublicKey: body.recipientPublicKey,
        createdAt: new Date().toISOString()
      };
      return sendJson(res, 201, publicMessage(commit(message)));
    }
  }

  const quoteRoute = path.match(/^\/api\/rooms\/([^/]+)\/quote$/);
  if (req.method === "POST" && quoteRoute) {
    const body = await readBody(req);
    requireFields(body, ["amount"]);
    const room=mutateBusinessStore(fresh=>{
      const member=requireAuth(req,fresh),room=roomForUser(fresh,quoteRoute[1],member.id);
      if(room.type==='direct'||room.sellerId!==member.id)throw new HttpError(403,'只有该任务的接单者可以报价');
      room.quotedAmount=validatedAmount(body.amount);room.quotedAt=new Date().toISOString();return room;
    });
    return sendJson(res, 200, room);
  }

  throw new HttpError(404, "接口不存在");
}

const staticCache = createStaticCache();
const immutableTypes = new Set(['.js', '.mjs', '.css', '.svg', '.ico', '.png', '.webp', '.woff', '.woff2', '.otf', '.ttf', '.eot']);

async function staticInfo(file) {
  try {
    const info = await stat(file, {bigint:true});
    return info.isFile() ? info : null;
  } catch (error) {
    if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return null;
    throw error;
  }
}

async function serveStatic(req, res, url) {
  if (!['GET', 'HEAD'].includes(req.method)) {
    req.resume();
    res.setHeader('allow', 'GET, HEAD');
    return sendHtml(res, 405, '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><title>405 方法不允许</title><p>此页面仅支持 GET 和 HEAD 请求。</p></html>');
  }
  const clean = decodePathParam(url.pathname, "页面路径编码无效").replace(/^\/+/, "");
  if (clean.includes('\0')) throw new HttpError(400, '页面路径编码无效');
  const candidate = resolve(publicRoot, clean || "index.html");
  const path = relative(publicRoot, candidate);
  const safe = path !== '' && !isAbsolute(path) && path.split(sep)[0] !== '..';
  // Encoded aliases must not reach EasyWrite files without its dedicated headers.
  if (path.toLowerCase().startsWith(join('tools', 'easywrite') + sep)) throw new HttpError(404, '文件不存在');

  for (let attempt = 0; attempt < 3; attempt++) {
    const found = safe && await staticInfo(candidate);
    if (!found && clean.startsWith('assets/schools/')) throw new HttpError(404, '校徽不存在');
    const file = found ? candidate : join(publicRoot, 'index.html');
    const info = found || await staticInfo(file);
    if (!info) throw new HttpError(404, '页面不存在');
    const variants = await staticCache.get(file, info);
    if (!variants) continue;
    const encoding = chooseEncoding(req.headers['accept-encoding'], Boolean(variants.br));
    const headers = {'x-content-type-options':'nosniff', vary:'Accept-Encoding'};
    if (!encoding) {
      res.writeHead(406, {...headers, 'cache-control':'no-store'});
      return res.end();
    }

    const extension = extname(file).toLowerCase();
    const versioned = url.searchParams.has('v') || /(?:^|[.-])[a-f\d]{8,64}\.[a-z0-9]+$/i.test(basename(file));
    const immutable = versioned && immutableTypes.has(extension) && !res.hasHeader('set-cookie');
    headers['cache-control'] = immutable ? 'public, max-age=31536000, immutable' : 'no-cache, must-revalidate';
    if (!immutable) {
      // Keep browser validators while preventing a CDN from assigning its default asset TTL.
      headers['cloudflare-cdn-cache-control'] = 'no-store';
      headers['cdn-cache-control'] = 'no-store';
    }
    const {etag, size, body} = variants[encoding];
    headers.etag = etag;
    if (matchesETag(req.headers['if-none-match'], etag)) {
      res.writeHead(304, headers);
      return res.end();
    }
    headers['content-type'] = mime[extension] || 'application/octet-stream';
    headers['content-length'] = size;
    if (encoding !== 'identity') headers['content-encoding'] = encoding;
    if (req.method === 'HEAD' || body) {
      res.writeHead(200, headers);
      return res.end(req.method === 'HEAD' ? undefined : body);
    }

    const handle = await open(file, 'r');
    try {
      if (fileStamp(await handle.stat({bigint:true})) !== fileStamp(info)) continue;
      res.writeHead(200, headers);
      await pipeline(handle.createReadStream(), res).catch(() => res.destroy());
      return;
    } finally {
      await handle.close();
    }
  }
  throw new HttpError(503, '静态资源正在更新，请重试');
}

mkdirSync(dataDir, { recursive: true });
mkdirSync(uploadsDir, { recursive: true });
if (!existsSync(storePath)) throw new Error(`缺少数据文件：${storePath}`);
ensureStoreSchema();
// Production startup must preserve empty stores and existing account identities.
if (!production) ensureDemoAccounts();
cleanupExpiredAttachments();
setInterval(cleanupExpiredAttachments, 60 * 60 * 1000).unref();
setInterval(pruneRuntimeState, 5 * 60 * 1000).unref();

const canonicalRedirect=createCanonicalSitePolicy({siteUrl:process.env.PUBLIC_SITE_URL,enabled:production});
const server = createServer(async (req, res) => {
  const url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
  try {
    const canonical=canonicalRedirect(req,url);
    if(canonical){req.resume();res.writeHead(308,{location:canonical,'cache-control':'no-store','x-content-type-options':'nosniff'});res.end();return;}
    if (handleEasyWrite(req, res, url, publicRoot)) return;
    if ((req.url || '').startsWith('/sandbox/works/') || url.pathname.startsWith('/sandbox/works/')) {
      if (url.pathname.startsWith('/sandbox/works/') && await handleWorks(req, res, url, worksContext(url))) return;
      throw new HttpError(404, '作品沙箱不存在');
    }
    trackDevice(req, res, url.pathname);
    if (url.pathname === "/server-control") {
      requireLocalControl(req);
      sendHtml(res, 200, controlPanelHtml());
    } else if(url.pathname.startsWith('/api/public/news-media/')) {
      const name=url.pathname.slice('/api/public/news-media/'.length);
      if(!['GET','HEAD'].includes(req.method)||! /^[a-f0-9]{64}\.(png|jpg|webp)$/.test(name))throw new HttpError(404,'图片不存在');
      const file=join(newsMediaDir,name);if(!existsSync(file))throw new HttpError(404,'图片不存在');
      const etag='"'+name+'"';if(req.headers['if-none-match']===etag){res.writeHead(304,{'cache-control':'public, max-age=31536000, immutable',etag});res.end();}
      else{res.writeHead(200,{'content-type':mime[extname(file)],'content-length':statSync(file).size,'x-content-type-options':'nosniff','cache-control':'public, max-age=31536000, immutable',etag});if(req.method==='HEAD')res.end();else createReadStream(file).pipe(res);}
    } else if (url.pathname.startsWith("/api/") || url.pathname === "/feed/major-events.xml") await handleApi(req, res, url);
    else await serveStatic(req, res, url);
  } catch (error) {
    if (!(error instanceof HttpError) && !error?.status) console.error(error);
    sendJson(res, error.status || 500, { error: error.message || "请求失败" }, error.headers || {});
  }
});

server.requestTimeout = 15 * 60 * 1000;
server.keepAliveTimeout = 65_000;
server.headersTimeout = 66_000;

server.listen(port, bindHost, () => {
  setImmediate(()=>{try{warmLatestNews(readContent().news);}catch{/* Optional background work. */}});
  if((production||process.env.NEWS_REFRESH_ENABLED==='1')&&process.env.NEWS_REFRESH_ENABLED!=='0')newsRefresh.start();
  if((production||process.env.TIMELINE_REFRESH_ENABLED==='1')&&process.env.TIMELINE_REFRESH_ENABLED!=='0')timelineRefresh.start();
  if((production||process.env.COMPANY_REFRESH_ENABLED==='1')&&process.env.COMPANY_REFRESH_ENABLED!=='0')companyRefresh.start();
  if((production||process.env.LANDSCAPE_REFRESH_ENABLED==='1')&&process.env.LANDSCAPE_REFRESH_ENABLED!=='0')landscapeRefresh.start();
  if((production||process.env.DIRECTIONS_REFRESH_ENABLED==='1')&&process.env.DIRECTIONS_REFRESH_ENABLED!=='0')directionsRefresh.start();
  if((production||process.env.APPLICATIONS_REFRESH_ENABLED==='1')&&process.env.APPLICATIONS_REFRESH_ENABLED!=='0')applicationsRefresh.start();
  if((production||process.env.COMMUNITY_EDITORIAL_JOBS_ENABLED==='1')&&process.env.COMMUNITY_EDITORIAL_JOBS_ENABLED!=='0'){
    startCommunityEditorialJobs({root,dataDir,readStore,readContent,mutateBusinessStore}).catch(error=>console.error('社区编辑任务未启动：'+error.message));
  }
  console.log("AI 需求对接 Demo 已启动");
  console.log(`本机访问：http://localhost:${server.address().port}`);
  for (const entries of Object.values(networkInterfaces())) {
    for (const item of entries || []) {
      if (item.family === "IPv4" && !item.internal) console.log(`网络访问：http://${item.address}:${port}`);
    }
  }
});
