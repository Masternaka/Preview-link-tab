// Optional integration checks: provide Playwright externally, without changing
// the extension's dependency-free build/test workflow.
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || '../../tools/ci/node_modules/playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const vm = require('node:vm');
const root = path.resolve(__dirname, '..', '..');
const scripts = ['settings.js', 'peek-icons.js', 'content.js'].map(file => fs.readFileSync(path.join(root, file), 'utf8')).join('\n');
const settingsContext = vm.createContext({ URL });
vm.runInContext(`${fs.readFileSync(path.join(root, 'settings.js'), 'utf8')}
this.settingsApi = { PEEK_DEFAULT_SETTINGS, cleanPeekSettings, applySettingsMutation };`, settingsContext);
const settingsApi = settingsContext.settingsApi;
const styles = ['appearance.css', 'styles.css'].map(file => fs.readFileSync(path.join(root, file), 'utf8')).join('\n');
const article = '<!doctype html><title>Article de test</title><h1>Article</h1><div style="height:5000px;background:linear-gradient(white,lightblue)">Texte long</div>';
const server = http.createServer((req, res) => {
  if (req.url === '/favicon.ico') { res.writeHead(204); res.end(); return; }
  if (req.url === '/redirect') { res.writeHead(302, { Location: '/article?redirected' }); res.end(); return; }
  if (req.url === '/blocked') res.setHeader('X-Frame-Options', 'DENY');
  if (req.url === '/slow') { const timer = setTimeout(() => res.end(article), 13000); res.on('close', () => clearTimeout(timer)); return; }
  if (req.url === '/host') {
    res.end('<!doctype html><title>Preview integration</title><h1>Liens de test</h1>' +
      ['article', 'redirect', 'blocked', 'slow'].map(p => `<p><a id="${p}" href="http://127.0.0.1:${server.address().port}/${p}">${p}</a></p>`).join('') +
      '<div style="height:5000px">Page principale défilante</div>');
  } else if (req.url.startsWith('/popup') || /\.(js|css|png)$/.test(req.url)) {
    const file = path.resolve(root, '.' + req.url.split('?')[0]);
    if (!file.startsWith(root + path.sep)) { res.writeHead(403); res.end(); return; }
    fs.readFile(file, (error, data) => {
      if (error) { res.writeHead(404); res.end(); return; }
      res.setHeader('Content-Type', file.endsWith('.js') ? 'text/javascript' : file.endsWith('.css') ? 'text/css' : file.endsWith('.png') ? 'image/png' : 'text/html');
      res.end(data);
    });
  } else res.end(article);
});
(async () => {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  let browser;
  try {
    browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, headless: true, args: ['--no-sandbox'] });
    const context = await browser.newContext({ viewport: { width: 1040, height: 760 } });
    const positions = new Map();
    let saved = settingsApi.cleanPeekSettings({ animation: 'none', autoCompactFallback: false, closeAfterOpen: false });
    let competingPosition = null;
    const mutateSavedSettings = message => {
      if (competingPosition && message.scalars?.some(change => change.key === 'position')) {
        saved = settingsApi.cleanPeekSettings({ ...saved, position: competingPosition });
        competingPosition = null;
      }
      const result = settingsApi.applySettingsMutation(saved, message);
      if (!result.conflict) saved = result.settings;
      return { ok: true, ...result };
    };
    const errors = []; const requests = [];
    const compactPages = new Set();
    let nextCompactRequest;
    await context.exposeBinding('previewTestApi', async ({ frame, page }, message) => {
      requests.push(message);
      if (message.type === 'OPEN_COMPACT_WINDOW' && nextCompactRequest) {
        return new Promise(resolve => nextCompactRequest({
          url: message.url, confirm: () => resolve({ ok: true })
        }));
      }
      if (message.type === 'GET_COMPACT_CONTEXT') return { ok: true, windowId: compactPages.has(page) ? 42 : null };
      if (message.type === 'ESCAPE_FROM_FRAME') {
        assert.notEqual(frame, page.mainFrame());
        await page.mainFrame().evaluate(requestId => {
          window.previewTestMessageListener?.({ type: 'FRAME_ESCAPE', requestId });
        }, message.requestId);
        return { ok: true };
      }
      if (message.type === 'REPORT_PREVIEW_FRAME') {
        if (frame === page.mainFrame() || new URL(frame.url()).origin !== new URL(message.url).origin) return { ok: false };
        return page.mainFrame().evaluate(report => {
          let response = { ok: false };
          window.previewTestMessageListener?.(report, {}, value => { response = value; });
          return response;
        }, { ...message, type: 'PREVIEW_FRAME_REPORTED' });
      }
      if (message.type === 'GET_READING_POSITION') return { ok: true, position: positions.get(message.url) || null };
      if (message.type === 'SAVE_READING_POSITION') { positions.set(message.url, { x: message.x, y: message.y }); return { ok: true }; }
      if (message.type === 'READ_SETTINGS') return saved;
      if (message.type === 'WRITE_SETTINGS') { saved = settingsApi.cleanPeekSettings({ ...saved, ...message.settings }); return { ok: true, settings: saved }; }
      if (message.type === 'MUTATE_SETTINGS') return mutateSavedSettings(message);
      if (message.type === 'OPEN_URL_IN_TAB') { const tab = await context.newPage(); await tab.goto(message.url); return { ok: true }; }
      return { ok: true, paused: false };
    });
    // The host's managed Chromium policy blocks unpacked extensions. Browser
    // APIs are simulated; actual content scripts, DOM, HTTP navigation, iframe
    // restrictions, timers and scroll restoration run in the real browser.
    await context.addInitScript(({ scripts, styles }) => {
      window.chrome = {
        runtime: { onMessage: { addListener(listener) { window.previewTestMessageListener = listener; } }, sendMessage(message, cb) {
          const operation = window.previewTestApi(message);
          // Fault injection: opening succeeds, but the source page receives no
          // reply. Closing must happen before this background request.
          if (message.type !== 'OPEN_URL_IN_TAB') operation.then(response => {
            cb?.(response);
            if (message.type === 'GET_COMPACT_CONTEXT') window.previewTestCompactReady = true;
            if (message.type === 'CLOSE_COMPACT_WINDOW') {
              window.previewTestCompactCloseCount = (window.previewTestCompactCloseCount || 0) + 1;
            }
            if (message.type === 'OPEN_COMPACT_WINDOW') {
              window.previewTestCompactOpened = (window.previewTestCompactOpened || 0) + 1;
            }
          });
        } },
        tabs: { query(o, cb) { cb([{ id: 1, url: location.origin + '/article' }]); } },
        storage: { local: {
          get(defaults, cb) { window.previewTestApi({ type: 'READ_SETTINGS' }).then(values => cb({ ...defaults, ...values })); },
          set(settings, cb) { window.previewTestApi({ type: 'WRITE_SETTINGS', settings }).then(() => cb?.()); }
        } }
      };
      if (location.pathname === '/popup.html') return;
      document.addEventListener('DOMContentLoaded', () => {
        const style = document.createElement('style'); style.textContent = styles; document.head.appendChild(style);
        // Evaluate in the same isolated test scope, matching content-script order.
        new Function(scripts)();
      }, { once: true });
    }, { scripts, styles });
    const page = await context.newPage(); page.on('pageerror', e => errors.push(e.message));
    // Google News links target news.google.com before redirecting to publishers;
    // the built-in google.com fallback opens these in compact mode.
    const compactPage = await context.newPage();
    compactPages.add(compactPage);
    compactPage.on('pageerror', e => errors.push(e.message));
    await compactPage.goto(`${base}/article`);
    const assertNoCompactToolbar = async () => {
      await compactPage.waitForFunction(() => window.previewTestCompactReady === true);
      assert.equal(await compactPage.locator('#peek-compact-menu-root, .peek-compact-actions').count(), 0);
      assert.equal(await compactPage.locator('h1').innerText(), 'Article');
    };
    for (const width of [1040, 390]) {
      await compactPage.setViewportSize({ width, height: 844 });
      await assertNoCompactToolbar();
    }
    await compactPage.goto(`${base}/redirect`);
    assert.equal(new URL(compactPage.url()).search, '?redirected');
    await assertNoCompactToolbar();
    await compactPage.reload();
    await assertNoCompactToolbar();
    const closeRequests = requests.filter(message => message.type === 'CLOSE_COMPACT_WINDOW').length;
    await compactPage.keyboard.press('Escape');
    await compactPage.waitForFunction(() => window.previewTestCompactCloseCount === 1);
    assert.equal(requests.filter(message => message.type === 'CLOSE_COMPACT_WINDOW').length, closeRequests + 1);
    await compactPage.evaluate(src => {
      const iframe = document.createElement('iframe');
      iframe.id = 'compact-frame';
      iframe.src = src;
      document.body.prepend(iframe);
    }, `${base}/article?frame`);
    await compactPage.frameLocator('#compact-frame').locator('h1').click();
    await compactPage.keyboard.press('Escape');
    await compactPage.waitForFunction(() => window.previewTestCompactCloseCount === 2);
    assert.equal(requests.filter(message => message.type === 'CLOSE_COMPACT_WINDOW').length, closeRequests + 2);
    assert.equal(requests.filter(message => message.type === 'CLOSE_COMPACT_WINDOW').at(-1).windowId, 42);
    if (process.env.QA_SCREENSHOT_DIR) {
      fs.mkdirSync(process.env.QA_SCREENSHOT_DIR, { recursive: true });
      await compactPage.screenshot({ path: path.join(process.env.QA_SCREENSHOT_DIR, 'compact-without-toolbar.png') });
    }
    await compactPage.close();
    compactPages.delete(compactPage);
    console.log('PASS: compact pages have no toolbar; Escape requests closure from the page and its iframe.');
    console.log('Browser started; opening fixture pages.');
    page.on('console', m => { if (m.type() === 'error') console.error(m.text()); });
    page.on('pageerror', e => console.error(e.message));
    await page.goto(`${base.replace("127.0.0.1", "localhost")}/host`);
    console.log('Fixture host loaded.');
    assert.match(await page.title(), /Preview integration/);
    const open = async id => { console.log(`Checking ${id}…`); await page.locator(`#${id}`).click({ modifiers: ['Alt'] }); await page.locator('#peek-preview-extension-root.peek-visible').waitFor({ state: 'attached' }); };
    const ready = () => page.waitForFunction(() => { const root = document.getElementById('peek-preview-extension-root'); return root && !root.classList.contains('peek-loading') && !root.classList.contains('peek-blocked'); });
    const frame = () => page.frames().find(frame => frame.parentFrame() === page.mainFrame() && frame.url().includes('/article'));
    const checkCompactOpening = async (selector, url, closeAfterOpen) => {
      const before = await page.evaluate(() => window.previewTestCompactOpened || 0);
      const visiblePreview = page.locator('#peek-preview-extension-root.peek-visible');
      let timeout;
      try {
        const requested = new Promise((resolve, reject) => {
          nextCompactRequest = resolve;
          timeout = setTimeout(() => reject(new Error('Aucune demande de fenêtre compacte.')), 5000);
        });
        const [request] = await Promise.all([requested, page.locator(selector).click()]);
        assert.equal(request.url, url);
        assert.equal(await visiblePreview.count(), 1);
        request.confirm();
        await page.waitForFunction(count => window.previewTestCompactOpened > count, before);
        if (closeAfterOpen) await visiblePreview.waitFor({ state: 'detached' });
        else assert(await visiblePreview.locator('.peek-panel').isVisible());
      } finally {
        clearTimeout(timeout);
        nextCompactRequest = null;
      }
    };
    const assertPanelInsideViewport = async (width, height, limits = {}) => {
      await page.setViewportSize({ width, height });
      const minWidth = limits.minWidth ?? 0;
      const maxWidth = limits.maxWidth ?? width;
      await page.waitForFunction(({ width, height, minWidth, maxWidth }) => {
        const panel = document.querySelector('.peek-panel');
        if (!panel) return false;
        const box = panel.getBoundingClientRect();
        return box.left >= -1.5 && box.top >= -1.5
          && box.right <= width + 1.5 && box.bottom <= height + 1.5
          && box.width >= minWidth - 1.5 && box.width <= maxWidth + 1.5;
      }, { width, height, minWidth, maxWidth }, { timeout: 5000, polling: 100 }).catch(() => {});
      const box = await page.locator('.peek-panel').boundingBox();
      assert(box, `panneau absent après redimensionnement à ${width}×${height}`);
      const tolerance = 1.5;
      assert(Math.abs(box.width - Math.round(width * 0.75)) <= tolerance, `largeur relative incorrecte à ${width}×${height}`);
      assert(Math.abs(box.height - Math.min(Math.round(height * 0.75), height - 128)) <= tolerance, `hauteur relative incorrecte à ${width}×${height}`);
      assert(Math.abs(box.x - (width - box.width) / 2) <= tolerance, 'panneau non centré horizontalement');
      assert(Math.abs(box.y - (height - box.height) / 2) <= tolerance, 'panneau non centré verticalement');
      assert(box.x >= -tolerance && box.y >= -tolerance, `panneau hors cadre à ${width}×${height}: ${JSON.stringify(box)}`);
      assert(box.width >= minWidth - tolerance, `panneau non agrandi à ${width}×${height}: ${JSON.stringify(box)}`);
      assert(box.width <= maxWidth + tolerance, `panneau trop large à ${width}×${height}: ${JSON.stringify(box)}`);
      assert(box.x + box.width <= width + tolerance, `panneau débordant à ${width}×${height}: ${JSON.stringify(box)}`);
      assert(box.y + box.height <= height + tolerance, `panneau trop haut à ${width}×${height}: ${JSON.stringify(box)}`);
      assert(await page.locator('.peek-actions').isVisible(), `actions inaccessibles à ${width}×${height}`);
    };
    if (process.env.QA_FLOW !== 'settings') {
    await page.locator('#article').focus();
    await open('article'); await ready();
    const previewDialog = page.getByRole('dialog', { name: 'Aperçu du lien', exact: true });
    assert.equal(await previewDialog.getAttribute('aria-modal'), 'true');
    for (const name of ['Paramètres de l’aperçu', 'Nouvel onglet', 'Fermer']) {
      assert.equal(await previewDialog.getByRole('button', { name, exact: true }).count(), 1);
    }
    assert(await previewDialog.locator('iframe[title="Page prévisualisée"]').isVisible());
    const copyButton = previewDialog.getByRole('button', { name: "Copier l'URL", exact: true });
    const copyStatus = previewDialog.locator('.peek-copy-status[role="status"]');
    await page.evaluate(() => {
      Object.defineProperty(navigator, 'clipboard', { configurable: true, value: {
        async writeText() { throw new DOMException('Clipboard refused', 'NotAllowedError'); }
      } });
    });
    await copyButton.click();
    assert.match(await copyStatus.innerText(), /Impossible de copier/);
    const manualCopy = previewDialog.getByRole('button', { name: 'Copier manuellement', exact: true });
    const pendingPrompt = page.waitForEvent('dialog');
    const manualClick = manualCopy.click();
    const prompt = await pendingPrompt;
    const promptValue = prompt.defaultValue();
    await prompt.dismiss();
    await manualClick;
    assert.equal(promptValue, `${base}/article`);
    await page.evaluate(() => {
      Object.defineProperty(navigator, 'clipboard', { configurable: true, value: {
        async writeText(text) { window.previewTestCopiedUrl = text; }
      } });
    });
    await copyButton.click();
    assert.equal(await copyStatus.innerText(), 'URL copiée.');
    assert.equal(await page.evaluate(() => window.previewTestCopiedUrl), `${base}/article`);
    assert.equal(await manualCopy.count(), 0);
    console.log('PASS: clipboard refusal offers a native manual copy and successful retry reports completion.');
    const initialViewport = page.viewportSize();
    await assertPanelInsideViewport(initialViewport.width, initialViewport.height);
    const decoration = await page.locator('.peek-panel').evaluate(panel => {
      const style = getComputedStyle(panel);
      const header = getComputedStyle(panel.querySelector('.peek-header'));
      const wrap = getComputedStyle(panel.querySelector('.peek-frame-wrap'));
      return { outline: style.outlineStyle, inner: parseFloat(style.borderTopLeftRadius) - parseFloat(style.paddingTop) - parseFloat(style.borderTopWidth), header: parseFloat(header.borderTopLeftRadius), wrap: parseFloat(wrap.borderBottomLeftRadius) };
    });
    assert.equal(decoration.outline, 'none');
    assert.equal(decoration.header, decoration.inner);
    assert.equal(decoration.wrap, decoration.inner);
    const settingsButton = page.getByRole('button', { name: 'Paramètres de l’aperçu', exact: true });
    const setCloseAfterOpen = async value => {
      await settingsButton.click();
      await page.locator('.peek-settings-tab[data-tab="behavior"]').click();
      await page.locator('.peek-settings input[name="closeAfterOpen"]').setChecked(value);
      await settingsButton.click();
    };
    await settingsButton.click();
    assert.equal(await settingsButton.getAttribute('aria-expanded'), 'true');
    assert(await page.locator('.peek-settings').isVisible());
    const position = page.locator('.peek-settings select[name="position"]');
    const initialPosition = await position.inputValue();
    competingPosition = 'bottomRight';
    await position.selectOption('topLeft');
    const retrySettings = page.getByRole('button', { name: 'Enregistrer mes modifications' });
    await retrySettings.waitFor({ state: 'visible' });
    assert.equal(saved.position, 'bottomRight');
    assert.equal(await position.inputValue(), 'topLeft');
    const settingsStatus = page.locator('.peek-settings-status');
    assert.match(await settingsStatus.innerText(), /ont changé ailleurs/);
    assert(await settingsStatus.evaluate(status =>
      getComputedStyle(status).color === getComputedStyle(status.closest('form').elements.position).color),
    'le message doit utiliser la couleur de texte du thème');
    if (process.env.QA_SCREENSHOT_DIR) {
      fs.mkdirSync(process.env.QA_SCREENSHOT_DIR, { recursive: true });
      await page.screenshot({ path: path.join(process.env.QA_SCREENSHOT_DIR, 'preview-settings-conflict.png') });
    }
    await retrySettings.click();
    await page.locator('.peek-settings-retry').waitFor({ state: 'hidden' });
    assert.equal(saved.position, 'topLeft');
    await position.selectOption(initialPosition);
    await page.waitForFunction(async expected => (await window.previewTestApi({ type: 'READ_SETTINGS' })).position === expected, initialPosition);
    await settingsButton.click();
    assert.equal(await settingsButton.getAttribute('aria-expanded'), 'false');
    await frame().evaluate(() => {
      const control = document.createElement('button');
      control.id = 'iframe-keyboard-control';
      control.textContent = 'Commande intégrée';
      document.body.prepend(control);
      control.focus();
    });
    assert.equal(await frame().evaluate(() => document.activeElement.id), 'iframe-keyboard-control');
    await page.keyboard.press('Tab');
    await page.waitForFunction(() => document.activeElement?.matches('.peek-settings-button'));
    await frame().evaluate(() => document.getElementById('iframe-keyboard-control').remove());
    // Depuis le panneau, l'ordre natif de tabulation peut passer par l'iframe selon la plateforme.
    await page.locator('.peek-open').focus();
    assert.equal(await page.evaluate(() => document.activeElement === document.querySelector('.peek-open')), true, 'la commande Nouvel onglet doit recevoir le focus avant la tabulation');
    await page.keyboard.press('Tab');
    await page.waitForFunction(() => document.activeElement === document.querySelector('.peek-close') && document.activeElement.matches(':focus-visible'), null, { timeout: 2000 })
      .catch(error => assert.fail(`Tab depuis Nouvel onglet doit donner le focus visible à Fermer : ${error.message}`));
    assert.equal(await page.locator('.peek-close').evaluate(button => getComputedStyle(button).outlineStyle), 'solid', 'la commande Fermer doit afficher son contour de focus clavier');
    if (process.env.QA_SCREENSHOT_DIR) {
      fs.mkdirSync(process.env.QA_SCREENSHOT_DIR, { recursive: true });
      await page.screenshot({ path: path.join(process.env.QA_SCREENSHOT_DIR, 'preview-rounded.png') });
    }
    await frame().waitForFunction(() => document.body.scrollHeight > 3000);
    assert.equal(await page.locator('.peek-split, option[value="split"]').count(), 0,
      'aucun bouton ni mode de vue partagée dans l’aperçu');
    // Real wheel events must scroll the cross-origin preview, never its host,
    // including at both ends and over the header or floating actions.
    await page.evaluate(() => scrollTo(0, 300));
    const sourceY = await page.evaluate(() => scrollY);
    const wheelAt = async (locator, deltaY) => {
      const box = await locator.boundingBox();
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await page.mouse.wheel(0, deltaY);
      await page.waitForTimeout(250); // Native scrolling and wheel latching settle.
    };
    await frame().evaluate(() => scrollTo(0, 0));
    await wheelAt(page.locator('.peek-frame'), 500);
    assert(await frame().evaluate(() => scrollY > 0), 'l’article doit défiler normalement');
    assert.equal(await page.evaluate(() => scrollY), sourceY, 'la page derrière ne doit pas suivre l’article');
    await frame().evaluate(() => scrollTo(0, document.scrollingElement.scrollHeight));
    await wheelAt(page.locator('.peek-frame'), 700);
    assert.equal(await page.evaluate(() => scrollY), sourceY, 'le bas de l’article ne doit pas transmettre le défilement');
    await frame().evaluate(() => scrollTo(0, 0));
    await wheelAt(page.locator('.peek-frame'), -700);
    assert.equal(await page.evaluate(() => scrollY), sourceY, 'le haut de l’article ne doit pas transmettre le défilement');
    for (const selector of ['.peek-header', '.peek-actions']) {
      await wheelAt(page.locator(selector), 500);
      assert.equal(await page.evaluate(() => scrollY), sourceY, `défilement transmis depuis ${selector}`);
    }
    await page.locator('.peek-pin').click();
    await page.mouse.move(10, 700);
    await page.mouse.wheel(0, 500);
    await page.waitForTimeout(250);
    assert.equal(await page.evaluate(() => scrollY), sourceY, 'la page principale doit rester bloquée aussi en dehors de l’aperçu');
    await page.keyboard.press('PageDown');
    await page.waitForTimeout(250);
    assert.equal(await page.evaluate(() => scrollY), sourceY, 'le clavier ne doit pas faire défiler la page derrière');
    console.log('PASS: host scrolling stays blocked inside and outside the preview, including keyboard scrolling.');
    await frame().evaluate(() => scrollTo(0, 1100));
    for (let attempt = 0; attempt < 60 && positions.get(`${base}/article`)?.y !== 1100; attempt++) {
      await require('node:timers/promises').setTimeout(50);
    }
    assert.equal(positions.get(`${base}/article`).y, 1100);
    await page.locator('.peek-close').click();
    await page.waitForFunction(() => document.activeElement?.id === 'article');
    assert.equal(await previewDialog.count(), 0);
    console.log('PASS: the dialog contains the iframe and its controls, and returns focus to the original link.');
    assert.equal(await page.evaluate(() => scrollY), sourceY, 'la fermeture doit conserver la position de lecture de la page principale');
    await page.mouse.move(10, 700);
    await page.mouse.wheel(0, 500);
    await page.waitForFunction(y => scrollY > y, sourceY);
    await page.evaluate(() => scrollTo(0, 0));
    await open('article'); await ready();
    await frame().waitForFunction(() => scrollY === 1100);
    console.log('PASS: page reopen restores reading position in a real iframe.');
    await assertPanelInsideViewport(1600, 900, { minWidth: 950 });
    await assertPanelInsideViewport(900, 700, { maxWidth: 800 });
    await assertPanelInsideViewport(520, 640, { maxWidth: 420 });
    await page.setViewportSize({ width: 1040, height: 760 });
    console.log('PASS: panel and actions stay inside the viewport after enlarging and shrinking it.');
    await frame().evaluate(() => history.pushState({}, '', '/article?spa'));
    await page.waitForFunction(() => !document.querySelector('.peek-back').disabled);
    assert.equal(await page.locator('.peek-url').getAttribute('title'), null);
    saved.animation = 'slide';
    // Reopen with animations enabled before testing the external-tab action.
    await page.locator('.peek-close').click();
    await page.locator('#peek-preview-extension-root.peek-visible').waitFor({ state: 'detached' });
    await page.reload();
    await open('article'); await ready();
    await frame().evaluate(() => history.pushState({}, '', '/article?spa'));
    await page.waitForFunction(() => !document.querySelector('.peek-back').disabled);
    const openedTab = context.waitForEvent('page');
    await page.locator('.peek-open').click();
    await page.locator('#peek-preview-extension-root.peek-visible').waitFor({ state: 'detached' });
    const externalTab = await openedTab;
    await externalTab.waitForURL(`${base}/article?spa`);
    assert.equal(await page.locator('.peek-frame').getAttribute('src'), null);
    assert.equal(requests.filter(r => r.type === 'OPEN_URL_IN_TAB').at(-1).url, `${base}/article?spa`);
    console.log('PASS: animated preview closes on click even when the new-tab request is never acknowledged.');
    if (process.env.QA_FLOW === 'tab') { assert.deepEqual(errors, []); return; }
    await open('redirect'); await ready();
    assert.equal(frame().url(), `${base}/article?redirected`);
    await setCloseAfterOpen(true);
    await checkCompactOpening('.peek-popup', `${base}/article?redirected`, true);
    await open('slow');
    await page.locator('#peek-preview-extension-root.peek-blocked').waitFor({ state: 'attached', timeout: 15000 });
    await ready();
    console.log('PASS: slow page times out, then its late confirmation recovers the preview.');
    await page.locator('.peek-close').click(); await open('blocked');
    await page.locator('#peek-preview-extension-root.peek-blocked').waitFor({ state: 'attached', timeout: 15000 });
    assert(await page.locator('.peek-help-open').isVisible()); assert(await page.locator('.peek-help-popup').isVisible());
    await setCloseAfterOpen(false);
    await checkCompactOpening('.peek-help-popup', `${base}/blocked`, false);
    console.log('PASS: both compact-window buttons honor the close-after-opening setting.');
    await page.locator('.peek-help-retry').click();
    assert.equal(await page.locator('#peek-preview-extension-root.peek-loading').count(), 1);
    console.log('PASS: X-Frame-Options refusal shows alternatives; Retry restarts loading.');
    if (process.env.QA_SCREENSHOT_DIR) {
      fs.mkdirSync(process.env.QA_SCREENSHOT_DIR, { recursive: true });
      await page.locator('#peek-preview-extension-root.peek-blocked').waitFor({ state: 'attached', timeout: 15000 });
      await page.screenshot({ path: path.join(process.env.QA_SCREENSHOT_DIR, 'preview-blocked.png') });
    }
    await page.locator('.peek-close').click();
    }
    await page.goto(`${base}/popup.html`);
    assert.equal(await page.locator('option[value="split"]').count(), 0, 'aucun mode de vue partagée dans les paramètres');
    assert.deepEqual(await page.getByRole('tab').allTextContents().then(labels => labels.map(label => label.trim())),
      ['Utilisation', 'Apparence', 'Données']);
    assert.equal(await page.locator('.site-exceptions, #pause-site, #rule-domain, [name="domainList"]').count(), 0);
    await page.locator('#tab-appearance').click();
    await page.locator('details').filter({ has: page.locator('#theme-name') }).locator('summary').click();
    await page.locator('#theme-name').fill('Lecture'); await page.locator('#save-theme').click();
    await page.locator('#edit-theme').click();
    const accent = page.locator('[name="customAccent"]');
    assert(await accent.isEditable());
    await accent.fill('#2468ac');
    assert.equal(await page.locator('#theme-preview').evaluate(el => el.style.getPropertyValue('--peek-accent')), '#2468ac');
    await page.locator('#cancel-theme-edit').click();
    assert(await accent.isDisabled());
    await page.locator('#edit-theme').click();
    await accent.fill('#2468ac');
    await page.locator('#theme-name').fill('Lecture du soir');
    await page.locator('#save-theme').click();
    await page.waitForFunction(() => document.querySelector('[name="theme"]').selectedOptions[0].textContent === 'Lecture du soir');
    assert.equal(saved.savedThemes.length, 1);
    assert.equal(saved.savedThemes[0].colors.customAccent, '#2468ac');
    await page.locator('#delete-theme').click(); await page.locator('#undo-delete').click();
    await page.waitForFunction(() => document.querySelector('[name="theme"]').selectedOptions[0].textContent === 'Lecture du soir');
    console.log('PASS: personal-theme editing, cancellation and deletion undo through the settings UI.');
    for (const width of [1040, 390]) {
      await page.setViewportSize({ width, height: 844 });
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
      assert(await page.locator('#save').isVisible());
    }
    await page.locator('#tab-data').click();
    await page.locator('#reset').click();
    const resetDialog = page.getByRole('dialog', { name: 'Réinitialiser les réglages ?' });
    assert(await resetDialog.isVisible());
    assert.equal(await resetDialog.locator('#reset-theme-count').innerText(), '1');
    assert.equal(await resetDialog.locator('#reset-rule-count').innerText(), '0');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'cancel-reset');
    const [backup] = await Promise.all([
      page.waitForEvent('download'), resetDialog.getByRole('button', { name: 'Exporter les réglages' }).click()
    ]);
    assert.equal(backup.suggestedFilename(), 'preview-link-tab-settings.json');
    assert.equal(saved.savedThemes.length, 1);
    await page.keyboard.press('Escape');
    await resetDialog.waitFor({ state: 'hidden' });
    assert.equal(saved.savedThemes.length, 1);
    assert.equal(await page.evaluate(() => document.activeElement.id), 'reset');
    await page.locator('#reset').click();
    await resetDialog.getByRole('button', { name: 'Confirmer la réinitialisation' }).click();
    await resetDialog.waitFor({ state: 'hidden' });
    await page.waitForFunction(async () => (await window.previewTestApi({ type: 'READ_SETTINGS' })).savedThemes.length === 0);
    console.log('PASS: reset requires confirmation; exporting and Escape preserve the saved theme.');
    const [settingsWindow] = await Promise.all([
      page.waitForEvent('popup'),
      page.evaluate(url => { window.open(url, '_blank', 'popup'); }, `${base}/popup.html`)
    ]);
    await settingsWindow.locator('#save').waitFor();
    await settingsWindow.locator('#save').evaluate(button => {
      button.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, isComposing: true }));
    });
    assert.equal(settingsWindow.isClosed(), false, 'une composition en cours préserve la fenêtre');
    await Promise.all([settingsWindow.waitForEvent('close'), settingsWindow.keyboard.down('Escape')]);
    assert.equal(page.isClosed(), false);
    console.log('PASS: Escape closes only the settings window, outside IME composition.');
    assert.deepEqual(errors, []);
    console.log('PASS: desktop/narrow settings layout, no JavaScript page errors. Extension APIs simulated; Chrome/Firefox extension installation remains a manual check.');
  } finally { await browser?.close(); server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); }
})().catch(error => { console.error(error); process.exitCode = 1; });
