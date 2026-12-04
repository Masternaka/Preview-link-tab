// Chromium loads settings in its worker; Firefox lists it before this script.
if (typeof importScripts === "function") importScripts("settings.js");

// Firefox's browser namespace returns promises; its chrome namespace uses callbacks.
const extensionApi = typeof browser !== "undefined" ? browser : chrome;

const SIZE_MAP = {
  small: { width: 640, height: 360 },
  medium: { width: 960, height: 540 },
  large: { width: 1280, height: 720 }
};

const compactWindowIds = new Set();
const compactTabIds = new Set();
const CONTEXT_MENU_ID = "peek-preview-link";
const COMPACT_WINDOWS_STORAGE_KEY = "peekCompactWindows";
let compactWindowsQueue = Promise.resolve();
let siteSettingsQueue = Promise.resolve();
let settingsMutationQueue = Promise.resolve();
let readingPositionsQueue = Promise.resolve();
const READING_POSITIONS_KEY = "peekReadingPositions";
const readingPositionsMemory = { normal: [], private: [] };
const PAUSED_SITES_KEY = "peekPausedSites";
let settingsWindowQueue = Promise.resolve();

extensionApi.action.onClicked.addListener(tab => {
  openSettingsWindow(tab).catch(error => console.warn("Impossible d’ouvrir les paramètres", error));
});

function openSettingsWindow(tab) {
  const operation = settingsWindowQueue.then(() => createOrFocusSettingsWindow(tab));
  settingsWindowQueue = operation.catch(() => {});
  return operation;
}

// Chrome's spanning incognito mode cannot create an extension page in an
// incognito window from the shared worker; its settings page is opened in a
// normal window while keeping sourceTabId. Firefox keeps the source context.
const SETTINGS_INCOGNITO_POLICY = extensionApi.runtime.getURL("/").startsWith("moz-extension:")
  ? "source"
  : "normal";

async function createOrFocusSettingsWindow(tab) {
  const url = new URL(extensionApi.runtime.getURL("popup.html"));
  if (tab?.id != null) url.searchParams.set("sourceTabId", String(tab.id));
  const settingsIncognito = SETTINGS_INCOGNITO_POLICY === "source" ? Boolean(tab?.incognito) : false;
  const windows = await extensionApi.windows.getAll({ populate: true, windowTypes: ["popup"] });
  // Reuse this tab's settings without reloading its unsaved changes. Searching
  // real windows also works after the background service worker restarts.
  const existing = windows.find(item => item.incognito === settingsIncognito
    && item.tabs?.some(candidate => candidate.url === url.href || candidate.pendingUrl === url.href));
  if (existing) {
    return extensionApi.windows.update(existing.id, { focused: true, ...(existing.state === "minimized" ? { state: "normal" } : {}) });
  }

  const source = tab?.windowId != null
    ? await extensionApi.windows.get(tab.windowId)
    : await extensionApi.windows.getLastFocused();
  const display = await getDisplayForWindow(source).catch(() => null);
  const available = display || source;
  const width = Math.max(320, Math.min(1040, available.width - 48));
  const height = Math.max(300, Math.min(760, available.height - 48));
  const left = Math.min(available.left + available.width - width,
    Math.max(available.left, source.left + Math.round((source.width - width) / 2)));
  const top = Math.min(available.top + available.height - height,
    Math.max(available.top, source.top + Math.round((source.height - height) / 2)));
  return extensionApi.windows.create({
    url: url.href, type: "popup", focused: true,
    incognito: settingsIncognito, width, height, left, top
  });
}

extensionApi.runtime.onInstalled.addListener(() => {
  extensionApi.contextMenus.removeAll().then(() => {
    extensionApi.contextMenus.create({
      id: CONTEXT_MENU_ID,
      title: "Preview with Preview link tab",
      contexts: ["link"]
    });
  }).catch(error => console.warn("Impossible de créer le menu contextuel", error));
});

extensionApi.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId !== CONTEXT_MENU_ID || !info.linkUrl || !tab?.id) {
    return;
  }
  extensionApi.tabs
    .sendMessage(tab.id, {
      type: "PREVIEW_URL",
      url: info.linkUrl
    })
    .catch(() => {});
});

extensionApi.commands.onCommand.addListener(command => {
  if (command !== "preview-link") {
    return;
  }
  extensionApi.tabs.query({ active: true, currentWindow: true }).then(tabs => {
    const tabId = tabs[0]?.id;
    if (!tabId) {
      return;
    }
    return extensionApi.tabs.sendMessage(tabId, { type: "PREVIEW_HOVERED_LINK" });
  }).catch(() => {});
});

extensionApi.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.type === "GET_COMPACT_CONTEXT") {
    // Restore compact-window keyboard actions after navigation.
    // Only browser-supplied sender data can identify the compact window.
    const windowId = sender.tab?.windowId;
    if (windowId == null || (sender.frameId != null && sender.frameId !== 0)) {
      sendResponse({ ok: true, windowId: null });
      return true;
    }
    isCompactWindow(windowId)
      .then(compact => sendResponse({ ok: true, windowId: compact ? windowId : null }))
      .catch(() => sendResponse({ ok: false }));
    return true;
  }
  if (message?.type === "REPORT_PREVIEW_FRAME") {
    relayPreviewFrame(message, sender)
      .then(result => sendResponse({ ok: result?.ok === true }))
      .catch(() => sendResponse({ ok: false }));
    return true;
  }
  if (message?.type === "ESCAPE_FROM_FRAME") {
    const tabId = sender.tab?.id;
    if (!Number.isInteger(tabId) || !(sender.frameId > 0)) return false;
    extensionApi.tabs.sendMessage(tabId, {
      type: "FRAME_ESCAPE", requestId: message.requestId
    }, { frameId: 0 })
      .then(() => sendResponse({ ok: true }))
      .catch(() => sendResponse({ ok: false }));
    return true;
  }
  if (["GET_READING_POSITION", "SAVE_READING_POSITION"].includes(message?.type)) {
    const operation = readingPositionsQueue.then(() => handleReadingPosition(message, sender));
    readingPositionsQueue = operation.catch(() => {});
    operation.then(position => sendResponse({ ok: true, position }))
      .catch(() => sendResponse({ ok: false }));
    return true;
  }
  if (message?.type === "SET_DOMAIN_RULE") {
    const operation = queueSettingsMutation(() => setDomainRuleFromMessage(message, sender));
    operation.then(result => sendResponse({ ok: true, ...result }))
      .catch(error => sendResponse({ ok: false, error: error.message }));
    return true;
  }
  if (["GET_SITE_PAUSE", "SET_SITE_PAUSE"].includes(message?.type)) {
    const operation = siteSettingsQueue.then(() => handleSiteSettings(message, sender));
    siteSettingsQueue = operation.catch(() => {});
    operation.then(result => sendResponse({ ok: true, ...result }))
      .catch(error => sendResponse({ ok: false, error: error.message }));
    return true;
  }
  if (message?.type === "MUTATE_SETTINGS") {
    const operation = queueSettingsMutation(() => mutateSettings(message));
    operation.then(result => sendResponse({ ok: true, ...result }))
      .catch(error => sendResponse({ ok: false, error: error.message }));
    return true;
  }
  if (message?.type === "CLOSE_COMPACT_WINDOW") {
    closeCompactWindow(message, sender)
      .then(ok => sendResponse({ ok }))
      .catch(() => sendResponse({ ok: false }));
    return true;
  }

  if (message?.type === "OPEN_COMPACT_WINDOW") {
    if (!isHttpUrl(message.url)) {
      sendResponse({ ok: false });
      return true;
    }
    openCompactWindow(message, sender)
      .then(result => sendResponse({ ok: true, ...result }))
      .catch(() => sendResponse({ ok: false }));
    return true;
  }

  if (message?.type === "OPEN_URL_IN_TAB" && isHttpUrl(message.url)) {
    // Stay in the sender's window so a link opened from a private tab never
    // migrates to a normal window.
    const windowId = sender.tab?.windowId;
    extensionApi.tabs.create({ url: message.url, active: true, ...(windowId != null ? { windowId } : {}) })
      .then(() => sendResponse({ ok: true }))
      .catch(() => sendResponse({ ok: false }));
    return true;
  }

  return false;
});

async function relayPreviewFrame(message, sender) {
  const tabId = sender.tab?.id;
  if (!Number.isInteger(tabId) || !(sender.frameId > 0) ||
      typeof message.requestId !== "string" || !/^[a-f0-9]{32}$/.test(message.requestId) ||
      typeof message.url !== "string" || !isHttpUrl(message.url) || !isHttpUrl(sender.url)) {
    return;
  }
  const url = new URL(message.url);
  if (url.origin !== new URL(sender.url).origin) return;
  return extensionApi.tabs.sendMessage(tabId, {
    type: "PREVIEW_FRAME_REPORTED", requestId: message.requestId, url: url.href
  }, { frameId: 0 });
}

async function openCompactWindow(message, sender) {
  const sourceWindow = sender.tab?.windowId
    ? await extensionApi.windows.get(sender.tab.windowId)
    : null;
  const display = await getDisplayForWindow(sourceWindow).catch(() => null);
  const size = clampSize(message.settings, sourceWindow, display);
  const position = getPosition(message.settings, size, sourceWindow, display);

  const createdWindow = await extensionApi.windows.create({
    url: message.url,
    type: "popup",
    focused: true,
    // Only the browser-provided sender context may decide the window's
    // private mode; a message field cannot request a normal window instead.
    incognito: Boolean(sender.tab?.incognito),
    width: size.width,
    height: size.height,
    left: position.left,
    top: position.top
  });
  const windowId = createdWindow?.id;
  if (windowId) {
    compactWindowIds.add(windowId);
  }
  const tabId = createdWindow?.tabs?.[0]?.id;
  if (tabId) {
    compactTabIds.add(tabId);
    // The window is already open. Keep the in-memory registration if the
    // session write fails so callers do not open a duplicate tab.
    await rememberCompactWindow(windowId, tabId).catch(() => {});
  }
  return { windowId, tabId };
}

async function closeCompactWindow(message, sender) {
  const windowId = sender.tab?.windowId;
  if (sender.frameId !== 0 || windowId == null ||
      (message.windowId != null && message.windowId !== windowId) || !(await isCompactWindow(windowId))) {
    return false;
  }
  await extensionApi.windows.remove(windowId);
  compactWindowIds.delete(windowId);
  await forgetCompactWindow(windowId);
  return true;
}

extensionApi.windows.onRemoved.addListener(windowId => {
  compactWindowIds.delete(windowId);
  forgetCompactWindow(windowId).catch(() => {});
});

extensionApi.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (changeInfo.url || changeInfo.status === "complete") {
    updatePauseBadge(tab).catch(() => {});
  }
});

extensionApi.tabs.onRemoved.addListener(tabId => {
  compactTabIds.delete(tabId);
  forgetCompactTab(tabId).catch(() => {});
});

async function getCompactWindows() {
  if (!extensionApi.storage?.session) {
    return {};
  }
  const stored = await extensionApi.storage.session.get(COMPACT_WINDOWS_STORAGE_KEY);
  return stored[COMPACT_WINDOWS_STORAGE_KEY] || {};
}

async function setCompactWindows(windows) {
  if (extensionApi.storage?.session) {
    await extensionApi.storage.session.set({ [COMPACT_WINDOWS_STORAGE_KEY]: windows });
  }
}

function queueCompactWindowsUpdate(update) {
  // Keep the entire read/modify/write operation ordered, including removals
  // from browser events. A failed operation must not block later updates.
  const operation = compactWindowsQueue.then(update);
  compactWindowsQueue = operation.catch(() => {});
  return operation;
}

async function rememberCompactWindow(windowId, tabId) {
  if (!windowId || !tabId) {
    return;
  }
  return queueCompactWindowsUpdate(async () => {
    const windows = await getCompactWindows();
    windows[windowId] = tabId;
    await setCompactWindows(windows);
  });
}

async function isCompactWindow(windowId) {
  await compactWindowsQueue;
  if (compactWindowIds.has(windowId)) {
    return true;
  }
  const windows = await getCompactWindows();
  return Object.prototype.hasOwnProperty.call(windows, windowId);
}

async function isCompactTab(tabId) {
  await compactWindowsQueue;
  if (compactTabIds.has(tabId)) {
    return true;
  }
  const windows = await getCompactWindows();
  return Object.values(windows).includes(tabId);
}

async function forgetCompactWindow(windowId) {
  return queueCompactWindowsUpdate(async () => {
    const windows = await getCompactWindows();
    if (!Object.prototype.hasOwnProperty.call(windows, windowId)) {
      return;
    }
    const tabId = windows[windowId];
    delete windows[windowId];
    await setCompactWindows(windows);
    compactWindowIds.delete(windowId);
    compactTabIds.delete(tabId);
  });
}

async function forgetCompactTab(tabId) {
  return queueCompactWindowsUpdate(async () => {
    const windows = await getCompactWindows();
    const windowId = Object.keys(windows).find(id => windows[id] === tabId);
    if (windowId) {
      delete windows[windowId];
      await setCompactWindows(windows);
      compactWindowIds.delete(Number(windowId));
      compactTabIds.delete(tabId);
    }
  });
}

function isHttpUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

function clampSize(settings, sourceWindow, display) {
  const fallback = SIZE_MAP.medium;
  const sizeName = settings?.size || PEEK_DEFAULT_SETTINGS.size;
  const availableWidth = Math.max(520, (display?.width ?? sourceWindow?.width ?? 1280) - 48);
  const availableHeight = Math.max(420, (display?.height ?? sourceWindow?.height ?? 900) - 72);

  if (sizeName === "full" && display) {
    return {
      width: Math.min(display.width - 24, availableWidth),
      height: Math.min(display.height - 48, availableHeight)
    };
  }
  if (sizeName === "full" && sourceWindow) {
    return { width: availableWidth, height: availableHeight };
  }

  if (sizeName === "relative") {
    return {
      width: Math.min(Math.round((sourceWindow?.width ?? display?.width ?? 1280) * 0.75), availableWidth),
      height: Math.min(Math.round((sourceWindow?.height ?? display?.height ?? 900) * 0.75), availableHeight)
    };
  }

  const size = SIZE_MAP[sizeName] || fallback;
  if (sizeName === "custom") {
    return {
      width: Math.min(clampNumber(settings.customWidth, 320, 1800, fallback.width), availableWidth),
      height: Math.min(clampNumber(settings.customHeight, 240, 1200, fallback.height), availableHeight)
    };
  }
  return {
    width: Math.min(size.width, availableWidth),
    height: Math.min(size.height, availableHeight)
  };
}

function getPosition(settings, size, sourceWindow, display) {
  const screenBase = display || sourceWindow || {
    left: 0,
    top: 0,
    width: 1280,
    height: 900
  };

  return peekPanelScreenOrigin(settings, size.width, size.height, screenBase, sourceWindow);
}

async function getDisplayForWindow(sourceWindow) {
  if (!extensionApi.system?.display?.getInfo) {
    return null;
  }

  const displays = await extensionApi.system.display.getInfo();
  if (!displays.length) {
    return null;
  }

  return peekGetDisplayBounds(sourceWindow, displays);
}

function clampNumber(value, min, max, fallback) {
  const number = Number(value);
  if (!Number.isFinite(number)) {
    return fallback;
  }
  return Math.min(max, Math.max(min, Math.round(number)));
}


function pausedSiteKey(tab) {
  const hostname = isHttpUrl(tab?.url) ? normalizePeekHostname(new URL(tab.url).hostname) : "";
  if (!hostname) throw new Error("Cette action est disponible sur une page web.");
  return `${tab.incognito ? "private" : "normal"}:${hostname}`;
}

async function readPausedSiteKeys() {
  const stored = await extensionApi.storage.session.get(PAUSED_SITES_KEY);
  const keys = stored[PAUSED_SITES_KEY];
  const pausedSites = new Set();
  for (const key of Array.isArray(keys) ? keys : []) {
    const match = typeof key === "string" && key.match(/^(normal|private):(.+)$/);
    const hostname = match && normalizePeekHostname(match[2]);
    if (hostname) pausedSites.add(`${match[1]}:${hostname}`);
  }
  return pausedSites;
}

async function updatePauseBadge(tab, paused) {
  if (!extensionApi.action?.setBadgeText || tab?.id == null) return;
  if (paused == null) {
    paused = isHttpUrl(tab.url) && (await readPausedSiteKeys()).has(pausedSiteKey(tab));
  }
  await extensionApi.action.setBadgeText({ tabId: tab.id, text: paused ? "II" : "" });
  await extensionApi.action.setTitle({ tabId: tab.id, title: paused ? "Aperçu en pause sur ce site — cliquer pour réactiver" : "Preview link tab settings" });
}

function queueSettingsMutation(operation) {
  // Serialize the whole read/modify/write cycle. A failed mutation must not
  // block later ones, and every retry starts from the persisted state.
  const queued = settingsMutationQueue.then(operation);
  settingsMutationQueue = queued.catch(() => {});
  return queued;
}

async function readStoredSettings() {
  return cleanPeekSettings(await extensionApi.storage.local.get(PEEK_DEFAULT_SETTINGS));
}

async function mutateSettings(message, validateBeforeWrite) {
  const result = applySettingsMutation(await readStoredSettings(), message);
  if (!result.conflict) {
    if (validateBeforeWrite) await validateBeforeWrite();
    await extensionApi.storage.local.set(result.settings);
  }
  return result;
}

async function setDomainRuleFromMessage(message, sender) {
  if (!isHttpUrl(message.url)) throw new Error("Adresse de site invalide.");
  if (sender.frameId !== 0 || !Number.isInteger(sender.tab?.id) || !isHttpUrl(sender.url)) {
    throw new Error("Ouvrez cette action depuis un aperçu.");
  }
  const sourceUrl = new URL(sender.url).href;
  const hostname = normalizePeekHostname(new URL(message.url).hostname);
  const result = await mutateSettings({ domainRules: [{ domain: hostname, mode: message.mode }] }, async () => {
    const tab = await getSourceTab(sender.tab.id);
    if (!isHttpUrl(tab.url) || new URL(tab.url).href !== sourceUrl ||
        (tab.pendingUrl && (!isHttpUrl(tab.pendingUrl) || new URL(tab.pendingUrl).href !== sourceUrl))) {
      throw new Error("La page d’origine a changé.");
    }
  });
  return { domainRules: result.settings.domainRules, hostname };
}

async function getSourceTab(tabId) {
  if (!Number.isInteger(tabId)) throw new Error("Ouvrez cette action depuis un onglet.");
  let tab;
  try {
    tab = await extensionApi.tabs.get(tabId);
  } catch {
    throw new Error("L’onglet d’origine a été fermé.");
  }
  if (!tab) throw new Error("L’onglet d’origine a été fermé.");
  return tab;
}

async function handleSiteSettings(message, sender) {
  const tabId = sender.tab?.id ?? message.tabId;
  const pausedSites = await readPausedSiteKeys();
  const tab = await getSourceTab(tabId);
  const key = pausedSiteKey(tab);
  const hostname = normalizePeekHostname(new URL(tab.url).hostname);
  if (message.type === "SET_SITE_PAUSE") {
    if (typeof message.paused !== "boolean") throw new Error("État de pause invalide.");
    if (normalizePeekHostname(message.expectedHostname) !== hostname ||
        (tab.pendingUrl && (!isHttpUrl(tab.pendingUrl) || normalizePeekHostname(new URL(tab.pendingUrl).hostname) !== hostname))) {
      throw new Error("Le site d’origine a changé.");
    }
    message.paused ? pausedSites.add(key) : pausedSites.delete(key);
    await extensionApi.storage.session.set({ [PAUSED_SITES_KEY]: [...pausedSites] });
    const tabs = await extensionApi.tabs.query({});
    await Promise.allSettled(tabs.filter(item => isHttpUrl(item.url) && pausedSiteKey(item) === key).map(async item => {
      await updatePauseBadge(item, message.paused).catch(() => {});
      await extensionApi.tabs.sendMessage(item.id, {
        type: "SITE_PAUSE_CHANGED", hostname, paused: message.paused
      });
    }));
  }
  const paused = pausedSites.has(key);
  await updatePauseBadge(tab, paused).catch(() => {});
  return { paused, hostname };
}

// Session-only, bounded storage. Never use a website's localStorage, and keep
// private-window positions separate from the normal browsing session.
async function handleReadingPosition(message, sender) {
  if (!(sender?.frameId > 0) || !isHttpUrl(message.url) || message.url.length > 8192) throw new Error("Page invalide");
  const url = new URL(message.url);
  if (!sender.url || new URL(sender.url).origin !== url.origin) throw new Error("Origine invalide");
  const partition = sender.tab?.incognito ? "private" : "normal";
  const key = `${READING_POSITIONS_KEY}:${partition}`;
  const storage = extensionApi.storage.session;
  const stored = storage ? (await storage.get(key))[key] : readingPositionsMemory[partition];
  const now = Date.now();
  let entries = (Array.isArray(stored) ? stored : []).filter(item => item && typeof item.url === "string"
    && Number.isFinite(item.x) && Number.isFinite(item.y) && item.time > now - 86400000);
  if (message.type === "GET_READING_POSITION") {
    const entry = entries.find(item => item.url === url.href);
    return entry ? { x: entry.x, y: entry.y } : null;
  }
  if (![message.x, message.y].every(value => Number.isFinite(value) && value >= 0 && value <= 10000000)) throw new Error("Position invalide");
  entries = entries.filter(item => item.url !== url.href);
  entries.push({ url: url.href, x: message.x, y: message.y, time: now });
  entries = entries.slice(-100);
  if (storage) await storage.set({ [key]: entries });
  else readingPositionsMemory[partition] = entries;
  return null;
}
