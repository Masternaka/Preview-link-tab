const assert = require('node:assert/strict');
const fs = require('node:fs');
const { webcrypto } = require('node:crypto');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const source = name => fs.readFileSync(path.join(__dirname, '..', '..', name), 'utf8');

const settingsApi = (() => {
  const context = vm.createContext({ URL });
  vm.runInContext(`${source('settings.js')}
this.settingsApi = { PEEK_DEFAULT_SETTINGS, cleanPeekSettings, applySettingsMutation };`, context);
  return context.settingsApi;
})();

function sameSettingValue(left, right) {
  return JSON.stringify(left) === JSON.stringify(right);
}

function settingsBackend(initial = {}) {
  const defaults = settingsApi.PEEK_DEFAULT_SETTINGS;
  let data = settingsApi.cleanPeekSettings({ ...defaults, backdropOpacity: 35, backdropBlur: 60, ...initial });
  const writes = [];
  const listeners = new Set();
  let reads = 0;
  let themeId = 0;
  let failWrite = false;
  let throwWrite = false;
  let notificationsPaused = false;
  const notify = previous => {
    if (notificationsPaused) return;
    const changes = {};
    for (const key of Object.keys(defaults)) {
      if (!sameSettingValue(previous[key], data[key])) {
        changes[key] = { oldValue: previous[key], newValue: structuredClone(data[key]) };
      }
    }
    if (Object.keys(changes).length) {
      for (const listener of listeners) listener(changes, 'local');
    }
  };
  const applyMutation = message => {
    if (throwWrite) throw new Error('storage unavailable');
    if (failWrite) return { error: true };
    const previous = structuredClone(data);
    const result = settingsApi.applySettingsMutation(data, message);
    if (result.conflict) return result;
    data = structuredClone(result.settings);
    writes.push(structuredClone(data));
    notify(previous);
    return { settings: structuredClone(data) };
  };
  return {
    defaults,
    get data() { return data; },
    writes,
    listeners,
    reads: () => reads,
    fail() { failWrite = true; },
    allowWrites() { failWrite = false; throwWrite = false; },
    throwOnWrite() { throwWrite = true; },
    pauseNotifications() { notificationsPaused = true; },
    resumeNotifications() { notificationsPaused = false; },
    nextThemeId() { return `test-theme-${++themeId}`; },
    read() { reads++; return { ...structuredClone(defaults), ...structuredClone(data) }; },
    subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener); },
    applyMutation,
    setDirect(value) {
      if (throwWrite) throw new Error('storage unavailable');
      if (failWrite) return false;
      const previous = structuredClone(data);
      data = settingsApi.cleanPeekSettings({ ...data, ...value });
      writes.push(structuredClone(data));
      notify(previous);
      return true;
    }
  };
}

function element() {
  const listeners = {};
  const classes = new Set();
  const children = [];
  return {
    children,
    focus() {},
    closest() { return null; },
    replaceChildren() { children.length = 0; },
    appendChild(child) { children.push(child); child.remove = () => children.splice(children.indexOf(child), 1); },
    querySelector(selector) { return selector === '[data-saved-themes]' ? children.find(item => item.dataset.savedThemes) : null; },
    value: '', checked: false, style: { setProperty() {}, removeProperty(name) { delete this[name]; } },
    setAttribute(name, value) { this[name] = value; },
    listeners, textContent: '', dataset: {},
    addEventListener(name, handler) { listeners[name] = handler; },
    removeEventListener(name, handler) { if (listeners[name] === handler) delete listeners[name]; },
    classList: {
      add(...names) { names.forEach(name => classes.add(name)); },
      remove(...names) { names.forEach(name => classes.delete(name)); },
      contains(name) { return classes.has(name); },
      toggle(name, on) { on ? classes.add(name) : classes.delete(name); }
    }
  };
}

function baseContext() {
  const timers = new Map();
  let timerId = 0;
  const window = {
    ...element(), location: { href: 'https://source.example/' },
    setTimeout(fn) { timers.set(++timerId, fn); return timerId; },
    clearTimeout(id) { timers.delete(id); }
  };
  window.top = window.self = window;
  const context = vm.createContext({ URL, console, window });
  vm.runInContext(source('settings.js'), context);
  return { context, window, timers };
}

async function contentHarness({ embedded = false, configure = () => {} } = {}) {
  const harness = baseContext();
  const { context } = harness;
  class Element {
    matches(selector) { return selector.split(', ').includes(this.tagName); }
  }
  const document = element();
  const messages = [];
  const frames = new Map();
  const store = structuredClone(settingsApi.PEEK_DEFAULT_SETTINGS);
  const mutations = [];
  let frameId = 0;
  Object.assign(context, {
    document, Element, HTMLElement: Element, crypto: webcrypto,
    requestAnimationFrame(callback) { frames.set(++frameId, callback); return frameId; },
    cancelAnimationFrame(id) { frames.delete(id); },
    chrome: {
      storage: { local: {
        get(defaults, cb) { cb({ ...defaults, ...structuredClone(store) }); },
        set(settings, cb) { Object.assign(store, structuredClone(settings)); cb?.(); }
      } },
      runtime: { onMessage: { addListener(listener) { this.listener = listener; } }, sendMessage(message, cb) {
        if (message.type === "MUTATE_SETTINGS") {
          mutations.push(structuredClone(message));
          for (const change of message.scalars || []) store[change.key] = change.value;
          for (const operation of message.domainRules || []) {
            store.domainRules = settingsApi.setPeekDomainRule(store.domainRules, operation.domain, operation.mode);
          }
          cb?.({ ok: true, settings: structuredClone(store) });
          return;
        }
        if (!["GET_SITE_PAUSE", "GET_COMPACT_CONTEXT"].includes(message.type)) messages.push(message);
        cb?.({ ok: true, paused: false });
      } }
    }
  });
  configure(context);
  const runFrames = () => {
    let remaining = 50;
    while (frames.size && remaining-- > 0) {
      const callbacks = [...frames.entries()];
      frames.clear();
      callbacks.forEach(([, callback]) => callback());
    }
  };
  if (embedded) {
    harness.window.top = { postMessage(message) { messages.push(message); } };
    harness.window.parent = harness.window.top;
    vm.runInContext(source('content.js'), context);
    return { ...harness, document, messages, runFrames, frames, store, mutations };
  }
  const script = source('content.js').replace(/\}\)\(\);\s*$/, 'this.testApi = { STATE, startPreviewLoadTimer, doClose, openPreview, panelGestureRect, initResizeListeners, applyOverlayLayout, scheduleOverlayLayout, editSettings, scheduleSettingsSave, saveSettings, retrySettingsSave, discardSettingsDraft, updateSettingsSaveStatus, recordPreviewNavigation, navigatePreviewHistory, openCurrentInTab, openCurrentInPopup, refreshPreview, savePreviewSiteRule, copyCurrentUrl, openManualCopy }; })();');
  vm.runInContext(script, context);
  await Promise.resolve();
  const { STATE } = context.testApi;
  STATE.settings.openMode = 'compact';
  STATE.settings.middleClick = true;
  function click(url, type = 'auxclick') {
    const anchor = Object.assign(new Element(), { href: url, textContent: 'Lien' });
    anchor.closest = () => anchor;
    let prevented = false;
    let stopped = false;
    document.listeners[type]({ target: anchor, button: 1, altKey: true,
      preventDefault() { prevented = true; }, stopPropagation() { stopped = true; }
    });
    return { prevented, stopped };
  }
  return { ...harness, STATE, click, messages, document, Element, runFrames, frames, store, mutations };
}

test('les raccourcis préservent les champs, les éditeurs riches et les champs du Shadow DOM', async () => {
  const { STATE, document, Element } = await contentHarness();
  STATE.root = element();
  STATE.root.classList.add('peek-visible');
  const targets = ['input', 'textarea', 'select'].map(tagName => Object.assign(new Element(), { tagName }));
  // isContentEditable includes children inheriting editability and plaintext-only editors.
  targets.push(Object.assign(new Element(), { isContentEditable: true }));
  for (const target of targets) {
    for (const shadow of [false, true]) {
      for (const key of ['r', 'o', 'c', 'p', 'ArrowLeft', 'ArrowRight']) {
        document.listeners.keydown({ key, target: shadow ? new Element() : target,
          composedPath: () => shadow ? [target, new Element()] : [target],
          preventDefault() { assert.fail(`${key} a intercepté la saisie`); }
        });
      }
    }
  }
  assert.equal(STATE.isPinned, false);
});

test('un raccourci reste actif hors saisie et respecte les événements réservés', async () => {
  const { STATE, document, Element } = await contentHarness();
  STATE.root = element();
  STATE.root.classList.add('peek-visible');
  for (const flags of [{ isComposing: true }, { keyCode: 229 }, { defaultPrevented: true },
    { altKey: true }, { ctrlKey: true }, { metaKey: true }]) {
    document.listeners.keydown({ key: 'p', target: new Element(), ...flags,
      preventDefault() { assert.fail('Événement réservé intercepté'); }
    });
    assert.equal(STATE.isPinned, false);
  }
  let prevented = false;
  document.listeners.keydown({ key: 'p', target: new Element(),
    preventDefault() { prevented = true; }
  });
  assert.equal(prevented, true);
  assert.equal(STATE.isPinned, true);
});

test('Échap préserve la composition dans la page source et dans une iframe', async () => {
  for (const embedded of [false, true]) {
    const { STATE, document, messages } = await contentHarness({ embedded });
    if (STATE) {
      STATE.root = element();
      STATE.root.classList.add('peek-visible', 'peek-settings-open');
    }
    messages.length = 0;
    for (const flags of [{ isComposing: true }, { keyCode: 229 }, { defaultPrevented: true }]) {
      document.listeners.keydown({ key: 'Escape', isTrusted: true, ...flags });
      if (STATE) assert.equal(STATE.root.classList.contains('peek-settings-open'), true);
      assert.equal(messages.length, 0);
    }
    if (embedded) {
      document.listeners.keydown({ key: 'Escape', isTrusted: false });
      assert.equal(messages.length, 0);
    }
    document.listeners.keydown({ key: 'Escape', isTrusted: true });
    if (STATE) assert.equal(STATE.root.classList.contains('peek-settings-open'), false);
    else assert.equal(messages[0].type, 'ESCAPE_FROM_FRAME');
  }
});

for (const type of ['click', 'auxclick']) {
  test(`${type} : un domaine exclu conserve le comportement natif`, async () => {
    const { STATE, click, messages } = await contentHarness();
    STATE.settings.domainRules = 'blocked.example = blocked';
    assert.deepEqual(click('https://blocked.example/', type), { prevented: false, stopped: false });
    STATE.settings.domainRules = '';
    STATE.settings.domainListMode = 'blacklist';
    STATE.settings.domainList = 'blocked.example';
    assert.equal(click('https://sub.blocked.example/', type).prevented, false);
    STATE.settings.domainListMode = 'whitelist';
    STATE.settings.domainList = 'allowed.example';
    assert.equal(click('https://other.example/', type).prevented, false);
    assert.equal(messages.length, 0);
    assert.deepEqual(click('https://allowed.example/', type), { prevented: true, stopped: true });
    assert.equal(messages[0].type, 'OPEN_COMPACT_WINDOW');
  });
}

test('une règle explicite autorisée prend priorité sur la liste des exclusions', async () => {
  const { STATE, click, messages } = await contentHarness();
  STATE.settings.domainListMode = 'blacklist';
  STATE.settings.domainList = 'example.com';
  STATE.settings.domainRules = 'docs.example.com = compact';
  assert.equal(click('https://docs.example.com/').prevented, true);
  assert.equal(messages.length, 1);
});

test('une liste d’autorisation vide préserve les clics natifs et la priorité des règles explicites', async () => {
  const { STATE, click, messages } = await contentHarness();
  STATE.settings.domainListMode = 'whitelist';
  STATE.settings.domainList = ' , https://';
  STATE.settings.domainRules = 'allowed.example = compact\nblocked.allowed.example = blocked';
  for (const type of ['click', 'auxclick']) {
    assert.deepEqual(click('https://other.example/', type), { prevented: false, stopped: false });
    assert.deepEqual(click('https://blocked.allowed.example/', type), { prevented: false, stopped: false });
    assert.deepEqual(click('https://sub.allowed.example/', type), { prevented: true, stopped: true });
  }
  assert.deepEqual(messages.map(message => message.url), ['https://sub.allowed.example/', 'https://sub.allowed.example/']);
});

test('aperçu : confirmation valide, délai expiré, confirmation tardive et nouvelle navigation', async () => {
  const { context, STATE, window, timers } = await contentHarness();
  STATE.root = element();
  STATE.root.classList.add('peek-visible');
  let challenge;
  STATE.iframe = { contentWindow: { postMessage(message) { challenge = message; } } };
  STATE.currentUrl = 'https://preview.example/';
  STATE.previewHistory = [STATE.currentUrl];
  STATE.previewHistoryIndex = 0;
  const help = element();
  STATE.helpEl = { querySelector: () => help };
  const message = {
    source: STATE.iframe.contentWindow, origin: 'https://preview.example',
    data: { source: 'peek-preview', type: 'PEEK_FRAME_READY' }
  };
  const confirm = (requestId, url = STATE.currentUrl) => {
    let response;
    context.chrome.runtime.onMessage.listener({ type: 'PREVIEW_FRAME_REPORTED', requestId, url }, {},
      value => { response = value; });
    return response.ok;
  };
  context.testApi.startPreviewLoadTimer();
  window.listeners.message({ ...message, source: {} });
  assert.equal(challenge, undefined);
  assert.equal(confirm('1'.repeat(32)), false);
  assert.equal(STATE.root.classList.contains('peek-loading'), true);
  assert.equal(timers.size, 1);
  [...timers.values()][0]();
  assert.equal(STATE.root.classList.contains('peek-blocked'), true);
  assert.match(help.textContent, /n’a pas pu être confirmé/);
  window.listeners.message(message);
  assert.equal(challenge.type, 'SYNC_PREVIEW_FRAME');
  assert.equal(confirm(challenge.requestId, 'https://wrong.example/'), false);
  assert.equal(confirm(challenge.requestId), true);
  assert.equal(STATE.root.classList.contains('peek-loading'), false);
  assert.equal(STATE.root.classList.contains('peek-blocked'), false);
  assert.equal(timers.size, 0);
  const oldChallenge = challenge.requestId;
  context.testApi.refreshPreview();
  assert.equal(STATE.root.classList.contains('peek-loading'), true);
  assert.equal(confirm(oldChallenge), false);
  window.listeners.message(message);
  assert.equal(confirm(challenge.requestId), true);
  assert.equal(timers.size, 0);
});

function popupHarness(backend = settingsBackend()) {
  const harness = baseContext();
  const { context } = harness;
  const fields = {};
  const radios = {};
  const nodes = {};
  const form = element();
  form.elements = new Proxy(fields, { get(target, key) { return target[key] ||= element(); } });
  const radio = (name, value) => radios[`${name}:${value}`] ||= { ...element(), name, value };
  form.querySelector = selector => {
    const name = selector.match(/name="([^"]+)"/)[1];
    const value = selector.match(/value="([^"]+)"/)?.[1];
    return value ? radio(name, value) : Object.values(radios).find(item => item.name === name && item.checked);
  };
  form.querySelectorAll = () => [radio('backdropMode', 'dim'), radio('backdropMode', 'blur')];
  form.checkValidity = () => true;
  nodes['settings-form'] = form;
  const node = id => nodes[id] ||= element();
  node('theme-colors').dataset = { enabledBy: 'theme', enabledValue: 'custom' };
  node('conflict-notice').hidden = true;
  node('undo-notice').hidden = true;
  const resetDialog = node('reset-confirmation');
  resetDialog.open = false;
  resetDialog.showModal = () => { resetDialog.open = true; };
  resetDialog.close = () => { resetDialog.open = false; };
  context.document = {
    createElement: () => element(),
    querySelector: selector => node(selector.slice(1)),
    querySelectorAll: selector => selector === '.advanced-group' ? [node('theme-colors')] : [], getElementById: node
  };
  context.chrome = {
    runtime: {
      sendMessage(message, cb) {
        try {
          if (message.type !== 'MUTATE_SETTINGS') {
            cb?.({ ok: true, paused: false });
            return;
          }
          const result = backend.applyMutation(message);
          if (result.error) {
            context.chrome.runtime.lastError = { message: 'quota exceeded' };
            cb({ ok: false });
          } else {
            cb({ ok: true, ...result });
          }
        } finally {
          context.chrome.runtime.lastError = undefined;
        }
      }
    },
    storage: {
      local: {
        get(defaults, cb) { cb(backend.read()); },
        set(value, cb) {
          if (!backend.setDirect(value)) {
            context.chrome.runtime.lastError = { message: 'quota exceeded' };
          }
          cb?.();
          context.chrome.runtime.lastError = undefined;
        }
      },
      onChanged: {
        addListener(listener) { backend.subscribe(listener); }
      }
    }
  };
  context.crypto = { randomUUID: () => backend.nextThemeId() };
  context.FileReader = class {
    readAsText(file) {
      if (file.error) { this.onerror(); return; }
      if (file.abort) { this.onabort(); return; }
      if (file.throw) throw new Error('read failed');
      this.onload({ target: { result: file.contents } });
    }
  };
  vm.runInContext(source('popup.js'), context);
  function switchMode(mode) {
    form.querySelectorAll().forEach(item => { item.checked = item.value === mode; });
    radio('backdropMode', mode).listeners.change();
  }
  return { ...harness, backend, node, switchMode, writes: backend.writes, reads: backend.reads,
    fail() { backend.fail(); }, allowWrites() { backend.allowWrites(); },
    throwOnWrite() { backend.throwOnWrite(); } };
}

test('les deux intensités survivent aux changements de mode et à la sauvegarde', () => {
  const { context, node, switchMode, writes, reads } = popupHarness();
  const slider = node('backdropIntensitySlider');
  slider.value = '72';
  slider.listeners.input();
  switchMode('blur');
  assert.equal(Number(slider.value), 60);
  slider.value = '44';
  slider.listeners.input();
  switchMode('dim');
  assert.equal(Number(slider.value), 72);
  context.saveSettings();
  assert.equal(writes[0].backdropOpacity, 72);
  assert.equal(writes[0].backdropBlur, 44);
  switchMode('blur');
  context.saveSettings();
  assert.equal(writes[1].backdropOpacity, 72);
  assert.equal(writes[1].backdropBlur, 44);
  assert.equal(reads(), 1);
});

for (const failure of ['fail', 'throwOnWrite']) {
  test(`une erreur de stockage (${failure}) ne produit pas de confirmation de succès`, () => {
    const harness = popupHarness();
    harness[failure]();
    harness.node('settings-form').elements.openMode.value = 'compact';
    harness.context.saveSettings();
    assert.match(harness.node('status').textContent, /Échec/);
    assert.equal(harness.node('save-toast').classList.contains('save-toast-visible'), false);
    let succeeded = false;
    harness.context.storeSettings({}, () => { succeeded = true; });
    assert.equal(succeeded, false);
    harness.node('reset').listeners.click();
    harness.node('confirm-reset').listeners.click();
    assert.match(harness.node('status').textContent, /Échec/);
    harness.node('import-file').listeners.change({ target: { files: [{ contents: '{"backdropBlur":80}' }] } });
    assert.match(harness.node('status').textContent, /Échec/);
    assert.equal(harness.node('save-toast').classList.contains('save-toast-visible'), false);
  });
}

test('un export interrompu ne télécharge rien et peut être relancé', () => {
  const { context, node, backend } = popupHarness(settingsBackend({ openMode: 'compact' }));
  const downloads = [];
  context.document.body = { appendChild(anchor) {
    anchor.click = () => downloads.push(anchor.href);
    anchor.remove = () => {};
  } };
  context.chrome.storage.local.get = (_, callback) => {
    context.chrome.runtime.lastError = { message: 'Lecture indisponible' };
    callback(undefined);
    delete context.chrome.runtime.lastError;
  };
  node('export-settings').listeners.click();
  assert.equal(downloads.length, 0);
  assert.match(node('status').textContent, /Impossible de lire/);
  context.chrome.storage.local.get = (_, callback) => callback(backend.read());
  node('export-settings').listeners.click();
  assert.equal(downloads.length, 1);
  assert.equal(JSON.parse(decodeURIComponent(downloads[0].split(',')[1])).openMode, 'compact');
});

test('la réinitialisation permet d’exporter et exige une confirmation explicite', () => {
  const { context, node, backend } = popupHarness(settingsBackend({
    openMode: 'compact', domainRules: 'example.com = compact',
    savedThemes: [{ id: 'lecture', name: 'Lecture', colors: { customAccent: '#abcdef' } }]
  }));
  const downloads = [];
  context.document.body = { appendChild(anchor) {
    anchor.click = () => downloads.push(anchor.href);
    anchor.remove = () => {};
  } };
  node('reset').listeners.click();
  assert.equal(node('reset-confirmation').open, true);
  assert.equal(node('reset-theme-count').textContent, '1');
  assert.equal(node('reset-rule-count').textContent, '1');
  assert.equal(backend.writes.length, 0);
  node('export-before-reset').listeners.click();
  assert.equal(node('reset-export-status').textContent, 'Exporté');
  const backup = JSON.parse(decodeURIComponent(downloads[0].split(',')[1]));
  assert.equal(backup.savedThemes[0].name, 'Lecture');
  assert.equal(backup.domainRules, 'example.com = compact');
  node('cancel-reset').listeners.click();
  assert.equal(node('reset-confirmation').open, false);
  assert.equal(backend.writes.length, 0);

  node('reset').listeners.click();
  node('confirm-reset').listeners.click();
  assert.equal(node('reset-confirmation').open, false);
  assert.equal(backend.writes.length, 1);
  assert.equal(backend.data.savedThemes.length, 0);
  assert.equal(backend.data.domainRules, '');
  assert.equal(backend.data.openMode, 'overlay');
});

test('des réglages modifiés après l’ouverture exigent de revoir la confirmation', () => {
  const { node, backend } = popupHarness(settingsBackend({ domainRules: 'one.example = blocked' }));
  node('reset').listeners.click();
  backend.setDirect({ domainRules: 'one.example = blocked\ntwo.example = compact' });
  node('confirm-reset').listeners.click();
  assert.equal(backend.writes.length, 1);
  assert.match(backend.data.domainRules, /two\.example/);
  assert.equal(node('conflict-notice').hidden, false);
  node('reapply-settings').listeners.click();
  assert.equal(node('reset-confirmation').open, true);
  assert.equal(node('reset-rule-count').textContent, '2');
  assert.equal(backend.writes.length, 1);
  node('confirm-reset').listeners.click();
  assert.equal(backend.data.domainRules, '');
});

test('l’import d’une liste d’autorisation vide signale le filtrage actif', () => {
  const { node, backend } = popupHarness();
  node('import-file').listeners.change({ target: { files: [{
    contents: JSON.stringify({ domainListMode: 'whitelist', domainList: ' , https://' })
  }] } });
  assert.equal(backend.data.domainListMode, 'whitelist');
  assert.match(node('status').textContent, /liste d’autorisation est vide/);
  assert.match(node('status').textContent, /règles explicites/);
});

test('un import recharge les deux intensités du brouillon', () => {
  const { context, node, switchMode, writes } = popupHarness();
  node('import-file').listeners.change({ target: { files: [{
    contents: '{"backdropOpacity":21,"backdropBlur":83,"backdropMode":"blur"}'
  }] } });
  assert.equal(Number(node('backdropIntensitySlider').value), 83);
  switchMode('dim');
  assert.equal(Number(node('backdropIntensitySlider').value), 21);
  context.saveSettings();
  assert.equal(writes.at(-1).backdropBlur, 83);
});


test('une sauvegarde ordinaire préserve les préférences de site et une règle ajoutée depuis un aperçu', () => {
  const backend = settingsBackend({
    domainListMode: 'blacklist', domainList: 'blocked.example',
    autoCompactFallback: false, compactFallbackDomains: 'compact.example',
    domainRules: 'one.example = blocked'
  });
  const { context, node } = popupHarness(backend);
  node('settings-form').elements.openMode.value = 'compact';
  backend.applyMutation({ domainRules: [{ domain: 'two.example', mode: 'compact' }] });
  context.saveSettings();
  assert.equal(backend.data.domainRules, 'one.example = blocked\ntwo.example = compact');
  assert.equal(backend.data.domainListMode, 'blacklist');
  assert.equal(backend.data.domainList, 'blocked.example');
  assert.equal(backend.data.autoCompactFallback, false);
  assert.equal(backend.data.compactFallbackDomains, 'compact.example');
  assert.equal(backend.data.openMode, 'compact');
});

test('un thème créé dans une fenêtre survit à la sauvegarde d’une option dans l’autre', () => {
  const backend = settingsBackend();
  const a = popupHarness(backend);
  const b = popupHarness(backend);
  b.node('theme-name').value = 'Lecture';
  b.node('save-theme').listeners.click();
  assert.equal(backend.data.savedThemes.length, 1);
  a.node('settings-form').elements.position.value = 'bottomRight';
  a.context.saveSettings();
  assert.equal(backend.data.savedThemes.length, 1);
  assert.equal(backend.data.savedThemes[0].name, 'Lecture');
  assert.equal(backend.data.position, 'bottomRight');
});

test('deux créations de thèmes simultanées restent toutes les deux disponibles', () => {
  const backend = settingsBackend();
  const a = popupHarness(backend);
  const b = popupHarness(backend);
  a.node('theme-name').value = 'Premier';
  a.node('save-theme').listeners.click();
  b.node('theme-name').value = 'Second';
  b.node('save-theme').listeners.click();
  assert.deepEqual(backend.data.savedThemes.map(item => item.name), ['Premier', 'Second']);
});

test('un changement externe actualise les champs intacts sans effacer une saisie locale', () => {
  const backend = settingsBackend();
  const a = popupHarness(backend);
  const b = popupHarness(backend);
  a.node('settings-form').elements.position.value = 'topLeft';
  b.node('settings-form').elements.theme.value = 'nord';
  b.context.saveSettings();
  assert.equal(a.node('settings-form').elements.position.value, 'topLeft');
  assert.equal(a.node('settings-form').elements.theme.value, 'nord');
  assert.match(a.node('status').textContent, /conservées/);
});

test('deux sauvegardes du même réglage signalent un conflit puis permettent de réappliquer', () => {
  const backend = settingsBackend();
  const a = popupHarness(backend);
  const b = popupHarness(backend);
  a.node('settings-form').elements.position.value = 'topLeft';
  backend.pauseNotifications();
  a.context.saveSettings();
  backend.resumeNotifications();
  b.node('settings-form').elements.position.value = 'bottomRight';
  b.context.saveSettings();
  assert.equal(backend.data.position, 'topLeft');
  assert.equal(b.node('settings-form').elements.position.value, 'bottomRight');
  assert.equal(b.node('conflict-notice').hidden, false);
  assert.match(b.node('conflict-message').textContent, /position/);
  assert.match(b.node('status').textContent, /Conflit/);
  b.node('reapply-settings').listeners.click();
  assert.equal(backend.data.position, 'bottomRight');
  assert.equal(b.node('conflict-notice').hidden, true);
});

test('charger la version enregistrée remplace le brouillon sans écriture', () => {
  const backend = settingsBackend();
  const a = popupHarness(backend);
  const b = popupHarness(backend);
  a.node('settings-form').elements.position.value = 'topLeft';
  backend.pauseNotifications();
  a.context.saveSettings();
  backend.resumeNotifications();
  b.node('settings-form').elements.position.value = 'bottomRight';
  b.context.saveSettings();
  const writes = backend.writes.length;
  b.node('reload-settings').listeners.click();
  assert.equal(b.node('settings-form').elements.position.value, 'topLeft');
  assert.equal(backend.writes.length, writes);
  assert.equal(b.node('conflict-notice').hidden, true);
});

test('une erreur de sauvegarde conserve le brouillon et n’empêche pas la tentative suivante', () => {
  const backend = settingsBackend();
  const a = popupHarness(backend);
  a.fail();
  a.node('settings-form').elements.position.value = 'topLeft';
  a.context.saveSettings();
  assert.match(a.node('status').textContent, /Échec/);
  assert.equal(a.node('settings-form').elements.position.value, 'topLeft');
  assert.equal(backend.data.position, 'center');
  a.allowWrites();
  a.node('settings-form').elements.position.value = 'bottomRight';
  a.context.saveSettings();
  assert.equal(backend.data.position, 'bottomRight');
});

test('restaurer un thème supprimé n’écrase pas celui recréé ailleurs', () => {
  const backend = settingsBackend();
  const a = popupHarness(backend);
  a.node('theme-name').value = 'Lecture';
  a.node('save-theme').listeners.click();
  const themeId = backend.data.savedThemes[0].id;
  a.node('delete-theme').listeners.click();
  assert.equal(backend.data.savedThemes.length, 0);
  backend.pauseNotifications();
  const recreated = backend.applyMutation({
    savedThemes: [{
      id: themeId,
      theme: { id: themeId, name: 'Recréé', colors: { customAccent: '#abcdef' } },
      expected: null
    }]
  });
  assert.equal(recreated.settings.savedThemes[0].name, 'Recréé');
  backend.resumeNotifications();
  a.node('undo-delete').listeners.click();
  assert.equal(a.node('conflict-notice').hidden, false);
  a.node('reapply-settings').listeners.click();
  assert.equal(backend.data.savedThemes[0].name, 'Recréé');
  assert.equal(a.node('conflict-notice').hidden, false);
});

test('le panneau est positionné avant affichage, sans navigation intermédiaire ni ouverture différée', async () => {
  const { context, STATE, window } = await contentHarness();
  window.innerWidth = 1400;
  window.innerHeight = 900;
  STATE.settings.openMode = 'overlay';
  STATE.settings.autoCompactFallback = false;
  STATE.root = element();
  STATE.panel = element();
  Object.defineProperties(STATE.panel, {
    offsetWidth: { get: () => parseFloat(STATE.panel.style.width) || 960 },
    offsetHeight: { get: () => parseFloat(STATE.panel.style.height) || 540 }
  });
  STATE.panel.focus = () => {
    assert.equal(STATE.root.classList.contains('peek-preparing'), false);
    assert.equal(STATE.root.classList.contains('peek-position-calculated'), true);
  };
  STATE.root.querySelector = () => null;
  STATE.title = element();
  STATE.urlLabel = element();
  STATE.settingsButton = { setAttribute() {} };
  const navigations = [];
  let cleared = 0;
  STATE.iframe = {
    set src(value) {
      assert.equal(STATE.root.classList.contains('peek-preparing'), true);
      assert.equal(STATE.root.classList.contains('peek-position-calculated'), true);
      assert.equal(STATE.root.classList.contains('peek-loading'), true);
      assert.equal(STATE.panel.style.left, '175px');
      assert.equal(STATE.panel.style.top, '113px');
      navigations.push(value);
    },
    removeAttribute() { cleared++; }
  };
  context.testApi.openPreview({ textContent: 'Premier' }, new URL('https://preview.example/one'));
  context.testApi.openPreview({ textContent: 'Second' }, new URL('https://preview.example/two'));
  assert.deepEqual(navigations, ['https://preview.example/one', 'https://preview.example/two']);
  assert.equal(cleared, 0);
  context.testApi.doClose();
  assert.equal(cleared, 1);
  assert.equal(STATE.root.classList.contains('peek-visible'), false);
});

test('zoom et rebond ne déplacent pas le panneau ni ses actions pendant un recalcul', async () => {
  const { context, STATE, window } = await contentHarness();
  window.innerWidth = 1400;
  window.innerHeight = 900;
  STATE.root = element();
  STATE.root.classList.add('peek-visible');
  STATE.panel = element();
  Object.defineProperties(STATE.panel, {
    offsetWidth: { get: () => 640 },
    offsetHeight: { get: () => 360 },
    offsetLeft: { get: () => parseFloat(STATE.panel.style.left) },
    offsetTop: { get: () => parseFloat(STATE.panel.style.top) }
  });
  const actions = element();
  actions.getBoundingClientRect = () => ({ width: 40, height: 300 });
  STATE.root.querySelector = selector => selector === '.peek-actions' ? actions : null;
  for (const [position, left, top, actionsLeft, actionsTop] of [
    ['center', 380, 270, 1028, 300],
    ['bottomRight', 728, 516, 680, 546]
  ]) {
    STATE.settings.position = position;
    for (const scale of [.65, 1.045, 1]) {
      STATE.panel.getBoundingClientRect = () => ({
        left: left + 112, top: top + 56, right: left + 112 + 640 * scale,
        width: 640 * scale, height: 360 * scale
      });
      context.testApi.applyOverlayLayout({ updateDimensions: false });
      assert.equal(STATE.panel.style.left, `${left}px`);
      assert.equal(STATE.panel.style.top, `${top}px`);
      assert.equal(actions.style.left, `${actionsLeft}px`);
      assert.equal(actions.style.top, `${actionsTop}px`);
    }
  }
});

async function overlayLayoutHarness() {
  const harness = await contentHarness();
  const { context, STATE, window } = harness;
  window.innerWidth = 1600;
  window.innerHeight = 900;
  STATE.root = element();
  STATE.root.classList.add('peek-visible');
  STATE.panel = element();
  STATE.panel.style.width = '640px';
  STATE.panel.style.height = '360px';
  Object.defineProperties(STATE.panel, {
    offsetWidth: { get: () => parseFloat(STATE.panel.style.width) || 640 },
    offsetHeight: { get: () => parseFloat(STATE.panel.style.height) || 360 },
    offsetLeft: { get: () => parseFloat(STATE.panel.style.left) || 0 },
    offsetTop: { get: () => parseFloat(STATE.panel.style.top) || 0 }
  });
  const actions = element();
  actions.getBoundingClientRect = () => ({ width: 40, height: 300 });
  STATE.root.querySelector = selector => selector === '.peek-actions' ? actions : null;
  STATE.iframe = { removeAttribute() {} };
  STATE.settings.size = 'medium';
  STATE.settings.position = 'topRight';
  return harness;
}

test('les réglages de l’aperçu n’envoient au worker que les champs modifiés', async () => {
  const { context, store, mutations } = await contentHarness();
  context.testApi.editSettings({ position: 'topLeft' });
  context.testApi.saveSettings();
  assert.equal(mutations.length, 1);
  assert.deepEqual(mutations[0].scalars.map(change => change.key), ['position']);
  assert.equal(mutations[0].scalars[0].value, 'topLeft');
  assert.equal(store.position, 'topLeft');
});

async function previewSettingsHarness(backend, { readFailure, writeFailure } = {}) {
  const requests = [];
  let pageStorageAccesses = 0;
  const harness = await contentHarness({ configure(context) {
    Object.defineProperty(context.window, 'localStorage', {
      get() {
        pageStorageAccesses++;
        return { getItem: () => '{"trigger":"shift"}', setItem() {} };
      }
    });
    const { chrome } = context;
    if (readFailure === 'missing') {
      delete chrome.storage;
    } else {
      chrome.storage.onChanged = { addListener: backend.subscribe };
      chrome.storage.local.get = (defaults, callback) => {
        if (readFailure === 'throw') throw new Error('Extension context invalidated');
        if (readFailure === 'callback') chrome.runtime.lastError = { message: 'Read error' };
        callback(backend.read());
        delete chrome.runtime.lastError;
      };
      chrome.storage.local.set = () => assert.fail('Le panneau doit écrire via le worker');
    }
    const send = chrome.runtime.sendMessage;
    if (writeFailure === 'missing') {
      delete chrome.runtime.sendMessage;
    } else {
      chrome.runtime.sendMessage = (message, callback) => {
        if (message.type !== 'MUTATE_SETTINGS') return send(message, callback);
        if (writeFailure === 'throw') throw new Error('Extension context invalidated');
        requests.push({ message, callback, runtime: chrome.runtime });
      };
    }
  } });
  const { context, STATE, timers } = harness;
  const api = context.testApi;
  const controls = Object.fromEntries(['status', 'retry', 'discard'].map(name => [name, element()]));
  STATE.root = element();
  STATE.root.querySelector = selector => controls[selector.replace('.peek-settings-', '')] || null;
  api.updateSettingsSaveStatus();
  return {
    api, controls, requests, STATE,
    pageStorageAccesses: () => pageStorageAccesses,
    edit(updates) { api.editSettings(updates); api.saveSettings(); },
    finishDebounce() {
      for (const [id, callback] of timers) {
        timers.delete(id);
        callback();
      }
    },
    reply({ error = false, runtimeError = false } = {}) {
      const { message, callback, runtime } = requests.shift();
      if (runtimeError) {
        runtime.lastError = { message: 'Connection closed' };
        callback();
        delete runtime.lastError;
        return;
      }
      const result = error ? { ok: false } : { ok: true, ...backend.applyMutation(message) };
      callback(result);
    }
  };
}

test('deux panneaux conservent leurs modifications sur des champs différents', async () => {
  const backend = settingsBackend();
  const first = await previewSettingsHarness(backend);
  const second = await previewSettingsHarness(backend);
  first.edit({ position: 'topLeft' });
  second.edit({ size: 'medium' });
  first.reply();
  second.reply();
  for (const { STATE } of [first, second]) {
    assert.equal(STATE.settings.position, 'topLeft');
    assert.equal(STATE.settings.size, 'medium');
  }
  assert.equal(backend.data.position, 'topLeft');
  assert.equal(backend.data.size, 'medium');
});

test('un changement concurrent conserve le brouillon et exige une confirmation avant de remplacer le réglage', async () => {
  const backend = settingsBackend();
  const { edit, reply, requests, controls, api, STATE } = await previewSettingsHarness(backend);
  edit({ position: 'topLeft' });
  backend.setDirect({ position: 'bottomRight' });
  reply();
  assert.equal(backend.data.position, 'bottomRight');
  assert.equal(STATE.settings.position, 'topLeft');
  assert.equal(requests.length, 0);
  assert.match(controls.status.textContent, /ont changé ailleurs/);
  assert.equal(controls.retry.textContent, 'Enregistrer mes modifications');

  api.retrySettingsSave();
  assert.equal(requests[0].message.scalars[0].expected, 'bottomRight');
  reply();
  assert.equal(backend.data.position, 'topLeft');
  assert.equal(controls.retry.hidden, true);
});

test('une notification reçue pendant le délai du curseur conserve sa valeur et sa référence', async () => {
  const backend = settingsBackend();
  const { api, requests, reply, finishDebounce, STATE, controls } = await previewSettingsHarness(backend);
  api.editSettings({ backdropOpacity: 80 });
  api.scheduleSettingsSave();
  backend.setDirect({ backdropOpacity: 20, theme: 'nord' });
  assert.equal(STATE.settings.backdropOpacity, 80);
  assert.equal(STATE.settings.theme, 'nord');
  finishDebounce();
  const [change] = requests[0].message.scalars;
  assert.equal(change.value, 80);
  assert.equal(change.expected, 35);
  reply();
  assert.equal(backend.data.backdropOpacity, 20);
  assert.equal(STATE.settings.backdropOpacity, 80);
  api.discardSettingsDraft();
  assert.equal(STATE.settings.backdropOpacity, 20);
  assert.equal(controls.status.textContent, '');
});

test('une réponse retardée préserve les nouvelles saisies et les notifications plus récentes', async () => {
  const backend = settingsBackend();
  const { edit, requests, reply, STATE } = await previewSettingsHarness(backend);
  edit({ position: 'topLeft' });
  const first = requests.shift();
  const result = backend.applyMutation(first.message);
  edit({ position: 'bottomLeft', size: 'medium' });
  assert.equal(requests.length, 0);
  backend.setDirect({ theme: 'nord' });
  first.callback({ ok: true, ...result });
  assert.equal(STATE.settings.theme, 'nord');
  assert.equal(STATE.settings.position, 'bottomLeft');
  assert.equal(requests.length, 1);
  assert.equal(requests[0].message.scalars[0].expected, 'topLeft');
  reply();
  assert.equal(backend.data.position, 'bottomLeft');
  assert.equal(backend.data.size, 'medium');
});

test('un échec de sauvegarde conserve le brouillon jusqu’à une nouvelle tentative', async () => {
  for (const error of [{ error: true }, { runtimeError: true }]) {
    const backend = settingsBackend();
    const { edit, reply, controls, api, STATE, pageStorageAccesses } = await previewSettingsHarness(backend);
    edit({ position: 'topLeft' });
    reply(error);
    assert.match(controls.status.textContent, /sauvegarde a échoué/);
    assert.notEqual(backend.data.position, 'topLeft');
    assert.equal(STATE.settings.position, 'topLeft');
    api.retrySettingsSave();
    reply();
    assert.equal(backend.data.position, 'topLeft');
    assert.equal(controls.status.textContent, '');
    assert.equal(pageStorageAccesses(), 0);
  }
});

test('un contexte indisponible conserve le brouillon sans accéder au stockage de la page', async () => {
  for (const failure of ['missing', 'throw', 'callback']) {
    const backend = settingsBackend();
    const { STATE, edit, controls, pageStorageAccesses, reply } = await previewSettingsHarness(backend, {
      readFailure: failure, writeFailure: failure === 'callback' ? null : failure
    });
    assert.notEqual(STATE.settings.trigger, 'shift');
    assert.match(controls.status.textContent, /Impossible de lire/);
    edit({ position: 'topLeft' });
    if (failure === 'callback') reply({ runtimeError: true });
    assert.match(controls.status.textContent, /[Rr]echargez la page/);
    assert.equal(STATE.settings.position, 'topLeft');
    assert.notEqual(backend.data.position, 'topLeft');
    assert.equal(pageStorageAccesses(), 0);
  }
});

test('un redimensionnement du viewport recalcule les dimensions du panneau', async () => {
  const { STATE, window, timers, runFrames } = await overlayLayoutHarness();
  STATE.panel.style.width = '640px';
  STATE.panel.style.height = '360px';
  window.listeners.resize();
  assert.equal(timers.size, 1);
  [...timers.values()][0]();
  timers.clear();
  runFrames();
  await Promise.resolve();
  assert.equal(STATE.panel.style.width, '960px');
  assert.equal(STATE.panel.style.height, '540px');
  assert.equal(STATE.panel.style.left, '608px');
});

test('une notification interne de l’observateur ne recalcule que la position', async () => {
  const { context, STATE, timers, runFrames } = await overlayLayoutHarness();
  STATE.panel.style.width = '640px';
  STATE.panel.style.height = '360px';
  context.testApi.scheduleOverlayLayout({ debounce: true, resetAttempts: false, updateDimensions: false });
  [...timers.values()][0]();
  timers.clear();
  runFrames();
  await Promise.resolve();
  assert.equal(STATE.panel.style.width, '640px');
  assert.equal(STATE.panel.style.height, '360px');
  assert.equal(STATE.panel.style.left, '928px');
});

test('une notification interne tardive ne retire pas le recalcul complet demandé par resize', async () => {
  const { context, STATE, window, timers, runFrames } = await overlayLayoutHarness();
  STATE.panel.style.width = '640px';
  STATE.panel.style.height = '360px';
  window.listeners.resize();
  context.testApi.scheduleOverlayLayout({ debounce: true, resetAttempts: false, updateDimensions: false });
  assert.equal(timers.size, 1, 'le minuteur est remplacé, pas dupliqué');
  [...timers.values()][0]();
  timers.clear();
  runFrames();
  await Promise.resolve();
  assert.equal(STATE.panel.style.width, '960px');
  assert.equal(STATE.panel.style.height, '540px');
});

test('plusieurs redimensionnements rapides restent bornés et cohérents', async () => {
  const { STATE, window, timers, runFrames } = await overlayLayoutHarness();
  for (let index = 0; index < 6; index++) window.listeners.resize();
  assert.equal(timers.size, 1);
  [...timers.values()][0]();
  timers.clear();
  runFrames();
  await Promise.resolve();
  assert.equal(STATE.panel.style.width, '960px');
  assert.equal(timers.size, 0);
});

test('fermer l’aperçu pendant le délai annule le recalcul sans erreur', async () => {
  const { context, STATE, window, timers, frames, runFrames } = await overlayLayoutHarness();
  window.listeners.resize();
  assert.equal(timers.size, 1);
  context.testApi.doClose();
  assert.equal(timers.size, 0);
  assert.equal(frames.size, 0);
  timers.forEach(callback => callback());
  runFrames();
  assert.equal(STATE.root.classList.contains('peek-visible'), false);
  assert.equal(STATE.panel.style.width, undefined);
});



test('déplacement : les quatre limites du viewport sont respectées', async () => {
  const { context } = await contentHarness();
  const rect = { left: 100, top: 80, width: 640, height: 360 };
  const move = (dx, dy) => context.testApi.panelGestureRect(rect, '', dx, dy, 1000, 800);
  assert.equal(move(-5000, -5000).left, 0);
  assert.equal(move(-5000, -5000).top, 0);
  assert.equal(move(5000, 5000).left, 360);
  assert.equal(move(5000, 5000).top, 440);
  assert.equal(move(30, 40).left, 130);
  assert.equal(move(30, 40).top, 120);
});

test('redimensionnement : chaque bord et coin reste visible et conserve le bord opposé', async () => {
  const { context } = await contentHarness();
  for (const [vw, vh] of [[1400, 900], [700, 500], [280, 200]]) {
    const start = { left: 30, top: 20, width: Math.min(500, vw - 40), height: Math.min(350, vh - 30) };
    for (const direction of ['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw']) {
      for (const dx of [-5000, 0, 5000]) for (const dy of [-5000, 0, 5000]) {
        const rect = context.testApi.panelGestureRect(start, direction, dx, dy, vw, vh);
        assert.ok(rect.left >= 0 && rect.top >= 0);
        assert.ok(rect.width > 0 && rect.height > 0);
        assert.ok(rect.left + rect.width <= vw && rect.top + rect.height <= vh);
        if (direction.includes('w')) assert.equal(rect.left + rect.width, start.left + start.width);
        else assert.equal(rect.left, start.left);
        if (direction.includes('n')) assert.equal(rect.top + rect.height, start.top + start.height);
        else assert.equal(rect.top, start.top);
      }
    }
  }
});

async function gestureHarness() {
  const harness = await contentHarness();
  const { STATE, context, window } = harness;
  window.innerWidth = 1400;
  window.innerHeight = 900;
  const handle = () => {
    const node = element();
    let captured = false;
    node.setPointerCapture = () => { captured = true; };
    node.hasPointerCapture = () => captured;
    node.releasePointerCapture = () => { captured = false; };
    return node;
  };
  const header = handle();
  const west = handle();
  west.dataset.direction = 'w';
  const panel = element();
  Object.defineProperties(panel, {
    offsetWidth: { get: () => parseFloat(panel.style.width ?? '640') },
    offsetHeight: { get: () => parseFloat(panel.style.height ?? '360') }
  });
  panel.getBoundingClientRect = () => ({
    left: parseFloat(panel.style.left ?? '200'), top: parseFloat(panel.style.top ?? '100'),
    width: parseFloat(panel.style.width ?? '640'), height: parseFloat(panel.style.height ?? '360')
  });
  panel.querySelector = () => header;
  panel.querySelectorAll = () => [west];
  STATE.panel = panel;
  STATE.root = element();
  STATE.root.querySelector = selector => selector === '.peek-panel' ? panel : null;
  STATE.root.classList.add('peek-visible');
  STATE.settings.openMode = 'overlay';
  const writes = [];
  const sendMessage = context.chrome.runtime.sendMessage;
  context.chrome.runtime.sendMessage = (message, cb) => {
    if (message.type === 'MUTATE_SETTINGS') {
      const write = { ...harness.store };
      for (const change of message.scalars || []) write[change.key] = change.value;
      Object.assign(harness.store, write);
      writes.push(write);
      cb?.({ ok: true, settings: { ...write } });
      return;
    }
    sendMessage(message, cb);
  };
  context.testApi.initResizeListeners(STATE.root);
  const down = (node, extra = {}) => node.listeners.pointerdown({ button: 0, pointerId: 1,
    clientX: 200, clientY: 100, target: { closest: () => null },
    preventDefault() {}, stopPropagation() {}, ...extra });
  return { ...harness, header, west, down, writes };
}

test('glisser mémorise la position sans changer la taille et nettoie les événements', async () => {
  const { header, down, writes, STATE, context, window } = await gestureHarness();
  down(header);
  header.listeners.pointermove({ pointerId: 1, clientX: 350, clientY: 180 });
  assert.equal(STATE.panel.style.left, '350px');
  context.testApi.applyOverlayLayout();
  assert.equal(STATE.panel.style.left, '350px', 'un recalcul ne doit pas interrompre le geste');
  header.listeners.pointerup({ pointerId: 1 });
  assert.equal(writes.length, 1);
  assert.equal(writes[0].position, 'custom');
  assert.equal(writes[0].customLeft, 350);
  assert.equal(writes[0].customTop, 180);
  assert.equal(writes[0].size, 'relative');
  assert.equal(header.hasPointerCapture(), false);
  assert.equal(header.listeners.pointermove, undefined);
  assert.equal(window.listeners.blur, undefined);
  assert.equal(STATE.root.classList.contains('peek-resizing'), false);
  context.testApi.applyOverlayLayout();
  assert.equal(STATE.panel.style.left, '350px', 'la position doit survivre au recalcul');
  assert.equal(STATE.panel.style.top, '180px');
});

test('un simple clic, un bouton secondaire et le plein écran ne déplacent rien', async () => {
  const { header, down, writes, STATE } = await gestureHarness();
  down(header, { button: 2 });
  assert.equal(header.listeners.pointermove, undefined);
  down(header);
  header.listeners.pointerup({ pointerId: 1 });
  assert.equal(writes.length, 0);
  STATE.settings.size = 'full';
  down(header);
  assert.equal(header.listeners.pointermove, undefined);
});

test('redimensionner à gauche sauvegarde aussi la nouvelle position', async () => {
  const { west, down, writes, STATE, context } = await gestureHarness();
  down(west);
  west.listeners.pointermove({ pointerId: 1, clientX: -800, clientY: 100 });
  west.listeners.pointerup({ pointerId: 1 });
  assert.equal(writes[0].customLeft, 0);
  assert.equal(writes[0].customWidth, 840);
  assert.equal(writes[0].position, 'custom');
  assert.equal(writes[0].size, 'custom');
  assert.equal(STATE.panel.style.left, '0px');
  context.testApi.applyOverlayLayout();
  assert.equal(STATE.panel.style.left, '0px');
  assert.equal(STATE.panel.style.width, '840px');
});

for (const end of ['pointercancel', 'lostpointercapture', 'blur']) {
  test(`le geste se termine lors de ${end}`, async () => {
    const { header, down, window, STATE, writes } = await gestureHarness();
    down(header);
    header.listeners.pointermove({ pointerId: 1, clientX: 250, clientY: 150 });
    if (end === 'blur') window.listeners.blur();
    else header.listeners[end]({ pointerId: 1 });
    assert.equal(header.listeners.pointermove, undefined);
    assert.equal(STATE.root.classList.contains('peek-resizing'), false);
    assert.equal(writes.length, 1);
  });
}


test('les couleurs manuelles survivent à la sauvegarde avec un thème connu sélectionné', () => {
  const { context, node, writes } = popupHarness();
  const fields = node('settings-form').elements;
  fields.theme.value = 'custom';
  node('settings-form').listeners.change();
  fields.customAccent.value = '#123456';
  fields.customBackground.value = '#fafafa';
  context.saveSettings();
  assert.equal(writes.at(-1).theme, 'custom');
  assert.equal(writes.at(-1).customAccent, '#123456');
  fields.theme.value = 'nord';
  node('settings-form').listeners.change();
  context.saveSettings();
  context.setFormSettings(writes.at(-1));
  fields.theme.value = 'custom';
  node('settings-form').listeners.change();
  context.saveSettings();
  assert.equal(writes.at(-1).customAccent, '#123456');
  assert.equal(writes.at(-1).customBackground, '#fafafa');
});


test('les couleurs affichées suivent le thème sans écraser le brouillon personnalisé', () => {
  const { context, node, writes } = popupHarness();
  const form = node('settings-form');
  const fields = form.elements;
  assert.equal(node('theme-colors').disabled, true);
  assert.equal(fields.customAccent.value, '#cba6f7');
  assert.equal(fields.customBackground.value, '#1e1e2e');
  fields.theme.value = 'custom';
  form.listeners.change();
  assert.equal(node('theme-colors').disabled, false);
  fields.customAccent.value = '#abcdef';
  fields.customBackground.value = '#123456';
  fields.customBackdropOpacity.value = '42';
  fields.theme.value = 'everforest';
  form.listeners.change();
  assert.equal(node('theme-colors').disabled, true);
  assert.equal(fields.customAccent.value, '#a7c080');
  assert.equal(fields.customBackground.value, '#2d353b');
  context.saveSettings();
  assert.equal(writes.at(-1).customAccent, '#abcdef');
  assert.equal(writes.at(-1).customBackdropOpacity, 42);
  context.setFormSettings(writes.at(-1));
  assert.equal(fields.customBackground.value, '#2d353b');
  fields.theme.value = 'custom';
  form.listeners.change();
  assert.equal(fields.customAccent.value, '#abcdef');
  assert.equal(fields.customBackground.value, '#123456');
  assert.equal(Number(fields.customBackdropOpacity.value), 42);
});


test('historique A → B → A : précédent revient à B, puis une nouvelle branche efface suivant', async () => {
  const { context, STATE } = await contentHarness();
  STATE.root = element();
  STATE.title = element();
  STATE.urlLabel = element();
  STATE.iframe = {};
  STATE.currentUrl = 'https://example.com/a';
  STATE.previewHistory = [STATE.currentUrl];
  STATE.previewHistoryIndex = 0;
  context.testApi.recordPreviewNavigation('https://example.com/b');
  context.testApi.recordPreviewNavigation('https://example.com/a');
  assert.equal(STATE.previewHistory.length, 3);
  context.testApi.navigatePreviewHistory(-1);
  assert.equal(STATE.iframe.src, 'https://example.com/b');
  context.testApi.recordPreviewNavigation('https://example.com/b');
  assert.equal(STATE.previewHistory.length, 3, 'la confirmation ne crée pas de doublon');
  context.testApi.navigatePreviewHistory(1);
  assert.equal(STATE.iframe.src, 'https://example.com/a');
  context.testApi.navigatePreviewHistory(-1);
  context.testApi.recordPreviewNavigation('https://example.com/c');
  assert.deepEqual(Array.from(STATE.previewHistory), [
    'https://example.com/a', 'https://example.com/b', 'https://example.com/c'
  ]);
});


for (const file of [
  { contents: 'null' }, { contents: '[]' }, { contents: '{"unrelated":1}' },
  { error: true }, { abort: true }, { throw: true }, { size: 2 * 1024 * 1024 }
]) {
  test(`un fichier invalide ou illisible ne modifie pas les réglages : ${JSON.stringify(file)}`, () => {
    const { node, writes } = popupHarness();
    node('import-file').listeners.change({ target: { files: [file] } });
    assert.equal(writes.length, 0);
    assert.match(node('status').textContent, /invalide|Impossible|annulée|volumineux/);
  });
}

test('copier un thème connu prépare les couleurs personnelles sans modifier le thème original', () => {
  const { node, context } = popupHarness();
  const form = node('settings-form');
  form.elements.theme.value = 'nord';
  form.listeners.change();
  node('copy-theme').listeners.click();
  assert.equal(form.elements.theme.value, 'custom');
  assert.equal(form.elements.customBackground.value, '#2e3440');
  assert.equal(node('theme-colors').disabled, false);
  form.elements.customBackground.value = '#123456';
  form.listeners.input();
  form.elements.theme.value = 'nord';
  form.listeners.change();
  assert.equal(form.elements.customBackground.value, '#2e3440');
  assert.equal(context.getFormSettings().customBackground, '#123456');
});

test('enregistrer, remplacer et supprimer un thème personnel', () => {
  const { node, context, writes } = popupHarness();
  const form = node('settings-form');
  node('copy-theme').listeners.click();
  form.elements.customAccent.value = '#123456';
  node('theme-name').value = 'Mon thème';
  node('save-theme').listeners.click();
  assert.equal(writes.at(-1).savedThemes.length, 1);
  const id = writes.at(-1).savedThemes[0].id;
  assert.equal(form.elements.theme.value, `saved:${id}`);
  assert.equal(context.getFormSettings().savedThemes[0].colors.customAccent, '#123456');
  assert.equal(node('delete-theme').disabled, false);
  node('copy-theme').listeners.click();
  form.elements.customAccent.value = '#abcdef';
  node('theme-name').value = 'Mon thème';
  node('save-theme').listeners.click();
  assert.equal(writes.at(-1).savedThemes.length, 1);
  assert.equal(writes.at(-1).savedThemes[0].id, id);
  assert.equal(writes.at(-1).savedThemes[0].colors.customAccent, '#abcdef');
  node('delete-theme').listeners.click();
  assert.equal(writes.at(-1).savedThemes.length, 0);
  assert.equal(form.elements.theme.value, 'custom');
  assert.equal(form.elements.customAccent.value, '#abcdef');
});

test('une erreur de sauvegarde de thème ne modifie pas la bibliothèque', () => {
  const harness = popupHarness();
  harness.fail();
  harness.node('theme-name').value = 'Non enregistré';
  harness.node('save-theme').listeners.click();
  assert.equal(harness.context.getFormSettings().savedThemes.length, 0);
  assert.match(harness.node('status').textContent, /Échec/);
});

test('Modifier met à jour le même thème personnel, avec aperçu et annulation du brouillon', () => {
  const backend = settingsBackend({
    theme: 'saved:lecture', customAccent: '#654321',
    savedThemes: [{ id: 'lecture', name: 'Lecture', colors: { customAccent: '#123456', customBackdropOpacity: 32 } }]
  });
  const { node, context } = popupHarness(backend);
  const form = node('settings-form');
  const preview = new Map();
  node('theme-preview').style.setProperty = (key, value) => preview.set(key, value);
  assert.equal(node('edit-theme').disabled, false);
  node('edit-theme').listeners.click();
  assert.equal(node('theme-colors').disabled, false);
  assert.equal(form.elements.theme.value, 'saved:lecture');
  form.elements.customAccent.value = '#abcdef';
  form.listeners.input();
  assert.equal(preview.get('--peek-accent'), '#abcdef');
  assert.equal(context.getFormSettings().customAccent, '#654321');
  assert.equal(backend.writes.length, 0);
  node('cancel-theme-edit').listeners.click();
  assert.equal(form.elements.customAccent.value, '#123456');
  assert.equal(node('theme-colors').disabled, true);

  node('edit-theme').listeners.click();
  node('theme-name').value = 'Lecture du soir';
  form.elements.customAccent.value = '#abcdef';
  node('save-theme').listeners.click();
  assert.equal(backend.data.savedThemes.length, 1);
  assert.equal(backend.data.savedThemes[0].id, 'lecture');
  assert.equal(backend.data.savedThemes[0].name, 'Lecture du soir');
  assert.equal(backend.data.savedThemes[0].colors.customAccent, '#abcdef');
  assert.equal(backend.data.savedThemes[0].colors.customBackdropOpacity, 32);
  assert.equal(backend.data.customAccent, '#654321');
  assert.equal(node('cancel-theme-edit').hidden, true);
});

test('Modifier garde la saisie lors d’un conflit sur le thème et Réappliquer utilise la saisie courante', () => {
  const backend = settingsBackend({
    theme: 'saved:lecture',
    savedThemes: [{ id: 'lecture', name: 'Lecture', colors: { customAccent: '#123456' } }]
  });
  const { node } = popupHarness(backend);
  const form = node('settings-form');
  node('edit-theme').listeners.click();
  form.elements.customAccent.value = '#abcdef';
  const other = backend.data.savedThemes[0];
  backend.applyMutation({ savedThemes: [{ id: other.id, theme: { ...other, name: 'Autre nom' } }] });
  node('save-theme').listeners.click();
  assert.equal(node('conflict-notice').hidden, false);
  assert.equal(backend.data.savedThemes[0].name, 'Autre nom');
  assert.equal(form.elements.customAccent.value, '#abcdef');
  assert.equal(node('theme-name').value, 'Lecture');
  node('theme-name').value = 'Lecture du soir';
  node('reapply-settings').listeners.click();
  assert.equal(backend.data.savedThemes[0].id, 'lecture');
  assert.equal(backend.data.savedThemes[0].name, 'Lecture du soir');
  assert.equal(backend.data.savedThemes[0].colors.customAccent, '#abcdef');
});

test('la réponse d’enregistrement d’un thème laisse les changements saisis entre-temps dans l’éditeur', () => {
  const backend = settingsBackend({
    theme: 'saved:lecture',
    savedThemes: [{ id: 'lecture', name: 'Lecture', colors: { customAccent: '#123456' } }]
  });
  const { context, node } = popupHarness(backend);
  const form = node('settings-form');
  const send = context.chrome.runtime.sendMessage;
  let reply;
  context.chrome.runtime.sendMessage = (message, callback) => send(message, response => {
    reply = () => callback(response);
  });
  node('edit-theme').listeners.click();
  form.elements.customAccent.value = '#abcdef';
  node('save-theme').listeners.click();
  form.elements.customAccent.value = '#234567';
  reply();
  assert.equal(backend.data.savedThemes[0].colors.customAccent, '#abcdef');
  assert.equal(form.elements.customAccent.value, '#234567');
  assert.equal(node('theme-colors').disabled, false);
  assert.match(node('status').textContent, /modifications restent/);
  node('save-theme').listeners.click();
  reply();
  assert.equal(backend.data.savedThemes[0].colors.customAccent, '#234567');
  assert.equal(node('cancel-theme-edit').hidden, true);
});

test('la miniature suit le thème, le cadre, l’ombre et l’animation', () => {
  const { node } = popupHarness();
  const form = node('settings-form');
  const preview = node('theme-preview');
  const styles = new Map();
  preview.style.setProperty = (name, value) => styles.set(name, value);
  form.elements.theme.value = 'everforest';
  form.elements.frameStyle.value = 'square';
  form.elements.panelShadow.value = 'glow';
  form.elements.animation.value = 'bounce';
  form.listeners.change();
  assert.equal(styles.get('--peek-bg'), '#2d353b');
  assert.equal(preview.dataset.frameStyle, 'square');
  assert.equal(preview.dataset.panelShadow, 'glow');
  assert.equal(preview.dataset.animation, 'bounce');
  node('replay-preview').listeners.click();
  assert.equal(node('sample-panel').classList.contains('sample-animate'), true);
});

test('changer l’animation ou sa vitesse rejoue la miniature avec la durée choisie', () => {
  const { context, node } = popupHarness();
  const form = node('settings-form');
  const panel = node('sample-panel');
  const styles = new Map();
  node('theme-preview').style.setProperty = (name, value) => styles.set(name, value);
  form.elements.animation.name = 'animation';
  form.elements.animation.value = 'scale';
  form.listeners.change({ target: form.elements.animation });
  assert.equal(panel.classList.contains('sample-animate'), true);
  panel.classList.remove('sample-animate');
  // The simulated radios do not automatically uncheck their siblings.
  form.querySelector('input[name="animationSpeed"]:checked').checked = false;
  context.setRadioValue('animationSpeed', 'slow');
  form.listeners.change({ target: { name: 'animationSpeed' } });
  assert.equal(panel.classList.contains('sample-animate'), true);
  assert.equal(styles.get('--sample-duration'), '560ms');
  form.elements.animation.value = 'none';
  form.listeners.change({ target: form.elements.animation });
  assert.equal(styles.get('--sample-duration'), '0ms');
});

test('la pause conserve les clics natifs même si une règle autorise le lien', async () => {
  const { STATE, click, messages } = await contentHarness();
  STATE.isPaused = true;
  STATE.settings.domainRules = 'example.com = compact';
  for (const type of ['click', 'auxclick']) {
    assert.deepEqual(click('https://example.com/', type), { prevented: false, stopped: false });
  }
  assert.equal(messages.length, 0);
  STATE.isPaused = false;
  assert.equal(click('https://example.com/').prevented, true);
});

test('la notification de pause vise aussi une page dont l’hôte se termine par un point', async () => {
  const { context, window, click } = await contentHarness();
  window.location.href = 'https://source.example./article';
  const onMessage = context.chrome.runtime.onMessage.listener;
  onMessage({ type: 'SITE_PAUSE_CHANGED', hostname: 'source.example', paused: true });
  assert.equal(click('https://target.example/').prevented, false);
  onMessage({ type: 'SITE_PAUSE_CHANGED', hostname: 'source.example.', paused: false });
  assert.equal(click('https://target.example/').prevented, true);
});

test('les déclencheurs attendent une lecture valide des réglages et de la pause', async () => {
  let readSettings, readPause;
  const { context, click, messages, document, Element } = await contentHarness({
    configure(context) {
      context.chrome.storage.local.get = (_, callback) => { readSettings = callback; };
      const send = context.chrome.runtime.sendMessage;
      context.chrome.runtime.sendMessage = (message, callback) => {
        if (message.type === 'GET_SITE_PAUSE') readPause = callback;
        else send(message, callback);
      };
    }
  });
  const url = 'https://target.example/';
  const anchor = Object.assign(new Element(), { href: url });
  anchor.closest = () => anchor;
  document.listeners.pointerover({ target: anchor });
  const onMessage = context.chrome.runtime.onMessage.listener;
  assert.deepEqual(click(url, 'click'), { prevented: false, stopped: false });
  onMessage({ type: 'PREVIEW_URL', url });
  onMessage({ type: 'PREVIEW_HOVERED_LINK' });
  assert.equal(messages.length, 0);
  readSettings({ ...settingsApi.PEEK_DEFAULT_SETTINGS, openMode: 'compact', middleClick: true });
  await Promise.resolve();
  assert.equal(click(url, 'auxclick').prevented, false);
  readPause({ ok: true, paused: false });
  assert.equal(click(url, 'auxclick').prevented, true);
});

test('une lecture de la pause retardée ne remplace pas une notification plus récente', async () => {
  let readPause;
  const { context, click } = await contentHarness({ configure(context) {
    const send = context.chrome.runtime.sendMessage;
    context.chrome.runtime.sendMessage = (message, callback) => {
      if (message.type === 'GET_SITE_PAUSE') readPause = callback;
      else send(message, callback);
    };
  } });
  const onMessage = context.chrome.runtime.onMessage.listener;
  onMessage({ type: 'SITE_PAUSE_CHANGED', hostname: 'source.example', paused: true });
  readPause({ ok: true, paused: false });
  assert.equal(click('https://target.example/').prevented, false);
  onMessage({ type: 'SITE_PAUSE_CHANGED', hostname: 'source.example', paused: false });
  assert.equal(click('https://target.example/').prevented, true);
});

test('une lecture de réglages ou une réponse de pause invalide laisse le lien suivre sa route', async () => {
  for (const invalid of ['settings', 'pause']) {
    const { click, messages } = await contentHarness({ configure(context) {
      if (invalid === 'settings') context.chrome.storage.local.get = (_, callback) => callback(undefined);
      else {
        const send = context.chrome.runtime.sendMessage;
        context.chrome.runtime.sendMessage = (message, callback) => {
          if (message.type === 'GET_SITE_PAUSE') callback({ ok: true });
          else send(message, callback);
        };
      }
    } });
    assert.equal(click('https://target.example/', 'click').prevented, false, invalid);
    assert.equal(messages.length, 0);
  }
});

test('l’ouverture compacte automatique préserve l’URL de l’aperçu affiché', async () => {
  const { context, STATE, click, messages } = await overlayLayoutHarness();
  STATE.currentUrl = 'https://preview.example/';
  const url = 'https://compact.example/';
  assert.equal(click(url).prevented, true);
  assert.equal(messages.at(-1).type, 'OPEN_COMPACT_WINDOW');
  assert.equal(messages.at(-1).url, url);
  assert.equal(STATE.currentUrl, 'https://preview.example/');
  context.testApi.openCurrentInTab();
  assert.equal(messages.at(-1).url, 'https://preview.example/');
});

test('une transition ou une réponse compacte ancienne laisse le nouvel aperçu intact', async () => {
  for (const phase of ['transition', 'reply']) {
    const { context, STATE, timers } = await overlayLayoutHarness();
    STATE.settings.openMode = 'overlay';
    STATE.settings.animation = phase === 'transition' ? 'slide' : 'none';
    STATE.settings.closeAfterOpen = true;
    STATE.currentUrl = 'https://preview.example/one';
    STATE.settingsButton = element();
    STATE.title = element();
    STATE.urlLabel = element();
    const requests = [];
    context.chrome.runtime.sendMessage = (message, reply) => requests.push({ message, reply });
    context.testApi.openCurrentInPopup();
    context.testApi.openCurrentInPopup();
    const delayedLaunch = [...timers.values()][0];
    const next = new URL('https://preview.example/two');
    context.testApi.openPreview({ textContent: 'Autre lien' }, next);
    if (phase === 'transition') {
      delayedLaunch();
      assert.equal(requests.length, 0);
    } else {
      assert.equal(requests.length, 1);
      assert.equal(requests[0].message.url, 'https://preview.example/one');
      requests[0].reply({ ok: true });
    }
    assert.equal(STATE.root.classList.contains('peek-visible'), true);
    assert.equal(STATE.currentUrl, next.href);
  }
});

test('une ouverture compacte sans confirmation conserve l’aperçu et évite un onglet de secours en double', async () => {
  const { context, STATE } = await overlayLayoutHarness();
  const notice = element();
  context.document.getElementById = () => notice;
  STATE.currentUrl = 'https://preview.example/';
  STATE.settings.animation = 'none';
  STATE.settings.closeAfterOpen = true;
  const requests = [];
  context.chrome.runtime.sendMessage = (message, callback) => requests.push({ message, callback });
  context.testApi.openCurrentInPopup();
  requests[0].callback(undefined);
  assert.equal(STATE.root.classList.contains('peek-visible'), true);
  assert.equal(requests.length, 1);
  assert.match(notice.textContent, /Impossible de confirmer/);
  context.testApi.openCurrentInPopup();
  requests[1].callback({ ok: false });
  assert.equal(requests[2].message.type, 'OPEN_URL_IN_TAB');
  assert.equal(STATE.root.classList.contains('peek-visible'), true);
  requests[2].callback({ ok: true });
  assert.equal(STATE.root.classList.contains('peek-visible'), false);
});

test('l’ouverture compacte conserve l’aperçu sans transition si la fermeture est désactivée', async () => {
  const { context, STATE, timers } = await overlayLayoutHarness();
  STATE.currentUrl = 'https://preview.example/';
  STATE.settings.animation = 'slide';
  STATE.settings.closeAfterOpen = false;
  let reply;
  context.chrome.runtime.sendMessage = (message, callback) => {
    assert.equal(message.type, 'OPEN_COMPACT_WINDOW');
    reply = callback;
  };
  context.testApi.openCurrentInPopup();
  assert.equal(timers.size, 0);
  assert.equal(STATE.root.classList.contains('peek-to-compact'), false);
  reply({ ok: true });
  assert.equal(STATE.root.classList.contains('peek-visible'), true);
  assert.equal(STATE.currentUrl, 'https://preview.example/');
});

test('une ouverture compacte après invalidation du contexte invite à recharger la page', async () => {
  for (const phase of ['initial', 'fallback']) {
    const { context, click, window, document } = await contentHarness();
    const notice = element();
    document.getElementById = () => notice;
    let opened = false;
    let reply;
    window.open = () => { opened = true; };
    context.chrome.runtime.sendMessage = (message, cb) => {
      if (phase === 'fallback' && message.type === 'OPEN_COMPACT_WINDOW') { reply = cb; return; }
      throw new Error('Extension context invalidated.');
    };
    assert.doesNotThrow(() => click('https://news.google.com/articles/test'));
    if (reply) assert.doesNotThrow(() => reply({ ok: false }));
    assert.match(notice.textContent, /Rechargez cette page/);
    assert.equal(opened, false);
  }
});

test('Échap ferme une fenêtre compacte sans barre, en respectant la préférence', async () => {
  const { STATE, document, messages } = await contentHarness();
  STATE.compactWindowId = 42;
  STATE.settings.closeWithEsc = false;
  document.listeners.keydown({ key: 'Escape' });
  assert.equal(messages.length, 0);
  STATE.settings.closeWithEsc = true;
  document.listeners.keydown({ key: 'Escape' });
  assert.equal(messages.length, 1);
  assert.equal(messages[0].type, 'CLOSE_COMPACT_WINDOW');
  assert.equal(messages[0].windowId, 42);
});

test('Échap relayé ferme une fenêtre compacte et épargne les onglets ordinaires', async () => {
  const { context, STATE, messages } = await contentHarness();
  const receive = context.chrome.runtime.onMessage.listener;
  const escape = { type: 'FRAME_ESCAPE', requestId: null };
  receive(escape);
  assert.equal(messages.length, 0);
  STATE.compactWindowId = 42;
  STATE.settings.closeWithEsc = false;
  receive(escape);
  assert.equal(messages.length, 0);
  STATE.settings.closeWithEsc = true;
  receive(escape);
  assert.equal(messages[0].type, 'CLOSE_COMPACT_WINDOW');
  assert.equal(messages[0].windowId, 42);
});

test('avec un aperçu ouvert, Échap relayé doit provenir de son iframe', async () => {
  const { context, window, STATE, messages } = await overlayLayoutHarness();
  const receive = context.chrome.runtime.onMessage.listener;
  STATE.compactWindowId = 42;
  STATE.settings.animation = 'none';
  STATE.currentUrl = 'https://preview.example/';
  receive({ type: 'FRAME_ESCAPE', requestId: null });
  assert.equal(STATE.root.classList.contains('peek-visible'), true);
  let challenge;
  STATE.iframe.contentWindow = { postMessage(message) { challenge = message.requestId; } };
  window.listeners.message({
    source: STATE.iframe.contentWindow, origin: 'https://preview.example',
    data: { source: 'peek-preview', type: 'PEEK_FRAME_READY' }
  });
  receive({ type: 'FRAME_ESCAPE', requestId: challenge });
  assert.equal(messages.length, 0);
  assert.equal(STATE.root.classList.contains('peek-visible'), false);
});

function popupNavigation(harness) {
  const keys = ['general', 'appearance', 'data'];
  const buttons = keys.map(section => Object.assign(element(), {
    dataset: { section }, focus() { this.focused = true; }
  }));
  const sections = keys.map(section => Object.assign(element(), { dataset: { section } }));
  const original = harness.context.document.querySelectorAll;
  harness.context.document.querySelectorAll = selector => selector === '.section-nav-btn' ? buttons
    : selector === '.form-section' ? sections : original(selector);
  harness.context.initSectionNav();
  return { buttons, sections };
}

test('les rubriques se parcourent au clavier avec sélection et focus synchronisés', () => {
  const harness = popupHarness();
  const { buttons, sections } = popupNavigation(harness);
  let prevented = false;
  buttons[0].listeners.keydown({ key: 'ArrowLeft', preventDefault() { prevented = true; } });
  assert.equal(prevented, true);
  assert.equal(buttons[2].focused, true);
  assert.equal(buttons[2]['aria-selected'], 'true');
  assert.equal(buttons[2].tabIndex, 0);
  assert.equal(buttons[0].tabIndex, -1);
  assert.equal(sections[2].hidden, false);
  assert.equal(sections[0].hidden, true);
  assert.equal(harness.node('appearance-preview').hidden, true);
  assert.equal(harness.node('settings-workspace').dataset.section, 'data');
  buttons[2].listeners.keydown({ key: 'Home', preventDefault() {} });
  assert.equal(sections[0].hidden, false);
  buttons[0].listeners.keydown({ key: 'End', preventDefault() {} });
  assert.equal(sections[2].hidden, false);
  buttons[1].listeners.click();
  assert.equal(sections[1].hidden, false);
  assert.equal(sections[2].hidden, true);
  assert.equal(harness.node('appearance-preview').hidden, false);
  assert.equal(harness.node('settings-workspace').dataset.section, 'appearance');
  buttons[0].listeners.click();
  assert.equal(harness.node('appearance-preview').hidden, true);
  assert.equal(harness.node('settings-workspace').dataset.section, 'general');
});

test('une valeur invalide révèle sa rubrique et ses sections repliées', () => {
  const harness = popupHarness();
  const { sections } = popupNavigation(harness);
  const outer = { tagName: 'DETAILS', open: false, parentElement: harness.node('settings-form') };
  const inner = { tagName: 'DETAILS', open: false, parentElement: outer };
  let focused = false;
  harness.node('settings-form').listeners.invalid({ target: {
    closest() { return sections[1]; }, parentElement: inner, focus() { focused = true; }
  } });
  assert.equal(sections[1].hidden, false);
  assert.equal(sections[0].hidden, true);
  assert.equal(harness.node('appearance-preview').hidden, false);
  assert.equal(inner.open, true);
  assert.equal(outer.open, true);
  assert.equal(focused, true);
  assert.equal(harness.writes.length, 0);
});

test('annuler restaure les réglages sauvegardés et la miniature sans écriture', () => {
  const { context, node, writes } = popupHarness();
  const form = node('settings-form');
  form.elements.position.value = 'topLeft';
  node('backdropIntensitySlider').value = '82';
  node('backdropIntensitySlider').listeners.input();
  context.saveSettings();
  form.elements.position.value = 'bottomRight';
  node('backdropIntensitySlider').value = '20';
  node('backdropIntensitySlider').listeners.input();
  node('discard-changes').listeners.click();
  assert.equal(form.elements.position.value, 'topLeft');
  assert.equal(Number(node('backdropIntensitySlider').value), 82);
  assert.equal(writes.length, 1);
});

test('une sauvegarde échouée ne change pas les réglages restaurés par Annuler', () => {
  const harness = popupHarness();
  const { context, node } = harness;
  const original = node('settings-form').elements.openMode.value;
  node('settings-form').elements.openMode.value = 'compact';
  harness.fail();
  context.saveSettings();
  node('discard-changes').listeners.click();
  assert.equal(node('settings-form').elements.openMode.value, original);
});

test('le résultat de copie est annoncé et la copie manuelle utilise l’adresse actuelle', async () => {
  const { context, STATE, window } = await overlayLayoutHarness();
  STATE.currentUrl = 'https://preview.example/article?state=1';
  STATE.copyStatus = element();
  STATE.copyManualButton = element();
  const prompts = [];
  window.prompt = (message, value) => prompts.push(value);

  for (const clipboard of [undefined, {
    async writeText() { throw new Error('Clipboard refused'); }
  }]) {
    context.navigator = { clipboard };
    await context.testApi.copyCurrentUrl();
    assert.match(STATE.copyStatus.textContent, /Impossible de copier/);
    assert.equal(STATE.copyManualButton.hidden, false);
  }
  context.testApi.openManualCopy();
  assert.deepEqual(prompts, [STATE.currentUrl]);

  const copied = [];
  context.navigator = { clipboard: { async writeText(url) { copied.push(url); } } };
  await context.testApi.copyCurrentUrl();
  assert.deepEqual(copied, [STATE.currentUrl]);
  assert.equal(STATE.copyStatus.textContent, 'URL copiée.');
  assert.equal(STATE.copyManualButton.hidden, true);
  context.testApi.openManualCopy();
  assert.equal(prompts.length, 1);
});

test('un refus de copie reçu après navigation laisse le nouvel aperçu intact', async () => {
  const { context, STATE } = await overlayLayoutHarness();
  STATE.currentUrl = 'https://preview.example/one';
  STATE.previewHistory = [STATE.currentUrl];
  STATE.previewHistoryIndex = 0;
  STATE.title = element();
  STATE.urlLabel = element();
  STATE.copyStatus = element();
  STATE.copyManualButton = element();
  let reject;
  context.navigator = { clipboard: { writeText() {
    return new Promise((resolve, fail) => { reject = fail; });
  } } };
  const copying = context.testApi.copyCurrentUrl();
  context.testApi.recordPreviewNavigation('https://preview.example/two');
  reject(new Error('Clipboard refused'));
  await copying;
  assert.equal(STATE.copyStatus.textContent, '');
  assert.equal(STATE.copyManualButton.hidden, true);
});

test('ouvrir dans un onglet ferme toujours l’aperçu après succès, même épinglé', async () => {
  const { context, STATE, messages } = await contentHarness();
  STATE.root = element(); STATE.root.classList.add('peek-visible');
  STATE.iframe = { removeAttribute() {} };
  STATE.settings.animation = 'none';
  STATE.settings.closeAfterOpen = false;
  STATE.isPinned = true;
  STATE.currentUrl = 'https://redirect.example/article';
  context.testApi.openCurrentInTab();
  assert.equal(messages.at(-1).url, 'https://redirect.example/article');
  assert.equal(messages.at(-1).type, 'OPEN_URL_IN_TAB');
  assert.equal(STATE.root.classList.contains('peek-visible'), false);
});

test('une réponse ancienne ne ferme pas un nouvel aperçu, et un échec est signalé', async () => {
  const { context, STATE } = await contentHarness();
  STATE.root = element(); STATE.root.classList.add('peek-visible');
  STATE.iframe = { removeAttribute() {} };
  STATE.settings.animation = 'slide';
  STATE.currentUrl = 'https://example.com/one';
  const notice = element();
  context.document.getElementById = () => notice;
  context.chrome.runtime.sendMessage = (m, cb) => cb({ ok: false });
  context.testApi.openCurrentInTab();
  assert.equal(STATE.root.classList.contains('peek-visible'), false);
  assert.match(notice.textContent, /Impossible d’ouvrir/);
  let complete;
  STATE.currentUrl = 'https://example.com/two';
  STATE.root.classList.add('peek-visible');
  context.chrome.runtime.sendMessage = (m, cb) => { complete = cb; };
  context.testApi.openCurrentInTab();
  assert.equal(STATE.root.classList.contains('peek-visible'), false);
  STATE.currentUrl = 'https://example.com/three';
  STATE.root.classList.add('peek-visible');
  complete({ ok: true });
  assert.equal(STATE.root.classList.contains('peek-visible'), true);
  assert.equal(STATE.currentUrl, 'https://example.com/three');
});

test('une réponse de règle reçue après une navigation ne remplace pas l’état du nouvel aperçu', async () => {
  const { context, STATE } = await overlayLayoutHarness();
  const button = element(), status = element(), select = { value: 'compact' }, host = element();
  const originalQuery = STATE.root.querySelector;
  Object.assign(STATE, { currentUrl: 'https://target.example/article', title: element(),
    urlLabel: element(), settingsButton: element() });
  STATE.root.querySelector = selector => ({
    '.peek-site-save': button, '.peek-site-status': status, '.peek-site-mode': select,
    '.peek-site-host': host
  }[selector] || originalQuery(selector));
  let reply;
  context.chrome.runtime.sendMessage = (message, callback) => {
    assert.equal(message.url, 'https://target.example/article');
    reply = callback;
  };
  context.testApi.savePreviewSiteRule();
  assert.equal(button.disabled, true);
  STATE.settings.openMode = 'overlay';
  context.testApi.openPreview({ textContent: 'Autre lien' }, new URL('https://target.example/other'));
  STATE.settings.domainRules = 'target.example = blocked';
  reply({ ok: true, hostname: 'target.example', domainRules: 'target.example = compact' });
  assert.equal(button.disabled, false);
  assert.equal(status.textContent, '');
  assert.equal(STATE.settings.domainRules, 'target.example = blocked');
});

test('annuler une suppression de thème restaure sa palette et sa persistance', () => {
  const { context, node, writes } = popupHarness();
  node('theme-name').value = 'Lecture'; node('save-theme').listeners.click();
  const theme = writes.at(-1).savedThemes[0];
  node('delete-theme').listeners.click();
  assert.equal(writes.at(-1).savedThemes.length, 0);
  node('undo-delete').listeners.click();
  assert.equal(writes.at(-1).savedThemes[0].id, theme.id);
  assert.equal(writes.at(-1).theme, `saved:${theme.id}`);
  assert.equal(context.getFormSettings().savedThemes.length, 1);
});

test('le bouton de rétablissement d’un thème expire', () => {
  const { context, node, timers } = popupHarness();
  node('theme-name').value = 'Lecture'; node('save-theme').listeners.click();
  node('delete-theme').listeners.click();
  const expire = [...timers.values()].find(fn => fn.name === 'clearDeletionUndo');
  assert.ok(expire); expire();
  node('undo-delete').listeners.click();
  assert.equal(context.getFormSettings().savedThemes.length, 0);
  assert.equal(node('undo-notice').hidden, true);
});

test('la reprise de lecture est inactive dans les iframes ordinaires et respecte l’intervention de l’utilisateur', async () => {
  const { context, window, messages } = await contentHarness({ embedded: true });
  window.parent = window.top;
  const intervals = new Map(); let id = 0;
  window.setInterval = fn => { intervals.set(++id, fn); return id; };
  window.clearInterval = id => intervals.delete(id);
  window.scrollX = 0; window.scrollY = 0;
  window.scrollTo = (x, y) => { window.scrollX = x; window.scrollY = y; };
  assert.equal(messages[0].type, 'PEEK_FRAME_READY');
  assert.equal(Object.hasOwn(messages[0], 'url'), false);
  const requests = [];
  let accepted = false;
  context.chrome.runtime.sendMessage = (message, cb) => {
    requests.push(message);
    cb({ ok: accepted, position: { x: 0, y: 350 } });
  };
  window.listeners.scroll();
  assert.equal(requests.length, 0);
  window.listeners.message({ source: {}, data: { source: 'peek-preview-host', type: 'SYNC_PREVIEW_FRAME', requestId: 'a'.repeat(32) } });
  assert.equal(requests.length, 0);
  const challenge = { source: window.top, data: { source: 'peek-preview-host', type: 'SYNC_PREVIEW_FRAME', requestId: 'a'.repeat(32) } };
  window.listeners.message(challenge);
  assert.deepEqual(requests.map(message => message.type), ['REPORT_PREVIEW_FRAME']);
  assert.equal(window.scrollY, 0);
  accepted = true;
  window.listeners.message(challenge);
  assert.equal(window.scrollY, 350);
  window.scrollY = 600; window.listeners.scroll();
  window.listeners.pagehide();
  assert.equal(requests.at(-1).type, 'SAVE_READING_POSITION');
  assert.equal(requests.at(-1).y, 600);
  assert.equal(intervals.size, 0);
});

test('la restauration différée ne reprend pas après une intervention de l’utilisateur', async () => {
  const { context, window } = await contentHarness({ embedded: true });
  window.parent = window.top;
  window.setInterval = () => 1; window.clearInterval = () => {};
  let complete; let scrolls = 0;
  window.scrollTo = () => { scrolls++; };
  context.chrome.runtime.sendMessage = (message, cb) => {
    if (message.type === 'REPORT_PREVIEW_FRAME') cb({ ok: true });
    else complete = cb;
  };
  window.listeners.message({ source: window.top, data: { source: 'peek-preview-host', type: 'SYNC_PREVIEW_FRAME', requestId: 'a'.repeat(32) } });
  window.listeners.wheel();
  complete({ ok: true, position: { x: 0, y: 1000 } });
  assert.equal(scrolls, 0);
});

test('une restauration de thème échouée conserve la possibilité de réessayer', () => {
  const harness = popupHarness();
  const { context, node } = harness;
  node('theme-name').value = 'Lecture'; node('save-theme').listeners.click();
  node('delete-theme').listeners.click(); harness.fail();
  node('undo-delete').listeners.click();
  assert.equal(context.getFormSettings().savedThemes.length, 0);
  assert.equal(node('undo-notice').hidden, false);
  assert.match(node('status').textContent, /Échec/);
});

test('ouvrir dans un onglet retire immédiatement l’aperçu animé, sans attendre les minuteries de l’onglet source', async () => {
  const { context, STATE, window, timers } = await contentHarness();
  context.setTimeout = window.setTimeout;
  STATE.root = element(); STATE.root.classList.add('peek-visible');
  STATE.panel = element();
  let unloaded = false;
  STATE.iframe = { removeAttribute(name) { if (name === 'src') unloaded = true; } };
  STATE.currentUrl = 'https://example.com/article';
  STATE.settings.animation = 'slide';
  STATE.settings.closeAfterOpen = false;
  context.testApi.openCurrentInTab();
  assert.equal(STATE.root.classList.contains('peek-visible'), false);
  assert.equal(unloaded, true);
  assert.equal(STATE.currentUrl, '');
  assert.equal(timers.size, 0);
});

test('le clic ferme l’aperçu avant de demander l’onglet, même sans réponse de l’arrière-plan', async () => {
  const { context, STATE } = await contentHarness();
  STATE.root = element(); STATE.root.classList.add('peek-visible');
  let unloaded = false;
  STATE.iframe = { removeAttribute() { unloaded = true; } };
  STATE.currentUrl = 'https://example.com/article';
  STATE.isPinned = true;
  STATE.settings.animation = 'slide';
  context.document.getElementById = () => element();
  let requested;
  context.chrome.runtime.sendMessage = message => {
    assert.equal(STATE.root.classList.contains('peek-visible'), false);
    assert.equal(unloaded, true);
    requested = message;
    // Deliberately never acknowledge the request, as can happen when the
    // Chromium derivative switches focus away from the originating page.
  };
  context.testApi.openCurrentInTab();
  assert.equal(STATE.root.classList.contains('peek-visible'), false);
  assert.equal(requested.url, 'https://example.com/article');
});


test('le stockage simulé applique les validations et conflits du réducteur partagé', () => {
  const backend = settingsBackend();
  const before = JSON.stringify(backend.data);
  for (const [message, error] of [
    [{ scalars: [{ key: 'unknown', value: true }] }, 'Réglage inconnu.'],
    [{ domainRules: [{ domain: '', mode: 'overlay' }] }, 'Domaine de règle invalide.'],
    [{ domainRules: [{ domain: 'example.com', mode: 'unknown' }] }, 'Mode de règle invalide.'],
    [{ savedThemes: [{ id: 'invalid id', theme: null }] }, 'Identifiant de thème invalide.'],
    [{ savedThemes: [{ id: 'valid', theme: {} }] }, 'Thème invalide.']
  ]) {
    assert.throws(() => backend.applyMutation(message), { message: error });
  }
  const actual = backend.data.backdropOpacity;
  const result = backend.applyMutation({ scalars: [{ key: 'backdropOpacity', expected: -1, value: 80 }] });
  assert.equal(JSON.stringify(result.conflict), JSON.stringify({ kind: 'scalar', key: 'backdropOpacity', expected: -1, actual }));
  assert.equal(JSON.stringify(backend.data), before);
  assert.equal(backend.writes.length, 0);
});

test('notifications actives : un champ local garde sa référence et Réappliquer prend la saisie actuelle', () => {
  const backend = settingsBackend(), a = popupHarness(backend), b = popupHarness(backend);
  a.node('settings-form').elements.position.value = 'topLeft';
  b.node('settings-form').elements.position.value = 'bottomRight'; b.context.saveSettings();
  a.context.saveSettings();
  assert.equal(backend.data.position, 'bottomRight');
  assert.equal(a.node('conflict-notice').hidden, false);
  a.node('settings-form').elements.position.value = 'center';
  a.node('reapply-settings').listeners.click();
  assert.equal(backend.data.position, 'center');
});

test('notifications actives : une modification concurrente du même thème signale un conflit', () => {
  const backend = settingsBackend({
    savedThemes: [{ id: 'shared', name: 'Original', colors: { customAccent: '#111111' } }]
  });
  const a = popupHarness(backend), b = popupHarness(backend);
  vm.runInContext('savedThemesDraft[0].colors.customAccent = "#222222"', a.context);
  vm.runInContext('savedThemesDraft[0].colors.customAccent = "#333333"', b.context);
  b.context.saveSettings(); a.context.saveSettings();
  assert.equal(a.node('conflict-notice').hidden, false);
});

test('une requête unique préserve les changements du même champ et les éditeurs pendant sa réponse', () => {
  const p = popupHarness(), pending = [], send = p.context.chrome.runtime.sendMessage;
  p.context.chrome.runtime.sendMessage = (...args) => pending.push(args);
  p.node('settings-form').elements.position.value = 'topLeft'; p.context.saveSettings(); p.context.saveSettings();
  assert.equal(pending.length, 1);
  p.node('settings-form').elements.position.value = 'bottomRight';
  p.node('theme-name').value = 'Mon thème';
  send(...pending.shift());
  assert.equal(p.backend.data.position, 'topLeft');
  assert.equal(p.node('settings-form').elements.position.value, 'bottomRight');
  assert.equal(p.node('theme-name').value, 'Mon thème');
  assert.equal(p.node('conflict-notice').hidden, true);
  p.context.saveSettings(); send(...pending.shift());
  assert.equal(p.backend.data.position, 'bottomRight');
});

test('un nom de thème reste saisi pendant une notification externe sans rapport', () => {
  const backend = settingsBackend(), a = popupHarness(backend), b = popupHarness(backend);
  a.node('theme-name').value = 'Lecture';
  b.node('settings-form').elements.openMode.value = 'compact'; b.context.saveSettings();
  assert.equal(a.node('theme-name').value, 'Lecture');
});

test('un nom propre suit un renommage externe mais une saisie numérique partielle reste intacte', () => {
  const backend = settingsBackend({ theme: 'saved:t', savedThemes: [{ id: 't', name: 'Ancien', colors: { customAccent: '#111111' } }] });
  const a = popupHarness(backend);
  a.node('settings-form').elements.customWidth.value = '12';
  backend.setDirect({ savedThemes: [{ id: 't', name: 'Nouveau', colors: { customAccent: '#111111' } }], openMode: 'compact' });
  assert.equal(a.node('theme-name').value, 'Nouveau');
  assert.equal(a.node('settings-form').elements.customWidth.value, '12');
});

test('une réponse retardée ne remplace pas une notification plus récente', () => {
  for (const laterEdit of [false, true]) {
    const backend = settingsBackend(), a = popupHarness(backend), b = popupHarness(backend);
    const send = a.context.chrome.runtime.sendMessage; let reply;
    a.context.chrome.runtime.sendMessage = (message, cb) => send(message, result => { reply = () => cb(result); });
    a.node('settings-form').elements.position.value = 'topLeft'; a.context.saveSettings();
    if (laterEdit) a.node('settings-form').elements.position.value = 'center';
    b.node('settings-form').elements.position.value = 'bottomRight'; b.context.saveSettings();
    reply();
    assert.equal(a.node('settings-form').elements.position.value, laterEdit ? 'center' : 'bottomRight');
    if (laterEdit) {
      a.context.saveSettings(); reply();
      assert.equal(a.node('conflict-notice').hidden, false);
      assert.equal(backend.data.position, 'bottomRight');
    }
  }
});

test('import, reset et thème préservent les éditeurs et les champs modifiés pendant leur réponse', () => {
  for (const action of ['import', 'reset', 'theme']) {
    const p = popupHarness(), send = p.context.chrome.runtime.sendMessage; let reply;
    p.context.chrome.runtime.sendMessage = (message, cb) => send(message, response => { reply = () => cb(response); });
    if (action === 'import') p.node('import-file').listeners.change({ target: { files: [{ contents: '{"openMode":"compact"}' }] } });
    if (action === 'reset') {
      p.node('reset').listeners.click();
      p.node('confirm-reset').listeners.click();
    }
    if (action === 'theme') { p.node('theme-name').value = 'Lecture'; p.node('save-theme').listeners.click(); }
    p.node('settings-form').elements.position.value = 'topLeft';
    p.node('theme-name').value = 'Nouveau brouillon';
    reply();
    assert.equal(p.node('settings-form').elements.position.value, 'topLeft', action);
    assert.equal(p.node('theme-name').value, 'Nouveau brouillon', action);
  }
});

test('une confirmation partielle signale les brouillons conservés et retire le toast de succès global', () => {
  for (const later of ['field', 'theme']) {
    const backend = settingsBackend(), a = popupHarness(backend), b = popupHarness(backend);
    const send = a.context.chrome.runtime.sendMessage; let reply;
    a.context.chrome.runtime.sendMessage = (message, cb) => send(message, response => { reply = () => cb(response); });
    a.node('settings-form').elements.position.value = 'topLeft'; a.context.saveSettings();
    a.node('save-toast').classList.add('save-toast-visible');
    if (later === 'field') a.node('settings-form').elements.position.value = 'center';
    if (later === 'theme') a.node('theme-name').value = 'Nouveau thème';
    b.node('settings-form').elements.position.value = 'bottomRight'; b.context.saveSettings();
    reply();
    assert.match(a.node('status').textContent, /des modifications restent à sauvegarder/, later);
    assert.equal(a.node('save-toast').classList.contains('save-toast-visible'), false, later);
  }
});
