import { showToast } from './modules/compose-primitives.js';
import { createRedesign, ensureAuthStyles } from './modules/redesign.js';
import { selectOrderPage } from './modules/order-list.js';
import {prepareMessageIntent,finishMessageIntent} from './modules/message-send-intents.js';
import { conversationTime, dedupeDirectRooms, parseChatShare, renderChatAvatar, renderChatTimeline } from './modules/chat-message-view.js';
import { hideBrokenCommunityAvatar } from './modules/community-avatar.js';
import { routeUrl } from './modules/router.js';
import { h } from './modules/shared-ui.js';
let redesign;
const state = {
  view: "market",
  lane: "all",
  data: null,
  selectedDemandId: null,
  selectedRoomId: null,
  roomQuery: "",
  messageDrafts: new Map(),
  pendingText: new Map(),
  roomHelps: new Map(),
  roomTrades: new Map(),
  roomListMarkup: null,
  messageRefresh: null,
  messageSnapshot: null,
  activeMessageKey: "",
  messageRows: new Map(),
  roomScroll: new Map(),
  roomListScroll: 0,
  activityRequestToken: 0,
  activityRefreshing: false,
  roomHelpRequestToken: 0,
  returnRoomFocus: null,
  messageIntents: new Map(),
  messageSendGeneration: 0,
  composerKey: null,
  roomRenderToken: 0,
  messageRequestToken: 0,
  selectedOrderId: null,
  orderStatus: 'all', orderRole: 'all', orderPage: 1,
  matches: [],
  messageTimer: null,
  imageUrls: new Map(),
  sendingImage: false,
  sendingFile: false,
  fileMessages: new Map(),
  newDemandLane: "expert",
  memberType: "publisher",
  newChatMode: "standard",
  pendingConversation: null,
  mobileStage: "demand",
  demandQuery: "",
  matchAscending: false,
  profileSection: "published",
  profileExpanded: false,
  favorites: new Set(),
  readRooms: {},
  unreadRoomIds: new Set(),
  localUserId: null,
  notificationsEnabled: true,
  notificationTimer: null,
  activitySignature: "",
  profileOverride: null,
  portfolio: null,
  pendingResumeFile: null,
  removeResumeRequested: false,
  emailVerified: false
};

const $ = (selector) => document.querySelector(selector);
const elements = {
  demandList: $("#demand-list"),
  sellerList: $("#seller-list"),
  selectedDemand: $("#selected-demand"),
  dealRoom: $("#deal-room"),
  emptyDeal: $("#empty-deal"),
  chatLog: $("#chat-log"),
  cryptoWait: $("#crypto-wait"),
  messageForm: $("#message-form"),
  messageInput: $("#message-input"),
  sendMessage: $("#message-form .send-button"),
  roomDetails: $("#room-details-controls"),
  imageButton: $("#image-button"),
  imageInput: $("#image-input"),
  fileButton: $("#file-button"),
  fileInput: $("#file-input"),
  demandModal: $("#demand-modal"),
  conversationModal: $("#conversation-modal"),
  accountModal: $("#account-modal"),
  authModal: $("#auth-modal"),
  quoteForm: $("#quote-form"),
  quoteAmount: $("#quote-amount"),
  orderProgress: $("#order-progress"),
  workspace: $("#workspace"),
  mobilePipeline: $("#mobile-pipeline"),
  mobileMatchCta: $("#mobile-match-cta"),
  marketSummary: $("#market-summary"),
  profileView: $("#profile-view"),
  profileContentList: $("#profile-content-list"),
  rulesModal: $("#rules-modal"),
  portfolioModal: $("#portfolio-modal"),
  portfolioCard: $("#portfolio-card"),
  projectEditorList: $("#project-editor-list"),
  linkEditorList: $("#link-editor-list"),
  dealColumn: $("#deal-column"),
  closeDealButton: $("#close-deal-button"),
  demandSearch: $("#demand-search"),
  demandToolbar: $("#demand-toolbar"),
  matchBackButton: $("#match-back-button")
};

let deviceEvents;
const currencyFormatter = new Intl.NumberFormat("zh-CN");
const dateTimeFormatter = new Intl.DateTimeFormat("zh-CN", {
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false
});

function connectDeviceMonitor() {
  if (deviceEvents) deviceEvents.close();
  deviceEvents = new EventSource("/api/device/events");
  deviceEvents.addEventListener("room-activity", () => { void pollActivity().catch(() => {}); });
}

function escapeHtml(value = "") {
  return String(value).replace(/[&<>'"]/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;"
  })[character]);
}

function initials(name = "AI") {
  return [...name].slice(0, 1).join("").toUpperCase();
}

// 头像：有上传图用图，否则用首字符
function avatarHtml(user, cls = "") {
  if (user?.hasAvatar) {
    return `<span class="avatar ${cls} has-img"><img src="/api/avatar/${encodeURIComponent(user.id)}?v=${encodeURIComponent(user.avatarAt || "")}" alt="" loading="lazy" /></span>`;
  }
  return `<span class="avatar ${cls}">${escapeHtml(initials(user?.name || "AI"))}</span>`;
}

function setAvatarElement(selector, user) {
  const el = $(selector);
  if (!el) return;
  if (user?.hasAvatar) {
    el.classList.add("has-img");
    el.innerHTML = `<img src="/api/avatar/${encodeURIComponent(user.id)}?v=${encodeURIComponent(user.avatarAt || "")}" alt="" />`;
  } else {
    el.classList.remove("has-img");
    el.textContent = initials(user?.name || "AI");
  }
}

function money(value) {
  return `¥${currencyFormatter.format(Number(value || 0))}`;
}

function dateLabel(value) {
  return new Intl.DateTimeFormat("zh-CN", { year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(value));
}

function formatFileSize(value) {
  const bytes = Number(value || 0);
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function toast(message, type = "", options = {}) {
  return showToast(message, typeof type === "string" ? {...options, type} : type);
}

function setButtonLabel(button, label) {
  const labelNode = button.querySelector("span");
  if (labelNode) labelNode.textContent = label;
  else button.textContent = label;
}

function setButtonPending(button, label = "处理中…") {
  if (!button) return () => {};
  const originalLabel = button.textContent.trim();
  button.disabled = true;
  setButtonLabel(button, label);
  return () => {
    button.disabled = false;
    setButtonLabel(button, originalLabel);
  };
}

function restoreUrlState() {
  const params = new URLSearchParams(window.location.search);
  const view = params.get("view");
  const lane = params.get("lane");
  const profileSection = params.get("section");
  if (["market", "rooms", "orders", "profile"].includes(view)) state.view = view;
  if (view === "rooms") {
    state.selectedRoomId = params.get("room");
    state.mobileStage = state.selectedRoomId ? "deal" : "demand";
  }
  if (["all", "expert", "quick"].includes(lane)) state.lane = lane;
  if (["published", "accepted", "favorites", "transactions"].includes(profileSection)) state.profileSection = profileSection;
}

function syncUrlState(method = "replaceState") {
  if (redesign) return redesign.syncLegacy(method);
  const params = new URLSearchParams(window.location.search);
  params.set("view", state.view);
  if (state.view === "rooms" && state.selectedRoomId) params.set("room", state.selectedRoomId);
  else params.delete("room");
  if (state.view === "market") params.set("lane", state.lane);
  else params.delete("lane");
  if (state.view === "profile") params.set("section", state.profileSection);
  else params.delete("section");
  const query = params.toString();
  window.history[method](null, "", `${window.location.pathname}${query ? `?${query}` : ""}${window.location.hash}`);
}

async function api(path, options = {}) {
  const response = await fetch(path, {
    credentials: "same-origin",
    ...options,
    headers: { "content-type": "application/json", ...(options.headers || {}) }
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(payload.error || `请求失败 (${response.status})`);
    error.status = response.status;
    throw error;
  }
  return payload;
}

function currentUser() {
  return state.data?.user;
}

function localStateKey(name) {
  return `mijie.${name}.${currentUser()?.id || "anonymous"}`;
}

function blankPortfolio() {
  return {
    headline: "",
    summary: "",
    projects: [],
    links: [],
    resume: null,
    updatedAt: null
  };
}

function portfolioHasContent(portfolio = state.portfolio) {
  return Boolean(portfolio && (
    portfolio.resume
    || portfolio.headline
    || portfolio.summary
    || portfolio.projects?.length
    || portfolio.links?.length
  ));
}

function loadLocalState() {
  const user = currentUser();
  if (!user || state.localUserId === user.id) return;
  state.localUserId = user.id;
  state.profileExpanded = false;
  try {
    state.favorites = new Set(JSON.parse(localStorage.getItem(localStateKey("favorites")) || "[]"));
    state.readRooms = JSON.parse(localStorage.getItem(localStateKey("readRooms")) || "{}");
    state.notificationsEnabled = localStorage.getItem(localStateKey("notifications")) !== "off";
    state.profileOverride = JSON.parse(localStorage.getItem(localStateKey("profile")) || "null");
    state.portfolio = JSON.parse(localStorage.getItem(localStateKey("portfolio")) || "null")
      || state.data.portfolio
      || blankPortfolio();
  } catch {
    state.favorites = new Set();
    state.readRooms = {};
    state.notificationsEnabled = true;
    state.profileOverride = null;
    state.portfolio = state.data.portfolio || blankPortfolio();
  }
  state.pendingResumeFile = null;
  state.removeResumeRequested = false;
  applyProfileOverride();
}

function applyProfileOverride() {
  if (!state.profileOverride || !state.data) return;
  Object.assign(state.data.user, state.profileOverride);
  const user = state.data.users.find((item) => item.id === state.data.user.id);
  if (user) Object.assign(user, state.profileOverride);
  const seller = state.data.sellers.find((item) => item.id === state.data.user.id);
  if (seller) Object.assign(seller, state.profileOverride);
}

function saveFavorites() {
  localStorage.setItem(localStateKey("favorites"), JSON.stringify([...state.favorites]));
}

function saveReadRooms() {
  try { localStorage.setItem(localStateKey("readRooms"), JSON.stringify(state.readRooms)); }
  catch { if(!state.readStorageWarning){state.readStorageWarning=true;toast('浏览器未能保存本机阅读状态，本页沟通仍可继续。');} }
}

function saveLocalPortfolio() {
  localStorage.setItem(localStateKey("portfolio"), JSON.stringify(state.portfolio || blankPortfolio()));
}

function resumeDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("mijie-profile-assets", 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains("resumes")) request.result.createObjectStore("resumes");
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function writeLocalResume(file) {
  const database = await resumeDatabase();
  await new Promise((resolve, reject) => {
    const transaction = database.transaction("resumes", "readwrite");
    transaction.objectStore("resumes").put(file, currentUser().id);
    transaction.oncomplete = resolve;
    transaction.onerror = () => reject(transaction.error);
  });
  database.close();
}

async function readLocalResume() {
  const database = await resumeDatabase();
  const file = await new Promise((resolve, reject) => {
    const request = database.transaction("resumes", "readonly").objectStore("resumes").get(currentUser().id);
    request.onsuccess = () => resolve(request.result || null);
    request.onerror = () => reject(request.error);
  });
  database.close();
  return file;
}

async function deleteLocalResume() {
  const database = await resumeDatabase();
  await new Promise((resolve, reject) => {
    const transaction = database.transaction("resumes", "readwrite");
    transaction.objectStore("resumes").delete(currentUser().id);
    transaction.oncomplete = resolve;
    transaction.onerror = () => reject(transaction.error);
  });
  database.close();
}

function encodedFileMetadata(metadata) {
  const bytes = new TextEncoder().encode(JSON.stringify(metadata));
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

async function uploadResumeToServer(file) {
  const response = await fetch("/api/profile/resume", {
    method: "POST",
    credentials: "same-origin",
    headers: {
      "x-mijie-file-metadata": encodedFileMetadata({
        name: file.name,
        contentType: file.type || "application/octet-stream",
        size: file.size
      })
    },
    body: file
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(payload.error || `简历上传失败 (${response.status})`);
    error.status = response.status;
    throw error;
  }
  return payload.resume;
}

function updateUnreadState() {
  if (!state.data) return;
  const userId = currentUser().id;
  state.unreadRoomIds = new Set(state.data.rooms.filter((room) => {
    if (!room.latestMessageAt || room.latestMessageSenderId === userId) return false;
    return new Date(room.latestMessageAt).getTime() > new Date(state.readRooms[room.id] || 0).getTime();
  }).map((room) => room.id));
  renderUnreadIndicator();
}

function renderUnreadIndicator() {
  const unreadDot = $("#message-unread-dot");
  if (!unreadDot) return;
  const hasUnread = Boolean(currentUser()) && state.notificationsEnabled && state.unreadRoomIds.size > 0;
  unreadDot.textContent = hasUnread ? String(state.unreadRoomIds.size) : "";
}

function markRoomRead(room, timestamp) {
  const readAt = new Date(timestamp).getTime();
  if (!Number.isFinite(readAt) || readAt <= new Date(state.readRooms[room.id] || 0).getTime()) return;
  state.readRooms[room.id] = timestamp;
  if (readAt >= new Date(room.latestMessageAt || 0).getTime()) state.unreadRoomIds.delete(room.id);
  saveReadRooms();
  renderUnreadIndicator();
}

function e2eeAvailable() {
  return Boolean(window.crypto?.subtle && window.isSecureContext && !state.identitySetupFailed);
}

function selectedDemand() {
  return state.data?.demands.find((item) => item.id === state.selectedDemandId) || state.data?.demands[0] || null;
}

function selectedRoom() {
  return state.data?.rooms.find((item) => item.id === state.selectedRoomId) || null;
}

function demandForRoom(room) {
  if (!room?.demandId) return null;
  return state.data?.demands.find((item) => item.id === room.demandId) || null;
}

function sellerById(id) {
  return state.data?.sellers.find((item) => item.id === id);
}

function userById(id) {
  return state.data?.users.find((item) => item.id === id);
}

function peerForRoom(room) {
  if (!room) return null;
  const peerId = room.buyerId === currentUser().id ? room.sellerId : room.buyerId;
  return room.peer || userById(peerId) || { id: peerId, name: sellerById(peerId)?.name || "平台用户", company: sellerById(peerId)?.company || "" };
}

function storedMessagePreview(message) {
  if (!message) return "还没有消息";
  if (message.kind === "image") return "[图片]";
  if (message.kind === "file") return `[文件] ${message.file?.name || "附件"}`;
  if (message.mode !== "standard") return "私密消息";
  return String(message.text || "新消息").replace(/\s+/g, " ").trim().slice(0, 64);
}

async function hydrateRoomActivity(rooms) {
  await Promise.all(rooms.map(async (room) => {
    if (Object.hasOwn(room, "latestMessageAt")) return;
    const messages = await api(`/api/rooms/${encodeURIComponent(room.id)}/messages`);
    const latest = messages.at(-1);
    room.latestMessageAt = latest?.createdAt || null;
    room.latestMessageSenderId = latest?.senderId || null;
    room.latestMessagePreview = storedMessagePreview(latest);
  }));
  rooms.sort((a, b) => new Date(b.latestMessageAt || b.createdAt || 0) - new Date(a.latestMessageAt || a.createdAt || 0));
}

async function loadData(isCurrent = () => true) {
  const data = await api("/api/bootstrap");
  await hydrateRoomActivity(data.rooms);
  if (!isCurrent()) return;
  state.data = data;
  loadLocalState();
  applyProfileOverride();
  if (!state.selectedDemandId || !state.data.demands.some((item) => item.id === state.selectedDemandId)) {
    state.selectedDemandId = state.data.demands[0]?.id || null;
  }
  if (state.selectedRoomId && !state.data.rooms.some((item) => item.id === state.selectedRoomId)) state.selectedRoomId = null;
  updateUnreadState();
  state.activitySignature = roomActivitySignature(state.data.rooms);
  await loadMatches();
}

function roomActivitySignature(rooms) {
  return JSON.stringify(rooms.map(room => [room.id, room.latestMessageAt, room.latestMessageSenderId, room.latestMessagePreview, room.quotedAmount]));
}

async function refreshRoomHelps() {
  const userId = currentUser()?.id;
  if (!userId || state.view !== "rooms") return;
  const token = ++state.roomHelpRequestToken;
  try {
    const { items = [] } = await api("/api/me/direct-requests?box=all");
    if (currentUser()?.id !== userId || state.view !== "rooms" || token !== state.roomHelpRequestToken) return;
    const helps = new Map();
    for (const item of items) {
      if (!item.roomId) continue;
      const group = helps.get(item.roomId) || [];
      group.push({ title: item.title, box: item.requesterId === userId ? "sent" : "received" });
      helps.set(item.roomId, group);
    }
    const previous = state.roomHelps;
    state.roomHelps = helps;
    const room = selectedRoom();
    if (room) {
      renderRoomHelpLink(room);
      if (JSON.stringify(previous.get(room.id)) !== JSON.stringify(helps.get(room.id))) paintMessages(room);
    }
    renderDemandList();
  } catch {
    // The conversation remains available if its related help requests are temporarily unavailable.
  }
}

async function refreshRoomTrades(isCurrent) {
  const userId = currentUser()?.id;
  try {
    const { items = [] } = await api("/api/trades");
    if (!isCurrent() || currentUser()?.id !== userId || redesign?.route.view !== "rooms") return;
    state.roomTrades = new Map();
    for (const item of items) {
      if (!state.roomTrades.has(item.roomId)) state.roomTrades.set(item.roomId, item.id);
    }
    const room = selectedRoom();
    if (room) renderRoomOrderActions(room);
    renderDemandList();
  } catch {
    // The related task and its existing transaction entry remain available.
  }
}

async function pollActivity() {
  const userId = currentUser()?.id;
  if (!userId || !state.data || document.hidden || state.activityRefreshing) return;
  state.activityRefreshing = true;
  const token = ++state.activityRequestToken;
  const isCurrent = () => currentUser()?.id === userId && token === state.activityRequestToken;
  try {
    const snapshot = await api("/api/bootstrap");
    await hydrateRoomActivity(snapshot.rooms);
    if (!isCurrent()) return;
    const signature = roomActivitySignature(snapshot.rooms);
    if (signature === state.activitySignature && snapshot.orders.length === state.data.orders.length) return;
    const existing = new Map(state.data.rooms.map(room => [room.id, room]));
    // A message fetch can finish after the bootstrap request began.
    for (const room of snapshot.rooms) {
      const cached = existing.get(room.id);
      if (!cached || new Date(cached.latestMessageAt || 0) <= new Date(room.latestMessageAt || 0)) continue;
      room.latestMessageAt = cached.latestMessageAt;
      room.latestMessageSenderId = cached.latestMessageSenderId;
      room.latestMessagePreview = cached.latestMessagePreview;
    }
    snapshot.rooms.sort((a, b) => new Date(b.latestMessageAt || b.createdAt || 0) - new Date(a.latestMessageAt || a.createdAt || 0));
    state.activitySignature = roomActivitySignature(snapshot.rooms);
    state.data = { ...state.data, ...snapshot };
    updateUnreadState();
    if (redesign && redesign.route.view !== state.view) return;
    renderHeader();
    if (state.view === "rooms") {
      if (state.selectedRoomId && !selectedRoom()) {
        state.selectedRoomId = null;
        state.mobileStage = "demand";
        syncUrlState();
        render();
      } else {
        renderDemandList();
      }
      void refreshRoomHelps();
    }
    if (state.view === "profile") renderProfile();
  } catch (error) {
    if (isCurrent() && error.status === 401) showAuth();
  } finally {
    if (token === state.activityRequestToken) state.activityRefreshing = false;
  }
}

function startNotificationPolling() {
  clearInterval(state.notificationTimer);
  state.notificationTimer = setInterval(pollActivity, 4_000);
}

async function loadMatches() {
  const demand = selectedDemand();
  state.matches = demand ? await api(`/api/demands/${demand.id}/matches`) : [];
}

function renderHeader() {
  redesign?.syncDockAccount();
  $("#new-demand-button").classList.remove("is-hidden");
  $("#stat-demands").textContent = state.data.stats.openDemands;
  $("#stat-rooms").textContent = state.data.stats.activeRooms;
  $("#stat-messages").textContent = state.data.stats.totalMessages;

  const titles = {
    market: ["让所有人都能用上 AI", "你的 AI 难题，交给清北 985 的先行者"],
    rooms: ["消息中心", "消息"],
    orders: ["交易与履约", "交易"],
    profile: ["个人中心", "我的"]
  };
  $("#page-eyebrow").textContent = titles[state.view][0];
  $("#page-title").textContent = titles[state.view][1];
  document.body.dataset.view = state.view;
  document.querySelectorAll(".nav-item").forEach((item) => {
    const active = item.dataset.view === state.view;
    item.classList.toggle("is-active", active);
    if (active) item.setAttribute("aria-current", "page");
    else item.removeAttribute("aria-current");
  });
  elements.marketSummary.classList.toggle("is-hidden", state.view !== "market");
  elements.workspace.classList.toggle("is-hidden", state.view === "profile");
  elements.profileView.classList.toggle("is-hidden", state.view !== "profile");
  elements.emptyDeal.querySelector("h2").textContent = state.view === "rooms" ? "选择左侧会话开始聊天" : "选择人才开始沟通";
  elements.emptyDeal.querySelector("p").textContent = state.view === "rooms" ? "" : "匹配路径会延伸到会话，后续报价、交付和验收都有记录。";
  renderUnreadIndicator();
}

function renderDemandCard(demand, active, label, allowFavorite = true) {
  const card = `
    <button class="demand-item ${active ? "is-active" : ""}" type="button" data-demand-id="${escapeHtml(demand.id)}">
      <div class="demand-top">
        <span class="lane-mark ${demand.lane === "quick" ? "quick" : ""}"></span>
        <div class="demand-copy"><h3>${escapeHtml(demand.title)}</h3><p>${escapeHtml(demand.description)}</p></div>
        <span class="budget">${money(demand.budget)}</span>
      </div>
      <div class="demand-meta"><span>${escapeHtml(demand.deadline)}</span><span class="status-label">${escapeHtml(label)}</span></div>
    </button>`;
  if (!allowFavorite) return card;
  const favorite = state.favorites.has(demand.id);
  return `<div class="demand-item-shell">${card}<button class="favorite-button ${favorite ? "is-favorite" : ""}" type="button" data-favorite-id="${escapeHtml(demand.id)}" aria-label="${favorite ? "取消收藏" : "收藏"}${escapeHtml(demand.title)}" aria-pressed="${favorite}">
    <svg class="icon" aria-hidden="true"><use href="#icon-heart"></use></svg>
  </button></div>`;
}

function renderRoomCard(room) {
  const peer = peerForRoom(room);
  const demand = demandForRoom(room);
  const order = state.roomTrades.has(room.id) || state.data.orders.some(item => item.roomId === room.id);
  const tag = order ? "订单" : demand ? "任务" : state.roomHelps.has(room.id) ? "求助" : "";
  const rawPreview = room.latestMessagePreview || "还没有消息";
  const share = parseChatShare(rawPreview, location.origin);
  const preview = share ? "[分享]" : rawPreview === "图片" ? "[图片]" : rawPreview.replace(/^文件 · /, "[文件] ");
  const unread = state.unreadRoomIds.has(room.id);
  const active = room.id === state.selectedRoomId;
  const time = conversationTime(room.latestMessageAt || room.createdAt);
  return `<button class="demand-item contact-item ${active ? "is-active" : ""}" type="button" data-room-id="${h(room.id)}" aria-pressed="${active}">
    <span class="contact-avatar">${renderChatAvatar(peer)}${unread ? '<span class="room-unread-dot"></span><span class="sr-only">未读</span>' : ""}</span>
    <span class="contact-copy"><span class="contact-top"><strong>${h(peer.name)}</strong>${time ? `<time>${h(time)}</time>` : ""}</span>
      <span class="contact-bottom">${tag ? `<span class="contact-context">${h(tag)}</span>` : ""}<span class="contact-preview">${h(preview)}</span></span>
    </span></button>`;
}

function chatMarkup(markup) {
  // These renderers escape strings with h() and build routes from approved fields.
  return document.createRange().createContextualFragment(markup);
}

function showRoomList(markup) {
  if (state.roomListMarkup === markup) return;
  const list = elements.demandList;
  const focusedRoom = list.contains(document.activeElement) ? document.activeElement.dataset.roomId : null;
  const scrollTop = state.roomListScroll;
  list.replaceChildren(chatMarkup(markup));
  list.scrollTop = scrollTop;
  if (focusedRoom) [...list.querySelectorAll("[data-room-id]")]
    .find(item => item.dataset.roomId === focusedRoom)?.focus({ preventScroll: true });
  state.roomListMarkup = markup;
}

function renderDemandList() {
  const user = currentUser();
  if (state.view !== "rooms") state.roomListMarkup = null;
  $("#contacts-button").classList.toggle("is-hidden", state.view !== "rooms");
  elements.demandSearch.placeholder = state.view === "rooms" ? "搜索联系人、任务或消息" : "搜索需求：关键词、技能标签…";
  elements.demandSearch.value = state.view === "rooms" ? state.roomQuery : state.demandQuery;
  if (state.view === "market") {
    $("#demand-heading").textContent = "真实需求";
    $("#demand-subtitle").textContent = "每一个 AI 难题，都有人解答";
    $("#lane-filter").classList.remove("is-hidden");
    const query = state.demandQuery.trim().toLowerCase();
    const filtered = state.data.demands.filter((item) => {
      if (state.lane !== "all" && item.lane !== state.lane) return false;
      if (!query) return true;
      const haystack = `${item.title}\n${item.description}\n${(item.tags || []).join(" ")}`.toLowerCase();
      return query.split(/\s+/).every((word) => haystack.includes(word));
    });
    elements.demandList.innerHTML = filtered.length
      ? filtered.map((item) => renderDemandCard(item, item.id === state.selectedDemandId, item.buyerId === user.id ? "我发布的" : "可接单")).join("")
      : (query ? '<div class="empty-list">没有匹配的需求，换个关键词试试</div>' : '<div class="empty-list">当前分类暂无需求</div>');
  } else if (state.view === "rooms") {
    $("#demand-heading").textContent = "消息";
    $("#demand-subtitle").textContent = state.unreadRoomIds.size ? `${state.unreadRoomIds.size} 未读` : "";
    $("#lane-filter").classList.add("is-hidden");
    const query = state.roomQuery.trim().toLowerCase();
    const rooms = dedupeDirectRooms(state.data.rooms, user.id, state.selectedRoomId).filter(room => {
      const peer = peerForRoom(room);
      const text = `${peer.name} ${peer.company || ""} ${demandForRoom(room)?.title || "直接私聊"} ${room.latestMessagePreview || ""}`.toLowerCase();
      return !query || query.split(/\s+/).every(word => text.includes(word));
    });
    showRoomList(rooms.length ? rooms.map(renderRoomCard).join("")
      : `<div class="empty-list">${query ? "没有找到会话" : "还没有会话"}</div>`);
  } else {
    $("#demand-heading").textContent = "订单中心";
    $("#demand-subtitle").textContent = `${state.data.orders.length} 个平台内订单`;
    $("#lane-filter").classList.add("is-hidden");
    const status = { awaiting_deposit: "待托管", in_progress: "进行中", delivered: "待验收", completed: "已完成" };
    const result=selectOrderPage(state.data.orders,{status:state.orderStatus,role:state.orderRole,page:state.orderPage},user.id);
    state.orderPage=result.page;
    const controls=`<form id="order-filters" class="rd-order-filters"><label>订单状态<select name="status"><option value="all">全部状态</option>${Object.entries(status).map(([v,l])=>`<option value="${v}" ${state.orderStatus===v?'selected':''}>${l}</option>`).join('')}</select></label><label>我的身份<select name="role"><option value="all">全部身份</option><option value="buyer" ${state.orderRole==='buyer'?'selected':''}>我发布的</option><option value="seller" ${state.orderRole==='seller'?'selected':''}>我接单的</option></select></label><button type="submit" class="secondary-button">筛选</button></form>`;
    elements.demandList.innerHTML = controls+(result.items.length
      ? result.items.map((order) => {
          const room = state.data.rooms.find((item) => item.id === order.roomId);
          const demand = demandForRoom(room) || { id: order.id, lane: "expert", title: "平台订单", description: "", deadline: "", budget: order.amount };
          return renderDemandCard({ ...demand, id: order.id, budget: order.amount }, order.id === state.selectedOrderId, status[order.status], false).replace("data-demand-id", "data-order-id");
        }).join("")
      : '<div class="empty-list">当前条件下暂无订单</div>')+`<nav class="rd-pagination" aria-label="订单分页"><button type="button" data-action="order-page" data-page="${result.page-1}" ${result.page<=1?'disabled':''}>上一页</button><span>${result.page} / ${Math.ceil(result.total/12)||1} · ${result.total} 条</span><button type="button" data-action="order-page" data-page="${result.page+1}" ${result.page*12>=result.total?'disabled':''}>下一页</button></nav>`;
  }
}

function selectedDemandHtml(demand, showActions = true) {
  if (!demand) return '<div class="empty-list">暂时没有开放需求</div>';
  const own = demand.buyerId === currentUser().id;
  const source = demand.id === "demand-1" ? '<div class="source-thumb"><img src="./assets/task-example.png" alt="原始需求截图" width="730" height="375" loading="lazy" /><span>附件 · 原始需求截图已留档</span></div>' : "";
  const actions = !showActions ? "" : own
    ? '<div class="demand-actions"><button class="delete-demand-button" type="button" data-delete-demand>删除我的任务</button></div>'
    : '<div class="demand-actions"><button class="accept-demand-button" type="button" data-accept-demand>接单并联系发布者</button></div>';
  return `
    <div class="selected-demand-top"><div><p class="eyebrow">${demand.category === "qa" || demand.lane === "qa" ? "AI知识答疑" : demand.lane === "quick" ? "快修" : "大任务"}</p><h3>${escapeHtml(demand.title)}</h3></div><span class="demand-price">${money(demand.budget)}</span></div>
    <p>${escapeHtml(demand.description)}</p>
    <div class="tag-row">${(demand.tags || []).map((tag) => `<span class="tag">${escapeHtml(tag)}</span>`).join("")}</div>${source}${actions}`;
}

function sellerCardHtml(seller, demand, canInvite, topMatch = false) {
  const overlap = seller.skills.filter((skill) => (demand.tags || []).includes(skill));
  const registered = state.data.users.some((user) => user.id === seller.id);
  const action = canInvite && registered
    ? `<button class="invite-button" type="button" data-seller-id="${escapeHtml(seller.id)}">邀请私聊</button>`
    : seller.id === currentUser().id ? '<span class="status-label">我的能力档案</span>' : '<span class="status-label">匹配候选</span>';
  return `
    <article class="seller-card ${topMatch ? "is-top-match" : ""}">
      <div class="seller-head">
        ${avatarHtml(userById(seller.id) || seller, "seller-avatar")}
        <div><h3>${escapeHtml(seller.name)} ${seller.verified ? '<span class="verified" title="已认证"><span class="sr-only">已认证</span></span>' : ""}</h3><p>${escapeHtml(seller.title)}</p></div>
        <div class="match-score"><b>${seller.score}</b><span>匹配分</span></div>
      </div>
      <div class="seller-skills">${seller.skills.slice(0, 6).map((skill) => `<span class="skill ${overlap.includes(skill) ? "overlap" : ""}">${escapeHtml(skill)}</span>`).join("")}</div>
      <div class="seller-facts"><span><b>${seller.completed}</b>完成项目</span><span><b>${seller.responseHours}h</b>平均响应</span><span><b>${seller.rating}</b>客户评分</span></div>
      <div class="seller-bottom"><p><strong>${money(seller.basePrice)}</strong> 历史均价</p>${action}</div>
    </article>`;
}

function memberDirectoryHtml(query = "") {
  const peers = state.data.users.filter((user) => user.id !== currentUser().id && `${user.name} ${user.company || ""}`.toLowerCase().includes(query.trim().toLowerCase()));
  if (!peers.length) return `<div class="empty-list">${query ? "没有找到成员，换个姓名或团队试试" : "还没有其他已注册用户"}</div>`;
  return `<div class="member-directory">${peers.map((user) => `
    <article class="member-card">${avatarHtml(user, user.memberType === "provider" ? "seller-avatar" : "")}
      <div><b>${escapeHtml(user.name)}</b><small>${escapeHtml(user.company)} · 平台成员</small></div>
      <button type="button" data-peer-id="${escapeHtml(user.id)}">发起对话</button>
    </article>`).join("")}</div>`;
}

function renderCenter() {
  if (state.view === "market") {
    const demand = selectedDemand();
    $("#match-heading").textContent = "直达人才";
    $("#match-subtitle").textContent = "清北领衔的 985 学子，按匹配度推荐";
    elements.selectedDemand.innerHTML = selectedDemandHtml(demand);
    if (!demand) elements.sellerList.innerHTML = "";
    else elements.sellerList.innerHTML = state.matches.length
      ? state.matches.map((seller, index) => sellerCardHtml(seller, demand, demand.buyerId === currentUser().id, index === 0)).join("")
      : '<div class="empty-list">暂时没有合适的协作人才</div>';
  } else if (state.view === "rooms") {
    elements.selectedDemand.replaceChildren();
    elements.sellerList.replaceChildren();
  } else {
    const candidates=selectOrderPage(state.data.orders,{status:state.orderStatus,role:state.orderRole,page:state.orderPage},currentUser().id).items;
    const order = state.data.orders.find((item) => item.id === state.selectedOrderId) || candidates[0];
    if (order) state.selectedOrderId = order.id;
    const room = state.data.rooms.find((item) => item.id === order?.roomId);
    const demand = demandForRoom(room);
    $("#match-heading").textContent = "订单详情";
    $("#match-subtitle").textContent = order ? `订单号 ${order.id.slice(0, 8)}` : "暂无订单";
    elements.selectedDemand.innerHTML = demand ? selectedDemandHtml(demand, false) : '<div class="empty-list">暂无订单</div>';
    elements.sellerList.innerHTML = order ? orderDetailHtml(order) : '<div class="empty-list">确认报价后即可生成平台订单</div>';
  }
}

function orderDetailHtml(order) {
  const labels = { awaiting_deposit: "等待发布者托管", in_progress: "任务进行中", delivered: "已交付待验收", completed: "交易已完成" };
  return `<article class="seller-card"><div class="seller-head"><span class="avatar">单</span><div><h3>${labels[order.status]}</h3><p>创建于 ${dateLabel(order.createdAt)}</p></div><div class="match-score"><b>${money(order.amount)}</b><span>成交金额</span></div></div><div class="seller-facts"><span><b>${money(order.commission)}</b>演示服务费</span><span><b>站内</b>沟通留痕</span><span><b>双方</b>交付验收</span></div><p class="rd-note">订单托管和付款为演示流程。</p><div class="rd-action-row"><button type="button" class="secondary-button" data-action="order-conversation" data-room-id-link="${escapeHtml(order.roomId)}">去对应会话</button><button type="button" class="secondary-button" data-action="orders-return">返回订单列表</button></div></article>`;
}

function syncSendButton() {
  const pending = state.pendingText.get(state.composerKey)?.decoded.status === "pending";
  elements.sendMessage.disabled = pending || !elements.messageInput.value.trim();
  setButtonLabel(elements.sendMessage, pending ? "发送中…" : "发送");
}

function syncComposer(room) {
  const key = room ? currentUser().id + ":" + room.id : null;
  if (key !== state.composerKey) {
    if (state.composerKey) state.messageDrafts.set(state.composerKey, elements.messageInput.value);
    state.composerKey = key;
    elements.messageInput.value = key ? state.messageDrafts.get(key) || "" : "";
  }
  elements.messageInput.placeholder = state.view === "rooms" ? "发消息…" : "输入消息，Enter 发送，Shift+Enter 换行";
  syncSendButton();
}

function renderRoomHelpLink(room) {
  const help = state.roomHelps.get(room.id)?.[0];
  const link = $("#chat-help-link");
  link.hidden = !help || state.view !== "rooms";
  if (help) link.href = routeUrl({ view: "my-helps", box: help.box });
  else link.removeAttribute("href");
}

function renderRoomIdentity(room, peer) {
  const container = $("#chat-room-identity");
  const knownMember = Boolean(room.peer || userById(peer.id));
  const href = knownMember && !currentUser().isDemo ? routeUrl({ view: "creator", id: peer.id }) : "";
  const content = renderChatAvatar(peer) + '<h2 id="chat-room-name">' + h(peer.name) + '</h2>';
  container.replaceChildren(chatMarkup(href ? '<a data-route href="' + h(href) + '">' + content + '</a>' : '<div>' + content + '</div>'));
}

function resetRoomMessages(key) {
  const log = elements.chatLog;
  if (state.activeMessageKey === key) return;
  if (state.messageSnapshot?.key === state.activeMessageKey) {
    state.roomScroll.set(state.activeMessageKey, nearChatBottom(log) ? null : log.scrollTop);
  }
  clearImageUrls();
  state.fileMessages.clear();
  state.messageSnapshot = null;
  state.messageRows.clear();
  state.activeMessageKey = key;
  log.removeAttribute("data-room-id");
  const loading = document.createElement("div");
  loading.className = "empty-list";
  loading.textContent = "正在加载消息…";
  log.replaceChildren(loading);
  $("#chat-status").classList.add("is-hidden");
  elements.cryptoWait.classList.add("is-hidden");
  elements.messageForm.classList.add("is-hidden");
}

async function renderRoom() {
  clearInterval(state.messageTimer);
  state.messageTimer = null;
  const room = selectedRoom();
  const renderToken = ++state.roomRenderToken;
  const inRooms = state.view === "rooms";
  const detailsMount = inRooms ? $("#chat-details-mount") : $("#room-details-home");
  if (elements.roomDetails.parentElement !== detailsMount) detailsMount.append(elements.roomDetails);
  syncComposer(room);
  resetRoomMessages(state.composerKey || "");
  if (!room) {
    elements.dealRoom.classList.add("is-hidden");
    elements.emptyDeal.classList.remove("is-hidden");
    return;
  }

  const demand = demandForRoom(room);
  const peer = peerForRoom(room);
  const seller = sellerById(room.sellerId);
  elements.emptyDeal.classList.add("is-hidden");
  elements.dealRoom.classList.remove("is-hidden");
  if (inRooms) renderRoomIdentity(room, peer);
  else {
    setAvatarElement("#room-avatar", peer);
    $("#room-name").textContent = peer.name;
    $("#room-company").textContent = peer.company;
  }
  $("#room-demand-title").textContent = room.kind === "direct_dm" ? "私信" : demand?.title || "直接私聊";
  const modeChip = $("#room-mode-chip");
  const standard = room.chatMode === "standard";
  modeChip.textContent = standard ? "普通对话" : "端到端加密";
  modeChip.classList.toggle("is-standard", standard);
  renderRoomHelpLink(room);

  elements.quoteForm.classList.add("is-hidden");
  elements.quoteAmount.value = room.quotedAmount || seller?.basePrice || demand?.budget || 100;
  renderRoomOrderActions(room);
  await renderMessages();
  if (renderToken === state.roomRenderToken && selectedRoom()?.id === room.id) {
    state.messageTimer = setInterval(() => {
      if (!document.hidden) void renderMessages();
    }, 2500);
  }
}

function renderRoomOrderActions(room) {
  const inRooms = state.view === "rooms";
  const order = state.data.orders.find(item => item.roomId === room.id);
  const tradeId = inRooms ? state.roomTrades.get(room.id) : null;
  const orderId = tradeId || order?.id;
  const hasTask = room.kind !== "direct_dm" && room.type !== "direct";
  const detailsButton = $("#conversation-details-button");
  detailsButton.classList.toggle("is-hidden", inRooms && !hasTask && !orderId);
  detailsButton.textContent = inRooms ? (orderId ? "查看关联订单" : "查看关联任务") : "会话资料";
  const orderButton = $("#create-order-button");
  orderButton.classList.toggle("is-hidden", !hasTask || Boolean(orderId));
  orderButton.textContent = currentUser().id === room.sellerId ? "填写报价" : "拟定交易合同";
  renderOrderProgress(order);
  let tradeLink = $("#conversation-trade-link");
  if (!tradeLink) {
    tradeLink = document.createElement("a");
    tradeLink.id = "conversation-trade-link";
    tradeLink.className = "trade-conversation-link";
    orderButton.after(tradeLink);
  }
  tradeLink.href = orderId ? routeUrl({ view: "order", id: orderId }) : routeUrl({ view: "order", roomId: room.id });
  tradeLink.textContent = tradeId ? "查看交易合同" : order ? "查看历史订单" : "拟定／查看交易合同";
  tradeLink.hidden = !hasTask && !orderId;
}

function renderOrderProgress(order) {
  if(!order){elements.orderProgress.classList.add('is-hidden');return;}
  elements.orderProgress.classList.remove('is-hidden');
  $('#order-amount').textContent=money(order.amount);
  $('#order-commission').textContent='历史演示订单，仅供查看';
  $('#progress-track').style.setProperty('--progress','0%');
  const button=$('#advance-order-button');button.textContent='历史记录 ·';button.disabled=true;
}

function renderAccount() {
  const user = currentUser();
  setAvatarElement("#account-avatar", user);
  $("#account-name").textContent = user.name;
  $("#account-email").textContent = user.email;
  $("#account-company").textContent = user.company;
  $("#account-name-input").value = user.name;
  $("#account-company-input").value = user.company;
  $("#account-email-input").value = user.email;
}

function safeExternalUrl(value) {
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

function portfolioProjectMarkup(project) {
  const url = safeExternalUrl(project.url);
  return `<article class="portfolio-project">
    <div>
      <h3>${escapeHtml(project.title)}</h3>
      <p>${escapeHtml([project.role, project.period].filter(Boolean).join(" · ") || "项目经历")}</p>
    </div>
    ${url ? `<a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer" aria-label="打开${escapeHtml(project.title)}项目链接"><svg class="icon" aria-hidden="true"><use href="#icon-external"></use></svg></a>` : ""}
    ${project.description ? `<span>${escapeHtml(project.description)}</span>` : ""}
  </article>`;
}

function portfolioLinkMarkup(link) {
  const url = safeExternalUrl(link.url);
  if (!url) return "";
  let host = "";
  try {
    host = new URL(url).hostname.replace(/^www\./, "");
  } catch {
    host = "外部链接";
  }
  return `<a class="portfolio-link" href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">
    <span><svg class="icon" aria-hidden="true"><use href="#icon-link"></use></svg><b>${escapeHtml(link.label || host)}</b></span>
    <small>${escapeHtml(host)}</small>
    <svg class="icon" aria-hidden="true"><use href="#icon-external"></use></svg>
  </a>`;
}

function renderPortfolioCard() {
  const portfolio = state.portfolio || blankPortfolio();
  const user = currentUser();
  const hasContent = portfolioHasContent(portfolio);
  $("#portfolio-edit-button").querySelector("span").textContent = hasContent ? "编辑内容" : "创建卡片";

  if (!hasContent) {
    elements.portfolioCard.innerHTML = `<div class="portfolio-empty">
      <span class="portfolio-empty-icon"><svg class="icon" aria-hidden="true"><use href="#icon-upload"></use></svg></span>
      <div><h3>建立你的专业展示</h3><p>上传简历，补充项目经历和作品链接，系统会自动整理成一张清晰的展示卡片。</p></div>
      <button class="primary-button" type="button" data-open-portfolio>开始创建</button>
    </div>`;
    return;
  }

  const projects = (portfolio.projects || []).slice(0, 3);
  const links = (portfolio.links || []).slice(0, 4);
  const fallbackTitle = "平台成员";
  elements.portfolioCard.innerHTML = `<div class="portfolio-card">
    <div class="portfolio-card-intro">
      <div class="portfolio-card-identity">
        <span>${escapeHtml(initials(user.name))}</span>
        <div><h3>${escapeHtml(user.name)}</h3><p>${escapeHtml(portfolio.headline || fallbackTitle)}</p></div>
      </div>
      <p class="portfolio-summary">${escapeHtml(portfolio.summary || `${user.company} · 已建立专业资料`)}</p>
      ${portfolio.resume ? `<button class="resume-card-action" type="button" data-open-resume>
        <span><svg class="icon" aria-hidden="true"><use href="#icon-file"></use></svg></span>
        <div><b>${escapeHtml(portfolio.resume.name)}</b><small>${escapeHtml(formatFileSize(portfolio.resume.size))} · 查看简历</small></div>
        <svg class="icon" aria-hidden="true"><use href="#icon-chevron-right"></use></svg>
      </button>` : ""}
    </div>
    <div class="portfolio-card-detail">
      <section>
        <div class="portfolio-card-heading"><h3>项目经历</h3><span>${projects.length ? `${projects.length} 项` : "待补充"}</span></div>
        <div class="portfolio-projects">${projects.length ? projects.map(portfolioProjectMarkup).join("") : `<p class="portfolio-card-placeholder">添加代表项目，让需求方快速了解你的经验。</p>`}</div>
      </section>
      <section>
        <div class="portfolio-card-heading"><h3>作品与主页</h3><span>${links.length ? `${links.length} 个链接` : "待补充"}</span></div>
        <div class="portfolio-links">${links.length ? links.map(portfolioLinkMarkup).join("") : `<p class="portfolio-card-placeholder">可添加作品集、GitHub 或个人主页。</p>`}</div>
      </section>
    </div>
  </div>`;
}

function renumberPortfolioEditors() {
  elements.projectEditorList.querySelectorAll("[data-project-editor]").forEach((row, index) => {
    row.querySelector("legend").textContent = `项目 ${index + 1}`;
    row.querySelector("[data-remove-project]").setAttribute("aria-label", `移除项目 ${index + 1}`);
  });
  elements.linkEditorList.querySelectorAll("[data-link-editor]").forEach((row, index) => {
    row.querySelector("legend").textContent = `链接 ${index + 1}`;
    row.querySelector("[data-remove-link]").setAttribute("aria-label", `移除链接 ${index + 1}`);
  });
}

function appendProjectEditor(project = {}) {
  if (elements.projectEditorList.querySelectorAll("[data-project-editor]").length >= 6) {
    toast("最多添加 6 项项目经历", "error");
    return;
  }
  elements.projectEditorList.querySelector(".editor-list-empty")?.remove();
  const row = document.createElement("fieldset");
  row.className = "portfolio-editor-row project-editor-row";
  row.dataset.projectEditor = "";
  row.innerHTML = `<legend>项目</legend>
    <button class="editor-remove-button" type="button" data-remove-project><svg class="icon" aria-hidden="true"><use href="#icon-trash"></use></svg></button>
    <div class="form-grid">
      <label><span>项目名称</span><input data-project-title maxlength="70" autocomplete="off" placeholder="例如：企业知识库问答系统" /></label>
      <label><span>负责角色</span><input data-project-role maxlength="50" autocomplete="off" placeholder="例如：方案设计与交付" /></label>
    </div>
    <label><span>项目时间</span><input data-project-period maxlength="40" autocomplete="off" placeholder="例如：2026.03—2026.06" /></label>
    <label><span>项目说明</span><textarea data-project-description maxlength="240" rows="3" placeholder="说明问题、你的工作和最终结果…"></textarea></label>
    <label><span>项目链接（选填）</span><input data-project-url type="url" inputmode="url" autocomplete="url" placeholder="https://…" /></label>`;
  row.querySelector("[data-project-title]").value = project.title || "";
  row.querySelector("[data-project-role]").value = project.role || "";
  row.querySelector("[data-project-period]").value = project.period || "";
  row.querySelector("[data-project-description]").value = project.description || "";
  row.querySelector("[data-project-url]").value = project.url || "";
  elements.projectEditorList.appendChild(row);
  renumberPortfolioEditors();
}

function appendLinkEditor(link = {}) {
  if (elements.linkEditorList.querySelectorAll("[data-link-editor]").length >= 6) {
    toast("最多添加 6 个链接", "error");
    return;
  }
  elements.linkEditorList.querySelector(".editor-list-empty")?.remove();
  const row = document.createElement("fieldset");
  row.className = "portfolio-editor-row link-editor-row";
  row.dataset.linkEditor = "";
  row.innerHTML = `<legend>链接</legend>
    <button class="editor-remove-button" type="button" data-remove-link><svg class="icon" aria-hidden="true"><use href="#icon-trash"></use></svg></button>
    <div class="form-grid">
      <label><span>链接名称</span><input data-link-label maxlength="40" autocomplete="off" placeholder="例如：GitHub" /></label>
      <label><span>网址</span><input data-link-url type="url" inputmode="url" autocomplete="url" placeholder="https://…" /></label>
    </div>`;
  row.querySelector("[data-link-label]").value = link.label || "";
  row.querySelector("[data-link-url]").value = link.url || "";
  elements.linkEditorList.appendChild(row);
  renumberPortfolioEditors();
}

function renderSelectedResume() {
  const resume = state.removeResumeRequested ? null : (
    state.pendingResumeFile
      ? {
        name: state.pendingResumeFile.name,
        size: state.pendingResumeFile.size,
        contentType: state.pendingResumeFile.type
      }
      : state.portfolio?.resume
  );
  $("#selected-resume").classList.toggle("is-hidden", !resume);
  $(".resume-dropzone").classList.toggle("is-hidden", Boolean(resume));
  if (!resume) return;
  $("#selected-resume-name").textContent = resume.name;
  const extension = resume.name.split(".").pop()?.toUpperCase() || "文件";
  $("#selected-resume-meta").textContent = `${extension} · ${formatFileSize(resume.size)}`;
}

function openPortfolioModal() {
  const portfolio = state.portfolio || blankPortfolio();
  state.pendingResumeFile = null;
  state.removeResumeRequested = false;
  $("#portfolio-headline-input").value = portfolio.headline || "";
  $("#portfolio-summary-input").value = portfolio.summary || "";
  elements.projectEditorList.innerHTML = "";
  elements.linkEditorList.innerHTML = "";
  if (portfolio.projects?.length) portfolio.projects.forEach(appendProjectEditor);
  else elements.projectEditorList.innerHTML = `<p class="editor-list-empty">还没有项目经历，点击“添加项目”开始填写。</p>`;
  if (portfolio.links?.length) portfolio.links.forEach(appendLinkEditor);
  else elements.linkEditorList.innerHTML = `<p class="editor-list-empty">还没有外部链接，点击“添加链接”开始填写。</p>`;
  renderSelectedResume();
  elements.portfolioModal.showModal();
}

function collectPortfolioForm() {
  const projects = [...elements.projectEditorList.querySelectorAll("[data-project-editor]")].map((row) => {
    const project = {
      title: row.querySelector("[data-project-title]").value.trim(),
      role: row.querySelector("[data-project-role]").value.trim(),
      period: row.querySelector("[data-project-period]").value.trim(),
      description: row.querySelector("[data-project-description]").value.trim(),
      url: safeExternalUrl(row.querySelector("[data-project-url]").value)
    };
    if (!project.title && (project.role || project.period || project.description || project.url)) {
      throw new Error("请为已填写的项目补充项目名称");
    }
    return project;
  }).filter((project) => project.title);

  const links = [...elements.linkEditorList.querySelectorAll("[data-link-editor]")].map((row) => {
    const rawUrl = row.querySelector("[data-link-url]").value.trim();
    const url = safeExternalUrl(rawUrl);
    if (rawUrl && !url) throw new Error("请检查作品或主页链接格式");
    let label = row.querySelector("[data-link-label]").value.trim();
    if (url && !label) label = new URL(url).hostname.replace(/^www\./, "");
    return { label, url };
  }).filter((link) => link.url);

  return {
    headline: $("#portfolio-headline-input").value.trim(),
    summary: $("#portfolio-summary-input").value.trim(),
    projects,
    links
  };
}

async function persistPortfolio(formValue) {
  let serverAvailable = true;
  let resume = state.removeResumeRequested ? null : state.portfolio?.resume || null;
  let fileToUpload = state.pendingResumeFile;

  if (!fileToUpload && resume?.local) {
    fileToUpload = await readLocalResume().catch(() => null);
  }

  if (state.removeResumeRequested) {
    try {
      await api("/api/profile/resume", { method: "DELETE" });
    } catch (error) {
      if (error.status === 404) serverAvailable = false;
      else throw error;
    }
    await deleteLocalResume().catch(() => {});
  } else if (fileToUpload) {
    try {
      resume = await uploadResumeToServer(fileToUpload);
    } catch (error) {
      if (error.status !== 404) throw error;
      serverAvailable = false;
      await writeLocalResume(fileToUpload);
      resume = {
        name: fileToUpload.name,
        contentType: fileToUpload.type || "application/octet-stream",
        size: fileToUpload.size,
        updatedAt: new Date().toISOString(),
        available: true,
        local: true
      };
    }
  }

  const nextPortfolio = {
    ...formValue,
    resume,
    updatedAt: new Date().toISOString()
  };

  if (serverAvailable) {
    try {
      const payload = await api("/api/profile/portfolio", {
        method: "PUT",
        body: JSON.stringify(formValue)
      });
      state.portfolio = payload.portfolio || nextPortfolio;
      localStorage.removeItem(localStateKey("portfolio"));
      if (fileToUpload && !state.portfolio.resume?.local) await deleteLocalResume().catch(() => {});
      return "server";
    } catch (error) {
      if (error.status !== 404) throw error;
      serverAvailable = false;
    }
  }

  state.portfolio = nextPortfolio;
  saveLocalPortfolio();
  return "local";
}

async function openResume() {
  const resume = state.portfolio?.resume;
  if (!resume) return;
  if (!resume.local) {
    window.location.assign("/api/profile/resume");
    return;
  }
  const file = await readLocalResume();
  if (!file) throw new Error("当前设备未找到这份简历，请重新上传");
  const url = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.href = url;
  link.download = resume.name || file.name || "个人简历";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1_000);
}

function acceptedDemands() {
  const demandIds = new Set(state.data.rooms
    .filter((room) => room.sellerId === currentUser().id && room.demandId)
    .map((room) => room.demandId));
  return state.data.demands.filter((demand) => demandIds.has(demand.id));
}

function profileDemandRow(demand, meta) {
  return `<button class="profile-list-row" type="button" data-profile-demand-id="${escapeHtml(demand.id)}">
    <span class="profile-row-icon"><svg class="icon" aria-hidden="true"><use href="#icon-${meta.icon}"></use></svg></span>
    <span class="profile-row-copy"><b>${escapeHtml(demand.title)}</b><small>${escapeHtml(meta.description)}</small></span>
    <span class="profile-row-value"><b>${money(demand.budget)}</b><small>${escapeHtml(meta.status)}</small></span>
    <svg class="icon profile-row-chevron" aria-hidden="true"><use href="#icon-chevron-right"></use></svg>
  </button>`;
}

function profileTransactionRow(order) {
  const room = state.data.rooms.find((item) => item.id === order.roomId);
  const demand = demandForRoom(room);
  const role = order.buyerId === currentUser().id ? "我发布" : "我接单";
  const status = {
    awaiting_deposit: "待托管",
    in_progress: "进行中",
    delivered: "待验收",
    completed: "已完成"
  }[order.status] || "处理中";
  return `<button class="profile-list-row transaction-row" type="button" data-profile-order-id="${escapeHtml(order.id)}">
    <span class="profile-row-icon"><svg class="icon" aria-hidden="true"><use href="#icon-order"></use></svg></span>
    <span class="profile-row-copy"><b>${escapeHtml(demand?.title || "平台交易")}</b><small>${role} · ${dateLabel(order.createdAt)}</small></span>
    <span class="profile-row-value"><b>${money(order.amount)}</b><small class="status-${escapeHtml(order.status)}">${status}</small></span>
    <svg class="icon profile-row-chevron" aria-hidden="true"><use href="#icon-chevron-right"></use></svg>
  </button>`;
}

function renderProfile() {
  const user = currentUser();
  const published = state.data.demands.filter((demand) => demand.buyerId === user.id);
  const accepted = acceptedDemands();
  const favorites = state.data.demands.filter((demand) => state.favorites.has(demand.id));
  const transactions = state.data.orders;
  setAvatarElement("#profile-avatar", user);
  $("#profile-heading").textContent = user.name;
  $("#profile-company").textContent = user.company;
  $("#profile-role").textContent = user.isDemo ? "体验账号" : user.emailVerified ? "电子邮箱已验证" : "电子邮箱待验证";
  $("#profile-published-count").textContent = published.length;
  $("#profile-favorites-count").textContent = state.favorites.size;
  $("#notification-setting-value").textContent = state.notificationsEnabled ? "已开启" : "已关闭";
  renderPortfolioCard();

  const configs = {
    published: {
      title: "已发布任务",
      subtitle: "管理自己发布的需求",
      rows: published.map((demand) => profileDemandRow(demand, {
        icon: "plus",
        description: `${demand.category === "qa" || demand.lane === "qa" ? "AI知识答疑" : demand.lane === "quick" ? "快修" : "大任务"} · ${demand.deadline}`,
        status: demand.status === "matching" ? "匹配中" : "已关闭"
      })),
      empty: "还没有发布需求"
    },
    accepted: {
      title: "我沟通的任务",
      subtitle: "查看已建立沟通的任务；建立沟通",
      rows: accepted.map((demand) => profileDemandRow(demand, {
        icon: "briefcase",
        description: `${demand.category === "qa" || demand.lane === "qa" ? "AI知识答疑" : demand.lane === "quick" ? "快修" : "大任务"} · ${demand.deadline}`,
        status: "已建立沟通"
      })),
      empty: "还没有参与沟通的任务"
    },
    favorites: {
      title: "我的收藏",
      subtitle: "保存感兴趣的需求，稍后继续查看",
      rows: [...state.favorites].map((id) => {
        const demand = favorites.find((item) => item.id === id);
        const body = demand ? profileDemandRow(demand, {
          icon: "heart",
          description: demand.deadline,
          status: "已收藏"
        }) : '<span class="profile-hub-unavailable">任务暂时不可用</span>';
        return `<div class="profile-hub-favorite">${body}<button type="button" class="profile-hub-pill" data-action="favorite" data-kind="task" data-id="${escapeHtml(id)}">移除收藏</button></div>`;
      }),
      empty: "在发现页点击心形图标即可收藏需求"
    },
    transactions: {
      title: "交易记录",
      subtitle: "查看报价、托管、交付和验收状态",
      rows: transactions.map(profileTransactionRow),
      empty: "还没有交易记录"
    }
  };
  const config = configs[state.profileSection] || configs.published;
  $("#profile-section-title").textContent = config.title;
  $("#profile-section-subtitle").textContent = config.subtitle;
  elements.profileContentList.innerHTML = config.rows.length
    ? (state.profileExpanded ? config.rows : config.rows.slice(0, 6)).join("")
    : `<div class="profile-empty"><span class="profile-row-icon"><svg class="icon" aria-hidden="true"><use href="#icon-${state.profileSection === "favorites" ? "heart" : state.profileSection === "transactions" ? "order" : "briefcase"}"></use></svg></span><b>${escapeHtml(config.empty)}</b></div>`;
  const viewAllButton = $("#profile-view-all");
  const transactionsSection = state.profileSection === "transactions";
  viewAllButton.classList.toggle("is-hidden", !config.rows.length || (!transactionsSection && config.rows.length <= 6));
  viewAllButton.firstChild.textContent = !transactionsSection && state.profileExpanded ? "收起列表" : "查看全部";
  if (transactionsSection) viewAllButton.removeAttribute("aria-expanded");
  else viewAllButton.setAttribute("aria-expanded", String(state.profileExpanded));
  document.querySelectorAll("[data-profile-section]").forEach((button) => {
    const active = button.dataset.profileSection === state.profileSection;
    button.classList.toggle("is-active", active);
    button.setAttribute("aria-pressed", String(active));
  });
  redesign?.enhanceProfile();
}

function render() {
  renderHeader();
  renderDemandList();
  renderCenter();
  renderAccount();
  renderProfile();
  renderMobilePipeline();
  if (state.view === "profile") {
    clearInterval(state.messageTimer);
    state.messageTimer = null;
  } else {
    renderRoom();
  }
  redesign?.afterLegacyRender();
}

function renderMobilePipeline() {
  elements.workspace.dataset.mobileStage = state.mobileStage;
  if (state.view === "rooms" && state.mobileStage === "demand") elements.demandList.scrollTop = state.roomListScroll;
  const inMarket = state.view === "market";
  elements.mobilePipeline.classList.toggle("is-hidden", !inMarket);
  elements.mobileMatchCta.classList.toggle("is-hidden", !inMarket);
  elements.demandToolbar.classList.toggle("is-hidden", !inMarket && state.view !== "rooms");
  $("#mobile-match-count").textContent = state.matches.length;
  document.querySelectorAll("[data-mobile-stage]").forEach((button) => {
    button.classList.toggle("is-active", button.dataset.mobileStage === state.mobileStage);
  });
  // 返回按钮：发现页分层浏览、或任何视图的小屏分层时需要
  const layered = inMarket || window.matchMedia("(max-width: 980px)").matches;
  elements.matchBackButton.classList.toggle("is-hidden", !layered);
  elements.closeDealButton.classList.toggle("is-hidden", !layered || state.view === "rooms");
}

function base64(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function fromBase64(value) {
  return Uint8Array.from(atob(value), (character) => character.charCodeAt(0));
}

function clearImageUrls() {
  for (const url of state.imageUrls.values()) URL.revokeObjectURL(url);
  state.imageUrls.clear();
}

function loadImageElement(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      URL.revokeObjectURL(url);
      resolve(image);
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("无法读取该图片"));
    };
    image.src = url;
  });
}

function canvasJpeg(canvas, quality) {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error("图片压缩失败")), "image/jpeg", quality);
  });
}

async function compressImage(file, maxDimension, initialQuality, maxBytes) {
  if (!file.type.startsWith("image/")) throw new Error("请选择图片文件");
  if (file.size > 15 * 1024 * 1024) throw new Error("原始图片不能超过 15 MB");
  const source = await loadImageElement(file);
  let scale = Math.min(1, maxDimension / Math.max(source.naturalWidth, source.naturalHeight));
  let quality = initialQuality;
  let result;
  let width;
  let height;

  for (let attempt = 0; attempt < 7; attempt += 1) {
    width = Math.max(1, Math.round(source.naturalWidth * scale));
    height = Math.max(1, Math.round(source.naturalHeight * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d", { alpha: false });
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, width, height);
    context.drawImage(source, 0, 0, width, height);
    result = await canvasJpeg(canvas, quality);
    if (result.size <= maxBytes) break;
    scale *= 0.82;
    quality = Math.max(0.5, quality - 0.08);
  }

  if (!result || result.size > maxBytes) throw new Error("图片压缩后仍然过大，请选择尺寸更小的图片");
  return { blob: result, width, height };
}

async function blobBase64(blob) {
  return base64(new Uint8Array(await blob.arrayBuffer()));
}

function uploadBinaryFile(roomId, body, metadata, onProgress) {
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open("POST", `/api/rooms/${roomId}/files`);
    request.setRequestHeader(
      "x-mijie-file-metadata",
      base64(new TextEncoder().encode(JSON.stringify(metadata)))
    );
    request.upload.addEventListener("progress", (event) => {
      if (event.lengthComputable) onProgress?.(Math.round((event.loaded / event.total) * 100));
    });
    request.addEventListener("load", () => {
      let payload = {};
      try {
        payload = JSON.parse(request.responseText || "{}");
      } catch {}
      if (request.status >= 200 && request.status < 300) resolve(payload);
      else {
        const error = new Error(payload.error || `文件上传失败 (${request.status})`);
        error.status = request.status;
        reject(error);
      }
    });
    request.addEventListener("error", () => reject(new Error("文件上传连接中断")));
    request.addEventListener("abort", () => reject(new Error("文件上传已取消")));
    request.send(body);
  });
}

async function encryptImageBlob(blob, key) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encrypted = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, await blob.arrayBuffer());
  return { base64: base64(new Uint8Array(encrypted)), iv: base64(iv) };
}

async function getIdentityKeys(userId) {
  const storageKey = `mijie-e2ee-${userId}`;
  let saved = JSON.parse(localStorage.getItem(storageKey) || "null");
  if (!saved) {
    const pair = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveKey"]);
    saved = { publicKey: await crypto.subtle.exportKey("jwk", pair.publicKey), privateKey: await crypto.subtle.exportKey("jwk", pair.privateKey) };
    localStorage.setItem(storageKey, JSON.stringify(saved));
  }
  const privateKey = await crypto.subtle.importKey("jwk", saved.privateKey, { name: "ECDH", namedCurve: "P-256" }, false, ["deriveKey"]);
  return { ...saved, privateKey };
}

async function ensureIdentityKey() {
  if (!e2eeAvailable()) return false;
  const user = currentUser();
  const keys = await getIdentityKeys(user.id);
  await api(`/api/users/${user.id}/public-key`, { method: "PUT", body: JSON.stringify({ publicKey: keys.publicKey }) });
  return true;
}

async function prepareChatIdentity() {
  state.identitySetupFailed=false;
  if(!e2eeAvailable())return;
  try { await ensureIdentityKey(); }
  catch(error) {
    if(error.status===401||error.status===403)throw error;
    state.identitySetupFailed=true;
    toast('加密身份暂未准备完成，本页加密会话已停用；可选择普通会话继续沟通。','error');
  }
}

async function sharedRoomMaterial(roomId) {
  const peer = await api(`/api/rooms/${roomId}/peer-key`);
  if (!peer.publicKey) return null;
  const own = await getIdentityKeys(currentUser().id);
  const publicKey = await crypto.subtle.importKey("jwk", peer.publicKey, { name: "ECDH", namedCurve: "P-256" }, false, []);
  const key = await crypto.subtle.deriveKey({ name: "ECDH", public: publicKey }, own.privateKey, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
  return { key, own, peerPublicKey: peer.publicKey };
}

async function encryptMessage(roomId, text) {
  const material = await sharedRoomMaterial(roomId);
  if (!material) throw new Error("等待对方登录并建立加密身份");
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encrypted = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, material.key, new TextEncoder().encode(text));
  return {
    iv: base64(iv),
    ciphertext: base64(new Uint8Array(encrypted)),
    senderPublicKey: material.own.publicKey,
    recipientPublicKey: material.peerPublicKey
  };
}

async function deriveMessageKey(message) {
  const own = await getIdentityKeys(currentUser().id);
  const peerKeyData = message.senderId === currentUser().id ? message.recipientPublicKey : message.senderPublicKey;
  const peerKey = await crypto.subtle.importKey("jwk", peerKeyData, { name: "ECDH", namedCurve: "P-256" }, false, []);
  return crypto.subtle.deriveKey({ name: "ECDH", public: peerKey }, own.privateKey, { name: "AES-GCM", length: 256 }, false, ["decrypt"]);
}

async function decryptMessage(message, fallbackKey) {
  try {
    const versioned = message.keyVersion === 1 && message.senderPublicKey && message.recipientPublicKey;
    const key = versioned ? await deriveMessageKey(message) : fallbackKey;
    if (!key) throw new Error("missing key");
    const decrypted = await crypto.subtle.decrypt({ name: "AES-GCM", iv: fromBase64(message.iv) }, key, fromBase64(message.ciphertext));
    return { text: new TextDecoder().decode(decrypted), status: "ok" };
  } catch {
    const legacy = !message.keyVersion || !message.senderPublicKey || !message.recipientPublicKey;
    return {
      text: legacy ? "旧版消息的密钥信息不完整，原文无法恢复" : "该消息由另一台设备加密，当前设备没有对应私钥",
      status: legacy ? "legacy" : "other-device"
    };
  }
}

async function imageUrlForMessage(message, isCurrent) {
  const expectedVariant = message.image.originalAvailable ? "original" : "archive";
  const expectedKey = `${message.id}:${expectedVariant}`;
  if (state.imageUrls.has(expectedKey)) return state.imageUrls.get(expectedKey);

  const response = await fetch(`/api/rooms/${message.roomId}/images/${message.id}`, {
    credentials: "same-origin",
    cache: "no-store"
  });
  if (!response.ok) {
    const payload = await response.json().catch(() => ({}));
    const error = new Error(payload.error || `图片读取失败 (${response.status})`);
    error.status = response.status;
    throw error;
  }

  const variant = response.headers.get("x-mijie-image-variant") || expectedVariant;
  let blob;
  if (message.mode === "standard") {
    blob = await response.blob();
  } else {
    const key = await deriveMessageKey(message);
    const iv = variant === "original" ? message.image.originalIv : message.image.archiveIv;
    if (!iv) throw new Error("图片密钥信息不完整");
    const decrypted = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: fromBase64(iv) },
      key,
      await response.arrayBuffer()
    );
    blob = new Blob([decrypted], { type: message.image.contentType || "image/jpeg" });
  }

  if (!isCurrent()) return null;
  for (const [cacheKey, url] of state.imageUrls.entries()) {
    if (cacheKey.startsWith(`${message.id}:`)) {
      URL.revokeObjectURL(url);
      state.imageUrls.delete(cacheKey);
    }
  }
  const url = URL.createObjectURL(blob);
  state.imageUrls.set(`${message.id}:${variant}`, url);
  return url;
}

async function decodeStoredMessage(message, standard, fallbackKey, isCurrent) {
  if (message.kind === "file") {
    return { status: message.file?.available ? "ok" : "expired" };
  }
  if (message.kind === "image") {
    try {
      return { imageUrl: await imageUrlForMessage(message, isCurrent), status: "ok" };
    } catch {
      return {
        text: message.mode === "e2ee"
          ? "当前设备没有对应私钥，无法读取这张私密图片"
          : "图片暂时无法读取",
        status: "unreadable"
      };
    }
  }
  return standard || message.mode === "standard"
    ? { text: message.text || "", status: "ok" }
    : decryptMessage(message, fallbackKey);
}

function nearChatBottom(log) {
  return log.scrollHeight - log.scrollTop - log.clientHeight < 64;
}

function paintMessages(room, { follow = false } = {}) {
  const log = elements.chatLog;
  const user = currentUser();
  const key = user.id + ":" + room.id;
  if (state.activeMessageKey !== key) return;
  const pending = state.pendingText.get(key);
  const snapshot = state.messageSnapshot?.key === key ? state.messageSnapshot : null;
  if (!snapshot && !pending) return;
  const messages = [...(snapshot?.messages || [])];
  if (pending && !messages.some(item => item.id === pending.id
      || pending.clientRequestId && item.clientRequestId === pending.clientRequestId)) messages.push(pending);
  const options = { user, peer: peerForRoom(room), origin: location.origin, helps: state.roomHelps.get(room.id), formatFileSize };
  const rows = messages.length ? renderChatTimeline(messages, options)
    : [["empty", '<div class="empty-list chat-empty-history">还没有消息</div>']];

  const first = log.dataset.roomId !== room.id;
  const pinned = follow || nearChatBottom(log);
  const previousTop = log.scrollTop;
  const previous = state.messageRows;
  const next = new Map();
  let changed = first;
  let anchor;
  if (!first && !pinned) {
    const top = log.getBoundingClientRect().top;
    for (const [id, { node }] of previous) {
      const bounds = node.getBoundingClientRect();
      if (bounds.bottom > top) {
        anchor = { id, offset: bounds.top - top };
        break;
      }
    }
  }
  if (first) log.replaceChildren();
  let cursor = log.firstChild;
  for (const [id, markup] of rows) {
    const old = previous.get(id);
    const node = old?.markup === markup ? old.node : chatMarkup(markup).firstElementChild;
    if (node !== cursor) {
      log.insertBefore(node, cursor);
      changed = true;
    }
    cursor = node.nextSibling;
    next.set(id, { node, markup });
  }
  for (const [id, { node }] of previous) {
    if (next.get(id)?.node !== node) {
      node.remove();
      changed = true;
    }
  }
  state.messageRows = next;
  log.dataset.roomId = room.id;
  if (!changed) return;
  if (first) {
    log.scrollTop = state.roomScroll.get(key) ?? log.scrollHeight;
  } else if (pinned) {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    log.scrollTo({ top: log.scrollHeight, behavior: reduced ? "instant" : "smooth" });
  } else {
    const node = anchor && next.get(anchor.id)?.node;
    log.scrollTop = node ? log.scrollTop + node.getBoundingClientRect().top - log.getBoundingClientRect().top - anchor.offset : previousTop;
  }
}

function renderMessages({ force = false } = {}) {
  const room = selectedRoom();
  const userId = currentUser()?.id;
  if (!room || !userId) return Promise.resolve();
  const key = userId + ":" + room.id;
  if (!force && state.messageRefresh?.key === key) return state.messageRefresh.promise;
  const requestToken = ++state.messageRequestToken;
  const isCurrent = () => selectedRoom()?.id === room.id && currentUser()?.id === userId && requestToken === state.messageRequestToken;
  const promise = refreshMessages(room, key, isCurrent);
  state.messageRefresh = { key, promise };
  void promise.finally(() => {
    if (state.messageRefresh?.promise === promise) state.messageRefresh = null;
  });
  return promise;
}

async function refreshMessages(room, key, isCurrent) {
  try {
    const standard = room.chatMode === "standard";
    const cryptoSupported = e2eeAvailable();
    const material = !standard && cryptoSupported ? await sharedRoomMaterial(room.id) : null;
    if (!isCurrent()) return;
    const waitingForCrypto = !standard && !material;
    elements.cryptoWait.classList.toggle("is-hidden", !waitingForCrypto);
    elements.messageForm.classList.toggle("is-hidden", waitingForCrypto);
    syncSendButton();

    if (waitingForCrypto) {
      elements.cryptoWait.querySelector("b").textContent = cryptoSupported ? "等待对方建立加密身份" : state.identitySetupFailed ? "本页加密身份暂不可用" : "当前连接不能启用端到端加密";
      elements.cryptoWait.querySelector("small").textContent = cryptoSupported
        ? "对方登录支持安全加密的浏览器后即可发送"
        : state.identitySetupFailed ? "请检查浏览器存储或连接后重新登录，原会话保持加密模式。" : "请通过 localhost 或配置 HTTPS 后打开此会话";
    }

    $("#cipher-status").textContent = standard ? "云端保存 · 跨设备同步" : material ? "发送前本地加密" : "等待密钥交换";
    const messages = await api(`/api/rooms/${encodeURIComponent(room.id)}/messages`);
    if (!isCurrent()) return;
    const decoded = await Promise.all(messages.map(async (message) => ({
      ...message,
      decoded: await decodeStoredMessage(message, standard, material?.key, isCurrent)
    })));
    if (!isCurrent()) return;
    state.messageSnapshot = { key, messages: decoded };
    state.fileMessages = new Map(messages.filter((message) => message.kind === "file").map((message) => [message.id, message]));
    $("#chat-status").classList.add("is-hidden");
    const activeRoom = selectedRoom();
    paintMessages(activeRoom);
    const latest = messages.at(-1);
    if (latest && !document.hidden) {
      if (new Date(latest.createdAt) >= new Date(activeRoom.latestMessageAt || 0)) {
        activeRoom.latestMessageAt = latest.createdAt;
        activeRoom.latestMessageSenderId = latest.senderId;
        activeRoom.latestMessagePreview = storedMessagePreview(latest);
        state.data.rooms.sort((a, b) => new Date(b.latestMessageAt || b.createdAt || 0) - new Date(a.latestMessageAt || a.createdAt || 0));
      }
      markRoomRead(activeRoom, latest.createdAt);
      if (state.view === "rooms") renderDemandList();
    }
  } catch (error) {
    if (!isCurrent()) return;
    if (error.status === 401) showAuth();
    else {
      $("#chat-status").textContent = "消息暂时无法同步，正在自动重试。你输入的内容仍然保留。";
      $("#chat-status").classList.remove("is-hidden");
    }
  }
}

async function selectDemand(id) {
  state.selectedDemandId = id;
  await loadMatches();
  renderDemandList();
  renderCenter();
  // 选中需求后自动跳到"挑人才"步骤
  if (state.mobileStage === "demand") {
    state.mobileStage = "match";
    renderMobilePipeline();
  }
}

function openRoom(roomId) {
  if (state.selectedRoomId === roomId || !state.data.rooms.some(room => room.id === roomId)) return;
  const fromList = !state.selectedRoomId && state.view === "rooms";
  state.selectedRoomId = roomId;
  state.mobileStage = "deal";
  renderDemandList();
  renderCenter();
  renderMobilePipeline();
  syncUrlState("pushState");
  history.replaceState({ ...history.state, chatListEntry: fromList }, "", location.href);
  void renderRoom();
  if (window.matchMedia("(width < 900px)").matches) elements.chatLog.focus({ preventScroll: true });
}

function stopChatPolling() {
  clearInterval(state.messageTimer);
  clearInterval(state.notificationTimer);
  state.roomRenderToken++;
  state.messageRequestToken++;
  state.activityRequestToken++;
  state.activityRefreshing = false;
  state.roomHelpRequestToken++;
  state.messageRefresh = null;
  for (const dialog of ["#chat-details-dialog", "#chat-image-preview"]) {
    if ($(dialog).open) $(dialog).close();
  }
}

let authRequest;
async function showAuth(tab = "login") {
  authRequest?.abort();
  const request = authRequest = new AbortController();
  window.addEventListener("keydown", event => {
    if (event.key === "Escape") {
      request.abort();
      void redesign?.closeAuth();
    }
  }, {signal: request.signal});
  await ensureAuthStyles();
  if (request.signal.aborted) return;
  request.abort();
  stopChatPolling();
  document.body.classList.add("auth-pending");
  setAuthTab(tab);
  const savedEmail = localStorage.getItem(SAVED_EMAIL_KEY);
  if (savedEmail) $("#login-form input[name=email]").value = savedEmail;
  if (!elements.authModal.open) elements.authModal.showModal();
}

elements.authModal.addEventListener("cancel", (event) => { event.preventDefault(); redesign?.closeAuth(); });

function setAuthTab(tab) {
  document.querySelectorAll("[data-auth-tab]").forEach((button) => button.classList.toggle("is-active", button.dataset.authTab === tab));
  $("#login-form").classList.toggle("is-hidden", tab !== "login");
  $("#register-form").classList.toggle("is-hidden", tab !== "register");
  if (tab === "register") resetRegisterVerification();
}

function invalidateMessageSends() {
  state.messageSendGeneration++;
  state.messageIntents.clear();
  state.pendingText.clear();
  state.sendingImage = false;
  state.sendingFile = false;
  elements.imageInput.value = '';
  elements.fileInput.value = '';
  syncSendButton();
  for (const [button,label] of [[elements.imageButton,'图片'],[elements.fileButton,'文件']]) {
    button.disabled = false;
    button.removeAttribute("aria-busy");
    setButtonLabel(button,label);
  }
}

async function completeAuth() {
  invalidateMessageSends();
  await loadData();
  await prepareChatIdentity();
  await loadData();
  elements.authModal.close();
  document.body.classList.remove("auth-pending");
  if (redesign) await redesign.authenticated();
  else { render(); startNotificationPolling(); }
}

function setConversationMode(mode) {
  state.newChatMode = mode;
  document.querySelectorAll("[data-chat-mode]").forEach((button) => button.classList.toggle("is-active", button.dataset.chatMode === mode));
  $("#mode-notice").textContent = mode === "standard"
    ? "平台能够读取普通对话内容，用于跨设备同步和纠纷处理。"
    : "平台只保存密文；更换设备后，没有原设备私钥将无法读取历史消息。";
}

function openConversationChoice(pending) {
  state.pendingConversation = pending;
  const peer = userById(pending.peerId) || sellerById(pending.peerId) || { name: "对方用户", company: "平台成员" };
  setAvatarElement("#conversation-peer-avatar", peer);
  $("#conversation-peer-name").textContent = peer.name;
  $("#conversation-peer-context").textContent = pending.demandId
    ? `${selectedDemand()?.title || "任务沟通"} · ${peer.company || "平台成员"}`
    : `${peer.company || "平台成员"} · 一对一沟通`;

  const privateButton = $('[data-chat-mode="e2ee"]');
  privateButton.disabled = !e2eeAvailable();
  privateButton.title = e2eeAvailable() ? "" : state.identitySetupFailed ? "加密身份暂不可用，请检查浏览器存储或连接后重新登录" : "端到端加密需要 localhost 或 HTTPS";
  setConversationMode("standard");
  elements.conversationModal.showModal();
}

async function createPendingConversation() {
  const pending = state.pendingConversation;
  if (!pending) return;
  if (state.newChatMode === "e2ee" && !await ensureIdentityKey()) {
    throw new Error("端到端加密需要通过 localhost 或 HTTPS 访问");
  }

  let room;
  if (pending.kind === "direct") {
    room = await api("/api/direct-rooms", {
      method: "POST",
      body: JSON.stringify({ peerId: pending.peerId, chatMode: state.newChatMode })
    });
  } else if (pending.kind === "invite") {
    room = await api("/api/rooms", {
      method: "POST",
      body: JSON.stringify({ demandId: pending.demandId, sellerId: pending.peerId, chatMode: state.newChatMode })
    });
  } else {
    room = await api(`/api/demands/${pending.demandId}/accept`, {
      method: "POST",
      body: JSON.stringify({ chatMode: state.newChatMode })
    });
  }

  state.pendingConversation = null;
  elements.conversationModal.close();
  if (redesign) {
    const fromList = redesign.route.view === "rooms" && !redesign.route.room;
    await redesign.navigate({ view: "rooms", room: room.id });
    if (selectedRoom()?.id === room.id) history.replaceState({ ...history.state, chatListEntry: fromList }, "", location.href);
  } else {
    state.selectedRoomId = room.id;
    state.view = "rooms";
    state.mobileStage = "deal";
    await loadData();
    syncUrlState("pushState");
    render();
  }
  toast(`${state.newChatMode === "standard" ? "普通对话" : "端到端私密对话"}已开启`);
}

document.addEventListener("click", async (event) => {
  if (event.target.closest("[data-open-portfolio]")) {
    openPortfolioModal();
    return;
  }

  if (event.target.closest("[data-open-resume]")) {
    try {
      await openResume();
    } catch (error) {
      toast(error.message, "error");
    }
    return;
  }

  const favoriteButton = event.target.closest("[data-favorite-id]");
  if (favoriteButton) {
    const demandId = favoriteButton.dataset.favoriteId;
    if (state.favorites.has(demandId)) {
      state.favorites.delete(demandId);
      toast("已取消收藏");
    } else {
      state.favorites.add(demandId);
      toast("已加入收藏");
    }
    saveFavorites();
    renderDemandList();
    renderProfile();
    return;
  }

  const profileDemand = event.target.closest("[data-profile-demand-id]");
  if (profileDemand) {
    if (redesign) return redesign.navigate({ view: 'task', id: profileDemand.dataset.profileDemandId });
    state.view = "market";
    state.selectedDemandId = profileDemand.dataset.profileDemandId;
    await loadMatches();
    syncUrlState("pushState");
    render();
    return;
  }

  const profileOrder = event.target.closest("[data-profile-order-id]");
  if (profileOrder) {
    if (redesign) return redesign.navigate({ view: 'order', id: profileOrder.dataset.profileOrderId });
    state.view = "orders";
    state.mobileStage = "match";
    state.selectedOrderId = profileOrder.dataset.profileOrderId;
    const order = state.data.orders.find((item) => item.id === state.selectedOrderId);
    if (order) state.selectedRoomId = order.roomId;
    syncUrlState("pushState");
    render();
    return;
  }

  const demandButton = event.target.closest("[data-demand-id]");
  if (demandButton) await selectDemand(demandButton.dataset.demandId);

  const roomButton = event.target.closest("[data-room-id]");
  if (roomButton) openRoom(roomButton.dataset.roomId);

  const orderButton = event.target.closest("#demand-list [data-order-id]");
  if (orderButton) {
    if (redesign) return redesign.navigate({ view: 'order', id: orderButton.dataset.orderId });
    state.selectedOrderId = orderButton.dataset.orderId;
    state.mobileStage = "match";
    const order = state.data.orders.find((item) => item.id === state.selectedOrderId);
    if (order) state.selectedRoomId = order.roomId;
    render();
  }

  const invite = event.target.closest("[data-seller-id]");
  if (invite) {
    openConversationChoice({
      kind: "invite",
      peerId: invite.dataset.sellerId,
      demandId: state.selectedDemandId
    });
  }

  const peer = event.target.closest("[data-peer-id]");
  if (peer) {
    $("#contacts-dialog").close();
    openConversationChoice({
      kind: "direct",
      peerId: peer.dataset.peerId,
      demandId: null
    });
  }

  if (event.target.closest("[data-accept-demand]")) {
    const demand = selectedDemand();
    openConversationChoice({
      kind: "accept",
      peerId: demand.buyerId,
      demandId: demand.id
    });
  }

  if (event.target.closest("[data-delete-demand]")) {
    const demand = selectedDemand();
    if (!confirm(`确定删除“${demand.title}”吗？相关会话和订单也会删除。`)) return;
    try {
      await api(`/api/demands/${demand.id}`, { method: "DELETE" });
      state.selectedDemandId = null;
      state.selectedRoomId = null;
      await loadData();
      render();
      toast("任务已删除");
    } catch (error) { toast(error.message, "error"); }
  }
});

document.querySelectorAll("[data-view]").forEach((button) => button.addEventListener("click", (event) => {
  event.preventDefault();
  if (redesign) return redesign.navigate({ view: button.dataset.view });
  state.view = button.dataset.view;
  state.mobileStage = "demand";
  if (state.view === "rooms") state.selectedRoomId = null;
  if (state.view === "orders" && !state.selectedOrderId) state.selectedOrderId = state.data.orders[0]?.id || null;
  syncUrlState("pushState");
  render();
}));

document.querySelectorAll("[data-profile-section]").forEach((button) => button.addEventListener("click", () => {
  state.profileSection = button.dataset.profileSection;
  state.profileExpanded = false;
  syncUrlState();
  renderProfile();
}));

$("#profile-view-all").addEventListener("click", () => {
  if (state.profileSection === "transactions") {
    state.view = "orders";
    if (!state.selectedOrderId) state.selectedOrderId = state.data.orders[0]?.id || null;
    syncUrlState("pushState");
    render();
    return;
  }
  state.profileExpanded = !state.profileExpanded;
  renderProfile();
  elements.profileContentList.scrollIntoView({
    block: "start",
    behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth"
  });
});

document.querySelectorAll("[data-mobile-stage]").forEach((button) => button.addEventListener("click", () => {
  const stage = button.dataset.mobileStage;
  // 第 3 步"去沟通"：若当前没有进行中的会话，直接带去消息页
  if (stage === "deal" && state.view === "market" && !state.selectedRoomId) {
    if (redesign) return redesign.navigate({ view: "rooms" });
    state.view = "rooms";
    state.mobileStage = "demand";
    syncUrlState("pushState");
    render();
    return;
  }
  state.mobileStage = stage;
  renderMobilePipeline();
}));

elements.matchBackButton.addEventListener("click", () => {
  state.mobileStage = "demand";
  renderMobilePipeline();
});

elements.closeDealButton.addEventListener("click", () => {
  if (state.view === "market") {
    state.mobileStage = state.selectedDemandId ? "match" : "demand";
  } else {
    state.mobileStage = "demand";
    if (state.view === "rooms") state.selectedRoomId = null;
  }
  renderMobilePipeline();
  renderDemandList();
  renderCenter();
  renderRoom();
});

$("#chat-mobile-back").addEventListener("click", (event) => {
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  state.returnRoomFocus = state.selectedRoomId;
  if (history.state?.chatListEntry) history.back();
  else if (redesign) void redesign.navigate({ view: "rooms" }, { replace: true });
  else {
    state.selectedRoomId = null;
    state.mobileStage = "demand";
    syncUrlState();
    render();
  }
});

elements.demandList.addEventListener("scroll", () => {
  if (state.view === "rooms" && elements.demandList.getClientRects().length) {
    state.roomListScroll = elements.demandList.scrollTop;
  }
}, { passive: true });

elements.demandSearch.addEventListener("input", () => {
  if (state.view === "rooms") {
    state.roomQuery = elements.demandSearch.value;
    state.roomListScroll = 0;
  }
  else state.demandQuery = elements.demandSearch.value;
  if (["market", "rooms"].includes(state.view)) renderDemandList();
});

$("#mobile-match-cta").addEventListener("click", () => {
  state.mobileStage = "match";
  renderMobilePipeline();
  $("#match-heading").scrollIntoView({ block: "start" });
});

$("#sort-match-button").addEventListener("click", (event) => {
  state.matchAscending = !state.matchAscending;
  state.matches.sort((a, b) => state.matchAscending ? a.score - b.score : b.score - a.score);
  event.currentTarget.textContent = state.matchAscending ? "匹配度 ↑" : "匹配度 ↓";
  renderCenter();
});

document.querySelectorAll("[data-lane]").forEach((button) => button.addEventListener("click", () => {
  state.lane = button.dataset.lane;
  document.querySelectorAll("[data-lane]").forEach((item) => item.classList.toggle("is-active", item === button));
  syncUrlState();
  renderDemandList();
}));

$("#new-demand-button").addEventListener("click", () => redesign ? redesign.publish(null) : elements.demandModal.showModal());
document.querySelectorAll(".close-modal").forEach((button) => button.addEventListener("click", () => elements.demandModal.close()));
document.querySelectorAll(".close-conversation").forEach((button) => button.addEventListener("click", () => {
  state.pendingConversation = null;
  elements.conversationModal.close();
}));
document.querySelectorAll("[data-chat-mode]").forEach((button) => button.addEventListener("click", () => {
  if (!button.disabled) setConversationMode(button.dataset.chatMode);
}));
$("#conversation-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const resetPending = setButtonPending(event.submitter, "正在进入…");
  try {
    await createPendingConversation();
  } catch (error) {
    toast(error.message, "error");
  } finally {
    resetPending();
  }
});
function openAccountModal() {
  if (!currentUser()) { showAuth(); return; }
  renderAccount();
  elements.accountModal.showModal();
}

$("#profile-edit-button").addEventListener("click", openAccountModal);
$("#portfolio-edit-button").addEventListener("click", openPortfolioModal);
document.querySelectorAll(".close-account").forEach((button) => button.addEventListener("click", () => elements.accountModal.close()));
document.querySelectorAll(".close-portfolio").forEach((button) => button.addEventListener("click", () => elements.portfolioModal.close()));
document.querySelectorAll(".close-rules").forEach((button) => button.addEventListener("click", () => elements.rulesModal.close()));

$("#add-project-button").addEventListener("click", () => appendProjectEditor());
$("#add-link-button").addEventListener("click", () => appendLinkEditor());

elements.projectEditorList.addEventListener("click", (event) => {
  const button = event.target.closest("[data-remove-project]");
  if (!button) return;
  button.closest("[data-project-editor]").remove();
  if (!elements.projectEditorList.children.length) {
    elements.projectEditorList.innerHTML = `<p class="editor-list-empty">还没有项目经历，点击“添加项目”开始填写。</p>`;
  }
  renumberPortfolioEditors();
});

elements.linkEditorList.addEventListener("click", (event) => {
  const button = event.target.closest("[data-remove-link]");
  if (!button) return;
  button.closest("[data-link-editor]").remove();
  if (!elements.linkEditorList.children.length) {
    elements.linkEditorList.innerHTML = `<p class="editor-list-empty">还没有外部链接，点击“添加链接”开始填写。</p>`;
  }
  renumberPortfolioEditors();
});

$("#resume-file-input").addEventListener("change", (event) => {
  const file = event.currentTarget.files?.[0];
  if (!file) return;
  const extension = file.name.split(".").pop()?.toLowerCase();
  if (!["pdf", "doc", "docx"].includes(extension)) {
    toast("简历仅支持 PDF、DOC 或 DOCX", "error");
    event.currentTarget.value = "";
    return;
  }
  if (file.size < 1 || file.size > 10 * 1024 * 1024) {
    toast("简历文件需小于 10 MB 且不能为空", "error");
    event.currentTarget.value = "";
    return;
  }
  state.pendingResumeFile = file;
  state.removeResumeRequested = false;
  renderSelectedResume();
});

$("#remove-resume-button").addEventListener("click", () => {
  state.pendingResumeFile = null;
  state.removeResumeRequested = true;
  $("#resume-file-input").value = "";
  renderSelectedResume();
});

$("#portfolio-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  let formValue;
  try {
    formValue = collectPortfolioForm();
  } catch (error) {
    toast(error.message, "error");
    return;
  }
  const resetPending = setButtonPending(event.submitter, "正在生成…");
  try {
    const savedTo = await persistPortfolio(formValue);
    elements.portfolioModal.close();
    renderProfile();
    toast(savedTo === "server" ? "专业展示卡片已生成" : "专业展示卡片已保存在当前设备");
  } catch (error) {
    toast(error.message, "error");
  } finally {
    resetPending();
  }
});

document.querySelectorAll("[data-service-action]").forEach((button) => button.addEventListener("click", () => {
  const action = button.dataset.serviceAction;
  if (action === "notifications") {
    state.notificationsEnabled = !state.notificationsEnabled;
    localStorage.setItem(localStateKey("notifications"), state.notificationsEnabled ? "on" : "off");
    renderUnreadIndicator();
    document.dispatchEvent(new CustomEvent("mijie-notification-preference",{detail:{enabled:state.notificationsEnabled}}));
    $("#notification-setting-value").textContent = state.notificationsEnabled ? "已开启" : "已关闭";
    toast(`站内提醒已${state.notificationsEnabled ? "开启" : "关闭"}`);
  } else if (action === "rules") {
    elements.rulesModal.showModal();
  }
}));

$("#account-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = new FormData(event.currentTarget);
  const profile = {
    name: String(form.get("name") || "").trim().slice(0, 30),
    company: String(form.get("company") || "").trim().slice(0, 50) || "个人用户"
  };
  const resetPending = setButtonPending(event.submitter, "保存中…");
  try {
    await api("/api/auth/me", {
      method: "PATCH",
      body: JSON.stringify(profile)
    });
    localStorage.removeItem(localStateKey("profile"));
    state.profileOverride = null;
    await loadData();
    render();
    elements.accountModal.close();
    toast("个人资料已保存");
  } catch (error) {
    if (error.status === 404 && profile.name) {
      state.profileOverride = profile;
      localStorage.setItem(localStateKey("profile"), JSON.stringify(profile));
      applyProfileOverride();
      render();
      elements.accountModal.close();
      toast("个人资料已保存在当前设备");
    } else {
      toast(error.message, "error");
    }
  } finally {
    resetPending();
  }
});
$("#refresh-button").addEventListener("click", async (event) => {
  const button = event.currentTarget;
  button.disabled = true;
  button.classList.add("is-loading");
  try {
    await loadData();
    render();
    toast("数据已刷新");
  } finally {
    button.disabled = false;
    button.classList.remove("is-loading");
  }
});

document.querySelectorAll("[data-auth-tab]").forEach((button) => button.addEventListener("click", () => setAuthTab(button.dataset.authTab)));
fetch("/api/auth/capabilities").then((r) => r.ok ? r.json() : null).then((caps) => {
  const bar = document.querySelector("[data-sms-auth-bar]");
  if (!bar || !caps?.smsEnabled) return;
  bar.hidden = false;
  bar.innerHTML = `
    <div class="sms-auth-tabs" role="tablist" aria-label="手机短信认证">
      <button type="button" class="text-button is-active" data-sms-mode="login-sms">短信登录</button>
      <button type="button" class="text-button" data-sms-mode="register-phone">手机注册</button>
      <button type="button" class="text-button" data-sms-mode="reset-sms">忘记密码</button>
      <button type="button" class="text-button" data-sms-mode="bind-phone">绑定手机</button>
    </div>
    <form class="auth-form" data-sms-form="login-sms">
      <label><span>+86 手机号</span><input name="phone" type="tel" required placeholder="13800138000"></label>
      <label><span>短信验证码</span><div class="code-row"><input name="code" inputmode="numeric" maxlength="6" required placeholder="6 位验证码"><button type="button" class="secondary-button" data-sms-send="login">发送验证码</button></div></label>
      <button class="primary-button auth-submit" type="submit">验证码登录</button>
    </form>
    <form class="auth-form is-hidden" data-sms-form="register-phone">
      <label><span>+86 手机号</span><input name="phone" type="tel" required placeholder="13800138000"></label>
      <label><span>短信验证码</span><div class="code-row"><input name="code" inputmode="numeric" maxlength="6" required placeholder="6 位验证码"><button type="button" class="secondary-button" data-sms-send="register">发送验证码</button></div></label>
      <label><span>昵称</span><input name="name" type="text" maxlength="40" placeholder="你的称呼"></label>
      <label><span>设置密码</span><input name="password" type="password" minlength="8" required placeholder="至少 8 位"></label>
      <button class="primary-button auth-submit" type="submit">手机号注册</button>
    </form>
    <form class="auth-form is-hidden" data-sms-form="reset-sms">
      <label><span>+86 手机号</span><input name="phone" type="tel" required placeholder="已注册手机号"></label>
      <label><span>短信验证码</span><div class="code-row"><input name="code" inputmode="numeric" maxlength="6" required placeholder="6 位验证码"><button type="button" class="secondary-button" data-sms-send="reset">发送验证码</button></div></label>
      <label><span>新密码</span><input name="newPassword" type="password" minlength="8" required placeholder="至少 8 位"></label>
      <button class="primary-button auth-submit" type="submit">重置密码</button>
    </form>
    <form class="auth-form is-hidden" data-sms-form="bind-phone">
      <p class="portal-muted" data-sms-bind-status>登录后可绑定 +86 手机号</p>
      <label><span>+86 手机号</span><input name="phone" type="tel" required placeholder="13800138000"></label>
      <label><span>短信验证码</span><div class="code-row"><input name="code" inputmode="numeric" maxlength="6" required placeholder="6 位验证码"><button type="button" class="secondary-button" data-sms-send="bind">发送验证码</button></div></label>
      <button class="primary-button auth-submit" type="submit">绑定手机号</button>
    </form>
    <p class="portal-muted" data-sms-feedback role="status" aria-live="polite"></p>
  `;
  const feedback = bar.querySelector("[data-sms-feedback]");
  bar.addEventListener("click", async (e) => {
    const modeBtn = e.target.closest("[data-sms-mode]");
    if (modeBtn) {
      const mode = modeBtn.dataset.smsMode;
      bar.querySelectorAll("[data-sms-mode]").forEach((b) => b.classList.toggle("is-active", b === modeBtn));
      bar.querySelectorAll("[data-sms-form]").forEach((f) => f.classList.toggle("is-hidden", f.dataset.smsForm !== mode));
      return;
    }
    const sendBtn = e.target.closest("[data-sms-send]");
    if (sendBtn && !sendBtn.disabled) {
      const form = sendBtn.closest("form");
      const phone = form?.elements.phone?.value?.trim();
      if (!phone) { feedback.textContent = "请先输入手机号"; return; }
      sendBtn.disabled = true;
      try {
        const res = await fetch("/api/auth/sms/send-code", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ phone, purpose: sendBtn.dataset.smsSend })
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || "发送失败");
        feedback.textContent = "验证码已发送，5 分钟内有效";
        let left = 60;
        const timer = setInterval(() => {
          left -= 1;
          if (!sendBtn.isConnected || left <= 0) { clearInterval(timer); sendBtn.disabled = false; sendBtn.textContent = "发送验证码"; }
          else sendBtn.textContent = `${left}s`;
        }, 1000);
      } catch (err) {
        sendBtn.disabled = false;
        feedback.textContent = err.message || "发送失败";
      }
    }
  });
  bar.addEventListener("submit", async (e) => {
    const form = e.target.closest("[data-sms-form]");
    if (!form) return;
    e.preventDefault();
    const mode = form.dataset.smsForm;
    const fd = new FormData(form);
    const body = Object.fromEntries(fd);
    const endpoint = mode === "login-sms" ? "/api/auth/login-sms"
      : mode === "register-phone" ? "/api/auth/register-phone"
      : mode === "reset-sms" ? "/api/auth/reset-password-sms"
      : "/api/auth/bind-phone";
    try {
      const res = await fetch(endpoint, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "操作失败");
      feedback.textContent = mode === "reset-sms" ? "密码已重置，请重新登录" : "操作成功";
      if (mode !== "reset-sms") location.reload();
    } catch (err) {
      feedback.textContent = err.message || "操作失败";
    }
  });
}).catch(() => {});


$("#login-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = new FormData(event.currentTarget);
  const resetPending = setButtonPending(event.submitter, "正在登录…");
  try {
    await api("/api/auth/login", { method: "POST", body: JSON.stringify({ email: form.get("email"), password: form.get("password") }) });
    await completeAuth();
    toast("登录成功");
  } catch (error) {
    toast(error.message, "error");
  } finally {
    resetPending();
  }
});

$("#register-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!state.emailVerified) {
    toast("请先完成邮箱验证", "error");
    return;
  }
  const form = new FormData(event.currentTarget);
  const email = $("#register-form input[name=email]").value.trim();
  // Verified controls are disabled, so FormData omits their values.
  const code = $("#register-form input[name=code]").value.trim();
  const resetPending = setButtonPending(event.submitter, "正在创建…");
  try {
    await api("/api/auth/register", { method: "POST", body: JSON.stringify({
      name: form.get("name"), company: form.get("company"), email,
      password: form.get("password"), code
    }) });
    try { if ($("#register-remember").checked) localStorage.setItem(SAVED_EMAIL_KEY, email);else localStorage.removeItem(SAVED_EMAIL_KEY); }
    catch { toast('浏览器未能记住邮箱，请自行保留登录信息。'); }
    await completeAuth();
    toast("注册成功，已自动登录");
  } catch (error) {
    toast(error.message, "error");
  } finally {
    resetPending();
  }
});

$("#send-code-button").addEventListener("click", async () => {
  const button = $("#send-code-button");
  const email = $("#register-form input[name=email]").value.trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    toast("请先填写有效的邮箱地址", "error");
    return;
  }
  button.disabled = true;
  try {
    await api("/api/auth/send-code", { method: "POST", body: JSON.stringify({ email }) });
    toast("验证码已发送，请查收邮件（可能在垃圾箱）");
    $("#verify-code-button").disabled = false;
    $("#register-form input[name=code]").focus();
    let left = 60;
    button.textContent = `${left}s 后重发`;
    const timer = setInterval(() => {
      left -= 1;
      if (left <= 0) {
        clearInterval(timer);
        button.disabled = false;
        button.textContent = "重新发送";
      } else {
        button.textContent = `${left}s 后重发`;
      }
    }, 1000);
  } catch (error) {
    button.disabled = false;
    button.textContent = "发送验证码";
    toast(error.message, "error");
  }
});

function resetRegisterVerification() {
  state.emailVerified = false;
  $("#verify-code-button").disabled = true;
  $("#verify-code-button").textContent = "验证";
  $("#send-code-button").disabled = false;
  $("#send-code-button").textContent = "发送验证码";
  $("#register-rest").disabled = true;
  $("#register-form input[name=email]").disabled = false;
  $("#register-form input[name=code]").disabled = false;
  const status = $("#verify-status");
  status.textContent = "先完成邮箱验证，再设置密码";
  status.className = "verify-status";
}

$("#verify-code-button").addEventListener("click", async () => {
  const email = $("#register-form input[name=email]").value.trim();
  const code = $("#register-form input[name=code]").value.trim();
  const status = $("#verify-status");
  if (!/^\d{6}$/.test(code)) {
    status.textContent = "请输入 6 位数字验证码";
    status.className = "verify-status is-error";
    return;
  }
  const button = $("#verify-code-button");
  button.disabled = true;
  button.textContent = "验证中…";
  try {
    await api("/api/auth/verify-code", { method: "POST", body: JSON.stringify({ email, code }) });
    state.emailVerified = true;
    $("#register-rest").disabled = false;
    $("#register-form input[name=email]").disabled = true;
    $("#register-form input[name=code]").disabled = true;
    $("#send-code-button").disabled = true;
    button.textContent = "✓ 已验证";
    status.textContent = "✓ 邮箱验证通过，请设置你的账号信息（10 分钟内完成注册）";
    status.className = "verify-status is-ok";
    $("#register-form input[name=name]").focus();
  } catch (error) {
    button.disabled = false;
    button.textContent = "验证";
    status.textContent = error.message;
    status.className = "verify-status is-error";
  }
});

$("#register-form input[name=email]").addEventListener("input", () => {
  if (state.emailVerified) resetRegisterVerification();
});

const SAVED_EMAIL_KEY = "mijie_saved_email";


// 头像上传：压缩 → 上传 → 刷新显示（个人主页大头像 + 账户弹窗头像均可点击）
document.addEventListener("click", (event) => {
  if (event.target.closest("#avatar-edit-button") || event.target.closest("#account-avatar")) {
    $("#avatar-input").click();
  }
});
$("#avatar-input").addEventListener("change", async (event) => {
  const file = event.target.files[0];
  event.target.value = "";
  if (!file) return;
  try {
    const { blob } = await compressImage(file, 512, 0.85, 400 * 1024);
    const image = await blobBase64(blob);
    await api("/api/profile/avatar", { method: "POST", body: JSON.stringify({ image }) });
    await loadData();
    renderHeader();
    renderAccount();
    renderProfile();
    renderRoom();
    toast("头像已更新");
  } catch (error) {
    if (error.status === 401) {
      toast("登录已过期，请重新登录后再换头像", "error");
      showAuth();
      return;
    }
    toast(error.message, "error");
  }
});

async function logout() {
  invalidateMessageSends();
  await api("/api/auth/logout", { method: "POST", body: "{}" });
  elements.accountModal.close();
  stopChatPolling();
  resetRoomMessages("");
  state.data = null;
  state.roomScroll.clear();
  state.roomListScroll = 0;
  state.roomHelps.clear();
  state.roomTrades.clear();
  state.returnRoomFocus = null;
  state.messageDrafts.clear();
  state.messageIntents.clear();
  state.composerKey = null;
  elements.messageInput.value = "";
  syncSendButton();
  state.selectedRoomId = null;
  state.selectedDemandId = null;
  state.localUserId = null;
  state.favorites = new Set();
  state.readRooms = {};
  state.unreadRoomIds = new Set();
  state.profileOverride = null;
  state.portfolio = null;
  state.pendingResumeFile = null;
  state.removeResumeRequested = false;
  if (redesign) await redesign.loggedOut(); else showAuth();
  toast("已退出登录");
}

document.querySelectorAll("[data-account-logout]").forEach((button) => {
  button.addEventListener("click", () => logout().catch((error) => toast(error.message, "error")));
});

document.querySelectorAll("#new-demand-lane [data-value]").forEach((button) => button.addEventListener("click", () => {
  state.newDemandLane = button.dataset.value;
  document.querySelectorAll("#new-demand-lane [data-value]").forEach((item) => item.classList.toggle("is-active", item === button));
}));

$("#demand-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const formElement = event.currentTarget;
  const form = new FormData(formElement);
  const resetPending = setButtonPending(event.submitter, "正在发布…");
  try {
    const demand = await api("/api/demands", { method: "POST", body: JSON.stringify({
      lane: state.newDemandLane, title: form.get("title"), description: form.get("description"),
      budget: Number(form.get("budget")), deadline: form.get("deadline"),
      tags: String(form.get("tags") || "").split(/[,，]/).map((item) => item.trim()).filter(Boolean)
    }) });
    state.selectedDemandId = demand.id;
    elements.demandModal.close();
    formElement.reset();
    await loadData();
    render();
    toast("需求已发布，正在寻找合适的人");
  } catch (error) {
    toast(error.message, "error");
  } finally {
    resetPending();
  }
});

$("#create-order-button").addEventListener("click", async () => {
  const room = selectedRoom();
  const demand = demandForRoom(room);
  if (currentUser().id === room.sellerId) {
    elements.quoteForm.classList.toggle("is-hidden");
    elements.quoteAmount.focus();
    return;
  }
  try {
    window.location.assign('?view=order&roomId='+encodeURIComponent(room.id));
  } catch (error) { toast(error.message, "error"); }
});

elements.quoteForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const room = selectedRoom();
  const resetPending = setButtonPending(event.submitter, "提交中…");
  try {
    await api(`/api/rooms/${room.id}/quote`, { method: "POST", body: JSON.stringify({ amount: Number(elements.quoteAmount.value) }) });
    await loadData();
    render();
    toast("报价已提交给任务发布者");
  } catch (error) {
    toast(error.message, "error");
  } finally {
    resetPending();
  }
});

elements.messageForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const text = elements.messageInput.value.trim();
  const room = selectedRoom();
  if (!text || !room || elements.sendMessage.disabled || elements.messageForm.classList.contains("is-hidden")) return;
  const ownerId = currentUser().id;
  const draftKey = ownerId + ":" + room.id;
  const generation = state.messageSendGeneration;
  const currentSend = () => currentUser()?.id === ownerId && state.messageSendGeneration === generation;
  const readingRoom = () => selectedRoom()?.id === room.id && (!redesign || redesign.route.view === "rooms");
  const pending = {
    id: "pending:" + draftKey,
    roomId: room.id,
    senderId: ownerId,
    kind: "text",
    createdAt: new Date().toISOString(),
    decoded: { text, status: "pending" }
  };
  state.pendingText.set(draftKey, pending);
  syncSendButton();
  paintMessages(room, { follow: true });
  try {
    const intent = await prepareMessageIntent(state.messageIntents, draftKey, text,
      () => room.chatMode === "standard" ? { text } : encryptMessage(room.id, text), currentSend);
    if (!currentSend()) { finishMessageIntent(state.messageIntents, draftKey, intent); return; }
    pending.clientRequestId = intent.payload.clientRequestId;
    const saved = await api(`/api/rooms/${encodeURIComponent(room.id)}/messages`, { method: "POST", body: JSON.stringify(intent.payload) });
    finishMessageIntent(state.messageIntents, draftKey, intent);
    if (!currentSend()) return;
    if (state.messageDrafts.get(draftKey)?.trim() === text) state.messageDrafts.delete(draftKey);
    if (state.composerKey === draftKey && elements.messageInput.value.trim() === text) elements.messageInput.value = "";
    if (readingRoom()) {
      const messages = state.messageSnapshot?.key === draftKey ? state.messageSnapshot.messages : [];
      if (!messages.some(item => item.id === saved.id)) {
        state.messageSnapshot = { key: draftKey, messages: [...messages, { ...saved, decoded: { text, status: "ok" } }] };
      }
      // A poll may already contain the acknowledged message. Use the same server ID in both paths.
      pending.id = saved.id;
      paintMessages(room, { follow: true });
      void renderMessages({ force: true });
    }
  } catch (error) {
    if (currentSend()) toast(error.message, "error");
  } finally {
    if (currentSend()) {
      state.pendingText.delete(draftKey);
      syncSendButton();
      if (readingRoom()) paintMessages(room);
    }
  }
});

elements.imageButton.addEventListener("click", () => {
  if (!state.sendingImage && !state.sendingFile) elements.imageInput.click();
});

elements.imageInput.addEventListener("change", async () => {
  const file = elements.imageInput.files?.[0];
  const room = selectedRoom();
  if (!file || !room || state.sendingImage || state.sendingFile) return;
  const ownerId = currentUser().id, generation = state.messageSendGeneration;
  const currentSend = () => currentUser()?.id === ownerId && state.messageSendGeneration === generation;

  state.sendingImage = true;
  elements.imageButton.disabled = true;
  elements.imageButton.setAttribute("aria-busy", "true");
  elements.fileButton.disabled = true;
  setButtonLabel(elements.imageButton, "压缩中…");
  try {
    const original = await compressImage(file, 2048, 0.84, 2_000_000);
    const archive = await compressImage(file, 960, 0.58, 600_000);
    const image = {
      width: original.width,
      height: original.height
    };
    const payload = { kind: "image", image };

    if (room.chatMode === "standard") {
      image.originalBase64 = await blobBase64(original.blob);
      image.archiveBase64 = await blobBase64(archive.blob);
    } else {
      const material = await sharedRoomMaterial(room.id);
      if (!material) throw new Error("等待对方登录并建立加密身份");
      const encryptedOriginal = await encryptImageBlob(original.blob, material.key);
      const encryptedArchive = await encryptImageBlob(archive.blob, material.key);
      image.originalBase64 = encryptedOriginal.base64;
      image.archiveBase64 = encryptedArchive.base64;
      image.originalIv = encryptedOriginal.iv;
      image.archiveIv = encryptedArchive.iv;
      payload.senderPublicKey = material.own.publicKey;
      payload.recipientPublicKey = material.peerPublicKey;
    }

    if (!currentSend()) return;
    setButtonLabel(elements.imageButton, "发送中…");
    await api(`/api/rooms/${room.id}/messages`, { method: "POST", body: JSON.stringify(payload) });
    if (!currentSend()) return;
    if (selectedRoom()?.id === room.id) await renderMessages({ force: true });
    toast("图片已发送，高清版保留 7 天后转为压缩版");
  } catch (error) {
    if (currentSend()) toast(error.message, "error");
  } finally {
    if (currentSend()) {
      state.sendingImage = false;
      elements.imageButton.disabled = false;
      elements.imageButton.removeAttribute("aria-busy");
      elements.fileButton.disabled = false;
      setButtonLabel(elements.imageButton, "图片");
      elements.imageInput.value = "";
    }
  }
});

elements.fileButton.addEventListener("click", () => {
  if (!state.sendingImage && !state.sendingFile) elements.fileInput.click();
});

elements.fileInput.addEventListener("change", async () => {
  const file = elements.fileInput.files?.[0];
  const room = selectedRoom();
  if (!file || !room || state.sendingImage || state.sendingFile) return;
  const ownerId = currentUser().id, generation = state.messageSendGeneration;
  const currentSend = () => currentUser()?.id === ownerId && state.messageSendGeneration === generation;
  if (file.size < 1) {
    toast("不能发送空文件", "error");
    elements.fileInput.value = "";
    return;
  }
  if (file.size > 100 * 1024 * 1024) {
    toast("单文件上传不能超过 100 MB（受公网接入网关单次上传上限限制）", "error");
    elements.fileInput.value = "";
    return;
  }

  state.sendingFile = true;
  elements.fileButton.disabled = true;
  elements.fileButton.setAttribute("aria-busy", "true");
  elements.imageButton.disabled = true;
  try {
    const metadata = {
      name: file.name,
      contentType: file.type || "application/octet-stream",
      size: file.size
    };
    let uploadBody = file;

    if (room.chatMode === "e2ee") {
      setButtonLabel(elements.fileButton, "加密中…");
      const material = await sharedRoomMaterial(room.id);
      if (!material) throw new Error("等待对方登录并建立加密身份");
      const iv = crypto.getRandomValues(new Uint8Array(12));
      uploadBody = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, material.key, await file.arrayBuffer());
      metadata.iv = base64(iv);
      metadata.senderPublicKey = material.own.publicKey;
      metadata.recipientPublicKey = material.peerPublicKey;
    }

    if (!currentSend()) return;
    setButtonLabel(elements.fileButton, "上传中…");
    await uploadBinaryFile(room.id, uploadBody, metadata, (progress) => {
      if (currentSend()) setButtonLabel(elements.fileButton, `${progress}%`);
    });
    if (!currentSend()) return;
    if (selectedRoom()?.id === room.id) await renderMessages({ force: true });
    const retentionDays = file.size > 50 * 1024 * 1024 ? 3 : 7;
    toast(`文件已发送，将保存 ${retentionDays} 天`);
  } catch (error) {
    if (currentSend()) toast(error.message, "error");
  } finally {
    if (currentSend()) {
      state.sendingFile = false;
      elements.fileButton.disabled = false;
      elements.fileButton.removeAttribute("aria-busy");
      elements.imageButton.disabled = false;
      setButtonLabel(elements.fileButton, "文件");
      elements.fileInput.value = "";
    }
  }
});

elements.chatLog.addEventListener("click", async (event) => {
  const button = event.target.closest("[data-download-file]");
  if (!button || button.disabled) return;
  const message = state.fileMessages.get(button.dataset.downloadFile);
  if (!message?.file?.available) return;
  button.disabled = true;
  try {
    toast(`正在下载 ${message.file.name}`);
    const response = await fetch(`/api/rooms/${message.roomId}/files/${message.id}`, {
      credentials: "same-origin",
      cache: "no-store"
    });
    if (!response.ok) {
      const payload = await response.json().catch(() => ({}));
      const error = new Error(payload.error || `文件下载失败 (${response.status})`);
      error.status = response.status;
      throw error;
    }
    const key = await deriveMessageKey(message);
    const decrypted = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: fromBase64(message.file.iv) },
      key,
      await response.arrayBuffer()
    );
    const url = URL.createObjectURL(new Blob([decrypted], { type: message.file.contentType }));
    const download = document.createElement("a");
    download.href = url;
    download.download = message.file.name;
    download.click();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  } catch (error) {
    toast(error.message, "error");
  } finally {
    button.disabled = false;
  }
});

let composingMessage = false;
elements.messageInput.addEventListener("compositionstart", () => { composingMessage = true; });
elements.messageInput.addEventListener("compositionend", () => { composingMessage = false; syncSendButton(); });
elements.messageInput.addEventListener("blur", () => { composingMessage = false; });
elements.messageInput.addEventListener("input", syncSendButton);
elements.messageInput.addEventListener("keydown", (event) => {
  if (event.key !== "Enter" || event.shiftKey || event.ctrlKey || event.altKey || event.metaKey
      || event.isComposing || event.keyCode === 229 || composingMessage) return;
  event.preventDefault();
  if (!event.repeat && !elements.sendMessage.disabled) elements.messageForm.requestSubmit(elements.sendMessage);
});

elements.workspace.addEventListener("error", hideBrokenCommunityAvatar, true);
document.addEventListener("visibilitychange", () => {
  if (document.hidden || !currentUser()) return;
  void pollActivity();
  if (state.view === "rooms" && redesign?.route.view === "rooms") {
    void renderMessages();
  }
});
window.addEventListener("focus", () => {
  if (!document.hidden && currentUser()) void pollActivity();
});

$("#contacts-button").addEventListener("click", () => {
  $("#contact-search").value = "";
  $("#contact-directory").replaceChildren(chatMarkup(memberDirectoryHtml()));
  $("#contacts-dialog").showModal();
  $("#contact-search").focus();
});
$("#contact-search").addEventListener("input", event => {
  $("#contact-directory").replaceChildren(chatMarkup(memberDirectoryHtml(event.target.value)));
});
$("#conversation-details-button").addEventListener("click", () => {
  const room = selectedRoom();
  if (!room) return;
  const content = $("#chat-details-content");
  const demand = demandForRoom(room);
  if (state.view === "rooms") content.replaceChildren(demand ? chatMarkup(selectedDemandHtml(demand, false)) : document.createDocumentFragment());
  else content.replaceChildren(...[...elements.selectedDemand.childNodes].map(node => node.cloneNode(true)));
  if (demand && !["private", "direct"].includes(demand.visibility)) {
    const link = document.createElement("a");
    link.href = routeUrl({ view: "task", id: demand.id });
    link.dataset.route = "";
    link.className = "chat-related-link";
    link.textContent = "打开任务详情";
    link.addEventListener("click", () => $("#chat-details-dialog").close());
    content.append(link);
  }
  $("#chat-details-title").textContent = $("#conversation-details-button").textContent;
  $("#chat-details-dialog").showModal();
});
const imagePreview = $("#chat-image-preview");
elements.chatLog.addEventListener("click", event => {
  const link = event.target.closest("a.image-bubble");
  if (!link || state.view !== "rooms" || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  imagePreview.querySelector("img").src = link.href;
  imagePreview.showModal();
});
imagePreview.addEventListener("close", () => imagePreview.querySelector("img").removeAttribute("src"));

document.querySelectorAll("[data-close-chat-dialog]").forEach(button => button.addEventListener("click", () => button.closest("dialog").close()));

async function init() {
  redesign = createRedesign({
    getUser: currentUser, getState: () => state, getAcceptedDemands: acceptedDemands, loadData, openAccountModal,
    logout: () => $("#logout-button").click(), showAuth, toast,
    cancelPendingAuth: () => authRequest?.abort(),
    dismissAuth: () => { authRequest?.abort(); elements.authModal.close(); document.body.classList.remove('auth-pending'); },
    stopPolling: stopChatPolling,
    syncUnreadIndicator: renderUnreadIndicator,
    refreshFavorites: () => { state.favorites = new Set(JSON.parse(localStorage.getItem(localStateKey('favorites')) || '[]')); },
    renderLegacy: async (route, isCurrent = () => true) => {
      await loadData(isCurrent);
      if (!isCurrent()) return;
      state.view = route.view === 'order' ? 'orders' : route.view;
      if (route.view === 'profile') state.profileSection = route.section || 'published';
      if (route.view === 'orders') { state.orderStatus=route.status||'all';state.orderRole=route.role||'all';state.orderPage=Number(route.page)||1;const page=selectOrderPage(state.data.orders,{status:state.orderStatus,role:state.orderRole,page:state.orderPage},currentUser().id);state.orderPage=page.page;state.selectedOrderId=page.items[0]?.id||null; }
      if (route.view === "rooms") {
        state.selectedRoomId = state.data.rooms.find(room => room.id === route.room)?.id || null;
        state.mobileStage = state.selectedRoomId ? "deal" : "demand";
      }
      if (route.view === 'order') { const order = state.data.orders.find(o => o.id === route.id); if (!order) throw new Error('订单不存在或无权访问'); state.selectedOrderId = order.id; state.selectedRoomId = order.roomId; state.mobileStage = 'match'; }
      if (route.view === 'orders') { state.mobileStage = 'demand'; state.selectedRoomId = null; }
      render();
      if (route.view === 'profile' && route.account === 'edit') openAccountModal();
      startNotificationPolling();
      if (route.view === "rooms") {
        void refreshRoomHelps();
        void refreshRoomTrades(isCurrent);
        const target = state.returnRoomFocus;
        state.returnRoomFocus = null;
        if (!state.selectedRoomId && target) {
          const row = [...elements.demandList.querySelectorAll("[data-room-id]")].find(item => item.dataset.roomId === target);
          (row || $("#contacts-button")).focus({ preventScroll: true });
        }
      }
    },
    contact: async (id) => { await loadData(); const demand = state.data.demands.find(d => d.id === id); if (!demand) throw new Error('任务不存在'); state.selectedDemandId = id;if(demand.status!=='matching'){const room=state.data.rooms.find(r=>r.demandId===id);if(room)return redesign.navigate({view:'rooms',room:room.id});throw new Error('该任务已关闭招募，你没有可继续的任务会话。可返回任务广场查看其他机会。');}openConversationChoice({ kind: 'accept', peerId: demand.buyerId, demandId: id }); },
    taskRooms: async (id) => { await loadData(); const room = state.data.rooms.find(r => r.demandId === id); await redesign.navigate({ view: 'rooms', ...(room ? { room: room.id } : {}) }); }
  });
  connectDeviceMonitor();
  try {
    if ((await api("/api/me/session")).user) {
      await loadData();
      await prepareChatIdentity();
    }
  } catch (error) {
    if (error.status !== 401) toast(`加载账号失败：${error.message}`, "error");
  }
  await redesign.start();
}

window.addEventListener("pageshow", () => {
  if (!deviceEvents || deviceEvents.readyState === EventSource.CLOSED) connectDeviceMonitor();
});

window.addEventListener("popstate", () => {
  if (redesign) return;
  restoreUrlState();
  if (state.data) render();
});

init();
