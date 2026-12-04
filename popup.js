const form = document.querySelector("#settings-form");
const resetButton = document.querySelector("#reset");
const resetDialog = document.getElementById("reset-confirmation");
const statusEl = document.querySelector("#status");
const saveToast = document.querySelector("#save-toast");
const backdropDraft = {
  dim: PEEK_DEFAULT_SETTINGS.backdropOpacity,
  blur: PEEK_DEFAULT_SETTINGS.backdropBlur
};
let backdropDraftMode = "dim";
const themeColorRoles = PEEK_THEME_COLOR_ROLES;
const THEME_COLOR_FIELDS = [...Object.keys(themeColorRoles), "customBackdropOpacity"];
let savedThemesDraft = [];
let themeEdit = null;
let persistedSettings = null;
let latestSettings = null;
let mutationInFlight = false;
const deferredSettingsChanges = [];
let deletedTheme = null;
let pendingConflict = null;
let undoDeletionTimer = 0;
const customThemeDraft = {};
let displayedTheme = null;

const SCALAR_SETTING_KEYS = Object.keys(PEEK_DEFAULT_SETTINGS)
  .filter(key => !["savedThemes", "domainRules", "domainList", "domainListMode",
    "autoCompactFallback", "compactFallbackDomains"].includes(key));
const RADIO_SETTING_KEYS = new Set(["size", "trigger", "animationSpeed", "backdropMode"]);
const BOOLEAN_SETTING_KEYS = new Set(SCALAR_SETTING_KEYS
  .filter(key => typeof PEEK_DEFAULT_SETTINGS[key] === "boolean"));

loadSettings();
initSectionNav();
initColorPickers();
initThemeLibrary();
initSettingsSync();

window.addEventListener("keydown", event => {
  if (event.key !== "Escape" || event.defaultPrevented || event.isComposing || event.keyCode === 229 || resetDialog.open) return;
  event.preventDefault();
  window.close();
});

document.getElementById("discard-changes")?.addEventListener("click", () => {
  if (!persistedSettings || mutationInFlight) return;
  clearDeletionUndo();
  clearConflictNotice();
  persistedSettings = latestSettings || persistedSettings;
  setFormSettings(persistedSettings);
  saveToast.classList.remove("save-toast-visible");
  showStatus("Modifications annulées. Derniers réglages sauvegardés rétablis.");
});

document.getElementById("reload-settings")?.addEventListener("click", () => {
  if (mutationInFlight) return;
  clearConflictNotice();
  if (persistedSettings) {
    persistedSettings = latestSettings || persistedSettings;
    setFormSettings(persistedSettings);
  }
  showStatus("Version enregistrée chargée.");
});

document.getElementById("reapply-settings")?.addEventListener("click", () => {
  if (mutationInFlight) return;
  const conflict = pendingConflict;
  clearConflictNotice();
  if (!conflict || !persistedSettings) return;
  persistedSettings = latestSettings || persistedSettings;
  if (conflict.retry) conflict.retry();
  else mutateSettings(refreshMutationExpectations(conflict.mutation, persistedSettings), conflict.onSuccess);
});

form.addEventListener("submit", event => {
  event.preventDefault();
  saveSettings();
});

form.addEventListener("invalid", event => {
  revealInvalidField(event.target);
  showStatus("Vérifiez la valeur indiquée.");
}, true);

form.addEventListener("change", event => {
  updateThemeColors();
  updateAdvancedGroups();
  updateColorSwatches();
  updateAppearancePreview();
  if (["animation", "animationSpeed"].includes(event?.target?.name)) replayAppearanceAnimation();
  showStatus("Modifications non sauvegardées");
});

form.addEventListener("input", () => {
  updateThemeColors();
  updateColorSwatches();
  updateAppearancePreview();
  showStatus("Modifications non sauvegardées");
});

function initSectionNav() {
  const buttons = [...document.querySelectorAll(".section-nav-btn")];
  buttons.forEach((btn, index) => {
    btn.addEventListener("click", () => switchSection(btn.dataset.section));
    btn.addEventListener("keydown", event => {
      let next;
      if (event.key === "ArrowRight") next = (index + 1) % buttons.length;
      else if (event.key === "ArrowLeft") next = (index - 1 + buttons.length) % buttons.length;
      else if (event.key === "Home") next = 0;
      else if (event.key === "End") next = buttons.length - 1;
      else return;
      event.preventDefault();
      switchSection(buttons[next].dataset.section);
      buttons[next].focus();
    });
  });
}

function switchSection(sectionId) {
  document.querySelectorAll(".section-nav-btn").forEach(btn => {
    const active = btn.dataset.section === sectionId;
    btn.classList.toggle("section-nav-btn-active", active);
    btn.setAttribute("aria-selected", String(active));
    btn.tabIndex = active ? 0 : -1;
  });
  document.querySelectorAll(".form-section").forEach(section => {
    const active = section.dataset.section === sectionId;
    section.classList.toggle("form-section-active", active);
    section.hidden = !active;
  });
  const workspace = document.getElementById("settings-workspace");
  if (workspace) workspace.dataset.section = sectionId;
  const preview = document.getElementById("appearance-preview");
  if (preview) preview.hidden = sectionId !== "appearance";
  const scrollArea = document.querySelector(".settings-scroll");
  if (scrollArea) scrollArea.scrollTop = 0;
}

function revealInvalidField(invalid) {
  const section = invalid?.closest(".form-section");
  if (section) switchSection(section.dataset.section);
  let container = invalid?.parentElement;
  while (container && container !== form) {
    if (container.tagName === "DETAILS") container.open = true;
    container = container.parentElement;
  }
  invalid?.focus();
}

function saveSettings() {
  if (mutationInFlight) return;
  if (!form.checkValidity()) {
    revealInvalidField(form.querySelector("input:invalid, select:invalid, textarea:invalid"));
    showStatus("Valeur invalide");
    return;
  }
  if (!persistedSettings) {
    showStatus("Réglages encore en cours de chargement. Réessayez.");
    return;
  }
  const mutation = buildSettingsMutation(getFormSettings(), persistedSettings);
  if (!hasMutation(mutation)) {
    clearDeletionUndo();
    showSettingsSaveResult("Sauvegardé", true);
    return;
  }
  mutateSettings(mutation, () => {
    clearDeletionUndo();
    showSettingsSaveResult("Sauvegardé", true);
  }, saveSettings);
}

function storeSettings(settings, onSuccess) {
  mutateSettings({ replace: cleanPeekSettings(settings) }, onSuccess);
}

function sameSettingValue(left, right) {
  return JSON.stringify(left) === JSON.stringify(right);
}

function themesById(value) {
  return new Map(value.map(item => [item.id, item]));
}

function mergeSavedThemesDraft(draft, previous, incoming) {
  const merged = themesById(incoming);
  const draftThemes = themesById(draft);
  const previousThemes = themesById(previous);
  for (const [id, theme] of draftThemes) {
    if (!sameSettingValue(theme, previousThemes.get(id))) {
      merged.set(id, theme);
    }
  }
  for (const id of previousThemes.keys()) {
    if (!draftThemes.has(id)) {
      merged.delete(id);
    }
  }
  return cleanPeekSavedThemes([...merged.values()]);
}

function buildSettingsMutation(draft, reference) {
  const scalars = SCALAR_SETTING_KEYS
    .filter(key => !sameSettingValue(draft[key], reference[key]))
    .map(key => ({ key, value: draft[key], expected: reference[key] }));

  const savedThemes = [];
  const draftThemes = themesById(draft.savedThemes);
  const referenceThemes = themesById(reference.savedThemes);
  for (const [id, theme] of draftThemes) {
    if (!sameSettingValue(theme, referenceThemes.get(id))) {
      savedThemes.push({ id, theme, expected: referenceThemes.get(id) ?? null });
    }
  }
  for (const [id, theme] of referenceThemes) {
    if (!draftThemes.has(id)) {
      savedThemes.push({ id, theme: null, expected: theme });
    }
  }

  return { scalars, savedThemes };
}

function hasMutation(mutation) {
  return (mutation.scalars?.length || 0) + (mutation.savedThemes?.length || 0) > 0;
}

function refreshMutationExpectations(mutation, settings) {
  const themes = themesById(settings.savedThemes);
  return {
    scalars: (mutation.scalars || []).map(change => ({ key: change.key, value: change.value, expected: settings[change.key] })),
    savedThemes: (mutation.savedThemes || []).map(operation => ({
      ...operation,
      // A restore must not overwrite a theme recreated elsewhere.
      expected: operation.expected === null && operation.theme != null
        ? null
        : (themes.get(operation.id) ?? null)
    }))
  };
}

// Reconcile each entry independently: locally changed entries retain their original
// comparison value until an explicit retry or a successful write acknowledges them.
function reconcileSettings(next, reference = persistedSettings, acknowledge = null) {
  const draft = getFormSettings();
  const rawDraft = {};
  for (const key of SCALAR_SETTING_KEYS) {
    if (RADIO_SETTING_KEYS.has(key) || BOOLEAN_SETTING_KEYS.has(key) || ["theme", "backdropOpacity", "backdropBlur"].includes(key)) continue;
    if ((Object.hasOwn(themeColorRoles, key) || key === "customBackdropOpacity") && displayedTheme !== "custom") continue;
    if (form.elements[key]) rawDraft[key] = form.elements[key].value;
  }
  const merged = { ...next };
  const baseline = { ...next };
  for (const [key, value] of Object.entries(rawDraft)) {
    // Invalid intermediate text can normalize back to the old value, while
    // still being a local edit that an unrelated notification must preserve.
    if (String(value) !== String(draft[key]) && String(value) !== String(reference[key])) {
      merged[key] = draft[key];
      baseline[key] = persistedSettings[key];
    }
  }
  for (const key of SCALAR_SETTING_KEYS) {
    if (!sameSettingValue(draft[key], reference[key])) {
      merged[key] = draft[key];
      baseline[key] = persistedSettings[key];
    }
  }
  merged.savedThemes = mergeSavedThemesDraft(draft.savedThemes, reference.savedThemes, next.savedThemes);
  baseline.savedThemes = mergeSavedThemesDraft(persistedSettings.savedThemes, draft.savedThemes, next.savedThemes);
  if (acknowledge) {
    for (const change of acknowledge.scalars || []) baseline[change.key] = next[change.key];
    const themes = themesById(baseline.savedThemes);
    for (const operation of acknowledge.savedThemes || []) {
      const actual = themesById(next.savedThemes).get(operation.id);
      if (actual) themes.set(operation.id, actual); else themes.delete(operation.id);
    }
    baseline.savedThemes = [...themes.values()];
    if (acknowledge.replace) Object.assign(baseline, next);
  }
  latestSettings = next;
  persistedSettings = baseline;
  setFormSettings(merged, true);
  // Partial/invalid text is still a draft; cleaning it is reserved for submit.
  for (const [key, value] of Object.entries(rawDraft)) {
    if (sameSettingValue(merged[key], draft[key]) &&
        (!sameSettingValue(draft[key], reference[key]) || String(value) !== String(draft[key]))) {
      form.elements[key].value = value;
    }
  }
  updateColorSwatches();
}

function flushSettingsNotifications() {
  for (const incoming of deferredSettingsChanges.splice(0)) {
    const next = cleanPeekSettings({ ...(latestSettings || persistedSettings), ...incoming });
    if (!sameSettingValue(next, latestSettings)) reconcileSettings(next);
  }
}

function mutateSettings(mutation, onSuccess, retry = null) {
  if (mutationInFlight) return;
  clearConflictNotice();
  mutationInFlight = true;
  // Only submitted entries may be acknowledged by this reply. Other drafts and
  // edits made while the worker is running must survive its notification/reply.
  const submitted = getFormSettings();
  const reference = { ...persistedSettings };
  if (mutation.replace) Object.assign(reference, submitted);
  for (const change of mutation.scalars || []) reference[change.key] = submitted[change.key];
  if (mutation.savedThemes?.length) {
    const themes = themesById(reference.savedThemes);
    for (const operation of mutation.savedThemes) {
      const item = themesById(submitted.savedThemes).get(operation.id);
      if (item) themes.set(operation.id, item); else themes.delete(operation.id);
    }
    reference.savedThemes = [...themes.values()];
  }
  try {
    chrome.runtime.sendMessage({ type: "MUTATE_SETTINGS", ...mutation }, response => {
      mutationInFlight = false;
      if (chrome.runtime.lastError || !response?.ok) {
        flushSettingsNotifications();
        showStatus("Échec de la sauvegarde. Réessayez.");
        return;
      }
      if (response.conflict) {
        reconcileSettings(cleanPeekSettings(response.settings));
        flushSettingsNotifications();
        pendingConflict = { mutation, onSuccess, retry };
        const notice = document.getElementById("conflict-notice");
        const message = document.getElementById("conflict-message");
        const reapply = document.getElementById("reapply-settings");
        if (message) message.textContent = describeConflict(response.conflict);
        if (reapply) reapply.textContent = response.conflict.kind === "replace"
          ? "Revoir la réinitialisation"
          : "Réappliquer mes modifications";
        if (notice) notice.hidden = false;
        showStatus("Conflit : des réglages ont changé dans une autre fenêtre.");
        return;
      }
      reconcileSettings(cleanPeekSettings(response.settings), reference, mutation);
      flushSettingsNotifications();
      onSuccess(persistedSettings);
    });
  } catch {
    mutationInFlight = false;
    flushSettingsNotifications();
    showStatus("Échec de la sauvegarde. Réessayez.");
  }
}

function describeConflict(conflict) {
  if (conflict?.kind === "replace") {
    return "Les réglages ont changé depuis l’ouverture de la confirmation. Vérifiez-les avant de réinitialiser.";
  }
  if (conflict?.kind === "theme") {
    return `Le thème « ${conflict.key} » a changé dans une autre fenêtre.`;
  }
  return `Le réglage « ${conflict?.key || "inconnu"} » a changé dans une autre fenêtre.`;
}

function clearConflictNotice() {
  pendingConflict = null;
  const notice = document.getElementById("conflict-notice");
  if (notice) notice.hidden = true;
}

function initSettingsSync() {
  if (!chrome.storage?.onChanged) return;
  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== "local" || !persistedSettings) return;
    const incoming = {};
    for (const key of Object.keys(PEEK_DEFAULT_SETTINGS)) {
      if (Object.hasOwn(changes, key)) incoming[key] = changes[key].newValue;
    }
    if (Object.keys(incoming).length === 0) return;
    // Process the reply before notifications observed during this request, so
    // a delayed reply cannot roll back a newer write from another window.
    if (mutationInFlight) { deferredSettingsChanges.push(incoming); return; }

    const next = cleanPeekSettings({ ...(latestSettings || persistedSettings), ...incoming });
    reconcileSettings(next);
    showStatus("Réglages actualisés ; vos modifications locales sont conservées.");
  });
}

let resetSnapshot = null;

function openResetConfirmation() {
  if (mutationInFlight || resetDialog.open) return;
  if (!latestSettings) {
    showStatus("Impossible de lire les réglages actuels. Rouvrez les paramètres.");
    return;
  }
  resetSnapshot = latestSettings;
  document.getElementById("reset-theme-count").textContent = String(resetSnapshot.savedThemes.length);
  document.getElementById("reset-rule-count").textContent = String(parseDomainRules(resetSnapshot.domainRules).length);
  document.getElementById("reset-export-status").textContent = "";
  resetDialog.showModal();
}

resetButton.addEventListener("click", openResetConfirmation);
document.getElementById("cancel-reset").addEventListener("click", () => resetDialog.close());
document.getElementById("export-before-reset").addEventListener("click", () => {
  exportSettings(message => {
    if (resetDialog.open) document.getElementById("reset-export-status").textContent = message;
  });
});
document.getElementById("confirm-reset").addEventListener("click", () => {
  if (!resetDialog.open || !resetSnapshot || mutationInFlight) return;
  const expectedReplace = resetSnapshot;
  resetDialog.close();
  resetSnapshot = null;
  mutateSettings({ replace: PEEK_DEFAULT_SETTINGS, expectedReplace }, () => {
    clearDeletionUndo();
    showSettingsSaveResult("Paramètres réinitialisés");
  }, openResetConfirmation);
});

function loadSettings() {
  chrome.storage.local.get(PEEK_DEFAULT_SETTINGS, stored => {
    if (chrome.runtime.lastError) { showStatus("Impossible de charger les réglages. Rouvrez les paramètres."); return; }
    persistedSettings = cleanPeekSettings(stored);
    latestSettings = persistedSettings;
    setFormSettings(persistedSettings);
    const discard = document.getElementById("discard-changes");
    if (discard) discard.disabled = false;
  });
}

function getRadioValue(name) {
  const checked = form.querySelector(`input[type="radio"][name="${name}"]:checked`);
  return checked?.value;
}

function setRadioValue(name, value) {
  const input = form.querySelector(`input[type="radio"][name="${name}"][value="${value}"]`);
  if (input) {
    input.checked = true;
  }
}

function getFormSettings() {
  rememberBackdropIntensity();
  updateThemeColors();
  rememberCustomTheme();
  return cleanPeekSettings({
    ...latestSettings,
    openMode: form.elements.openMode.value,
    size: getRadioValue("size"),
    customWidth: form.elements.customWidth.value,
    customHeight: form.elements.customHeight.value,
    position: form.elements.position.value,
    customLeft: form.elements.customLeft.value,
    customTop: form.elements.customTop.value,
    trigger: getRadioValue("trigger"),
    theme: form.elements.theme.value,
    savedThemes: savedThemesDraft,
    customAccent: customThemeDraft.customAccent,
    customBackground: customThemeDraft.customBackground,
    customHeader: customThemeDraft.customHeader,
    customFrame: customThemeDraft.customFrame,
    customText: customThemeDraft.customText,
    customMuted: customThemeDraft.customMuted,
    customBorder: customThemeDraft.customBorder,
    customBackdrop: customThemeDraft.customBackdrop,
    customBackdropOpacity: customThemeDraft.customBackdropOpacity,
    animation: form.elements.animation.value,
    animationSpeed: getRadioValue("animationSpeed"),
    frameStyle: form.elements.frameStyle.value,
    panelShadow: form.elements.panelShadow.value,
    backdropMode: getRadioValue("backdropMode") || "dim",
    backdropOpacity: backdropDraft.dim,
    backdropBlur: backdropDraft.blur,
    middleClick: form.elements.middleClick.checked,
    closeOutside: form.elements.closeOutside.checked,
    closeWithEsc: form.elements.closeWithEsc.checked,
    dimBackdrop: true,
    closeAfterOpen: form.elements.closeAfterOpen.checked
  });
}

function setFormSettings(settings, preserveEditors = false) {
  const themeName = document.getElementById("theme-name")?.value;
  const oldSelection = form.elements.theme.value;
  const oldName = savedThemesDraft.find(item => `saved:${item.id}` === oldSelection)?.name || "";
  const preserveName = preserveEditors && (themeName !== oldName);
  if (!preserveEditors) themeEdit = null;
  const clean = cleanPeekSettings(settings);
  setRadioValue("size", clean.size);
  form.elements.openMode.value = clean.openMode;
  form.elements.customWidth.value = clean.customWidth;
  form.elements.customHeight.value = clean.customHeight;
  form.elements.position.value = clean.position;
  form.elements.customLeft.value = clean.customLeft;
  form.elements.customTop.value = clean.customTop;
  setRadioValue("trigger", clean.trigger);
  savedThemesDraft = clean.savedThemes;
  populatePeekSavedThemes(form.elements.theme, clean);
  form.elements.theme.value = clean.theme;
  customThemeDraft.customAccent = clean.customAccent;
  customThemeDraft.customBackground = clean.customBackground;
  customThemeDraft.customHeader = clean.customHeader;
  customThemeDraft.customFrame = clean.customFrame;
  customThemeDraft.customText = clean.customText;
  customThemeDraft.customMuted = clean.customMuted;
  customThemeDraft.customBorder = clean.customBorder;
  customThemeDraft.customBackdrop = clean.customBackdrop;
  customThemeDraft.customBackdropOpacity = clean.customBackdropOpacity;
  form.elements.animation.value = clean.animation;
  setRadioValue("animationSpeed", clean.animationSpeed);
  form.elements.frameStyle.value = clean.frameStyle;
  form.elements.panelShadow.value = clean.panelShadow;

  // Backdrop control
  backdropDraft.dim = clean.backdropOpacity;
  backdropDraft.blur = clean.backdropBlur;
  backdropDraftMode = clean.backdropMode;
  setRadioValue("backdropMode", clean.backdropMode || "dim");
  const isBlur = clean.backdropMode === "blur";
  const intensity = isBlur ? clean.backdropBlur : clean.backdropOpacity;
  const sliderEl = document.getElementById("backdropIntensitySlider");
  const valueEl = document.getElementById("backdropIntensityValue");
  if (sliderEl) {
    sliderEl.value = intensity;
    const pct = (intensity / 100) * 100;
    sliderEl.style.setProperty("--popup-slider-pct", `${pct}%`);
  }
  if (valueEl) valueEl.textContent = `${intensity}%`;

  form.elements.middleClick.checked = clean.middleClick;
  form.elements.closeOutside.checked = clean.closeOutside;
  form.elements.closeWithEsc.checked = clean.closeWithEsc;
  form.elements.closeAfterOpen.checked = clean.closeAfterOpen;
  displayedTheme = null;
  updateThemeColors();
  updateAdvancedGroups();
  updateColorSwatches();
  updateThemeLibraryControls();
  updateAppearancePreview();
  if (preserveName && themeName !== undefined) document.getElementById("theme-name").value = themeName;
}

function rememberCustomTheme() {
  if (!themeEdit && displayedTheme === "custom") Object.assign(customThemeDraft, readThemeColors());
}

function readThemeColors() {
  return Object.fromEntries(THEME_COLOR_FIELDS.map(key => [key, form.elements[key].value]));
}

function openThemeColors() {
  const details = document.querySelector(".color-group")?.closest?.("details");
  if (details) details.open = true;
}

function updateThemeColors() {
  if (themeEdit) return;
  const theme = form.elements.theme.value;
  rememberCustomTheme();
  if (theme === "custom") {
    if (displayedTheme !== "custom") {
      for (const [key, value] of Object.entries(customThemeDraft)) {
        form.elements[key].value = value;
      }
    }
  } else {
    const saved = savedThemesDraft.find(item => `saved:${item.id}` === theme);
    const palette = saved ? peekPaletteFromCustom(saved.colors) : PEEK_THEME_PRESETS[theme];
    if (palette) {
      for (const [key, role] of Object.entries(themeColorRoles)) {
        form.elements[key].value = palette[role];
      }
      form.elements.customBackdropOpacity.value = saved ? saved.colors.customBackdropOpacity : backdropDraft.dim;
    }
  }
  const changed = displayedTheme !== theme;
  displayedTheme = theme;
  if (changed) updateThemeLibraryControls();
  if (changed && theme === "custom") openThemeColors();
}

function selectedThemeColors() {
  const settings = getFormSettings();
  const saved = savedThemesDraft.find(item => `saved:${item.id}` === settings.theme);
  if (saved) return { ...saved.colors };
  if (settings.theme === "custom") return { ...customThemeDraft };
  const palette = PEEK_THEME_PRESETS[settings.theme];
  return {
    ...Object.fromEntries(Object.entries(themeColorRoles).map(([key, role]) => [key, palette[role]])),
    customBackdropOpacity: settings.backdropOpacity
  };
}

function updateThemeLibraryControls() {
  const saved = savedThemesDraft.find(item => `saved:${item.id}` === form.elements.theme.value);
  const editing = Boolean(themeEdit);
  form.elements.theme.disabled = editing;
  const name = document.getElementById("theme-name");
  if (name && !editing) name.value = saved?.name || "";
  const edit = document.getElementById("edit-theme");
  if (edit) edit.disabled = !saved || editing;
  const save = document.getElementById("save-theme");
  if (save) save.textContent = editing ? "Enregistrer les modifications" : "Enregistrer ce thème";
  const cancel = document.getElementById("cancel-theme-edit");
  if (cancel) cancel.hidden = !editing;
  const hint = document.getElementById("theme-library-hint");
  if (hint) hint.textContent = editing
    ? "Modifiez le nom et les couleurs, puis enregistrez les modifications."
    : "Un nom existant remplace sa palette.";
  const remove = document.getElementById("delete-theme");
  if (remove) remove.disabled = !saved || editing;
  const copy = document.getElementById("copy-theme");
  if (copy) copy.disabled = form.elements.theme.value === "custom" || editing;
}

function finishThemeEdit() {
  themeEdit = null;
  displayedTheme = null;
  updateThemeColors();
  updateAdvancedGroups();
  updateColorSwatches();
  updateAppearancePreview();
  const edit = document.getElementById("edit-theme");
  (edit && !edit.disabled ? edit : form.elements.theme).focus();
}

function initThemeLibrary() {
  const editButton = document.getElementById("edit-theme");
  const nameField = document.getElementById("theme-name");
  editButton?.addEventListener("click", () => {
    if (mutationInFlight || themeEdit) return;
    const saved = savedThemesDraft.find(item => `saved:${item.id}` === form.elements.theme.value);
    if (!saved) return;
    themeEdit = saved;
    nameField.value = saved.name;
    openThemeColors();
    updateThemeLibraryControls();
    updateAdvancedGroups();
    updateColorSwatches();
    updateAppearancePreview();
    form.elements.customAccent.focus();
  });
  document.getElementById("cancel-theme-edit")?.addEventListener("click", () => {
    if (mutationInFlight || !themeEdit) return;
    if (pendingConflict?.mutation.savedThemes?.some(operation => operation.id === themeEdit.id)) clearConflictNotice();
    finishThemeEdit();
    showStatus("Modification du thème annulée.");
  });
  document.getElementById("copy-theme")?.addEventListener("click", () => {
    if (themeEdit) return;
    Object.assign(customThemeDraft, selectedThemeColors());
    displayedTheme = null;
    form.elements.theme.value = "custom";
    updateThemeColors();
    updateAdvancedGroups();
    updateColorSwatches();
    updateAppearancePreview();
    showStatus("Copié vers Personnalisé. Modifiez les couleurs puis sauvegardez.");
  });
  const saveTheme = () => {
    if (mutationInFlight) return;
    const submittedName = nameField.value;
    const name = submittedName.trim();
    if (!name) { showStatus("Donnez un nom au thème."); return; }
    if (!form.checkValidity()) { showStatus("Corrigez les valeurs invalides."); return; }
    if (themeEdit) {
      const reference = themeEdit;
      if (savedThemesDraft.some(item => item.id !== reference.id && item.name.toLocaleLowerCase() === name.toLocaleLowerCase())) {
        showStatus("Un autre thème porte déjà ce nom.");
        return;
      }
      const colors = readThemeColors();
      if (Object.values(colors).some(value => String(value).trim() === "")) {
        showStatus("Renseignez toutes les couleurs et l’opacité du thème.");
        return;
      }
      const [entry] = cleanPeekSavedThemes([{ id: reference.id, name, colors }]);
      if (!entry) { showStatus("Thème invalide."); return; }
      mutateSettings({ savedThemes: [{ id: reference.id, theme: entry, expected: reference }] }, () => {
        if (themeEdit !== reference) return;
        if (nameField.value === submittedName && sameSettingValue(readThemeColors(), colors)) {
          finishThemeEdit();
          showStatus("Thème modifié.");
        } else {
          themeEdit = entry;
          showStatus("Thème enregistré. Des modifications restent à enregistrer.");
        }
      }, () => {
        const latest = latestSettings.savedThemes.find(item => item.id === reference.id);
        if (!latest) { showStatus("Ce thème a été supprimé dans une autre fenêtre."); return; }
        themeEdit = latest;
        saveTheme();
      });
      return;
    }
    const existing = savedThemesDraft.find(item => item.name.toLocaleLowerCase() === name.toLocaleLowerCase());
    if (!existing && savedThemesDraft.length >= 50) { showStatus("Maximum 50 thèmes personnels."); return; }
    const [entry] = cleanPeekSavedThemes([{
      id: existing?.id || crypto.randomUUID(), name, colors: selectedThemeColors()
    }]);
    if (!entry) { showStatus("Thème invalide."); return; }
    const reference = persistedSettings?.savedThemes.find(item => item.id === entry.id) || null;
    mutateSettings({
      scalars: [{ key: "theme", value: `saved:${entry.id}`, expected: persistedSettings?.theme }],
      savedThemes: [{ id: entry.id, theme: entry, expected: reference }]
    }, () => {
      showStatus("Thème enregistré dans Mes thèmes.");
    }, saveTheme);
  };
  document.getElementById("save-theme")?.addEventListener("click", saveTheme);
  document.getElementById("delete-theme")?.addEventListener("click", () => {
    if (themeEdit) return;
    const id = form.elements.theme.value;
    const saved = savedThemesDraft.find(item => `saved:${item.id}` === id);
    if (!saved) return;
    const reference = persistedSettings?.savedThemes.find(item => item.id === saved.id) || null;
    const scalars = [
      { key: "theme", value: "custom", expected: persistedSettings?.theme },
      ...THEME_COLOR_FIELDS.map(key => ({
        key, value: saved.colors[key], expected: persistedSettings?.[key]
      }))
    ];
    mutateSettings({
      scalars,
      savedThemes: [{ id: saved.id, theme: null, expected: reference }]
    }, () => {
      offerDeletionUndo(saved);
      showStatus("Thème supprimé. Ses couleurs restent dans Personnalisé.");
    });
  });
  document.getElementById("replay-preview")?.addEventListener("click", replayAppearanceAnimation);
}

function replayAppearanceAnimation() {
  const panel = document.getElementById("sample-panel");
  if (!panel) return;
  panel.classList.remove("sample-animate");
  void panel.offsetWidth;
  panel.classList.add("sample-animate");
}

function updateAppearancePreview() {
  const preview = document.getElementById("theme-preview");
  if (!preview) return;
  const settings = getFormSettings();
  if (themeEdit) applyPeekTheme(preview, "custom", { ...settings, ...readThemeColors() });
  else applyPeekTheme(preview, settings.theme, settings);
  preview.dataset.size = settings.size;
  preview.dataset.frameStyle = settings.frameStyle;
  preview.dataset.panelShadow = settings.panelShadow;
  preview.dataset.animation = settings.animation;
  preview.dataset.position = settings.position;
  preview.dataset.backdrop = settings.backdropMode;
  preview.style.setProperty("--sample-duration", `${peekAnimationDurationMs(settings)}ms`);
  preview.style.setProperty("--sample-blur", `${settings.backdropBlur / 20}px`);
  const dimensions = peekEstimateOverlayPanelSize(settings, 1400, 900);
  preview.style.setProperty("--sample-width", `${Math.max(25, dimensions.width / 1400 * 100)}%`);
  preview.style.setProperty("--sample-height", `${Math.max(35, dimensions.height / 900 * 100)}%`);
  preview.style.setProperty("--sample-left", `${Math.min(100, settings.customLeft / 1400 * 100)}%`);
  preview.style.setProperty("--sample-top", `${Math.min(100, settings.customTop / 900 * 100)}%`);
}

function updateAdvancedGroups() {
  const sizeValue = getRadioValue("size");
  document.querySelectorAll(".advanced-group").forEach(group => {
    const controllerName = group.dataset.enabledBy;
    let controllerValue = null;
    if (controllerName === "size") {
      controllerValue = sizeValue;
    } else if (form.elements[controllerName]) {
      controllerValue = form.elements[controllerName].value;
    }
    const isEnabled = controllerValue === group.dataset.enabledValue || (controllerName === "theme" && Boolean(themeEdit));
    group.dataset.active = String(isEnabled);
    group.disabled = !isEnabled;
  });
}

function updateColorSwatches() {
  document.querySelectorAll("[data-color-for]").forEach(swatch => {
    const field = form.elements[swatch.dataset.colorFor];
    const value = field?.value?.trim();
    if (swatch.tagName === "INPUT" && swatch.type === "color") {
      if (/^#[0-9a-fA-F]{6}$/.test(value)) {
        swatch.value = value.toLowerCase();
      }
    } else {
      swatch.style.background = /^#[0-9a-fA-F]{6}$/.test(value) ? value : "transparent";
    }
  });
}

function initColorPickers() {
  document.querySelectorAll("input[type='color'].color-swatch").forEach(swatch => {
    swatch.addEventListener("input", (e) => {
      const field = form.elements[swatch.dataset.colorFor];
      if (field) {
        field.value = e.target.value;
        field.dispatchEvent(new Event("input", { bubbles: true }));
      }
    });
  });
}

// ── Backdrop slider live feedback ──
function updateBackdropSliderDisplay(val) {
  const sliderEl = document.getElementById("backdropIntensitySlider");
  const valueEl = document.getElementById("backdropIntensityValue");
  if (!sliderEl) return;
  const num = val !== undefined ? val : Number(sliderEl.value);
  const pct = (num / 100) * 100;
  sliderEl.style.setProperty("--popup-slider-pct", `${pct}%`);
  if (valueEl) valueEl.textContent = `${num}%`;
}

function rememberBackdropIntensity() {
  const sliderEl = document.getElementById("backdropIntensitySlider");
  if (sliderEl) backdropDraft[backdropDraftMode] = Number(sliderEl.value);
}

(function initBackdropControl() {
  const sliderEl = document.getElementById("backdropIntensitySlider");
  if (!sliderEl) return;

  sliderEl.addEventListener("input", () => {
    rememberBackdropIntensity();
    updateBackdropSliderDisplay();
  });

  // When mode radio changes, update slider to show the value for the new mode
  form.querySelectorAll("input[name='backdropMode']").forEach(radio => {
    radio.addEventListener("change", () => {
      rememberBackdropIntensity();
      backdropDraftMode = radio.value;
      sliderEl.value = backdropDraft[backdropDraftMode];
      updateBackdropSliderDisplay();
    });
  });
})();

function showStatus(text) {
  statusEl.textContent = text;
  window.clearTimeout(showStatus.timeoutId);
  if (text === "Modifications non sauvegardées") return;
  showStatus.timeoutId = window.setTimeout(() => {
    statusEl.textContent = "";
  }, 4000);
}

function showSettingsSaveResult(message, notify = false) {
  const draft = getFormSettings();
  const selectedName = savedThemesDraft.find(item => `saved:${item.id}` === draft.theme)?.name || "";
  const pendingName = (document.getElementById("theme-name")?.value || "") !== selectedName;
  if (hasMutation(buildSettingsMutation(draft, latestSettings || persistedSettings)) ||
      themeEdit || pendingName || !form.checkValidity()) {
    saveToast.classList.remove("save-toast-visible");
    showStatus("Sauvegarde terminée ; des modifications restent à sauvegarder.");
    return;
  }
  showStatus(message);
  if (notify) showSaveNotification();
}

function showSaveNotification() {
  saveToast.classList.add("save-toast-visible");
  window.clearTimeout(showSaveNotification.timeoutId);
  showSaveNotification.timeoutId = window.setTimeout(() => {
    saveToast.classList.remove("save-toast-visible");
  }, 1800);
}

// Export / Import Settings
const exportButton = document.querySelector("#export-settings");
const importButton = document.querySelector("#import-settings");
const importFileInput = document.querySelector("#import-file");

function exportSettings(report = showStatus) {
  const failed = () => report("Impossible de lire les réglages enregistrés. Réessayez l’export.");
  try {
    chrome.storage.local.get(PEEK_DEFAULT_SETTINGS, settings => {
      if (chrome.runtime.lastError || !settings || typeof settings !== "object" || Array.isArray(settings)) {
        failed();
        return;
      }
      const clean = cleanPeekSettings(settings);
      const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(clean, null, 2));
      const downloadAnchor = document.createElement("a");
      downloadAnchor.setAttribute("href", dataStr);
      downloadAnchor.setAttribute("download", "preview-link-tab-settings.json");
      document.body.appendChild(downloadAnchor);
      downloadAnchor.click();
      downloadAnchor.remove();
      report("Exporté");
    });
  } catch {
    failed();
  }
}

exportButton?.addEventListener("click", () => exportSettings());

if (importButton && importFileInput) {
  importButton.addEventListener("click", () => {
    importFileInput.click();
  });

  importFileInput.addEventListener("change", event => {
    const file = event.target.files[0];
    if (!file) {
      return;
    }
    if (file.size > 1024 * 1024) {
      showStatus("Fichier trop volumineux (maximum 1 Mo).");
      importFileInput.value = "";
      return;
    }
    const reader = new FileReader();
    reader.onload = e => {
      try {
        const cleaned = parsePeekSettingsImport(e.target.result);
        storeSettings(cleaned, saved => {
          clearDeletionUndo();
          const emptyAllowlist = saved.domainListMode === "whitelist" && !parseDomainList(saved.domainList).length;
          showSettingsSaveResult(emptyAllowlist
            ? "Importé. La liste d’autorisation est vide. L’aperçu dépend des règles explicites."
            : "Importé !", true);
        });
      } catch (err) {
        showStatus("Fichier invalide");
      }
    };
    reader.onerror = () => showStatus("Impossible de lire le fichier.");
    reader.onabort = () => showStatus("Lecture du fichier annulée.");
    try {
      reader.readAsText(file);
    } catch {
      showStatus("Impossible de lire le fichier.");
    }
    importFileInput.value = ""; // Reset
  });
}

function clearDeletionUndo() {
  deletedTheme = null;
  window.clearTimeout(undoDeletionTimer);
  const notice = document.getElementById("undo-notice");
  if (notice) notice.hidden = true;
}

function offerDeletionUndo(theme) {
  clearDeletionUndo();
  deletedTheme = theme;
  document.getElementById("undo-message").textContent = "Thème supprimé.";
  document.getElementById("undo-notice").hidden = false;
  undoDeletionTimer = window.setTimeout(clearDeletionUndo, 10000);
}

document.getElementById("undo-delete")?.addEventListener("click", () => {
  const saved = deletedTheme;
  if (!saved) return;
  if (savedThemesDraft.length >= 50 || savedThemesDraft.some(item => item.id === saved.id || item.name.toLocaleLowerCase() === saved.name.toLocaleLowerCase())) {
    showStatus("Un thème du même nom existe déjà ou la bibliothèque est pleine.");
    return;
  }
  const reference = persistedSettings?.savedThemes.find(item => item.id === saved.id) || null;
  mutateSettings({
    scalars: [{ key: "theme", value: `saved:${saved.id}`, expected: persistedSettings?.theme }],
    savedThemes: [{ id: saved.id, theme: saved, expected: reference }]
  }, () => {
    clearDeletionUndo();
    showStatus("Thème rétabli.");
  });
});
