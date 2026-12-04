(() => {
  function isComposingKey(event) {
    // Some browsers report the final IME key with only the legacy keyCode.
    return event.isComposing || event.keyCode === 229;
  }

  function isEditableKeyTarget(event) {
    // composedPath exposes the actual input inside an open shadow root.
    const target = event.composedPath?.()[0] || event.target;
    return target instanceof Element && (
      target.matches("input, textarea, select") || target.isContentEditable
    );
  }

  // In embedded documents, only relay keyboard/navigation information to the
  // top-level preview. The full interface must never be rendered in a frame.
  if (window.top !== window.self) {
    // Only the direct preview frame is activated by its parent. Ordinary site
    // frames never save reading positions or run the navigation watcher.
    let active = false;
    let frameRequestId = null;
    let currentUrl = window.location.href;
    let navigationTimer = 0;
    let saveTimer = 0;
    let restoreTimer = 0;
    let restoring = false;
    let generation = 0;
    let lastPosition = { x: 0, y: 0 };
    const send = (type, extra = {}, callback) => {
      try {
        if (typeof chrome === "undefined" || !chrome.runtime?.sendMessage) return;
        chrome.runtime.sendMessage({ type, url: currentUrl, ...extra }, response => {
          if (!chrome.runtime.lastError) callback?.(response);
        });
      } catch { /* An extension reload must not break the embedded page. */ }
    };
    document.addEventListener("keydown", event => {
      if (event.key === "Escape" && event.isTrusted && !event.defaultPrevented && !isComposingKey(event)) {
        send("ESCAPE_FROM_FRAME", { requestId: active ? frameRequestId : null });
      }
    });
    const announce = () => {
      if (window.parent === window.top) {
        window.top.postMessage({ source: "peek-preview", type: "PEEK_FRAME_READY" }, "*");
      }
    };
    const report = () => {
      const requestId = frameRequestId;
      const href = currentUrl;
      send("REPORT_PREVIEW_FRAME", { requestId }, response => {
        if (!response?.ok || frameRequestId !== requestId || active) return;
        if (window.location.href !== href) {
          currentUrl = window.location.href;
          report();
          return;
        }
        active = true;
        lastPosition = { x: window.scrollX, y: window.scrollY };
        restore();
        navigationTimer = window.setInterval(navigation, 500);
      });
    };
    const save = () => {
      window.clearTimeout(saveTimer);
      if (active && !restoring) send("SAVE_READING_POSITION", lastPosition);
    };
    const stopRestore = () => {
      window.clearInterval(restoreTimer);
      restoreTimer = 0;
      restoring = false;
      generation++;
    };
    const restore = () => {
      stopRestore();
      const version = generation;
      const href = currentUrl;
      send("GET_READING_POSITION", {}, response => {
        if (!active || version !== generation || href !== currentUrl || !response?.position) return;
        const { x, y } = response.position;
        restoring = true;
        let attempts = 0;
        const apply = () => {
          window.scrollTo(x, y);
          if (++attempts >= 20 || (Math.abs(window.scrollY - y) < 2 && Math.abs(window.scrollX - x) < 2)) {
            stopRestore();
            lastPosition = { x: window.scrollX, y: window.scrollY };
          }
        };
        restoreTimer = window.setInterval(apply, 100);
        apply();
      });
    };
    const navigation = () => {
      if (!active || currentUrl === window.location.href) return;
      save();
      stopRestore();
      currentUrl = window.location.href;
      lastPosition = { x: window.scrollX, y: window.scrollY };
      report();
      restore();
    };
    window.addEventListener("message", event => {
      if (event.source !== window.parent || window.parent !== window.top || event.data?.source !== "peek-preview-host") return;
      if (event.data.type !== "SYNC_PREVIEW_FRAME" ||
          typeof event.data.requestId !== "string" || !/^[a-f0-9]{32}$/.test(event.data.requestId)) return;
      frameRequestId = event.data.requestId;
      if (active && currentUrl !== window.location.href) {
        navigation();
        return;
      }
      currentUrl = window.location.href;
      report();
    });
    window.addEventListener("scroll", () => {
      if (!active || restoring) return;
      navigation();
      lastPosition = { x: window.scrollX, y: window.scrollY };
      window.clearTimeout(saveTimer);
      saveTimer = window.setTimeout(save, 250);
    }, { passive: true });
    for (const type of ["wheel", "touchstart", "pointerdown", "keydown"]) {
      window.addEventListener(type, stopRestore, { passive: true });
    }
    window.addEventListener("popstate", navigation);
    window.addEventListener("hashchange", navigation);
    window.addEventListener("pagehide", () => {
      save();
      stopRestore();
      window.clearInterval(navigationTimer);
      active = false;
      frameRequestId = null;
    });
    window.addEventListener("pageshow", announce);
    announce();
    return;
  }

  const ROOT_ID = "peek-preview-extension-root";
  const ACTIONS_BAR_GUTTER = 64;
  const STATE = {
    root: null,
    panel: null,
    iframe: null,
    title: null,
    urlLabel: null,
    favicon: null,
    openButton: null,
    popupButton: null,
    copyButton: null,
    copyStatus: null,
    copyManualButton: null,
    refreshButton: null,
    helpOpenButton: null,
    helpPopupButton: null,
    backButton: null,
    forwardButton: null,
    pinButton: null,
    settingsPanel: null,
    settingsButton: null,
    helpEl: null,
    compactWindowId: null,
    settings: { ...PEEK_DEFAULT_SETTINGS },
    currentUrl: "",
    previouslyFocused: null,
    previewHistory: [],
    previewHistoryIndex: -1,
    isPaused: null,
    isPinned: false
  };

  let finishPanelGesture = null;
  let closeId = 0;
  let compactOpeningForPreview = null;
  let copyRequestId = 0;
  let copyStatusTimer = 0;
  let lastHoveredAnchor = null;
  let overlayPositionFrame = 0;
  let overlayResizeTimer = 0;
  let overlayRetryTimer = 0;
  let overlayPendingUpdateDimensions = false;
  let overlayPositionAttempts = 0;
  let overlayPanelObserver = null;
  let previewLoadTimer = 0;
  let previewFrameRequest = null;
  let settingsSaveTimer = 0;
  let persistedSettings = null;
  const settingsDraft = new Map();
  const deferredSettingsChanges = [];
  let settingsInFlight = null;
  let settingsReadFailed = false;
  let settingsSaveIssue = null;

  if (typeof chrome !== "undefined" && chrome.storage?.onChanged) {
    chrome.storage.onChanged.addListener((changes, areaName) => {
      if (areaName !== "local") {
        return;
      }
      const next = {};
      for (const key of Object.keys(PEEK_DEFAULT_SETTINGS)) {
        if (changes[key]) {
          next[key] = changes[key].newValue;
        }
      }
      if (Object.keys(next).length === 0) {
        return;
      }
      if (!persistedSettings || settingsInFlight) {
        deferredSettingsChanges.push(changes);
      } else {
        reconcileSettings({ ...persistedSettings, ...next });
      }
    });
  }

  loadSettings().then(settings => {
    settingsReadFailed = !settings;
    reconcileSettings(settings || PEEK_DEFAULT_SETTINGS, !settingsReadFailed);
    saveSettings();
  });

  if (typeof chrome !== "undefined" && chrome.runtime?.onMessage) {
    chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
      if (message?.type === "PREVIEW_FRAME_REPORTED") {
        sendResponse({ ok: confirmPreviewFrame(message) });
        return;
      }
      if (message?.type === "FRAME_ESCAPE") {
        const previewIsOpen = STATE.root?.classList.contains("peek-visible");
        if (!previewIsOpen || (previewFrameRequest && message.requestId === previewFrameRequest.id)) {
          handleEscape();
        }
        return;
      }
      if (message?.type === "SITE_PAUSE_CHANGED" && typeof message.hostname === "string" &&
          normalizePeekHostname(message.hostname) === normalizePeekHostname(new URL(window.location.href).hostname) &&
          typeof message.paused === "boolean") {
        STATE.isPaused = message.paused;
        return;
      }
      if (message?.type === "PREVIEW_URL" && message.url) {
        previewUrl(message.url, "Lien");
        return;
      }
      if (message?.type === "PREVIEW_HOVERED_LINK") {
        if (lastHoveredAnchor) {
          const url = normalizeUrl(lastHoveredAnchor);
          if (url) {
            openPreview(lastHoveredAnchor, url);
          }
        }
      }
    });
  }

  if (typeof chrome !== "undefined" && chrome.runtime?.sendMessage) {
    try {
      chrome.runtime.sendMessage({ type: "GET_COMPACT_CONTEXT" }, response => {
        if (!chrome.runtime.lastError && response?.ok && response.windowId != null) {
          STATE.compactWindowId = response.windowId;
        }
      });
    } catch { /* A stale extension context must not interrupt the host page. */ }
    try {
      chrome.runtime.sendMessage({ type: "GET_SITE_PAUSE" }, response => {
        // A live notification may have arrived after this read was requested.
        if (!chrome.runtime.lastError && response?.ok && typeof response.paused === "boolean" && STATE.isPaused === null) {
          STATE.isPaused = response.paused;
        }
      });
    } catch { /* Keep the page's native link behavior if pause cannot be read. */ }
  }

  document.addEventListener("pointerover", event => {
    const anchor = findLink(event.target);
    if (anchor) {
      lastHoveredAnchor = anchor;
    }
  }, true);

  function ensureRoot() {
    if (STATE.root) {
      return STATE.root;
    }

    const root = document.createElement("div");
    root.id = ROOT_ID;
    root.setAttribute("role", "dialog");
    root.setAttribute("aria-modal", "true");
    root.setAttribute("aria-label", "Aperçu du lien");
    root.innerHTML = `
      <div class="peek-backdrop" data-peek-close aria-hidden="true"></div>
      <section class="peek-panel" tabindex="-1">
        <div class="peek-resize-handle peek-resize-n" data-direction="n"></div>
        <div class="peek-resize-handle peek-resize-s" data-direction="s"></div>
        <div class="peek-resize-handle peek-resize-e" data-direction="e"></div>
        <div class="peek-resize-handle peek-resize-w" data-direction="w"></div>
        <div class="peek-resize-handle peek-resize-nw" data-direction="nw"></div>
        <div class="peek-resize-handle peek-resize-ne" data-direction="ne"></div>
        <div class="peek-resize-handle peek-resize-sw" data-direction="sw"></div>
        <div class="peek-resize-handle peek-resize-se" data-direction="se"></div>
        <header class="peek-header">
          <div class="peek-meta">
            <img class="peek-favicon" width="18" height="18" alt="" decoding="async">
            <div class="peek-meta-text">
              <strong class="peek-title">Aperçu</strong>
              <span class="peek-url"></span>
            </div>
          </div>
        </header>
        <form class="peek-settings" aria-label="Paramètres d'aperçu">
          <div class="peek-settings-tabs" role="tablist">
            <button type="button" class="peek-settings-tab peek-settings-tab-active" data-tab="display" role="tab" aria-selected="true">Affichage</button>
            <button type="button" class="peek-settings-tab" data-tab="behavior" role="tab" aria-selected="false">Comportement</button>
          </div>
          <div class="peek-settings-notice">
            <span class="peek-settings-status" role="status"></span>
            <button type="button" class="peek-settings-retry" hidden>Réessayer</button>
            <button type="button" class="peek-settings-discard" hidden>Abandonner les modifications</button>
          </div>
          <div class="peek-settings-panel peek-settings-panel-active" data-panel="display">
            <label>
              <span>Mode d'ouverture</span>
              <select name="openMode">
                <option value="overlay">Aperçu intégré</option>
                <option value="compact">Fenêtre compacte</option>
              </select>
            </label>
            <label>
              <span>Taille</span>
              <select name="size">
                <option value="relative">75 % du navigateur</option>
                <option value="small">Petite</option>
                <option value="medium">Moyenne</option>
                <option value="large">Grande</option>
                <option value="full">Plein écran</option>
                <option value="custom">Personnalisée</option>
              </select>
            </label>
            <label>
              <span>Position</span>
              <select name="position">
                <option value="topRight">En haut à droite</option>
                <option value="bottomRight">En bas à droite</option>
                <option value="topLeft">En haut à gauche</option>
                <option value="bottomLeft">En bas à gauche</option>
                <option value="center">Centre</option>
                <option value="custom">Personnalisée</option>
              </select>
            </label>
            <label>
              <span>Thème</span>
              <select name="theme">
              <option value="catppuccin">Catppuccin</option>
              <option value="nordic">Nordic</option>
              <option value="nord">Nord</option>
              <option value="gruvbox">Gruvbox</option>
              <option value="tokyoNight">Tokyo Night</option>
              <option value="dracula">Dracula</option>
              <option value="everforest">Everforest</option>
              <option value="custom">Personnalisé</option>
            </select>
            </label>
            <label>
              <span>Animation</span>
              <select name="animation">
                <option value="slide">Glissement</option>
                <option value="slideUp">Montée</option>
                <option value="slideDown">Descente</option>
                <option value="scale">Zoom</option>
                <option value="fade">Fondu</option>
                <option value="bounce">Rebond</option>
                <option value="blur">Flou</option>
                <option value="none">Aucune</option>
              </select>
            </label>
            <label>
              <span>Vitesse</span>
              <select name="animationSpeed">
                <option value="instant">Instantanée</option>
                <option value="quick">Rapide</option>
                <option value="normal">Normale</option>
                <option value="relaxed">Détendue</option>
                <option value="slow">Lente</option>
                <option value="leisurely">Très lente</option>
              </select>
            </label>
            <label>
              <span>Cadre</span>
              <select name="frameStyle">
                <option value="rounded">Arrondi</option>
                <option value="square">Carré</option>
                <option value="glass">Verre dépoli</option>
                <option value="outlined">Contour accent</option>
                <option value="roundedLarge">Arrondi généreux</option>
                <option value="borderless">Sans bordure</option>
                <option value="double">Double contour</option>
              </select>
            </label>
            <label>
              <span>Ombre</span>
              <select name="panelShadow">
                <option value="default">Thème</option>
                <option value="none">Aucune</option>
                <option value="subtle">Légère</option>
                <option value="medium">Moyenne</option>
                <option value="strong">Forte</option>
                <option value="dramatic">Flottante</option>
                <option value="ambient">Halo diffus</option>
                <option value="crisp">Décalage net</option>
                <option value="glow">Lueur accent</option>
              </select>
            </label>
          </div>
          <div class="peek-settings-panel" data-panel="behavior" hidden>
            <div class="peek-site-rule">
              <label><span>Toujours ouvrir <strong class="peek-site-host"></strong> en…</span>
                <select class="peek-site-mode">
                  <option value="default">Réglage général / règle héritée</option>
                  <option value="overlay">Aperçu intégré</option>
                  <option value="compact">Fenêtre compacte</option>
                  <option value="blocked">Désactivé</option>
                </select>
              </label>
              <button type="button" class="peek-site-save">Mémoriser pour ce site</button>
              <span class="peek-site-status" role="status"></span>
            </div>
            <label>
              <span>Raccourci</span>
              <select name="trigger">
                <option value="alt">Alt / Option + clic</option>
                <option value="meta">Commande / Ctrl + clic</option>
                <option value="shift">Maj + clic</option>
              </select>
            </label>
            <label class="peek-check">
              <input type="checkbox" name="middleClick">
              <span>Aussi au clic molette sur un lien</span>
            </label>
            <label class="peek-check">
              <input type="checkbox" name="closeOutside">
              <span>Fermer au clic extérieur</span>
            </label>
            <label class="peek-check">
              <input type="checkbox" name="closeWithEsc">
              <span>Fermer avec Échap</span>
            </label>
            <div class="peek-backdrop-control">
              <label><span>Arrière-plan</span></label>
              <div class="peek-backdrop-mode">
                <button type="button" class="peek-backdrop-mode-btn" data-mode="dim">🌑 Assombrissement</button>
                <button type="button" class="peek-backdrop-mode-btn" data-mode="blur">🌫 Flou</button>
              </div>
              <div class="peek-backdrop-slider-row">
                <input type="range" class="peek-backdrop-slider" name="backdropIntensity" min="0" max="100" step="1">
                <span class="peek-backdrop-value">50%</span>
              </div>
            </div>
            <label class="peek-check">
              <input type="checkbox" name="closeAfterOpen">
              <span>Fermer après passage en fenêtre compacte</span>
            </label>
          </div>
        </form>
        <div class="peek-frame-wrap">
          <iframe class="peek-frame" title="Page prévisualisée" referrerpolicy="strict-origin-when-cross-origin"></iframe>
          <div class="peek-loading-skeleton" aria-hidden="true"></div>
          <div class="peek-help" role="status">
            <strong>Aperçu non confirmé</strong>
            <span>Le chargement n’a pas pu être confirmé. Ouvrez le lien dans une fenêtre compacte ou un nouvel onglet.</span>
            <div class="peek-help-actions">
              <button class="peek-help-retry" type="button">Réessayer</button>
              <button class="peek-help-popup" type="button">Fenêtre compacte</button>
              <button class="peek-help-open" type="button">Nouvel onglet</button>
            </div>
          </div>
        </div>
      </section>
      <div class="peek-actions">
        ${peekIconButton("peek-settings-button", "settings", "Paramètres de l’aperçu", "Paramètres de l’aperçu")}
        ${peekIconButton("peek-back", "back", "Page précédente", "Page précédente")}
        ${peekIconButton("peek-forward", "forward", "Page suivante", "Page suivante")}
        ${peekIconButton("peek-refresh", "refresh", "Actualiser", "Actualiser")}
        ${peekIconButton("peek-copy", "copy", "Copier l'URL", "Copier l'URL")}
        ${peekIconButton("peek-pin", "pin", "Épingler l'aperçu", "Épingler l'aperçu")}
        ${peekIconButton("peek-popup", "popup", "Fenêtre compacte", "Fenêtre compacte")}
        ${peekIconButton("peek-open", "external", "Nouvel onglet", "Nouvel onglet")}
        ${peekIconButton("peek-close", "close", "Fermer", "Fermer")}
      </div>
      <div class="peek-copy-notice">
        <span class="peek-copy-status" role="status"></span>
        <button type="button" class="peek-copy-manual" hidden>Copier manuellement</button>
      </div>
    `;

    document.documentElement.appendChild(root);

    STATE.root = root;
    STATE.panel = root.querySelector(".peek-panel");
    STATE.iframe = root.querySelector(".peek-frame");
    STATE.title = root.querySelector(".peek-title");
    STATE.urlLabel = root.querySelector(".peek-url");
    STATE.favicon = root.querySelector(".peek-favicon");
    STATE.openButton = root.querySelector(".peek-open");
    STATE.popupButton = root.querySelector(".peek-popup");
    STATE.copyButton = root.querySelector(".peek-copy");
    STATE.copyStatus = root.querySelector(".peek-copy-status");
    STATE.copyManualButton = root.querySelector(".peek-copy-manual");
    STATE.refreshButton = root.querySelector(".peek-refresh");
    STATE.helpOpenButton = root.querySelector(".peek-help-open");
    STATE.helpPopupButton = root.querySelector(".peek-help-popup");
    STATE.settingsPanel = root.querySelector(".peek-settings");
    STATE.settingsButton = root.querySelector(".peek-settings-button");
    STATE.helpEl = root.querySelector(".peek-help");
    STATE.backButton = root.querySelector(".peek-back");
    STATE.forwardButton = root.querySelector(".peek-forward");
    STATE.pinButton = root.querySelector(".peek-pin");

    root.querySelectorAll(".peek-settings-tab").forEach(tab => {
      tab.addEventListener("click", () => switchSettingsTab(tab.dataset.tab));
    });

    // A frame's load event also fires on failure. Only the embedded content
    // script's navigation message confirms that the document is available.

    root.querySelector(".peek-close").addEventListener("click", closePreview);
    root.querySelector("[data-peek-close]").addEventListener("click", () => {
      if (STATE.settings.closeOutside && !STATE.isPinned) {
        closePreview();
      }
    });
    STATE.openButton.addEventListener("click", openCurrentInTab);
    STATE.helpOpenButton.addEventListener("click", openCurrentInTab);
    root.querySelector(".peek-help-retry").addEventListener("click", refreshPreview);
    STATE.popupButton.addEventListener("click", openCurrentInPopup);
    STATE.helpPopupButton.addEventListener("click", openCurrentInPopup);
    STATE.copyButton.addEventListener("click", copyCurrentUrl);
    STATE.copyManualButton.addEventListener("click", event => {
      if (event.isTrusted) openManualCopy();
    });
    STATE.backButton.addEventListener("click", () => navigatePreviewHistory(-1));
    STATE.forwardButton.addEventListener("click", () => navigatePreviewHistory(1));
    STATE.pinButton.addEventListener("click", togglePinnedPreview);
    STATE.refreshButton.addEventListener("click", refreshPreview);
    STATE.settingsButton.addEventListener("click", toggleSettings);
    STATE.settingsPanel.addEventListener("change", handleSettingsChange);
    root.querySelector(".peek-settings-retry").addEventListener("click", retrySettingsSave);
    root.querySelector(".peek-settings-discard").addEventListener("click", discardSettingsDraft);
    root.addEventListener("keydown", trapFocus);

    // Backdrop mode buttons
    root.querySelectorAll(".peek-backdrop-mode-btn").forEach(btn => {
      btn.addEventListener("click", () => {
        editSettings({ backdropMode: btn.dataset.mode });
        applySettings();
        syncControls();
        scheduleSettingsSave();
      });
    });

    // Backdrop slider live update
    const backdropSlider = root.querySelector(".peek-backdrop-slider");
    if (backdropSlider) {
      backdropSlider.addEventListener("input", () => {
        const mode = STATE.settings.backdropMode || "dim";
        const val = Number(backdropSlider.value);
        const pct = (val / 100) * 100;
        backdropSlider.style.setProperty("--peek-slider-pct", `${pct}%`);
        const valueEl = backdropSlider.closest(".peek-backdrop-slider-row")?.querySelector(".peek-backdrop-value");
        if (valueEl) valueEl.textContent = `${val}%`;
        editSettings({ [mode === "blur" ? "backdropBlur" : "backdropOpacity"]: val });
        applySettings();
        scheduleSettingsSave();
      });
      backdropSlider.addEventListener("change", flushSettingsSave);
    }

    root.querySelector(".peek-site-save").addEventListener("click", savePreviewSiteRule);
    initResizeListeners(root);

    applySettings();
    syncControls();
    updateSettingsSaveStatus();

    return root;
  }

  function switchSettingsTab(tabName) {
    if (!STATE.settingsPanel) {
      return;
    }
    STATE.settingsPanel.querySelectorAll(".peek-settings-tab").forEach(tab => {
      const active = tab.dataset.tab === tabName;
      tab.classList.toggle("peek-settings-tab-active", active);
      tab.setAttribute("aria-selected", String(active));
    });
    STATE.settingsPanel.querySelectorAll(".peek-settings-panel").forEach(panel => {
      const active = panel.dataset.panel === tabName;
      panel.classList.toggle("peek-settings-panel-active", active);
      panel.hidden = !active;
    });
  }

  function findLink(target) {
    if (!(target instanceof Element)) {
      return null;
    }
    return target.closest("a[href]");
  }

  function normalizeUrl(anchor) {
    try {
      const url = new URL(anchor.href, window.location.href);
      if (url.protocol !== "http:" && url.protocol !== "https:") {
        return null;
      }
      return url;
    } catch {
      return null;
    }
  }

  function updateHeaderMeta(anchor, url, label) {
    const text = label.length > 90 ? `${label.slice(0, 87)}…` : label;
    STATE.title.textContent = text;
    STATE.urlLabel.textContent = url.hostname;
    if (STATE.favicon) {
      // Do not disclose every previewed domain to a third-party favicon service.
      STATE.favicon.src = new URL("/favicon.ico", url.origin).href;
      STATE.favicon.hidden = false;
      STATE.favicon.onerror = () => {
        STATE.favicon.hidden = true;
      };
    }
  }

  function previewUrl(href, labelFallback) {
    try {
      const url = new URL(href, window.location.href);
      if (url.protocol !== "http:" && url.protocol !== "https:") {
        return;
      }
      const fakeAnchor = { href: url.href, textContent: labelFallback, getAttribute: () => null };
      openPreview(fakeAnchor, url);
    } catch {
      /* ignore */
    }
  }

  function canPreviewUrl(url) {
    if (!persistedSettings || settingsReadFailed || STATE.isPaused !== false) return false;
    const domainRule = getDomainRule(url.hostname, STATE.settings);
    return domainRule ? domainRule.mode !== "blocked" : isPeekAllowedForHost(url.hostname, STATE.settings);
  }

  function openPreview(anchor, url) {
    if (!canPreviewUrl(url)) {
      return;
    }
    const domainRule = getDomainRule(url.hostname, STATE.settings);
    if (domainRule?.mode !== "overlay" && (domainRule?.mode === "compact" || STATE.settings.openMode === "compact" || shouldAutoCompact(url, STATE.settings))) {
      openUrlInPopup(url.href);
      return;
    }

    const root = ensureRoot();
    const label = anchor.textContent?.trim() || anchor.getAttribute?.("aria-label") || "Aperçu";

    closeId++;

    STATE.previouslyFocused = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    STATE.currentUrl = url.href;
    STATE.previewHistory = [url.href];
    STATE.previewHistoryIndex = 0;
    STATE.isPinned = false;
    const ruleStatus = root.querySelector(".peek-site-status");
    if (ruleStatus) ruleStatus.textContent = "";
    updateHeaderMeta(anchor, url, label);
    syncPreviewControls();
    root.classList.add("peek-preparing", "peek-visible", "peek-loading");
    root.classList.remove("peek-settings-open", "peek-closing", "peek-blocked", "peek-to-compact");
    STATE.settingsButton.setAttribute("aria-expanded", "false");

    // Complete layout while hidden so the first painted frame has its final
    // position and animation, rather than switching animations mid-opening.
    applyOverlayLayout();
    startPreviewLoadTimer();
    loadPreviewFrame(url.href);
    root.classList.remove("peek-preparing");
    startOverlayPanelObserver();
    STATE.panel.focus({ preventScroll: true });
  }

  function recordPreviewNavigation(href) {
    let url;
    try {
      url = new URL(href);
    } catch {
      return;
    }
    if (url.protocol !== "http:" && url.protocol !== "https:") {
      return;
    }
    if (STATE.previewHistory[STATE.previewHistoryIndex] === url.href) {
      return;
    }
    // Only our previous/next controls move the cursor. Revisiting an older URL
    // through a link is a new entry, not evidence of a backwards traversal.
    STATE.previewHistory = STATE.previewHistory.slice(0, STATE.previewHistoryIndex + 1);
    STATE.previewHistory.push(url.href);
    STATE.previewHistoryIndex = STATE.previewHistory.length - 1;
    STATE.currentUrl = url.href;
    clearCopyStatus();
    updateHeaderMeta({ textContent: "Aperçu", getAttribute: () => null }, url, "Aperçu");
    syncPreviewControls();
  }

  function navigatePreviewHistory(direction) {
    const nextIndex = STATE.previewHistoryIndex + direction;
    if (!STATE.iframe || nextIndex < 0 || nextIndex >= STATE.previewHistory.length) {
      return;
    }
    STATE.previewHistoryIndex = nextIndex;
    STATE.currentUrl = STATE.previewHistory[nextIndex];
    loadPreviewFrame(STATE.currentUrl);
    startPreviewLoadTimer();
    try {
      updateHeaderMeta({ textContent: "Aperçu", getAttribute: () => null }, new URL(STATE.currentUrl), "Aperçu");
    } catch {
      /* URL was already validated when it entered history. */
    }
    syncPreviewControls();
  }

  function syncPreviewSiteRule() {
    const host = STATE.root?.querySelector?.(".peek-site-host");
    const select = STATE.root?.querySelector?.(".peek-site-mode");
    if (!host || !select || !STATE.currentUrl) return;
    const hostname = normalizePeekHostname(new URL(STATE.currentUrl).hostname);
    if (host.textContent !== hostname) {
      const status = STATE.root.querySelector(".peek-site-status");
      if (status) status.textContent = "";
    }
    host.textContent = hostname;
    select.value = parseDomainRules(STATE.settings.domainRules).find(rule => rule.domain === hostname)?.mode || "default";
  }

  function savePreviewSiteRule() {
    const url = STATE.currentUrl;
    if (!url) return;
    const previewId = closeId;
    const button = STATE.root.querySelector(".peek-site-save");
    const status = STATE.root.querySelector(".peek-site-status");
    const mode = STATE.root.querySelector(".peek-site-mode").value;
    button.disabled = true;
    const finish = message => {
      button.disabled = false;
      if (closeId === previewId && STATE.currentUrl === url) status.textContent = message;
    };
    const failed = () => finish("Échec de la sauvegarde. Réessayez.");
    try {
      chrome.runtime.sendMessage({ type: "SET_DOMAIN_RULE", url, mode }, response => {
        if (chrome.runtime.lastError || !response?.ok) { failed(); return; }
        finish(mode === "default" ? "Règle supprimée : réglage général ou hérité rétabli." : `Règle enregistrée pour ${response.hostname}.`);
      });
    } catch { failed(); }
  }

  function togglePinnedPreview() {
    STATE.isPinned = !STATE.isPinned;
    STATE.root?.classList.toggle("peek-pinned", STATE.isPinned);
    syncPreviewControls();
  }

  function syncPreviewControls() {
    syncPreviewSiteRule();
    if (STATE.backButton) {
      STATE.backButton.disabled = STATE.previewHistoryIndex <= 0;
    }
    if (STATE.forwardButton) {
      STATE.forwardButton.disabled = STATE.previewHistoryIndex >= STATE.previewHistory.length - 1;
    }
    if (STATE.pinButton) {
      STATE.pinButton.classList.toggle("peek-active", STATE.isPinned);
      STATE.pinButton.setAttribute("aria-pressed", String(STATE.isPinned));
      STATE.pinButton.setAttribute("aria-label", STATE.isPinned ? "Désépingler l'aperçu" : "Épingler l'aperçu");
      STATE.pinButton.title = STATE.isPinned ? "Désépingler l'aperçu" : "Épingler : empêcher la fermeture par clic extérieur";
    }
  }

  function startPreviewLoadTimer() {
    clearPreviewLoadTimer();
    STATE.root?.classList.add("peek-loading");
    STATE.root?.classList.remove("peek-blocked");
    previewLoadTimer = window.setTimeout(() => {
      if (STATE.root?.classList.contains("peek-loading")) {
        setPreviewBlocked("Le chargement n’a pas pu être confirmé. La page peut être lente ou refuser l’intégration. Essayez une fenêtre compacte ou un nouvel onglet.");
      }
    }, 12000);
  }

  function loadPreviewFrame(url) {
    previewFrameRequest = null;
    clearCopyStatus();
    STATE.iframe.src = url;
  }

  function confirmPreviewFrame(message) {
    if (!previewFrameRequest || message.requestId !== previewFrameRequest.id ||
        !STATE.currentUrl || !STATE.root?.classList.contains("peek-visible")) return false;
    let url;
    try {
      url = new URL(message.url);
    } catch {
      return false;
    }
    if (url.origin !== previewFrameRequest.origin) return false;
    clearPreviewLoadTimer();
    STATE.root.classList.remove("peek-loading", "peek-blocked");
    recordPreviewNavigation(url.href);
    return true;
  }

  function clearPreviewLoadTimer() {
    window.clearTimeout(previewLoadTimer);
    previewLoadTimer = 0;
  }

  function setPreviewBlocked(message) {
    clearPreviewLoadTimer();
    STATE.root?.classList.remove("peek-loading");
    STATE.root?.classList.add("peek-blocked");
    const text = STATE.helpEl?.querySelector("span");
    if (text && message) {
      text.textContent = message;
    }
  }

  function measureOverlayPanelSize() {
    if (!STATE.panel) {
      return peekEstimateOverlayPanelSize(
        STATE.settings,
        window.innerWidth,
        window.innerHeight
      );
    }
    // Layout dimensions exclude the scale/translation of opening animations.
    // Measuring the animated rectangle can move a centered/bottom panel midway
    // through a zoom or bounce, and misalign its actions after it settles.
    const width = STATE.panel.offsetWidth;
    const height = STATE.panel.offsetHeight;
    const estimated = peekEstimateOverlayPanelSize(
      STATE.settings,
      window.innerWidth,
      window.innerHeight
    );
    return {
      width: width > 1 ? width : estimated.width,
      height: height > 1 ? height : estimated.height
    };
  }

  function clampToViewport(left, top, panelWidth, panelHeight) {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const maxLeft = Math.max(0, vw - panelWidth);
    const maxTop = Math.max(0, vh - panelHeight);
    return {
      left: Math.min(maxLeft, Math.max(0, Math.round(left))),
      top: Math.min(maxTop, Math.max(0, Math.round(top)))
    };
  }

  function applyOverlayDimensions() {
    if (!STATE.panel) {
      return measureOverlayPanelSize();
    }

    if (STATE.settings.size === "full") {
      STATE.panel.style.width = "100vw";
      STATE.panel.style.height = "100vh";
      STATE.panel.style.minHeight = "";
      STATE.panel.style.maxHeight = "";
      return { width: window.innerWidth, height: window.innerHeight };
    }

    const dims = peekEstimateOverlayPanelSize(
      STATE.settings,
      window.innerWidth,
      window.innerHeight
    );
    const maxHeight = Math.max(1, window.innerHeight - 48);
    const maxWidth = Math.max(1, window.innerWidth - 64 - ACTIONS_BAR_GUTTER);
    const width = Math.min(dims.width, maxWidth);
    const height = Math.min(dims.height, maxHeight, Math.max(1, window.innerHeight - 128));
    STATE.panel.style.width = `${width}px`;
    STATE.panel.style.height = `${height}px`;
    STATE.panel.style.minHeight = "";
    STATE.panel.style.maxHeight = `${maxHeight}px`;
    return { width, height };
  }

  function clearOverlayPanelLayout() {
    if (!STATE.panel) {
      return;
    }
    STATE.root?.classList.remove("peek-layout-ready", "peek-position-calculated");
    STATE.panel.style.removeProperty("left");
    STATE.panel.style.removeProperty("top");
    STATE.panel.style.removeProperty("right");
    STATE.panel.style.removeProperty("bottom");
    STATE.panel.style.removeProperty("transform");
    STATE.panel.style.removeProperty("width");
    STATE.panel.style.removeProperty("height");
    STATE.panel.style.removeProperty("min-height");
    STATE.panel.style.removeProperty("max-height");
  }

  function resolveOverlayViewportPosition(panelWidth, panelHeight) {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const position = peekOverlayViewportPosition(STATE.settings, panelWidth, panelHeight, vw, vh);
    return clampToViewport(position.left, position.top, panelWidth, panelHeight);
  }

  function applyOverlayPanelPosition(left, top) {
    STATE.root.classList.add("peek-layout-ready", "peek-position-calculated");
    STATE.panel.style.left = `${left}px`;
    STATE.panel.style.top = `${top}px`;
    STATE.panel.style.right = "auto";
    STATE.panel.style.bottom = "auto";
    STATE.panel.style.transform = "none";
    positionActionsBar();
  }

  function positionActionsBar() {
    const actionsEl = STATE.root?.querySelector(".peek-actions");
    if (!actionsEl || !STATE.panel) {
      return;
    }
    const position = STATE.settings?.position;
    const size = STATE.settings?.size;
    // For full-screen previews, actions are inline (handled by CSS).
    if (size === "full") {
      actionsEl.style.removeProperty("left");
      actionsEl.style.removeProperty("top");
      actionsEl.style.removeProperty("right");
      actionsEl.style.removeProperty("bottom");
      return;
    }
    const { width, height } = measureOverlayPanelSize();
    const panelLeft = STATE.panel.offsetLeft;
    const panelTop = STATE.panel.offsetTop;
    const actionsRect = actionsEl.getBoundingClientRect();
    const margin = 8;
    const gap = 8;
    const rightSideLeft = panelLeft + width + gap;
    const leftSideLeft = panelLeft - actionsRect.width - gap;
    const fitsRight = rightSideLeft + actionsRect.width <= window.innerWidth - margin;
    const fitsLeft = leftSideLeft >= margin;
    const preferredLeft = fitsRight || !fitsLeft ? rightSideLeft : leftSideLeft;
    const maxLeft = Math.max(margin, window.innerWidth - actionsRect.width - margin);
    const maxTop = Math.max(margin, window.innerHeight - actionsRect.height - margin);
    const top = panelTop + height / 2 - actionsRect.height / 2;
    const left = Math.min(maxLeft, Math.max(margin, preferredLeft));
    actionsEl.style.left = `${left}px`;
    actionsEl.style.top = `${Math.min(maxTop, Math.max(margin, top))}px`;
    actionsEl.style.right = "auto";
    actionsEl.style.bottom = "auto";
  }

  function stopOverlayPanelObserver() {
    if (overlayPanelObserver) {
      overlayPanelObserver.disconnect();
      overlayPanelObserver = null;
    }
  }

  function startOverlayPanelObserver() {
    stopOverlayPanelObserver();
    if (!STATE.panel || typeof ResizeObserver === "undefined") {
      return;
    }
    let lastObservedHeight = 0;
    overlayPanelObserver = new ResizeObserver(() => {
      if (!STATE.root?.classList.contains("peek-visible")) {
        return;
      }
      const height = STATE.panel.offsetHeight;
      if (Math.abs(height - lastObservedHeight) < 8) {
        return;
      }
      lastObservedHeight = height;
      scheduleOverlayLayout({ debounce: true, resetAttempts: false, updateDimensions: false });
    });
    overlayPanelObserver.observe(STATE.panel);
  }

  function applyOverlayPositionOnly() {
    if (finishPanelGesture) return true;
    if (!STATE.root || !STATE.panel || !STATE.root.classList.contains("peek-visible")) {
      return false;
    }
    if (STATE.settings.size === "full") {
      return true;
    }
    const { width: panelWidth, height: panelHeight } = measureOverlayPanelSize();
    const position = resolveOverlayViewportPosition(panelWidth, panelHeight);
    applyOverlayPanelPosition(position.left, position.top);
    return true;
  }

  function applyOverlayLayout(options = {}) {
    const { updateDimensions = true } = options;
    if (!STATE.root || !STATE.panel || !STATE.root.classList.contains("peek-visible")) {
      return false;
    }

    if (finishPanelGesture) return true;

    if (updateDimensions) {
      applyOverlayDimensions();
    }

    if (STATE.settings.size === "full") {
      STATE.root.classList.add("peek-layout-ready", "peek-position-calculated");
      STATE.panel.style.inset = "0";
      STATE.panel.style.width = "100vw";
      STATE.panel.style.height = "100vh";
      STATE.panel.style.left = "0";
      STATE.panel.style.top = "0";
      STATE.panel.style.right = "auto";
      STATE.panel.style.bottom = "auto";
      STATE.panel.style.transform = "none";
      positionActionsBar();
      return true;
    }

    STATE.panel.style.removeProperty("inset");

    const { width: panelWidth, height: panelHeight } = measureOverlayPanelSize();
    const position = resolveOverlayViewportPosition(panelWidth, panelHeight);
    applyOverlayPanelPosition(position.left, position.top);
    return true;
  }

  function scheduleOverlayLayout(options = {}) {
    const { debounce = false, resetAttempts = true, updateDimensions = true } = options;
    if (resetAttempts) {
      overlayPositionAttempts = 0;
    }

    if (debounce) {
      // A viewport resize must keep its full recalculation even when the panel's
      // ResizeObserver replaces the timer before it fires.
      overlayPendingUpdateDimensions = overlayPendingUpdateDimensions || updateDimensions;
      window.clearTimeout(overlayResizeTimer);
      overlayResizeTimer = window.setTimeout(() => {
        overlayResizeTimer = 0;
        const pendingUpdateDimensions = overlayPendingUpdateDimensions;
        overlayPendingUpdateDimensions = false;
        scheduleOverlayLayout({ resetAttempts: false, updateDimensions: pendingUpdateDimensions });
      }, 120);
      return;
    }

    cancelAnimationFrame(overlayPositionFrame);
    overlayPositionFrame = requestAnimationFrame(() => {
      overlayPositionFrame = requestAnimationFrame(async () => {
        overlayPositionFrame = 0;
        const ok = await applyOverlayLayout({ updateDimensions });
        if (!ok && overlayPositionAttempts < 6) {
          overlayPositionAttempts += 1;
          window.clearTimeout(overlayRetryTimer);
          overlayRetryTimer = window.setTimeout(() => {
            overlayRetryTimer = 0;
            if (STATE.root?.classList.contains("peek-visible")) {
              scheduleOverlayLayout({ resetAttempts: false });
            }
          }, 60);
        }
      });
    });
  }

  window.addEventListener("resize", () => {
    if (!STATE.root?.classList.contains("peek-visible")) {
      return;
    }
    scheduleOverlayLayout({ debounce: true });
  });

  function getAnimationMs() {
    return peekAnimationDurationMs(STATE.settings);
  }

  function doClose() {
    finishPanelGesture?.();
    window.clearTimeout(overlayResizeTimer);
    overlayResizeTimer = 0;
    window.clearTimeout(overlayRetryTimer);
    overlayRetryTimer = 0;
    cancelAnimationFrame(overlayPositionFrame);
    overlayPositionFrame = 0;
    overlayPendingUpdateDimensions = false;
    overlayPositionAttempts = 0;
    if (!STATE.root) {
      return;
    }
    STATE.root.classList.remove(
      "peek-visible",
      "peek-loading",
      "peek-closing",
      "peek-blocked",
      "peek-to-compact"
    );
    STATE.currentUrl = "";
    STATE.previewHistory = [];
    STATE.previewHistoryIndex = -1;
    STATE.isPinned = false;
    previewFrameRequest = null;
    clearCopyStatus();
    STATE.iframe.removeAttribute("src");
    clearPreviewLoadTimer();
    stopOverlayPanelObserver();
    clearOverlayPanelLayout();
    if (STATE.previouslyFocused?.isConnected) {
      STATE.previouslyFocused.focus({ preventScroll: true });
    }
    STATE.previouslyFocused = null;
  }

  function closePreview() {
    finishPanelGesture?.();
    if (!STATE.root || !STATE.root.classList.contains("peek-visible")) {
      return;
    }

    if (STATE.settings.animation === "none") {
      doClose();
      return;
    }

    const id = ++closeId;
    const guard = fn => () => {
      if (closeId === id) {
        fn();
      }
    };

    const speedMs = getAnimationMs();

    STATE.root.classList.add("peek-closing");
    STATE.root.classList.remove("peek-loading");

    const settle = guard(doClose);
    STATE.panel.addEventListener("animationend", settle, { once: true });
    setTimeout(() => {
      STATE.panel.removeEventListener("animationend", settle);
      guard(doClose)();
    }, speedMs + 60);
  }

  function clearCopyStatus() {
    copyRequestId++;
    window.clearTimeout(copyStatusTimer);
    copyStatusTimer = 0;
    if (STATE.copyStatus) STATE.copyStatus.textContent = "";
    if (STATE.copyManualButton) {
      if (document.activeElement === STATE.copyManualButton) STATE.copyButton.focus({ preventScroll: true });
      STATE.copyManualButton.hidden = true;
    }
  }

  async function copyCurrentUrl() {
    const url = STATE.currentUrl;
    if (!url) return;
    const requestId = ++copyRequestId;
    let copied = false;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(url);
        copied = true;
      }
    } catch { /* Keep the address available for an explicit manual copy. */ }
    if (requestId !== copyRequestId || !STATE.root?.classList.contains("peek-visible")) return;

    clearCopyStatus();
    STATE.copyStatus.textContent = copied ? "URL copiée." : "Impossible de copier automatiquement l’URL.";
    STATE.copyManualButton.hidden = copied;
    if (copied) copyStatusTimer = window.setTimeout(clearCopyStatus, 2500);
  }

  function openManualCopy() {
    if (!STATE.currentUrl || !STATE.root?.classList.contains("peek-visible") || STATE.copyManualButton.hidden) return;
    // A native dialog keeps the full address out of the host page's DOM.
    window.prompt("Copiez cette adresse.", STATE.currentUrl);
  }

  function refreshPreview() {
    if (!STATE.currentUrl || !STATE.iframe) {
      return;
    }
    STATE.root?.classList.add("peek-loading");
    STATE.root?.classList.remove("peek-blocked");
    loadPreviewFrame(STATE.currentUrl);
    startPreviewLoadTimer();
  }

  function showPreviewNotice(message) {
    let notice = document.getElementById("peek-preview-notice");
    if (!notice) {
      notice = document.createElement("div");
      notice.id = "peek-preview-notice";
      notice.setAttribute("role", "status");
      document.documentElement.appendChild(notice);
    }
    notice.textContent = message;
    window.clearTimeout(showPreviewNotice.timer);
    showPreviewNotice.timer = window.setTimeout(() => notice.remove(), 8000);
  }

  function openCurrentInTab() {
    if (!STATE.currentUrl) {
      return;
    }
    const url = STATE.currentUrl;
    // Close while the source page still has focus. Delivery of the background
    // reply, animations and timers must never control this user action.
    closeId++;
    doClose();
    try {
      if (typeof chrome !== "undefined" && chrome.runtime?.sendMessage) {
        chrome.runtime.sendMessage({ type: "OPEN_URL_IN_TAB", url }, response => {
          if (chrome.runtime.lastError || !response?.ok) {
            showPreviewNotice("Impossible d’ouvrir l’onglet. Réouvrez le lien et réessayez.");
          }
        });
      } else {
        window.open(url, "_blank", "noopener,noreferrer");
      }
    } catch {
      showPreviewNotice("Impossible d’ouvrir l’onglet. Rechargez l’extension et réessayez.");
    }
  }

  function openCurrentInPopup() {
    const id = closeId;
    if (!STATE.currentUrl || compactOpeningForPreview === id) return;
    compactOpeningForPreview = id;
    const url = STATE.currentUrl;
    const settings = STATE.settings;
    const closeAfterOpen = settings.closeAfterOpen;
    const isSourcePreview = () => closeId === id &&
      STATE.root?.classList.contains("peek-visible") && !STATE.root.classList.contains("peek-closing");
    const complete = opened => {
      if (compactOpeningForPreview === id) compactOpeningForPreview = null;
      if (opened && closeAfterOpen && isSourcePreview()) closePreview();
    };

    const duration = closeAfterOpen ? getAnimationMs() : 0;
    if (isSourcePreview() && duration > 0) {
      STATE.root.classList.add("peek-to-compact");
      window.setTimeout(() => {
        if (!isSourcePreview()) {
          complete(false);
          return;
        }
        STATE.root.classList.remove("peek-to-compact");
        openUrlInPopup(url, settings, complete);
      }, duration);
      return;
    }
    openUrlInPopup(url, settings, complete);
  }

  function openUrlInPopup(url, settings = STATE.settings, complete = () => {}) {
    const { size, position, customWidth, customHeight, customLeft, customTop } = settings;
    const failed = () => {
      showPreviewNotice("Impossible de confirmer l’ouverture. Rechargez cette page avant de réessayer.");
      complete(false);
    };
    try {
      chrome.runtime.sendMessage({
        type: "OPEN_COMPACT_WINDOW", url,
        settings: { size, position, customWidth, customHeight, customLeft, customTop }
      }, response => {
        if (chrome.runtime.lastError || !response || typeof response.ok !== "boolean") {
          failed();
          return;
        }
        if (response.ok) {
          complete(true);
          return;
        }
        try {
          chrome.runtime.sendMessage({ type: "OPEN_URL_IN_TAB", url }, fallback => {
            if (chrome.runtime.lastError || !fallback?.ok) failed();
            else complete(true);
          });
        } catch {
          failed();
        }
      });
    } catch {
      failed();
    }
  }

  function toggleSettings() {
    if (!STATE.root) {
      return;
    }
    const isOpen = STATE.root.classList.toggle("peek-settings-open");
    STATE.settingsButton.setAttribute("aria-expanded", String(isOpen));
    if (STATE.root.classList.contains("peek-visible")) {
      window.setTimeout(() => applyOverlayPositionOnly(), 0);
    }
  }

  function shouldOpenWithModifier(event) {
    if (STATE.settings.trigger === "meta") {
      return event.metaKey || event.ctrlKey;
    }
    if (STATE.settings.trigger === "shift") {
      return event.shiftKey;
    }
    return event.altKey;
  }

  function applySettings() {
    if (!STATE.root) {
      return;
    }
    STATE.root.dataset.size = STATE.settings.size;
    STATE.root.dataset.position = STATE.settings.position;
    STATE.root.dataset.theme = STATE.settings.theme;
    STATE.root.dataset.animation = STATE.settings.animation;
    STATE.root.dataset.animationSpeed = STATE.settings.animationSpeed;
    STATE.root.dataset.frameStyle = STATE.settings.frameStyle;
    STATE.root.dataset.panelShadow = STATE.settings.panelShadow;
    STATE.root.dataset.dimBackdrop = String(STATE.settings.dimBackdrop);
    STATE.root.dataset.backdropMode = STATE.settings.backdropMode || "dim";

    // Backdrop CSS variables (slider 0-100 maps to: blur 0-25px, dim 0-1.0 opacity)
    if (STATE.settings.backdropMode === "blur") {
      const blurPx = Math.round((STATE.settings.backdropBlur / 100) * 25);
      STATE.root.style.setProperty("--peek-backdrop-blur", `${blurPx}px`);
      // Keep a very light dim even in blur mode (handled by CSS * 0.25)
      STATE.root.style.setProperty("--peek-backdrop-opacity", String(STATE.settings.backdropBlur / 100));
    } else {
      STATE.root.style.setProperty("--peek-backdrop-opacity", String(STATE.settings.backdropOpacity / 100));
      STATE.root.style.setProperty("--peek-backdrop-blur", "0px");
    }
    STATE.root.style.setProperty("--peek-custom-width", `${STATE.settings.customWidth}px`);
    STATE.root.style.setProperty("--peek-custom-height", `${STATE.settings.customHeight}px`);
    STATE.root.style.setProperty("--peek-custom-left", `${STATE.settings.customLeft}px`);
    STATE.root.style.setProperty("--peek-custom-top", `${STATE.settings.customTop}px`);

    applyPeekTheme(STATE.root, STATE.settings.theme, STATE.settings);

    if (STATE.root.classList.contains("peek-visible")) {
      scheduleOverlayLayout();
    }
  }

  function syncControls() {
    syncPreviewSiteRule();
    if (!STATE.settingsPanel) {
      return;
    }
    STATE.settingsPanel.elements.size.value = STATE.settings.size;
    STATE.settingsPanel.elements.openMode.value = STATE.settings.openMode;
    STATE.settingsPanel.elements.position.value = STATE.settings.position;
    STATE.settingsPanel.elements.trigger.value = STATE.settings.trigger;
    populatePeekSavedThemes(STATE.settingsPanel.elements.theme, STATE.settings);
    STATE.settingsPanel.elements.theme.value = STATE.settings.theme;
    STATE.settingsPanel.elements.animation.value = STATE.settings.animation;
    STATE.settingsPanel.elements.animationSpeed.value = STATE.settings.animationSpeed;
    STATE.settingsPanel.elements.frameStyle.value = STATE.settings.frameStyle;
    STATE.settingsPanel.elements.panelShadow.value = STATE.settings.panelShadow;
    STATE.settingsPanel.elements.middleClick.checked = STATE.settings.middleClick;
    STATE.settingsPanel.elements.closeOutside.checked = STATE.settings.closeOutside;
    STATE.settingsPanel.elements.closeWithEsc.checked = STATE.settings.closeWithEsc;
    STATE.settingsPanel.elements.closeAfterOpen.checked = STATE.settings.closeAfterOpen;

    // Sync backdrop control
    const backdropMode = STATE.settings.backdropMode || "dim";
    STATE.settingsPanel.querySelectorAll(".peek-backdrop-mode-btn").forEach(btn => {
      btn.classList.toggle("peek-active", btn.dataset.mode === backdropMode);
    });
    const intensity = backdropMode === "blur" ? STATE.settings.backdropBlur : STATE.settings.backdropOpacity;
    const sliderEl = STATE.settingsPanel.querySelector(".peek-backdrop-slider");
    const valueEl = STATE.settingsPanel.querySelector(".peek-backdrop-value");
    if (sliderEl && valueEl) {
      sliderEl.value = intensity;
      const pct = ((intensity - 0) / 100) * 100;
      sliderEl.style.setProperty("--peek-slider-pct", `${pct}%`);
      valueEl.textContent = `${intensity}%`;
    }
  }

  function handleSettingsChange(event) {
    const field = event.target;
    if (!PEEK_MUTATION_SCALAR_KEYS.has(field.name) || (!(field instanceof HTMLInputElement) && !(field instanceof HTMLSelectElement))) {
      return;
    }
    editSettings({
      [field.name]: field.type === "checkbox" ? field.checked : field.value
    });
    applySettings();
    flushSettingsSave();
    if (field.name === "position" || field.name === "customLeft" || field.name === "customTop") {
      scheduleOverlayLayout({ updateDimensions: false });
    } else if (field.name === "size") {
      scheduleOverlayLayout({ updateDimensions: true });
    }
  }

  function loadSettings() {
    return new Promise(resolve => {
      try {
        if (typeof chrome === "undefined" || !chrome.storage?.local) {
          resolve(null);
          return;
        }
        chrome.storage.local.get(PEEK_DEFAULT_SETTINGS, stored => {
          resolve(chrome.runtime?.lastError || !stored || typeof stored !== "object" || Array.isArray(stored)
            ? null
            : cleanSettings(stored));
        });
      } catch {
        resolve(null);
      }
    });
  }

  function editSettings(updates) {
    const edited = cleanSettings({ ...STATE.settings, ...updates });
    for (const key of Object.keys(updates)) {
      if (samePeekMutationValue(edited[key], STATE.settings[key])) continue;
      const expected = settingsDraft.get(key)?.expected ?? (persistedSettings || PEEK_DEFAULT_SETTINGS)[key];
      if (!settingsInFlight?.has(key) && samePeekMutationValue(edited[key], persistedSettings?.[key])) {
        settingsDraft.delete(key);
      } else {
        settingsDraft.set(key, { key, value: edited[key], expected });
      }
    }
    STATE.settings = edited;
    if (!settingsDraft.size) settingsSaveIssue = null;
    updateSettingsSaveStatus();
  }

  function reconcileSettings(settings, hasSnapshot = true) {
    let next = cleanSettings(settings);
    for (const changes of deferredSettingsChanges.splice(0)) {
      const keys = Object.keys(PEEK_DEFAULT_SETTINGS).filter(key => changes[key]);
      const previous = cleanSettings({
        ...next,
        ...Object.fromEntries(keys.map(key => [key, changes[key].oldValue]))
      });
      for (const key of keys) {
        // A read or reply can already include an earlier queued notification.
        if (!hasSnapshot || samePeekMutationValue(next[key], previous[key])) {
          next[key] = changes[key].newValue;
        }
      }
      next = cleanSettings(next);
    }
    persistedSettings = next;
    const draft = { ...persistedSettings };
    for (const { key, value } of settingsDraft.values()) draft[key] = value;
    const merged = cleanSettings(draft);
    if (!samePeekMutationValue(STATE.settings, merged)) {
      STATE.settings = merged;
      applySettings();
      syncControls();
    }
    updateSettingsSaveStatus();
  }

  function saveSettings() {
    if (!persistedSettings || !settingsDraft.size || settingsInFlight || settingsSaveTimer || settingsSaveIssue) return;
    const submitted = new Map(settingsDraft);
    settingsInFlight = submitted;

    const failed = issue => {
      settingsInFlight = null;
      settingsSaveIssue = issue;
      reconcileSettings(persistedSettings, false);
    };
    try {
      if (typeof chrome === "undefined" || !chrome.runtime?.sendMessage) {
        failed("unavailable");
        return;
      }
      chrome.runtime.sendMessage({ type: "MUTATE_SETTINGS", scalars: [...submitted.values()] }, response => {
        if (chrome.runtime.lastError || !response?.ok || !response.settings) {
          failed("failed");
          return;
        }
        settingsInFlight = null;
        settingsReadFailed = false;
        const confirmed = cleanSettings(response.settings);
        if (response.conflict) {
          settingsSaveIssue = "conflict";
        } else {
          for (const [key, change] of submitted) {
            const draft = settingsDraft.get(key);
            if (draft === change || samePeekMutationValue(draft.value, confirmed[key])) {
              settingsDraft.delete(key);
            } else {
              draft.expected = confirmed[key];
            }
          }
        }
        reconcileSettings(confirmed);
        saveSettings();
      });
    } catch {
      failed("unavailable");
    }
  }

  function retrySettingsSave() {
    if (settingsSaveIssue === "conflict") {
      for (const draft of settingsDraft.values()) draft.expected = persistedSettings[draft.key];
    }
    settingsSaveIssue = null;
    updateSettingsSaveStatus();
    flushSettingsSave();
  }

  function discardSettingsDraft() {
    settingsDraft.clear();
    settingsSaveIssue = null;
    reconcileSettings(persistedSettings);
  }

  function updateSettingsSaveStatus() {
    const status = STATE.root?.querySelector(".peek-settings-status");
    if (!status) return;
    const retry = STATE.root.querySelector(".peek-settings-retry");
    const discard = STATE.root.querySelector(".peek-settings-discard");
    const messages = {
      conflict: "Des réglages ont changé ailleurs. Vos modifications sont encore en attente.",
      failed: "La sauvegarde a échoué. Réessayez ou rechargez la page si le problème persiste.",
      unavailable: "L’extension est indisponible. Rechargez la page pour rétablir la sauvegarde."
    };
    const message = messages[settingsSaveIssue] || (settingsReadFailed
      ? "Impossible de lire les réglages enregistrés. Rechargez la page si le problème persiste."
      : "");
    if (status.textContent !== message) status.textContent = message;
    retry.textContent = settingsSaveIssue === "conflict" ? "Enregistrer mes modifications" : "Réessayer";
    retry.hidden = !settingsSaveIssue;
    discard.hidden = !settingsSaveIssue;
  }

  function scheduleSettingsSave() {
    window.clearTimeout(settingsSaveTimer);
    settingsSaveTimer = window.setTimeout(() => {
      settingsSaveTimer = 0;
      saveSettings();
    }, 180);
  }

  function flushSettingsSave() {
    if (settingsSaveTimer) {
      window.clearTimeout(settingsSaveTimer);
      settingsSaveTimer = 0;
    }
    saveSettings();
  }

  function cleanSettings(settings) {
    return cleanPeekSettings(settings);
  }

  function tryOpenPreviewFromEvent(event) {
    const anchor = findLink(event.target);
    if (!anchor) {
      return;
    }
    const url = normalizeUrl(anchor);
    if (!url || !canPreviewUrl(url)) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    openPreview(anchor, url);
  }

  document.addEventListener(
    "click",
    event => {
      if (event.defaultPrevented || !shouldOpenWithModifier(event)) {
        return;
      }
      tryOpenPreviewFromEvent(event);
    },
    true
  );

  document.addEventListener(
    "auxclick",
    event => {
      if (!STATE.settings.middleClick || event.button !== 1 || event.defaultPrevented) {
        return;
      }
      tryOpenPreviewFromEvent(event);
    },
    true
  );

  document.addEventListener(
    "keydown",
    event => {
      if (event.defaultPrevented || isComposingKey(event)) return;
      const previewIsOpen = STATE.root?.classList.contains("peek-visible");
      const editable = isEditableKeyTarget(event);
      if (previewIsOpen && !editable && !event.altKey && !event.ctrlKey && !event.metaKey) {
        if (event.key === "r") {
          event.preventDefault();
          refreshPreview();
          return;
        }
        if (event.key === "o") {
          event.preventDefault();
          openCurrentInTab();
          return;
        }
        if (event.key === "c") {
          event.preventDefault();
          copyCurrentUrl();
          return;
        }
        if (event.key === "p") {
          event.preventDefault();
          togglePinnedPreview();
          return;
        }
        if (event.key === "ArrowLeft") {
          event.preventDefault();
          navigatePreviewHistory(-1);
          return;
        }
        if (event.key === "ArrowRight") {
          event.preventDefault();
          navigatePreviewHistory(1);
          return;
        }
      }
      if (event.key === "Escape") handleEscape();
    },
    true
  );

  function handleEscape() {
    if (!persistedSettings || settingsReadFailed || !STATE.settings.closeWithEsc) return;
    if (!STATE.root?.classList.contains("peek-visible")) {
      if (STATE.compactWindowId != null) {
        requestCompactWindowClose();
      }
      return;
    }
    if (STATE.root.classList.contains("peek-settings-open")) {
      STATE.root.classList.remove("peek-settings-open");
      STATE.settingsButton?.setAttribute("aria-expanded", "false");
      return;
    }
    closePreview();
  }

  window.addEventListener("message", event => {
    if (event.data?.source !== "peek-preview" || event.source !== STATE.iframe?.contentWindow) {
      return;
    }
    if (event.data.type === "PEEK_FRAME_READY" && /^https?:\/\//.test(event.origin) &&
        STATE.currentUrl && STATE.root?.classList.contains("peek-visible")) {
      // The shared DOM channel identifies the iframe. Its URL travels only
      // through the extension's messaging APIs.
      const id = Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, "0")).join("");
      previewFrameRequest = { id, origin: event.origin };
      event.source.postMessage({ source: "peek-preview-host", type: "SYNC_PREVIEW_FRAME", requestId: id }, event.origin);
    }
  });

  function trapFocus(event) {
    if (event.key !== "Tab" || !STATE.root?.classList.contains("peek-visible")) {
      return;
    }
    const focusable = [...STATE.root.querySelectorAll(
      'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), iframe, [tabindex]:not([tabindex="-1"])'
    )].filter(element => !element.hidden && element.offsetParent !== null);
    if (!focusable.length) {
      event.preventDefault();
      STATE.panel?.focus();
      return;
    }
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  function requestCompactWindowClose() {
    if (typeof chrome === "undefined" || !chrome.runtime?.sendMessage) {
      window.close();
      return;
    }
    try {
      chrome.runtime.sendMessage({
        type: "CLOSE_COMPACT_WINDOW",
        windowId: STATE.compactWindowId
      }, () => { void chrome.runtime.lastError; });
    } catch { /* The window or extension context can disappear during closure. */ }
  }

  function panelGestureRect(start, direction, dx, dy, viewportWidth, viewportHeight) {
    const limitX = Math.max(1, viewportWidth);
    const limitY = Math.max(1, viewportHeight);
    const width = Math.min(start.width, limitX);
    const height = Math.min(start.height, limitY);
    const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
    let left = clamp(start.left, 0, limitX - width);
    let top = clamp(start.top, 0, limitY - height);
    if (!direction) {
      return { left: clamp(left + dx, 0, limitX - width),
        top: clamp(top + dy, 0, limitY - height), width, height };
    }
    let right = left + width;
    let bottom = top + height;
    // Match the saved custom-size limits, including room for the toolbar.
    const maxWidth = Math.min(1800, Math.max(1, limitX - 128));
    const maxHeight = Math.min(1200, Math.max(1, limitY - 128));
    if (direction.includes("w")) {
      const max = Math.min(right, maxWidth);
      left = right - clamp(width - dx, Math.min(320, max), max);
    } else if (direction.includes("e")) {
      const max = Math.min(limitX - left, maxWidth);
      right = left + clamp(width + dx, Math.min(320, max), max);
    }
    if (direction.includes("n")) {
      const max = Math.min(bottom, maxHeight);
      top = bottom - clamp(height - dy, Math.min(240, max), max);
    } else if (direction.includes("s")) {
      const max = Math.min(limitY - top, maxHeight);
      bottom = top + clamp(height + dy, Math.min(240, max), max);
    }
    return { left, top, width: right - left, height: bottom - top };
  }

  function initResizeListeners(rootEl) {
    const panel = rootEl.querySelector(".peek-panel");
    if (!panel) return;

    const bindGesture = (handle, direction = "") => {
      handle.addEventListener("pointerdown", event => {
        if (event.button !== 0 || event.isPrimary === false || STATE.settings.size === "full" || finishPanelGesture) return;
        if (event.target.closest("button, a, input, select, textarea")) return;
        event.preventDefault();
        event.stopPropagation();
        const start = panel.getBoundingClientRect();
        let current = start;
        let moved = false;
        handle.setPointerCapture(event.pointerId);
        rootEl.classList.add("peek-resizing");
        if (!direction) rootEl.classList.add("peek-dragging");

        const move = moveEvent => {
          if (moveEvent.pointerId !== event.pointerId) return;
          const dx = moveEvent.clientX - event.clientX;
          const dy = moveEvent.clientY - event.clientY;
          if (!moved && Math.hypot(dx, dy) < 3) return;
          moved = true;
          current = panelGestureRect(start, direction, dx, dy, window.innerWidth, window.innerHeight);
          if (direction) {
            panel.style.width = `${current.width}px`;
            panel.style.height = `${current.height}px`;
          }
          applyOverlayPanelPosition(current.left, current.top);
        };
        const finish = endEvent => {
          if (endEvent?.pointerId != null && endEvent.pointerId !== event.pointerId) return;
          handle.removeEventListener("pointermove", move);
          handle.removeEventListener("pointerup", finish);
          handle.removeEventListener("pointercancel", finish);
          handle.removeEventListener("lostpointercapture", finish);
          window.removeEventListener("blur", finish);
          finishPanelGesture = null;
          if (handle.hasPointerCapture(event.pointerId)) handle.releasePointerCapture(event.pointerId);
          rootEl.classList.remove("peek-resizing", "peek-dragging");
          if (!moved) return;
          const updates = {
            position: "custom",
            customLeft: Math.round(current.left),
            customTop: Math.round(current.top)
          };
          if (direction) Object.assign(updates, {
            size: "custom", customWidth: Math.round(current.width), customHeight: Math.round(current.height)
          });
          editSettings(updates);
          applySettings();
          syncControls();
          flushSettingsSave();
        };
        finishPanelGesture = finish;
        handle.addEventListener("pointermove", move);
        handle.addEventListener("pointerup", finish);
        handle.addEventListener("pointercancel", finish);
        handle.addEventListener("lostpointercapture", finish);
        window.addEventListener("blur", finish);
      });
    };
    const header = panel.querySelector(".peek-header");
    if (header) {
      header.title = "Faire glisser pour déplacer l’aperçu";
      bindGesture(header);
    }
    panel.querySelectorAll(".peek-resize-handle").forEach(handle => bindGesture(handle, handle.dataset.direction));
  }
})();
