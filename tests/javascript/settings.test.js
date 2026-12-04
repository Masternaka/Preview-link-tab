const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

function loadSettings(Url = URL) {
  const source = fs.readFileSync(path.join(__dirname, "..", "..", "settings.js"), "utf8");
  const context = { URL: Url };
  vm.createContext(context);
  vm.runInContext(`${source}\nthis.exportsForTest = { PEEK_DEFAULT_SETTINGS, peekEstimateOverlayPanelSize, setPeekDomainRule, cleanPeekSavedThemes, parsePeekSettingsImport, PEEK_THEME_PRESETS, PEEK_SETTING_OPTIONS, applyPeekTheme, cleanPeekSettings, parseDomainList, parseDomainRules, getDomainRule, isPeekAllowedForHost, shouldAutoCompact, peekOverlayViewportPosition, applySettingsMutation };`, context);
  return context.exportsForTest;
}

const settings = loadSettings();

test("une mutation par lot conserve les notes, l’ordre et la référence initiale des conflits", () => {
  const current = settings.cleanPeekSettings({
    domainRules: "… note ; one.example = split, untouched.example = blocked\ntwo.example: compact"
  });
  const domainRules = [
    { domain: "one.example", mode: "compact", expected: "overlay" },
    { domain: "two.example", mode: "default", expected: "compact" },
    { domain: "new.example", mode: "overlay", expected: null },
    { domain: "https://ONE.example./path", mode: "blocked", expected: "overlay" }
  ];
  const result = settings.applySettingsMutation(current, { domainRules });
  assert.equal(result.conflict, undefined);
  assert.equal(result.settings.domainRules, "… note\nuntouched.example = blocked\nnew.example = overlay\none.example = blocked");

  domainRules[3].expected = "compact";
  const rejected = settings.applySettingsMutation(current, { domainRules, scalars: [{ key: "closeWithEsc", value: false }] });
  assert.equal(rejected.settings, current);
  assert.equal(rejected.conflict.kind, "domainRule");
  assert.equal(rejected.conflict.key, "one.example");
  assert.equal(rejected.conflict.actual, "overlay");
});

test("le traitement d’un lot parcourt les règles avec un coût proportionnel à sa taille", () => {
  let parsedUrls = 0;
  class CountingUrl extends URL {
    constructor(value) {
      super(value);
      parsedUrls++;
    }
  }
  const { cleanPeekSettings, applySettingsMutation } = loadSettings(CountingUrl);
  const domains = Array.from({ length: 1000 }, (_, index) => `site-${index}.example`);
  const current = cleanPeekSettings({ domainRules: domains.map(domain => `${domain} = overlay`).join("\n") });
  parsedUrls = 0;
  const domainRules = domains.map(domain => ({ domain, mode: "compact", expected: "overlay" }));
  const result = applySettingsMutation(current, { domainRules });
  assert.equal(result.conflict, undefined);
  assert.equal(result.settings.domainRules, domains.map(domain => `${domain} = compact`).join("\n"));
  assert.ok(parsedUrls <= 6 * domains.length, `${parsedUrls} URL analysées pour ${domains.length} règles`);
});

test("normalise les réglages importés", () => {
  const clean = settings.cleanPeekSettings({
    closeWithEsc: "false",
    hoverPreviewDelay: 99999,
    customAccent: "invalid"
  });

  assert.equal(clean.closeWithEsc, false);
  assert.equal(Object.hasOwn(clean, 'hoverPreviewDelay'), false);
  assert.equal(clean.customAccent, "#2563eb");
});

test("accepte les domaines sous forme de nom, joker ou URL", () => {
  assert.equal(
    JSON.stringify(settings.parseDomainList("*.example.com, https://docs.example.org/path\nBANQUE.FR")),
    JSON.stringify(["example.com", "docs.example.org", "banque.fr"])
  );
  assert.equal(settings.isPeekAllowedForHost("sub.example.com", {
    domainListMode: "blacklist",
    domainList: "example.com"
  }), false);
});

test("la règle de domaine la plus spécifique est retenue", () => {
  const rule = settings.getDomainRule("docs.example.com", {
    domainRules: "example.com = compact\ndocs.example.com = overlay"
  });
  assert.equal(JSON.stringify(rule), JSON.stringify({ domain: "docs.example.com", mode: "overlay" }));
});

test("une liste d’autorisation sans domaine valide ne donne aucune autorisation", () => {
  for (const domainList of ["", " , ; \n", "adresse invalide, https://"]) {
    const config = { domainListMode: "whitelist", domainList };
    assert.equal(settings.isPeekAllowedForHost("example.com", config), false);
    assert.equal(settings.isPeekAllowedForHost("example.com", { ...config, domainListMode: "blacklist" }), true);
    assert.equal(settings.isPeekAllowedForHost("example.com", { ...config, domainListMode: "off" }), true);
  }
  const populated = { domainListMode: "whitelist", domainList: "example.com, adresse invalide" };
  assert.equal(settings.isPeekAllowedForHost("sub.example.com", populated), true);
  assert.equal(settings.isPeekAllowedForHost("other.com", populated), false);
});

test("le point DNS final conserve les correspondances exactes et héritées", () => {
  const domainRules = "example.com = blocked\ndocs.example.com = overlay";
  assert.equal(settings.getDomainRule("example.com.", { domainRules }).mode, "blocked");
  assert.equal(settings.getDomainRule("guide.DOCS.example.com.", { domainRules }).mode, "overlay");
  assert.equal(settings.getDomainRule("other-example.com.", { domainRules }), null);
  const domainList = "example.com.";
  assert.equal(settings.isPeekAllowedForHost("docs.example.com.", { domainListMode: "blacklist", domainList }), false);
  assert.equal(settings.isPeekAllowedForHost("docs.example.com.", { domainListMode: "whitelist", domainList }), true);
  assert.equal(settings.shouldAutoCompact(new URL("https://www.youtube.com./"), { autoCompactFallback: true }), true);
  assert.equal(settings.shouldAutoCompact(new URL("https://docs.example.com./"), {
    autoCompactFallback: true, compactFallbackDomains: domainList
  }), true);
});

test("positionne le panneau sans sortir du viewport", () => {
  assert.equal(
    JSON.stringify(settings.peekOverlayViewportPosition({ position: "bottomRight" }, 960, 540, 1000, 600)),
    JSON.stringify({ left: 24, top: 36 })
  );
});

test("les anciens réglages split deviennent des aperçus intégrés sans perdre les autres préférences", () => {
  const original = {
    openMode: "split", theme: "nord", closeWithEsc: false,
    domainRules: " docs.example = SPLIT ; keep.example = compact\nhttps://other.example/path: split\nblocked.example = blocked",
    domainList: "personal.example", customWidth: 1100
  };
  const clean = settings.cleanPeekSettings(original);
  assert.equal(clean.openMode, "overlay");
  assert.equal(clean.theme, "nord");
  assert.equal(clean.closeWithEsc, false);
  assert.equal(clean.customWidth, 1100);
  assert.equal(clean.domainList, "personal.example");
  assert.equal(clean.domainRules, " docs.example = overlay ; keep.example = compact\nhttps://other.example/path: overlay\nblocked.example = blocked");
  assert.equal(original.openMode, "split");
  assert.equal(settings.getDomainRule("docs.example", { domainRules: original.domainRules }).mode, "overlay");
  assert.deepEqual(Array.from(settings.PEEK_SETTING_OPTIONS.openMode), ["overlay", "compact"]);
});

test("un ancien export split est importé en aperçu et les nouvelles règles split sont refusées", () => {
  const imported = settings.parsePeekSettingsImport(JSON.stringify({
    openMode: "compact", domainRules: "first.example = split, second.example:compact\nnotes à préserver",
    theme: "dracula"
  }));
  assert.equal(imported.openMode, "compact");
  assert.equal(imported.theme, "dracula");
  assert.equal(imported.domainRules, "first.example = overlay, second.example:compact\nnotes à préserver");
  assert.equal(settings.cleanPeekSettings(imported).domainRules, imported.domainRules);
  assert.throws(() => settings.setPeekDomainRule('', 'first.example', 'split'), /invalide/);
});

test("la lecture et l’import conservent la première règle effective et les domaines distincts", () => {
  const domainRules = "  *.EXAMPLE.com: split, https://example.com/path = blocked; docs.example.com = compact\r\nnotes à préserver\nexample.com. = compact";
  const expected = "  *.EXAMPLE.com: overlay; docs.example.com = compact\r\nnotes à préserver";
  const imported = settings.parsePeekSettingsImport(JSON.stringify({ domainRules, theme: "nord" }));
  assert.equal(imported.domainRules, expected);
  assert.equal(imported.theme, "nord");
  assert.equal(settings.cleanPeekSettings({ domainRules }).domainRules, expected);
  assert.equal(settings.cleanPeekSettings(imported).domainRules, expected);
  assert.deepEqual(Array.from(settings.parseDomainRules(domainRules), rule => [rule.domain, rule.mode]), [
    ["docs.example.com", "compact"],
    ["example.com", "overlay"]
  ]);
  assert.equal(settings.getDomainRule("test.example.com", { domainRules }).mode, "overlay");
  assert.equal(settings.getDomainRule("test.docs.example.com", imported).mode, "compact");
});


test("les sept thèmes officiels sont acceptés et les anciens choix sont migrés", () => {
  const themes = ['catppuccin', 'nordic', 'nord', 'gruvbox', 'tokyoNight', 'dracula', 'everforest', 'custom'];
  assert.deepEqual(Array.from(settings.PEEK_SETTING_OPTIONS.theme), themes);
  for (const theme of themes) {
    assert.equal(settings.cleanPeekSettings({ theme }).theme, theme);
  }
  for (const theme of ['system', 'light', 'dark', 'graphite', 'mint', 'unknown']) {
    const clean = settings.cleanPeekSettings({ theme, backdropBlur: 73, position: 'bottomLeft' });
    assert.equal(clean.theme, 'catppuccin');
    assert.equal(clean.backdropBlur, 73);
    assert.equal(clean.position, 'bottomLeft');
  }
});

test("chaque thème remplace toute la palette sans couleurs résiduelles", () => {
  const values = new Map();
  const node = { style: { setProperty: (key, value) => values.set(key, value) } };
  const expectedBackgrounds = {
    catppuccin: '#1e1e2e', nordic: '#242933', nord: '#2e3440', gruvbox: '#282828',
    tokyoNight: '#1a1b26', dracula: '#282a36', everforest: '#2d353b'
  };
  for (const [theme, bg] of Object.entries(expectedBackgrounds)) {
    settings.applyPeekTheme(node, theme);
    assert.equal(values.get('--peek-bg'), bg);
    assert.equal(values.get('color-scheme'), 'dark');
    assert.match(values.get('--peek-backdrop-color'), /^\d+, \d+, \d+$/);
    for (const [role, color] of Object.entries(settings.PEEK_THEME_PRESETS[theme])) {
      assert.match(color, /^#[0-9a-f]{6}$/);
      if (role !== 'backdrop-color') assert.equal(values.get('--peek-' + role), color);
    }
  }
});

test('changer de thème préserve le choix d’ombre au lieu de le remplacer', () => {
  const values = new Map([['--peek-panel-shadow', 'none']]);
  const node = { style: { setProperty: (key, value) => values.set(key, value) } };
  settings.applyPeekTheme(node, 'nord');
  assert.equal(values.get('--peek-panel-shadow'), 'none');
  assert.equal(values.get('--peek-theme-shadow-opacity'), '.42');
  const light = settings.cleanPeekSettings({ theme: 'custom', customBackground: '#fafafa' });
  settings.applyPeekTheme(node, 'custom', light);
  assert.equal(values.get('--peek-panel-shadow'), 'none');
  assert.equal(values.get('--peek-theme-shadow-opacity'), '.24');
});

test('les nouveaux cadres et ombres survivent à la sauvegarde et à l’import', () => {
  for (const frameStyle of ['roundedLarge', 'borderless', 'double']) {
    for (const panelShadow of ['ambient', 'crisp']) {
      const saved = settings.cleanPeekSettings({ frameStyle, panelShadow });
      const imported = settings.parsePeekSettingsImport(JSON.stringify(saved));
      assert.equal(imported.frameStyle, frameStyle);
      assert.equal(imported.panelShadow, panelShadow);
    }
  }
  assert.equal(settings.cleanPeekSettings({ frameStyle: 'soft' }).frameStyle, 'rounded');
});

test("tous les sélecteurs proposent uniquement la même liste de thèmes", () => {
  let count = 0;
  for (const name of ['popup.html', 'content.js']) {
    const source = fs.readFileSync(path.join(__dirname, '..', '..', name), 'utf8');
    for (const match of source.matchAll(/<select name="theme">([\s\S]*?)<\/select>/g)) {
      const values = [...match[1].matchAll(/value="([^"]+)"/g)].map(item => item[1]);
      assert.deepEqual(values, Array.from(settings.PEEK_SETTING_OPTIONS.theme));
      count++;
    }
  }
  // The popup and overlay retain theme controls; compact windows have no UI.
  assert.equal(count, 2);
});


test("un thème personnalisé conserve ses couleurs et remplace un thème connu", () => {
  const clean = settings.cleanPeekSettings({ theme: 'custom', customAccent: '#123456',
    customBackground: '#fafafa', customBackdrop: '#102030', customBackdropOpacity: 24 });
  assert.equal(clean.theme, 'custom');
  const values = new Map();
  const node = { style: { setProperty: (key, value) => values.set(key, value) } };
  settings.applyPeekTheme(node, 'dracula');
  settings.applyPeekTheme(node, 'custom', clean);
  assert.equal(values.get('--peek-accent'), '#123456');
  assert.equal(values.get('--peek-bg'), '#fafafa');
  assert.equal(values.get('color-scheme'), 'light');
  assert.equal(values.get('--peek-backdrop-color'), '16, 32, 48');
  assert.equal(values.get('--peek-backdrop-opacity'), '0.24');
  settings.applyPeekTheme(node, 'nord', clean);
  assert.equal(values.get('--peek-bg'), '#2e3440');
  assert.equal(values.get('color-scheme'), 'dark');
  assert.equal(values.get('--peek-backdrop-opacity'), '0.35');
});


test('un import exige un objet de réglages et ignore les clés inconnues', () => {
  for (const input of ['null', '[]', '42', 'true', '"theme"', '{}', '{"unrelated":1}', '{']) {
    assert.throws(() => settings.parsePeekSettingsImport(input));
  }
  const imported = settings.parsePeekSettingsImport('{"theme":"nord","unknown":1,"__proto__":{"polluted":true}}');
  assert.equal(imported.theme, 'nord');
  assert.equal(Object.hasOwn(imported, 'unknown'), false);
  assert.equal(Object.hasOwn(imported, '__proto__'), false);
});


test('une règle rapide remplace seulement le domaine choisi et peut être supprimée', () => {
  const rules = 'example.com = compact\ndocs.example.com = overlay\nother.test = blocked';
  const updated = settings.setPeekDomainRule(rules, 'https://docs.example.com/path', 'blocked');
  assert.equal(settings.getDomainRule('docs.example.com', { domainRules: updated }).mode, 'blocked');
  assert.equal(settings.getDomainRule('example.com', { domainRules: updated }).mode, 'compact');
  const removed = settings.setPeekDomainRule(updated, 'docs.example.com', 'default');
  assert.equal(settings.getDomainRule('docs.example.com', { domainRules: removed }).mode, 'compact');
  assert.match(removed, /other.test = blocked/);
  assert.throws(() => settings.setPeekDomainRule(rules, 'example.com', 'invalid'));
});

test('les thèmes enregistrés survivent à un export/import et une référence absente est corrigée', () => {
  const colors = { customAccent: '#123456', customBackground: '#eeeeee', customBackdropOpacity: 23 };
  const clean = settings.cleanPeekSettings({ theme: 'saved:mon-theme', savedThemes: [{ id: 'mon-theme', name: 'Mon thème', colors }] });
  assert.equal(clean.theme, 'saved:mon-theme');
  const imported = settings.parsePeekSettingsImport(JSON.stringify(clean));
  assert.equal(imported.savedThemes[0].colors.customAccent, '#123456');
  const values = new Map();
  settings.applyPeekTheme({ style: { setProperty: (key, value) => values.set(key, value) } }, imported.theme, imported);
  assert.equal(values.get('--peek-bg'), '#eeeeee');
  assert.equal(values.get('--peek-backdrop-opacity'), '0.23');
  assert.equal(settings.cleanPeekSettings({ ...clean, savedThemes: [] }).theme, 'catppuccin');
});

test('une bibliothèque importée filtre les entrées invalides, les doublons et les champs inconnus', () => {
  const cleaned = settings.cleanPeekSavedThemes([
    null, { id: '<html>', name: 'Non', colors: {} },
    { id: 'ok', name: '  Mon thème  ', colors: { customAccent: 'bad', unwanted: 1 }, extra: 1 },
    { id: 'ok', name: 'Doublon', colors: {} }
  ]);
  assert.equal(cleaned.length, 1);
  assert.equal(cleaned[0].name, 'Mon thème');
  assert.equal(cleaned[0].colors.customAccent, '#2563eb');
  assert.equal(Object.hasOwn(cleaned[0].colors, 'unwanted'), false);
  assert.equal(Object.hasOwn(cleaned[0], 'extra'), false);
});


test("la taille relative est le défaut et conserve tous les formats sauvegardés ou importés", () => {
  assert.equal(settings.PEEK_DEFAULT_SETTINGS.size, "relative");
  assert.equal(settings.cleanPeekSettings({}).size, "relative");
  for (const size of ["relative", "small", "medium", "large", "full", "custom"]) {
    const input = { size, customWidth: 1111, customHeight: 777 };
    for (const clean of [settings.cleanPeekSettings(input), settings.parsePeekSettingsImport(JSON.stringify(input))]) {
      assert.equal(clean.size, size);
      assert.equal(clean.customWidth, 1111);
      assert.equal(clean.customHeight, 777);
    }
  }
});

test("la taille intégrée suit 75 % du viewport et respecte les marges", () => {
  const estimate = (config, width, height) => JSON.parse(JSON.stringify(settings.peekEstimateOverlayPanelSize(config, width, height)));
  assert.deepEqual(estimate({}, 1200, 800), { width: 900, height: 600 });
  assert.deepEqual(estimate({ size: "relative" }, 1600, 1000), { width: 1200, height: 750 });
  assert.deepEqual(estimate({ size: "relative" }, 320, 240), { width: 240, height: 112 });
  assert.deepEqual(estimate({ size: "medium" }, 1600, 1000), { width: 960, height: 540 });
});

test("centre par défaut et préserve les positions enregistrées ou importées", () => {
  assert.equal(settings.PEEK_DEFAULT_SETTINGS.position, "center");
  assert.equal(settings.cleanPeekSettings({}).position, "center");
  assert.deepEqual(JSON.parse(JSON.stringify(settings.peekOverlayViewportPosition({}, 960, 540, 1280, 900))), { left: 160, top: 180 });
  for (const position of settings.PEEK_SETTING_OPTIONS.position) {
    assert.equal(settings.cleanPeekSettings({ position }).position, position);
  }
  assert.equal(settings.cleanPeekSettings({ position: "right" }).position, "topRight");
});
