const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

function storageHarness(initial = {}) {
  let windows = structuredClone(initial);
  let failNextWrite = false;
  return {
    snapshot: () => structuredClone(windows),
    failNextWrite() { failNextWrite = true; },
    session: {
      async get(key) {
        // Return a copy, just like Chrome: concurrent reads must not share data.
        const snapshot = structuredClone(windows);
        await new Promise(resolve => setImmediate(resolve));
        return { [key]: snapshot };
      },
      async set(value) {
        await new Promise(resolve => setImmediate(resolve));
        if (failNextWrite) {
          failNextWrite = false;
          throw new Error('storage unavailable');
        }
        windows = structuredClone(value.peekCompactWindows);
      }
    }
  };
}

function loadWorker(storage, { firefox = false, chromeAlias = false } = {}) {
  const event = () => ({ addListener(listener) { this.listener = listener; } });
  let nextWindow = 10;
  const sent = [];
  const createdWindows = [];
  const chrome = {
    storage: { session: storage.session },
    runtime: { onInstalled: event(), onMessage: event(), getURL: name =>
      new URL(name, firefox ? 'moz-extension://test/' : 'chrome-extension://test/').href },
    action: { onClicked: event() },
    contextMenus: { onClicked: event() },
    commands: { onCommand: event() },
    windows: {
      onRemoved: event(),
      async get(id) {
        return { id, left: 0, top: 0, width: 1400, height: 900 };
      },
      async create(options) {
        createdWindows.push(options);
        const id = nextWindow++;
        return { id, tabs: [{ id: id * 10 }] };
      },
      async remove(id) {
        chrome.tabs.onRemoved.listener(id * 10);
        chrome.windows.onRemoved.listener(id);
      }
    },
    tabs: {
      onRemoved: event(), onUpdated: event(),
      async sendMessage(id, message) { sent.push({ id, ...message }); }
    }
  };
  const globals = firefox ? { browser: chrome, URL } : { chrome, URL };
  if (chromeAlias) globals.browser = chrome;
  const context = vm.createContext(globals);
  const loadScript = name => vm.runInContext(
    fs.readFileSync(path.join(__dirname, '..', '..', name), 'utf8'), context
  );
  if (firefox) loadScript('settings.js');
  else context.importScripts = loadScript;
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', '..', 'background.js'), 'utf8'), context);
  return { api: context, chrome, sent, createdWindows };
}

const request = { url: 'https://example.com/', settings: { size: 'medium', position: 'center' } };

function settingsWindowHarness(source, workArea, options) {
  const worker = loadWorker(storageHarness(), options);
  const windows = [];
  const creations = [];
  const updates = [];
  worker.chrome.windows.get = async () => source;
  worker.chrome.windows.getAll = async () => windows;
  worker.chrome.windows.create = async options => {
    creations.push(options);
    const window = { ...options, id: 20 + windows.length, tabs: [{ url: options.url }] };
    windows.push(window);
    return window;
  };
  worker.chrome.windows.update = async (id, options) => {
    updates.push({ id, ...options });
    return Object.assign(windows.find(window => window.id === id), options);
  };
  if (workArea) worker.chrome.system = { display: { getInfo: async () => [{ workArea }] } };
  return { ...worker, windows, creations, updates };
}

test('les paramètres s’ouvrent centrés sur le navigateur avec le contexte de l’onglet', async () => {
  const worker = settingsWindowHarness({ left: 100, top: 50, width: 1400, height: 900 });
  await worker.api.openSettingsWindow({ id: 12, windowId: 7 });
  const options = worker.creations[0];
  assert.equal(options.width, 1040);
  assert.equal(options.height, 760);
  assert.equal(options.left, 280);
  assert.equal(options.top, 120);
  assert.equal(options.url, 'chrome-extension://test/popup.html?sourceTabId=12');
  assert.equal(options.type, 'popup');
});

test('les paramètres restent dans la zone utilisable d’un petit écran secondaire', async () => {
  const workArea = { left: -640, top: 0, width: 640, height: 480 };
  const worker = settingsWindowHarness({ left: -620, top: 10, width: 620, height: 450 }, workArea);
  await worker.api.openSettingsWindow({ id: 12, windowId: 7 });
  const options = worker.creations[0];
  assert.equal(options.width, 592);
  assert.equal(options.height, 432);
  assert.ok(options.left >= workArea.left);
  assert.ok(options.top >= workArea.top);
  assert.ok(options.left + options.width <= 0);
  assert.ok(options.top + options.height <= 480);
});

test('une fenêtre compacte reprend le contexte privé de l’onglet émetteur', async () => {
  const { api, createdWindows } = loadWorker(storageHarness());
  await api.openCompactWindow(request, { tab: { incognito: true, windowId: 7 } });
  assert.equal(createdWindows[0].incognito, true);
  assert.equal(createdWindows[0].url, request.url);
  await api.openCompactWindow(request, { tab: { incognito: false, windowId: 7 } });
  assert.equal(createdWindows[1].incognito, false);
  await api.openCompactWindow(request, {});
  assert.equal(createdWindows[2].incognito, false);
});

test('le message ne peut pas imposer une fenêtre compacte normale depuis un onglet privé', async () => {
  const { api, createdWindows } = loadWorker(storageHarness());
  await api.openCompactWindow({ ...request, incognito: false }, { tab: { incognito: true } });
  assert.equal(createdWindows[0].incognito, true);
});

test('un refus de fenêtre compacte privée n’ouvre pas de fenêtre normale de secours', async () => {
  const { chrome, createdWindows } = loadWorker(storageHarness());
  let attempts = 0;
  chrome.windows.create = async options => {
    attempts++;
    createdWindows.push(options);
    throw new Error('private window refused');
  };
  const response = await new Promise(resolve => {
    chrome.runtime.onMessage.listener(
      { type: 'OPEN_COMPACT_WINDOW', url: request.url, settings: request.settings },
      { tab: { incognito: true } },
      resolve
    );
  });
  assert.equal(response.ok, false);
  assert.equal(attempts, 1);
  assert.equal(createdWindows[0].incognito, true);
});

test('les paramètres d’un onglet privé Chrome s’ouvrent dans une fenêtre normale avec le bon sourceTabId', async () => {
  const worker = settingsWindowHarness({ left: 100, top: 50, width: 1400, height: 900 }, null, { chromeAlias: true });
  await worker.api.openSettingsWindow({ id: 12, windowId: 7, incognito: true });
  assert.equal(worker.creations[0].incognito, false);
  assert.equal(worker.creations[0].url, 'chrome-extension://test/popup.html?sourceTabId=12');
  assert.equal(worker.creations[0].type, 'popup');
  worker.windows[0].tabs[0] = { url: worker.creations[0].url };
  await worker.api.openSettingsWindow({ id: 12, windowId: 7, incognito: true });
  assert.equal(worker.creations.length, 1, 'la fenêtre normale existante est réutilisée');
  assert.equal(worker.updates.length, 1);
});

test('le rapport d’une iframe reste dans le même onglet et vise le document principal', async () => {
  const { chrome } = loadWorker(storageHarness());
  const calls = [];
  chrome.tabs.sendMessage = async (...args) => { calls.push(structuredClone(args)); return { ok: true }; };
  const request = { type: 'REPORT_PREVIEW_FRAME', requestId: '1'.repeat(32), url: 'https://preview.example/article?state=1' };
  const sender = { tab: { id: 12 }, frameId: 3, url: 'https://preview.example/article' };
  const report = context => new Promise(resolve => chrome.runtime.onMessage.listener(request, context, resolve));
  assert.equal((await report({ ...sender, frameId: 0 })).ok, false);
  assert.equal((await report({ ...sender, url: 'https://other.example/' })).ok, false);
  assert.equal(calls.length, 0);
  assert.equal((await report(sender)).ok, true);
  assert.deepEqual(calls, [[12, {
    type: 'PREVIEW_FRAME_REPORTED', requestId: request.requestId, url: request.url
  }, { frameId: 0 }]]);
});

test('les paramètres Firefox conservent le contexte privé de l’onglet source', async () => {
  const worker = settingsWindowHarness({ left: 0, top: 0, width: 1400, height: 900 }, null, { firefox: true });
  await worker.api.openSettingsWindow({ id: 12, windowId: 7, incognito: true });
  assert.equal(worker.creations[0].incognito, true);
  assert.equal(worker.creations[0].url, 'moz-extension://test/popup.html?sourceTabId=12');
});

test('deux onglets sources distincts gardent chacun leur fenêtre de paramètres', async () => {
  const worker = settingsWindowHarness({ left: 0, top: 0, width: 1400, height: 900 });
  await worker.api.openSettingsWindow({ id: 12, windowId: 7 });
  await worker.api.openSettingsWindow({ id: 13, windowId: 7 });
  assert.deepEqual(worker.creations.map(item => item.url), [
    'chrome-extension://test/popup.html?sourceTabId=12',
    'chrome-extension://test/popup.html?sourceTabId=13'
  ]);
});

test('des clics répétés réutilisent les paramètres sans recharger les changements en cours', async () => {
  const worker = settingsWindowHarness({ left: 0, top: 0, width: 1400, height: 900 });
  const tab = { id: 12, windowId: 7 };
  await Promise.all([worker.api.openSettingsWindow(tab), worker.api.openSettingsWindow(tab)]);
  assert.equal(worker.creations.length, 1);
  assert.equal(worker.updates.length, 1);
  worker.windows[0].tabs[0] = { pendingUrl: worker.creations[0].url };
  await worker.api.openSettingsWindow(tab);
  assert.equal(worker.creations.length, 1, 'une page encore en chargement est réutilisée');
  worker.windows[0].state = 'minimized';
  const restarted = loadWorker(storageHarness());
  Object.assign(restarted.chrome.windows, worker.chrome.windows);
  await restarted.api.openSettingsWindow(tab);
  assert.equal(worker.creations.length, 1);
  assert.equal(worker.updates.at(-1).state, 'normal');
});

test('deux ouvertures simultanées restent reconnues après redémarrage du worker', async () => {
  const storage = storageHarness();
  const { api } = loadWorker(storage);
  await Promise.all([api.openCompactWindow(request, {}), api.openCompactWindow(request, {})]);
  assert.deepEqual(storage.snapshot(), { 10: 100, 11: 110 });
  const restarted = loadWorker(storage);
  for (const [windowId, tabId] of [[10, 100], [11, 110]]) {
    assert.equal(await restarted.api.isCompactWindow(windowId), true);
    assert.equal(await restarted.api.isCompactTab(tabId), true);
  }
  assert.equal(await restarted.api.isCompactWindow(99), false);
});

test('une fenêtre compacte déjà créée reste un succès si son inscription en session échoue', async () => {
  const storage = storageHarness();
  const { api, chrome, createdWindows } = loadWorker(storage);
  storage.failNextWrite();
  const sender = { tab: { windowId: 7, incognito: true } };
  const opened = await new Promise(resolve => chrome.runtime.onMessage.listener(
    { type: 'OPEN_COMPACT_WINDOW', ...request }, sender, resolve
  ));
  assert.equal(opened.ok, true);
  assert.equal(createdWindows.length, 1);
  assert.equal(createdWindows[0].incognito, true);
  assert.equal(await api.isCompactWindow(opened.windowId), true);
  assert.equal(await api.isCompactTab(opened.tabId), true);
  assert.deepEqual(storage.snapshot(), {});
});

test('une page prête retrouve sa fenêtre compacte après redirection et redémarrage du worker', async () => {
  for (const firefox of [false, true]) {
    const storage = storageHarness();
    const worker = loadWorker(storage, { firefox });
    await worker.api.openCompactWindow(request, { tab: { windowId: 7, incognito: true } });
    // No activation push is delivered to the new document. Session storage is
    // the sole source of truth in the restarted worker, including private tabs.
    const restarted = loadWorker(storage, { firefox });
    const response = await new Promise(resolve => {
      assert.equal(restarted.chrome.runtime.onMessage.listener(
        { type: 'GET_COMPACT_CONTEXT' }, { tab: { id: 100, windowId: 10, incognito: true }, frameId: 0 }, resolve
      ), true);
    });
    assert.equal(response.ok, true);
    assert.equal(response.windowId, 10);
  }
});

test('le contexte compact ignore les identifiants fournis par le message et les sous-frames', async () => {
  const worker = loadWorker(storageHarness({ 10: 100 }));
  for (const sender of [{}, { tab: { id: 1, windowId: 7 }, frameId: 0 }, { tab: { id: 100, windowId: 10 }, frameId: 3 }]) {
    const response = await new Promise(resolve => worker.chrome.runtime.onMessage.listener(
      { type: 'GET_COMPACT_CONTEXT', windowId: 10, tabId: 100 }, sender, resolve
    ));
    assert.equal(response.ok, true);
    assert.equal(response.windowId, null);
  }
});

test('suppression et ajout simultanés ne perdent aucune mise à jour', async () => {
  const storage = storageHarness({ 1: 101, 2: 202 });
  const { api } = loadWorker(storage);
  await Promise.all([
    api.forgetCompactWindow(1),
    api.rememberCompactWindow(3, 303),
    api.forgetCompactTab(202)
  ]);
  assert.deepEqual(storage.snapshot(), { 3: 303 });
});

test('les événements de fermeture et la fermeture explicite sont idempotents', async () => {
  const storage = storageHarness();
  const { api, chrome } = loadWorker(storage);
  await Promise.all([api.openCompactWindow(request, {}), api.openCompactWindow(request, {})]);
  await Promise.all([
    api.closeCompactWindow({ windowId: 10 }, { tab: { windowId: 10 }, frameId: 0 }),
    api.closeCompactWindow({ windowId: 11 }, { tab: { windowId: 11 }, frameId: 0 })
  ]);
  // A late duplicate removal must not resurrect either entry.
  chrome.windows.onRemoved.listener(10);
  assert.equal(await api.isCompactWindow(10), false);
  assert.equal(await api.isCompactTab(100), false);
  assert.equal(await api.isCompactWindow(11), false);
  assert.equal(await api.isCompactTab(110), false);
  assert.deepEqual(storage.snapshot(), {});
});

test('Échap depuis une iframe est relayé au document principal de son propre onglet', async () => {
  const { chrome } = loadWorker(storageHarness());
  const calls = [];
  chrome.tabs.sendMessage = async (...args) => { calls.push(structuredClone(args)); };
  const request = { type: 'ESCAPE_FROM_FRAME', requestId: null, tabId: 42 };
  const listener = chrome.runtime.onMessage.listener;
  assert.equal(listener(request, { tab: { id: 100 }, frameId: 0 }, () => {}), false);
  assert.equal(listener(request, { frameId: 3 }, () => {}), false);
  assert.equal(calls.length, 0);
  const response = await new Promise(resolve => listener(request, { tab: { id: 100 }, frameId: 3 }, resolve));
  assert.equal(response.ok, true);
  assert.deepEqual(calls, [[100, { type: 'FRAME_ESCAPE', requestId: null }, { frameId: 0 }]]);
});

test('la fermeture compacte exige le document principal de la fenêtre concernée', async () => {
  const { api, chrome } = loadWorker(storageHarness({ 10: 100, 11: 110 }));
  const removed = [];
  chrome.windows.remove = async windowId => { removed.push(windowId); };
  const fromCompact = { tab: { windowId: 10 }, frameId: 0 };
  assert.equal(await api.closeCompactWindow({ windowId: 11 }, fromCompact), false);
  assert.equal(await api.closeCompactWindow({ windowId: 10 }, { ...fromCompact, frameId: 2 }), false);
  assert.equal(await api.closeCompactWindow({ windowId: 10 }, { tab: { windowId: 7 }, frameId: 0 }), false);
  assert.equal(await api.closeCompactWindow({ windowId: 10 }, fromCompact), true);
  assert.deepEqual(removed, [10]);
});

test('la lecture attend les ajouts et suppressions déjà en cours', async () => {
  const storage = storageHarness();
  const { api } = loadWorker(storage);
  const add = api.rememberCompactWindow(1, 101);
  assert.equal(await api.isCompactTab(101), true);
  await add;
  const remove = api.forgetCompactWindow(1);
  assert.equal(await api.isCompactWindow(1), false);
  await remove;
});

test('une erreur de stockage est propagée sans bloquer les mises à jour suivantes', async () => {
  const storage = storageHarness({ 1: 101 });
  const { api } = loadWorker(storage);
  storage.failNextWrite();
  const failed = api.rememberCompactWindow(2, 202);
  const next = api.rememberCompactWindow(3, 303);
  await assert.rejects(failed, /storage unavailable/);
  await next;
  assert.deepEqual(storage.snapshot(), { 1: 101, 3: 303 });
});

test('la suppression par fenêtre ou onglet nettoie les deux caches', async () => {
  const storage = storageHarness();
  const { api, chrome } = loadWorker(storage);
  await api.openCompactWindow(request, {});
  chrome.tabs.onRemoved.listener(100);
  assert.equal(await api.isCompactWindow(10), false);
  assert.equal(await api.isCompactTab(100), false);
  await api.openCompactWindow(request, {});
  chrome.windows.onRemoved.listener(11);
  assert.equal(await api.isCompactWindow(11), false);
  assert.equal(await api.isCompactTab(110), false);
});

test('ouvrir dans un onglet reste dans la fenêtre privée de l’onglet émetteur', async () => {
  const { chrome } = loadWorker(storageHarness());
  const created = [];
  chrome.tabs.create = async options => { created.push(options); return { id: 1 }; };
  const send = sender => new Promise(resolve => {
    chrome.runtime.onMessage.listener({ type: 'OPEN_URL_IN_TAB', url: 'https://example.com/' }, sender, resolve);
  });
  assert.equal((await send({ tab: { id: 7, windowId: 3, incognito: true } })).ok, true);
  assert.deepEqual(JSON.parse(JSON.stringify(created[0])), { url: 'https://example.com/', active: true, windowId: 3 });
  assert.equal((await send({})).ok, true);
  assert.equal(created[1].windowId, undefined);
});

test('le worker ignore une ancienne demande de vue partagée sans ouvrir d’onglet', () => {
  const { chrome } = loadWorker(storageHarness());
  chrome.tabs.create = async () => assert.fail('aucun onglet pour une fonction retirée');
  chrome.tabs.createSplit = async () => assert.fail('aucun appel natif pour une fonction retirée');
  const handled = chrome.runtime.onMessage.listener(
    { type: 'OPEN_URL_IN_SPLIT_VIEW', url: 'https://example.com/' },
    { tab: { id: 42 } }, () => assert.fail('aucune réussite pour ce message retiré')
  );
  assert.equal(handled, false);
});

const previewSource = { tab: { id: 1 }, frameId: 0, url: 'https://example.com/a' };

function siteHarness(options) {
  const worker = loadWorker(storageHarness(), options);
  const session = {};
  const local = { domainRules: 'other.example = overlay' };
  const tabs = [
    { id: 1, url: 'https://example.com/a', incognito: false },
    { id: 2, url: 'https://example.com/b', incognito: false },
    { id: 3, url: 'https://sub.example.com/', incognito: false },
    { id: 4, url: 'https://example.com/', incognito: true },
    { id: 5, url: 'chrome://settings/', incognito: false }
  ];
  const area = store => ({
    async get() { await new Promise(resolve => setImmediate(resolve)); return structuredClone(store); },
    async set(value) { await new Promise(resolve => setImmediate(resolve)); Object.assign(store, structuredClone(value)); }
  });
  const configure = chrome => {
    chrome.storage.session = area(session);
    chrome.storage.local = area(local);
    chrome.tabs.get = async id => tabs.find(tab => tab.id === id);
    chrome.tabs.query = async () => tabs;
  };
  configure(worker.chrome);
  const message = (data, sender = {}) => new Promise(resolve => {
    assert.equal(worker.chrome.runtime.onMessage.listener(data, sender, resolve), true);
  });
  return { ...worker, local, session, tabs, configure, message };
}

test('la pause se propage aux onglets du même site et survit au redémarrage du worker', async () => {
  const { chrome, sent, message, configure } = siteHarness();
  const result = await message({ type: 'SET_SITE_PAUSE', tabId: 1, expectedHostname: 'example.com', paused: true });
  assert.equal(result.ok, true);
  assert.equal(result.paused, true);
  assert.deepEqual(sent.map(item => item.id), [1, 2]);
  const restarted = loadWorker(storageHarness());
  configure(restarted.chrome);
  const state = await restarted.api.handleSiteSettings({ type: 'GET_SITE_PAUSE', tabId: 2 }, {});
  assert.equal(state.paused, true);
  assert.equal((await message({ type: 'GET_SITE_PAUSE', tabId: 3 })).paused, false);
  assert.equal((await message({ type: 'GET_SITE_PAUSE', tabId: 4 })).paused, false);
  await message({ type: 'SET_SITE_PAUSE', tabId: 1, expectedHostname: 'example.com', paused: false });
  assert.equal((await message({ type: 'GET_SITE_PAUSE', tabId: 2 })).paused, false);
  assert.equal((await message({ type: 'GET_SITE_PAUSE', tabId: 5 })).ok, false);
  // Content scripts must act on their own tab, not a supplied alternate tab ID.
  assert.equal((await message({ type: 'GET_SITE_PAUSE', tabId: 1 }, { tab: { id: 3 } })).hostname, 'sub.example.com');
});

test('la pause d’un site privé reste séparée de la pause normale du même domaine', async () => {
  const { message } = siteHarness();
  await message({ type: 'SET_SITE_PAUSE', tabId: 4, expectedHostname: 'example.com', paused: true });
  assert.equal((await message({ type: 'GET_SITE_PAUSE', tabId: 4 })).paused, true);
  assert.equal((await message({ type: 'GET_SITE_PAUSE', tabId: 1 })).paused, false);
  await message({ type: 'SET_SITE_PAUSE', tabId: 1, expectedHostname: 'example.com', paused: true });
  assert.equal((await message({ type: 'GET_SITE_PAUSE', tabId: 4 })).paused, true);
  await message({ type: 'SET_SITE_PAUSE', tabId: 4, expectedHostname: 'example.com', paused: false });
  assert.equal((await message({ type: 'GET_SITE_PAUSE', tabId: 1 })).paused, true);
});

test('une pause demandée pour un onglet disparu échoue sans toucher un autre onglet', async () => {
  const { message, sent } = siteHarness();
  const response = await message({ type: 'SET_SITE_PAUSE', tabId: 999, expectedHostname: 'example.com', paused: true });
  assert.equal(response.ok, false);
  assert.match(response.error, /fermé/);
  assert.deepEqual(sent, []);
});

test('les changements de pause concurrents ne perdent pas de site', async () => {
  const { message } = siteHarness();
  await Promise.all([
    message({ type: 'SET_SITE_PAUSE', tabId: 1, expectedHostname: 'example.com', paused: true }),
    message({ type: 'SET_SITE_PAUSE', tabId: 3, expectedHostname: 'sub.example.com', paused: true })
  ]);
  assert.equal((await message({ type: 'GET_SITE_PAUSE', tabId: 1 })).paused, true);
  assert.equal((await message({ type: 'GET_SITE_PAUSE', tabId: 3 })).paused, true);
});

test('les règles rapides sont fusionnées avec les dernières règles enregistrées', async () => {
  const { message, local } = siteHarness();
  await Promise.all([
    message({ type: 'SET_DOMAIN_RULE', url: 'https://example.com/path', mode: 'compact' }, previewSource),
    message({ type: 'SET_DOMAIN_RULE', url: 'https://sub.example.com/', mode: 'overlay' }, previewSource)
  ]);
  assert.match(local.domainRules, /other.example = overlay/);
  assert.match(local.domainRules, /example.com = compact/);
  assert.match(local.domainRules, /sub.example.com = overlay/);
  await message({ type: 'SET_DOMAIN_RULE', url: 'https://sub.example.com/', mode: 'default' }, previewSource);
  assert.doesNotMatch(local.domainRules, /sub.example/);
  assert.equal((await message({ type: 'SET_DOMAIN_RULE', url: 'javascript:alert(1)', mode: 'blocked' }, previewSource)).ok, false);
});

test('la pause reconnaît les anciennes clés pointées et conserve la séparation privée', async () => {
  const { api, chrome, message, session, tabs, sent } = siteHarness();
  tabs[1].url = 'https://example.com./article';
  tabs[3].url = 'https://example.com./';
  session.peekPausedSites = ['normal:example.com.', 'normal:example.com', 'private:example.com.', 'private:[::1]'];
  assert.equal((await message({ type: 'GET_SITE_PAUSE', tabId: 1 })).paused, true);
  assert.equal((await message({ type: 'GET_SITE_PAUSE', tabId: 2 })).paused, true);
  let badge;
  chrome.action.setBadgeText = async details => { badge = details.text; };
  chrome.action.setTitle = async () => {};
  await api.updatePauseBadge(tabs[1]);
  assert.equal(badge, 'II');
  const unpause = await message({ type: 'SET_SITE_PAUSE', tabId: 2, expectedHostname: 'example.com.', paused: false });
  assert.equal(unpause.ok, true);
  assert.equal(unpause.hostname, 'example.com');
  assert.deepEqual(session.peekPausedSites, ['private:example.com', 'private:[::1]']);
  assert.deepEqual(sent.map(item => item.id), [1, 2]);
  assert.equal((await message({ type: 'GET_SITE_PAUSE', tabId: 4 })).paused, true);
});

test('une règle rapide vérifie encore la page source après la lecture des préférences', async () => {
  for (const change of ['fermeture', 'navigation', 'navigation en cours']) {
    const { chrome, message, local, tabs } = siteHarness();
    const get = chrome.storage.local.get;
    let unblock;
    const readStarted = new Promise(resolve => {
      chrome.storage.local.get = (...args) => new Promise(done => {
        unblock = () => done(get(...args));
        resolve();
      });
    });
    const saving = message({ type: 'SET_DOMAIN_RULE', url: 'https://target.example/', mode: 'compact' }, previewSource);
    await readStarted;
    if (change === 'fermeture') tabs.shift();
    else if (change === 'navigation') tabs[0].url = 'https://example.com/another-page';
    else tabs[0].pendingUrl = 'https://other.example/';
    unblock();
    assert.equal((await saving).ok, false, change);
    assert.equal(local.domainRules, 'other.example = overlay', change);
  }
});

test('une règle rapide exige un onglet source principal et vise le domaine prévisualisé', async () => {
  const { message, local } = siteHarness();
  const rule = { type: 'SET_DOMAIN_RULE', url: 'https://target.example/path', mode: 'compact' };
  assert.equal((await message({ ...rule, tabId: 1 })).ok, false);
  assert.equal((await message(rule, { ...previewSource, frameId: 2 })).ok, false);
  assert.equal((await message(rule, previewSource)).ok, true);
  assert.equal(local.domainRules, 'other.example = overlay\ntarget.example = compact');
});

test('une ancienne commande de pause refuse un onglet arrivé sur un autre domaine', async () => {
  const { message, session, tabs } = siteHarness();
  const pause = { type: 'SET_SITE_PAUSE', tabId: 1, expectedHostname: 'example.com', paused: true };
  tabs[0].pendingUrl = 'https://other.example/';
  assert.equal((await message(pause)).ok, false);
  tabs[0].url = tabs[0].pendingUrl;
  delete tabs[0].pendingUrl;
  assert.equal((await message(pause)).ok, false);
  assert.equal(session.peekPausedSites, undefined);
});

test('un échec de stockage de pause ou de règle est signalé et ne bloque pas la suite', async () => {
  const { chrome, message, configure } = siteHarness();
  chrome.storage.session.set = async () => { throw new Error('storage failed'); };
  assert.equal((await message({ type: 'SET_SITE_PAUSE', tabId: 1, expectedHostname: 'example.com', paused: true })).ok, false);
  configure(chrome);
  assert.equal((await message({ type: 'GET_SITE_PAUSE', tabId: 1 })).paused, false);
  chrome.storage.local.set = async () => { throw new Error('storage failed'); };
  assert.equal((await message({ type: 'SET_DOMAIN_RULE', url: 'https://example.com/', mode: 'compact' }, previewSource)).ok, false);
  configure(chrome);
  assert.equal((await message({ type: 'SET_DOMAIN_RULE', url: 'https://example.com/', mode: 'compact' }, previewSource)).ok, true);
});

test('Firefox : scripts sans importScripts, paramètres et fenêtres compactes sur l’écran source', async () => {
  const source = { left: -1600, top: 100, width: 1400, height: 900 };
  const worker = settingsWindowHarness(source, null, { firefox: true });
  assert.equal(worker.api.importScripts, undefined);
  assert.equal(worker.api.chrome, undefined);
  await worker.api.openSettingsWindow({ id: 12, windowId: 7 });
  assert.equal(worker.creations[0].url, 'moz-extension://test/popup.html?sourceTabId=12');
  assert.equal(worker.creations[0].left, -1420);
  for (const position of ['topLeft', 'topRight', 'bottomLeft', 'bottomRight', 'center']) {
    await worker.api.openCompactWindow({
      ...request, settings: { size: 'full', position }
    }, { tab: { windowId: 7 } });
    const created = worker.creations.at(-1);
    assert.equal(created.width, 1352);
    assert.equal(created.height, 828);
    assert.ok(created.left >= source.left);
    assert.ok(created.top >= source.top);
    assert.ok(created.left + created.width <= source.left + source.width);
    assert.ok(created.top + created.height <= source.top + source.height);
  }
});

test('Firefox : le menu contextuel et la commande utilisent les API à promesses', async () => {
  const { chrome: api, sent } = loadWorker(storageHarness(), { firefox: true });
  const menus = [];
  api.contextMenus.removeAll = async () => {};
  api.contextMenus.create = options => { menus.push(options); return options.id; };
  api.tabs.query = async () => [{ id: 42 }];
  api.runtime.onInstalled.listener();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(menus[0].id, 'peek-preview-link');
  api.contextMenus.onClicked.listener({ menuItemId: menus[0].id, linkUrl: request.url }, { id: 42 });
  api.commands.onCommand.listener('preview-link');
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(sent.map(item => item.type), ['PREVIEW_URL', 'PREVIEW_HOVERED_LINK']);

});

test('Firefox : pause de site, règles et stockage de session après redémarrage', async () => {
  const worker = siteHarness({ firefox: true });
  assert.equal((await worker.message({ type: 'SET_SITE_PAUSE', tabId: 1, expectedHostname: 'example.com', paused: true })).ok, true);
  assert.deepEqual(worker.sent.map(item => item.id), [1, 2]);
  const restarted = loadWorker(storageHarness(), { firefox: true });
  worker.configure(restarted.chrome);
  assert.equal((await restarted.api.handleSiteSettings({ type: 'GET_SITE_PAUSE', tabId: 2 }, {})).paused, true);
  assert.equal((await restarted.api.handleSiteSettings({ type: 'GET_SITE_PAUSE', tabId: 4 }, {})).paused, false);
  await worker.message({ type: 'SET_DOMAIN_RULE', url: request.url, mode: 'compact' }, previewSource);
  assert.match(worker.local.domainRules, /example.com = compact/);
});

function localArea(initial = {}) {
  let data = structuredClone(initial);
  let failNext = false;
  return {
    snapshot: () => structuredClone(data),
    failNextWrite() { failNext = true; },
    async get(defaults) {
      await new Promise(resolve => setImmediate(resolve));
      const values = defaults && typeof defaults === 'object' && !Array.isArray(defaults)
        ? structuredClone(defaults) : {};
      return { ...values, ...structuredClone(data) };
    },
    async set(value) {
      await new Promise(resolve => setImmediate(resolve));
      if (failNext) {
        failNext = false;
        throw new Error('storage unavailable');
      }
      data = { ...data, ...structuredClone(value) };
    }
  };
}

function mutationHarness(options, local = localArea({ domainRules: 'other.example = overlay' })) {
  const worker = loadWorker(storageHarness(), options);
  worker.chrome.storage.local = local;
  worker.chrome.tabs.get = async id => id === previewSource.tab.id ? { id, url: previewSource.url } : undefined;
  const message = (data, sender = {}) => new Promise(resolve => {
    assert.equal(worker.chrome.runtime.onMessage.listener(data, sender, resolve), true);
  });
  return { ...worker, local, message };
}

test('deux fenêtres conservent une règle et un réglage modifiés en parallèle', async () => {
  const { local, message } = mutationHarness();
  const [rule, scalar] = await Promise.all([
    message({ type: 'MUTATE_SETTINGS', domainRules: [{ domain: 'example.com', mode: 'compact', expected: null }] }),
    message({ type: 'MUTATE_SETTINGS', scalars: [{ key: 'theme', value: 'nord', expected: 'catppuccin' }] })
  ]);
  assert.equal(rule.ok, true);
  assert.equal(scalar.ok, true);
  assert.match(local.snapshot().domainRules, /other\.example = overlay/);
  assert.match(local.snapshot().domainRules, /example\.com = compact/);
  assert.equal(local.snapshot().theme, 'nord');
});

test('deux créations de thèmes distinctes sont conservées', async () => {
  const { local, message } = mutationHarness();
  const theme = (id, name) => ({ id, name, colors: { customAccent: '#123456' } });
  await Promise.all([
    message({ type: 'MUTATE_SETTINGS', savedThemes: [{ id: 'theme-a', theme: theme('theme-a', 'A'), expected: null }] }),
    message({ type: 'MUTATE_SETTINGS', savedThemes: [{ id: 'theme-b', theme: theme('theme-b', 'B'), expected: null }] })
  ]);
  assert.deepEqual(local.snapshot().savedThemes.map(item => item.id), ['theme-a', 'theme-b']);
});

test('deux règles simultanées sur des domaines différents sont conservées', async () => {
  const { local, message } = mutationHarness();
  await Promise.all([
    message({ type: 'MUTATE_SETTINGS', domainRules: [{ domain: 'one.example', mode: 'compact', expected: null }] }),
    message({ type: 'MUTATE_SETTINGS', domainRules: [{ domain: 'two.example', mode: 'overlay', expected: null }] })
  ]);
  assert.match(local.snapshot().domainRules, /one\.example = compact/);
  assert.match(local.snapshot().domainRules, /two\.example = overlay/);
});

test('une modification scalaire fondée sur un état ancien signale un conflit sans écraser', async () => {
  const { local, message } = mutationHarness();
  await message({ type: 'MUTATE_SETTINGS', scalars: [{ key: 'theme', value: 'nord', expected: 'catppuccin' }] });
  const conflict = await message({ type: 'MUTATE_SETTINGS', scalars: [{ key: 'theme', value: 'dracula', expected: 'catppuccin' }] });
  assert.equal(conflict.ok, true);
  assert.equal(conflict.conflict.kind, 'scalar');
  assert.equal(conflict.conflict.key, 'theme');
  assert.equal(local.snapshot().theme, 'nord');
});

test('une règle modifiée ailleurs produit un conflit de domaine', async () => {
  const { local, message } = mutationHarness();
  await message({ type: 'MUTATE_SETTINGS', domainRules: [{ domain: 'example.com', mode: 'compact', expected: null }] });
  const conflict = await message({ type: 'MUTATE_SETTINGS', domainRules: [{ domain: 'example.com', mode: 'overlay', expected: null }] });
  assert.equal(conflict.conflict.kind, 'domainRule');
  assert.match(local.snapshot().domainRules, /example\.com = compact/);
});

test('une ancienne règle dupliquée peut être modifiée en prenant sa première occurrence comme référence', async () => {
  const domainRules = 'example.com = compact\n*.EXAMPLE.com = overlay\ndocs.example.com = blocked';
  const { local, message } = mutationHarness(undefined, localArea({ domainRules }));
  const updated = await message({
    type: 'MUTATE_SETTINGS', domainRules: [{ domain: 'example.com', mode: 'blocked', expected: 'compact' }]
  });
  assert.equal(updated.ok, true);
  assert.equal(updated.conflict, undefined);
  assert.equal(local.snapshot().domainRules, 'docs.example.com = blocked\nexample.com = blocked');
  const removed = await message({ type: 'SET_DOMAIN_RULE', url: 'https://example.com/', mode: 'default' }, previewSource);
  assert.equal(removed.ok, true);
  assert.equal(local.snapshot().domainRules, 'docs.example.com = blocked');
});

test('une modification de thème fondée sur une version ancienne signale un conflit', async () => {
  const { local, message } = mutationHarness();
  const colors = { customAccent: '#123456' };
  await message({ type: 'MUTATE_SETTINGS', savedThemes: [{ id: 'theme-a', theme: { id: 'theme-a', name: 'A', colors }, expected: null }] });
  const reference = structuredClone(local.snapshot().savedThemes[0]);
  await message({ type: 'MUTATE_SETTINGS', savedThemes: [{ id: 'theme-a', theme: { id: 'theme-a', name: 'A2', colors }, expected: reference }] });
  const conflict = await message({ type: 'MUTATE_SETTINGS', savedThemes: [{ id: 'theme-a', theme: { id: 'theme-a', name: 'A3', colors }, expected: reference }] });
  assert.equal(conflict.conflict.kind, 'theme');
  assert.equal(local.snapshot().savedThemes[0].name, 'A2');
});

test('la règle rapide et les mutations de préférences partagent la même file', async () => {
  const { local, message } = mutationHarness();
  await Promise.all([
    message({ type: 'SET_DOMAIN_RULE', url: 'https://quick.example/page', mode: 'compact' }, previewSource),
    message({ type: 'MUTATE_SETTINGS', domainRules: [{ domain: 'draft.example', mode: 'blocked', expected: null }] })
  ]);
  assert.match(local.snapshot().domainRules, /quick\.example = compact/);
  assert.match(local.snapshot().domainRules, /draft\.example = blocked/);
});

test('une erreur d’écriture ne bloque pas les mutations suivantes de la file', async () => {
  const { local, message } = mutationHarness();
  local.failNextWrite();
  const failed = await message({ type: 'MUTATE_SETTINGS', scalars: [{ key: 'theme', value: 'nord', expected: 'catppuccin' }] });
  assert.equal(failed.ok, false);
  const next = await message({ type: 'MUTATE_SETTINGS', scalars: [{ key: 'openMode', value: 'compact', expected: 'overlay' }] });
  assert.equal(next.ok, true);
  assert.equal(local.snapshot().openMode, 'compact');
});

test('après redémarrage du worker, une mutation repart de l’état réellement enregistré', async () => {
  const first = mutationHarness();
  await first.message({ type: 'MUTATE_SETTINGS', scalars: [{ key: 'theme', value: 'nord', expected: 'catppuccin' }] });
  const restarted = mutationHarness(undefined, first.local);
  const result = await restarted.message({ type: 'MUTATE_SETTINGS', scalars: [{ key: 'openMode', value: 'compact', expected: 'overlay' }] });
  assert.equal(result.ok, true);
  assert.equal(first.local.snapshot().theme, 'nord');
  assert.equal(first.local.snapshot().openMode, 'compact');
});

test('un import ou une réinitialisation remplace l’état dans la même file', async () => {
  const { local, message } = mutationHarness();
  await message({ type: 'MUTATE_SETTINGS', scalars: [{ key: 'theme', value: 'nord', expected: 'catppuccin' }] });
  const replaced = await message({
    type: 'MUTATE_SETTINGS',
    replace: { theme: 'dracula', domainRules: 'example.com = blocked' }
  });
  assert.equal(replaced.ok, true);
  assert.equal(local.snapshot().theme, 'dracula');
  assert.equal(local.snapshot().domainRules, 'example.com = blocked');
  assert.equal(local.snapshot().openMode, 'overlay');
});

test('les mutations refusent les clés inconnues et les identifiants de thème invalides', async () => {
  const { message } = mutationHarness();
  const unknown = await message({ type: 'MUTATE_SETTINGS', scalars: [{ key: 'unknown', value: true }] });
  assert.equal(unknown.ok, false);
  const invalid = await message({ type: 'MUTATE_SETTINGS', savedThemes: [{ id: '../bad', theme: null }] });
  assert.equal(invalid.ok, false);
});

function readingHarness(options) {
  const values = {};
  const session = { async get(key) { return { [key]: structuredClone(values[key]) }; }, async set(patch) { Object.assign(values, structuredClone(patch)); } };
  return { ...loadWorker({ session }, options), values, session };
}

test('positions de lecture : reprise exacte, isolation privée et conservation après redémarrage du worker', async () => {
  for (const firefox of [false, true]) {
    const worker = readingHarness({ firefox });
    const sender = { frameId: 2, url: 'https://example.com/article', tab: { incognito: false } };
    const url = sender.url;
    await worker.api.handleReadingPosition({ type: 'SAVE_READING_POSITION', url, x: 0, y: 820 }, sender);
    const restarted = loadWorker({ session: worker.session }, { firefox });
    assert.equal((await restarted.api.handleReadingPosition({ type: 'GET_READING_POSITION', url }, sender)).y, 820);
    assert.equal(await worker.api.handleReadingPosition({ type: 'GET_READING_POSITION', url: `${url}?other` }, sender), null);
    assert.equal(await worker.api.handleReadingPosition({ type: 'GET_READING_POSITION', url }, { ...sender, tab: { incognito: true } }), null);
    await worker.api.handleReadingPosition({ type: 'SAVE_READING_POSITION', url, x: 0, y: 40 }, { ...sender, tab: { incognito: true } });
    assert.equal((await worker.api.handleReadingPosition({ type: 'GET_READING_POSITION', url }, sender)).y, 820);
  }
});

test('positions de lecture : validation, expiration et limite de 100 pages', async () => {
  const { api, values } = readingHarness();
  const sender = { frameId: 1, url: 'https://example.com/article', tab: {} };
  const save = { type: 'SAVE_READING_POSITION', url: sender.url, x: 0, y: 100 };
  await assert.rejects(api.handleReadingPosition(save, { ...sender, frameId: 0 }));
  await assert.rejects(api.handleReadingPosition({ ...save, url: 'https://other.example/' }, sender));
  for (const y of [-1, Infinity, '100', 10000001]) await assert.rejects(api.handleReadingPosition({ ...save, y }, sender));
  values['peekReadingPositions:normal'] = [{ url: save.url, x: 0, y: 50, time: Date.now() - 86400001 }];
  assert.equal(await api.handleReadingPosition({ type: 'GET_READING_POSITION', url: save.url }, sender), null);
  for (let i = 0; i < 102; i++) await api.handleReadingPosition({ ...save, url: `https://example.com/${i}` }, sender);
  assert.equal(values['peekReadingPositions:normal'].length, 100);
  assert.equal(await api.handleReadingPosition({ type: 'GET_READING_POSITION', url: 'https://example.com/0' }, sender), null);
});

test('les erreurs du stockage de lecture ne sont pas présentées comme un succès', async () => {
  const { chrome } = readingHarness();
  chrome.storage.session.set = async () => { throw new Error('quota'); };
  const sender = { frameId: 1, url: 'https://example.com/', tab: {} };
  const response = await new Promise(resolve => chrome.runtime.onMessage.listener({ type: 'SAVE_READING_POSITION', url: sender.url, x: 0, y: 10 }, sender, resolve));
  assert.equal(response.ok, false);
});

test('sans stockage de session, les positions utilisent seulement la mémoire temporaire', async () => {
  const { api } = loadWorker({});
  const sender = { frameId: 1, url: 'https://example.com/', tab: {} };
  await api.handleReadingPosition({ type: 'SAVE_READING_POSITION', url: sender.url, x: 0, y: 125 }, sender);
  assert.equal((await api.handleReadingPosition({ type: 'GET_READING_POSITION', url: sender.url }, sender)).y, 125);
  const restarted = loadWorker({});
  assert.equal(await restarted.api.handleReadingPosition({ type: 'GET_READING_POSITION', url: sender.url }, sender), null);
});


test('la fenêtre compacte relative utilise la fenêtre source avant les dimensions de l’écran', () => {
  const worker = loadWorker(storageHarness());
  const dimensions = (settings, source, display) => JSON.parse(JSON.stringify(worker.api.clampSize(settings, source, display)));
  const source = { width: 1000, height: 700 };
  const display = { width: 2560, height: 1440 };
  assert.deepEqual(dimensions({ size: 'relative' }, source, display), { width: 750, height: 525 });
  assert.deepEqual(dimensions({}, source, display), { width: 750, height: 525 });
  assert.deepEqual(dimensions({ size: 'relative' }, null, display), { width: 1920, height: 1080 });
  assert.deepEqual(dimensions({ size: 'relative' }, null, null), { width: 960, height: 675 });
  assert.deepEqual(dimensions({ size: 'relative' }, { width: 3000, height: 2000 }, { width: 1200, height: 800 }), { width: 1152, height: 728 });
  assert.deepEqual(dimensions({ size: 'medium' }, source, display), { width: 960, height: 540 });
});
