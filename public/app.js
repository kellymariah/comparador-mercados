const API_BASE = (window.API_BASE || "").replace(/\/$/, "");
const apiUrl = (path) => `${API_BASE}${path}`;
const TOKEN_KEY = "comparador_auth_token";
const THEME_KEY = "comparador_theme";
const FONT_SCALE_KEY = "comparador_font_scale";
const CONTRAST_KEY = "comparador_contrast";

function getAuthToken() {
  try {
    return localStorage.getItem(TOKEN_KEY) || "";
  } catch {
    return "";
  }
}

function setAuthToken(token) {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {
    // ignore storage quota errors
  }
}

function authHeaders(extra = {}) {
  const token = getAuthToken();
  return token ? { ...extra, Authorization: `Bearer ${token}` } : extra;
}

const state = {
  user: null,
  authMode: "login",
  challengeToken: "",
  pendingVerifyEmail: "",
  pendingVerifyDelivery: "",
  pendingVerifyDevCode: "",
  cep: "01310100",
  cepInfo: null,
  regions: [],
  items: [],
  savedLists: [],
  activeAlerts: [],
  lastComparison: null,
  selectedRetailers: new Set(),
  sortBy: "total",
  itemFilter: "all",
  tableSearch: "",
  viewMode: window.innerWidth <= 768 ? "cards" : "table",
};

const els = {
  cepInput: document.getElementById("cep-input"),
  cepCheckBtn: document.getElementById("cep-check-btn"),
  cepStatus: document.getElementById("cep-status"),
  retailerBadges: document.getElementById("retailer-badges"),
  listCount: document.getElementById("list-count"),
  itemSearch: document.getElementById("item-search"),
  itemAltBrands: document.getElementById("item-alt-brands"),
  suggestionsBox: document.getElementById("suggestions-box"),
  itemQty: document.getElementById("item-qty"),
  itemSize: document.getElementById("item-size"),
  itemEquiv: document.getElementById("item-equiv"),
  itemCheapest: document.getElementById("item-cheapest"),
  addItemBtn: document.getElementById("add-item-btn"),
  pasteListBtn: document.getElementById("paste-list-btn"),
  loadPresetBtn: document.getElementById("load-preset-btn"),
  saveListBtn: document.getElementById("save-list-btn"),
  exportListBtn: document.getElementById("export-list-btn"),
  clearListBtn: document.getElementById("clear-list-btn"),
  savedListsBar: document.getElementById("saved-lists-bar"),
  shoppingList: document.getElementById("shopping-list"),
  compareBtn: document.getElementById("compare-btn"),
  refreshBtn: document.getElementById("refresh-btn"),
  activeAlertsBox: document.getElementById("active-alerts-box"),
  activeAlertsList: document.getElementById("active-alerts-list"),
  compareMeta: document.getElementById("compare-meta"),
  exportActions: document.getElementById("export-actions"),
  shareWhatsappBtn: document.getElementById("share-whatsapp-btn"),
  shareTelegramBtn: document.getElementById("share-telegram-btn"),
  shareEmailBtn: document.getElementById("share-email-btn"),
  shareNativeBtn: document.getElementById("share-native-btn"),
  copyWhatsappBtn: document.getElementById("copy-whatsapp-btn"),
  exportCsvBtn: document.getElementById("export-csv-btn"),
  resultsEmpty: document.getElementById("results-empty"),
  resultsLoading: document.getElementById("results-loading"),
  resultsError: document.getElementById("results-error"),
  resultsContent: document.getElementById("results-content"),
  alertsTriggered: document.getElementById("alerts-triggered"),
  splitBasketBanner: document.getElementById("split-basket-banner"),
  missingGlobalBanner: document.getElementById("missing-global-banner"),
  sortSelect: document.getElementById("sort-select"),
  itemFilterSelect: document.getElementById("item-filter-select"),
  tableSearch: document.getElementById("table-search"),
  viewTableBtn: document.getElementById("view-table-btn"),
  viewCardsBtn: document.getElementById("view-cards-btn"),
  retailerFilterChips: document.getElementById("retailer-filter-chips"),
  summaryCards: document.getElementById("summary-cards"),
  visibleItemsCount: document.getElementById("visible-items-count"),
  tableViewWrap: document.getElementById("table-view-wrap"),
  comparisonTable: document.getElementById("comparison-table"),
  cardsViewWrap: document.getElementById("cards-view-wrap"),
  historyModal: document.getElementById("history-modal"),
  historyTitle: document.getElementById("history-title"),
  historyBody: document.getElementById("history-body"),
  historyClose: document.getElementById("history-close"),
  pasteModal: document.getElementById("paste-modal"),
  pasteClose: document.getElementById("paste-close"),
  pasteTextarea: document.getElementById("paste-textarea"),
  pasteEquiv: document.getElementById("paste-equiv"),
  pasteAppendBtn: document.getElementById("paste-append-btn"),
  pasteReplaceBtn: document.getElementById("paste-replace-btn"),
  exportListModal: document.getElementById("export-list-modal"),
  exportListClose: document.getElementById("export-list-close"),
  exportListPreview: document.getElementById("export-list-preview"),
  downloadListTxtBtn: document.getElementById("download-list-txt-btn"),
  downloadListJsonBtn: document.getElementById("download-list-json-btn"),
  importListFile: document.getElementById("import-list-file"),
  shareListWhatsappBtn: document.getElementById("share-list-whatsapp-btn"),
  shareListTelegramBtn: document.getElementById("share-list-telegram-btn"),
  shareListEmailBtn: document.getElementById("share-list-email-btn"),
  copyListTxtBtn: document.getElementById("copy-list-txt-btn"),
  cartLinksModal: document.getElementById("cart-links-modal"),
  cartLinksTitle: document.getElementById("cart-links-title"),
  cartLinksBody: document.getElementById("cart-links-body"),
  cartLinksClose: document.getElementById("cart-links-close"),
  accountBtn: document.getElementById("account-btn"),
  accountModal: document.getElementById("account-modal"),
  accountClose: document.getElementById("account-close"),
  accountModalTitle: document.getElementById("account-modal-title"),
  accountGuestView: document.getElementById("account-guest-view"),
  accountVerifyView: document.getElementById("account-verify-view"),
  accountUserView: document.getElementById("account-user-view"),
  tabLoginBtn: document.getElementById("tab-login-btn"),
  tabRegisterBtn: document.getElementById("tab-register-btn"),
  authError: document.getElementById("auth-error"),
  authForm: document.getElementById("auth-form"),
  authNameWrap: document.getElementById("auth-name-wrap"),
  authName: document.getElementById("auth-name"),
  authEmail: document.getElementById("auth-email"),
  authPassword: document.getElementById("auth-password"),
  authWebsite: document.getElementById("auth-website"),
  authCaptchaWrap: document.getElementById("auth-captcha-wrap"),
  authCaptchaPrompt: document.getElementById("auth-captcha-prompt"),
  authCaptchaAnswer: document.getElementById("auth-captcha-answer"),
  authCaptchaRefresh: document.getElementById("auth-captcha-refresh"),
  authSubmitBtn: document.getElementById("auth-submit-btn"),
  verifyEmailLabel: document.getElementById("verify-email-label"),
  verifyDeliveryHint: document.getElementById("verify-delivery-hint"),
  verifyDevBox: document.getElementById("verify-dev-box"),
  verifyError: document.getElementById("verify-error"),
  verifyForm: document.getElementById("verify-form"),
  verifyCodeInput: document.getElementById("verify-code-input"),
  verifySubmitBtn: document.getElementById("verify-submit-btn"),
  verifyResendBtn: document.getElementById("verify-resend-btn"),
  verifyBackBtn: document.getElementById("verify-back-btn"),
  accountUserName: document.getElementById("account-user-name"),
  accountUserEmail: document.getElementById("account-user-email"),
  logoutBtn: document.getElementById("logout-btn"),
  deleteAccountBtn: document.getElementById("delete-account-btn"),
  themeToggleBtn: document.getElementById("theme-toggle-btn"),
  contrastToggleBtn: document.getElementById("contrast-toggle-btn"),
  fontDecBtn: document.getElementById("font-dec-btn"),
  fontIncBtn: document.getElementById("font-inc-btn"),
  toast: document.getElementById("toast"),
};

function brl(v) {
  return `R$ ${Number(v).toFixed(2).replace(".", ",")}`;
}

function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function formatTime(iso) {
  try {
    return new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  } catch {
    return "";
  }
}

let toastTimer = null;
function showToast(msg) {
  els.toast.textContent = msg;
  els.toast.classList.remove("hidden");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => els.toast.classList.add("hidden"), 2600);
}

async function checkCep() {
  const raw = els.cepInput.value.replace(/\D/g, "");
  if (raw.length !== 8) {
    els.cepStatus.textContent = "Informe um CEP válido com 8 dígitos.";
    return;
  }
  state.cep = raw;
  els.cepStatus.textContent = "Consultando CEP e supermercados da região...";
  try {
    const res = await fetch(apiUrl(`/api/cep/${raw}`));
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Erro ao consultar CEP");
    state.cepInfo = data.cepInfo;
    state.regions = data.regions;
    els.cepStatus.textContent = `${data.cepInfo.neighborhood ? `${data.cepInfo.neighborhood}, ` : ""}${data.cepInfo.city}/${data.cepInfo.state}`;
    renderRetailerBadges();
  } catch (err) {
    els.cepStatus.textContent = err.message;
    els.retailerBadges.innerHTML = "";
  }
}

function renderRetailerBadges() {
  els.retailerBadges.innerHTML = state.regions
    .map(
      (r) =>
        `<span class="badge ${r.available ? "ok" : "off"}" title="${escapeHtml(r.reason || "Atende este CEP")}">${
          r.available ? "●" : "✕"
        } ${escapeHtml(r.retailerName)}</span>`,
    )
    .join("");
}

const CURRENT_LIST_KEY = "comparador_current_list_v1";
const LOCAL_SAVED_LISTS_KEY = "comparador_saved_lists_v1";

function persistCurrentList() {
  try {
    localStorage.setItem(CURRENT_LIST_KEY, JSON.stringify({ cep: state.cep, items: state.items }));
  } catch {
    // ignore storage quota errors
  }
}

function loadLocalSavedLists() {
  try {
    const raw = localStorage.getItem(LOCAL_SAVED_LISTS_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveLocalSavedList(entry) {
  const list = loadLocalSavedLists().filter((l) => l.id !== entry.id && l.name !== entry.name);
  list.unshift(entry);
  try {
    localStorage.setItem(LOCAL_SAVED_LISTS_KEY, JSON.stringify(list.slice(0, 20)));
  } catch {
    // ignore
  }
}

function renderShoppingList() {
  els.listCount.textContent = String(state.items.length);
  persistCurrentList();
  if (state.items.length === 0) {
    els.shoppingList.innerHTML = `<li style="color: var(--muted); font-size: 0.85rem; padding: 14px 4px;">Sua lista está vazia. Busque produtos acima ou carregue a Cesta básica SP.</li>`;
    return;
  }

  els.shoppingList.innerHTML = state.items
    .map(
      (item, idx) => `
      <li>
        <div class="item-info">
          <div class="item-title">${escapeHtml(item.query)}</div>
          <div class="item-sub">
            ${
              item.preferCheapest
                ? "Mais barato (ignora marca)"
                : `${item.ean ? `EAN ${escapeHtml(item.ean)} · ` : ""}${
                    item.altBrands?.length ? `2ª marca: ${escapeHtml(item.altBrands.join(", "))} · ` : ""
                  }${item.allowEquivalent === false ? "Somente marca pedida" : "Outra marca automática"}`
            }
          </div>
          <div class="item-inline-actions">
            <button class="mini-link" data-toggle-cheapest="${idx}">${
              item.preferCheapest ? "Priorizar marca" : "Mais barato (sem marca)"
            }</button>
            <button class="mini-link" data-toggle-equiv="${idx}">${
              item.allowEquivalent === false ? "Ativar automática" : "Fixar marca"
            }</button>
            <button class="mini-link" data-edit-alt="${idx}">${
              item.altBrands?.length ? "Editar 2ª marca" : "+ 2ª marca"
            }</button>
            <button class="mini-link" data-edit-size="${idx}">Tamanho/Emb.</button>
          </div>
        </div>
        <input class="qty-mini" type="number" min="1" max="50" value="${item.quantity}" data-qty-idx="${idx}" />
        <button class="remove-btn" data-remove-idx="${idx}" title="Remover">×</button>
      </li>
    `,
    )
    .join("");

  els.shoppingList.querySelectorAll("[data-toggle-cheapest]").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      const idx = Number(e.target.dataset.toggleCheapest);
      state.items[idx].preferCheapest = !state.items[idx].preferCheapest;
      renderShoppingList();
    });
  });

  els.shoppingList.querySelectorAll("[data-toggle-equiv]").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      const idx = Number(e.target.dataset.toggleEquiv);
      state.items[idx].preferCheapest = false;
      state.items[idx].allowEquivalent = state.items[idx].allowEquivalent === false;
      renderShoppingList();
    });
  });

  els.shoppingList.querySelectorAll("[data-edit-alt]").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      const idx = Number(e.target.dataset.editAlt);
      const current = (state.items[idx].altBrands || []).join(", ");
      const raw = prompt(
        `Outras marcas preferidas para "${state.items[idx].query}" (separe por vírgula):`,
        current,
      );
      if (raw === null) return;
      const parsed = raw
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      state.items[idx].altBrands = parsed.length > 0 ? parsed : undefined;
      renderShoppingList();
    });
  });

  els.shoppingList.querySelectorAll("[data-edit-size]").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      const idx = Number(e.target.dataset.editSize);
      const currentQuery = state.items[idx].query;
      const raw = prompt(
        `Escolha a embalagem/tamanho para "${currentQuery}" (ex: 500ml, 5l, 12 rolos, 24 rolos, 1kg, 5kg):`,
        "",
      );
      if (!raw || !raw.trim()) return;
      const cleaned = currentQuery
        .replace(/\b\d+(?:[.,]\d+)?\s*(?:kg|grs?|g|ml|lts?|litros?|l|rolos?|un(?:idades?)?)\b/gi, "")
        .replace(/\s+/g, " ")
        .trim();
      state.items[idx].query = `${cleaned} ${raw.trim()}`.trim();
      state.items[idx].ean = undefined;
      renderShoppingList();
    });
  });

  els.shoppingList.querySelectorAll("[data-qty-idx]").forEach((input) => {
    input.addEventListener("change", (e) => {
      const idx = Number(e.target.dataset.qtyIdx);
      state.items[idx].quantity = Math.max(1, Number(e.target.value) || 1);
    });
  });

  els.shoppingList.querySelectorAll("[data-remove-idx]").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      const idx = Number(e.target.dataset.removeIdx);
      state.items.splice(idx, 1);
      renderShoppingList();
    });
  });
}

function parseAltBrandsInput(raw) {
  const list = String(raw || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  return list.length > 0 ? list : undefined;
}

function addItemToList({ query, ean, altBrands, quantity, allowEquivalent, preferCheapest }) {
  const trimmed = query.trim();
  if (!trimmed) return;
  state.items.push({
    id: `item-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    query: trimmed,
    ean: ean || undefined,
    altBrands: Array.isArray(altBrands) && altBrands.length > 0 ? altBrands : undefined,
    quantity: Math.max(1, Number(quantity) || 1),
    allowEquivalent: allowEquivalent !== false,
    preferCheapest: Boolean(preferCheapest),
  });
  renderShoppingList();
}

let searchTimer = null;
els.itemSearch.addEventListener("input", () => {
  clearTimeout(searchTimer);
  const q = els.itemSearch.value.trim();
  if (q.length < 3) {
    els.suggestionsBox.classList.add("hidden");
    return;
  }
  searchTimer = setTimeout(async () => {
    try {
      const res = await fetch(apiUrl(`/api/search?cep=${encodeURIComponent(state.cep)}&q=${encodeURIComponent(q)}`));
      const data = await res.json();
      const list = data.suggestions || [];
      if (list.length === 0) {
        els.suggestionsBox.classList.add("hidden");
        return;
      }
      els.suggestionsBox.innerHTML = list
        .map(
          (s, idx) => `
          <div class="suggestion-item" data-sug-idx="${idx}">
            ${s.imageUrl ? `<img src="${escapeHtml(s.imageUrl)}" alt="" />` : ""}
            <div class="suggestion-meta">
              <div class="suggestion-name">${escapeHtml(s.name)}</div>
              <div class="suggestion-sub">
                ${escapeHtml(s.pkgLabel)} · ${brl(s.samplePrice)} (${escapeHtml(s.sampleRetailer)})${
                  s.ean ? ` · EAN ${escapeHtml(s.ean)}` : ""
                }
              </div>
            </div>
          </div>
        `,
        )
        .join("");
      els.suggestionsBox.classList.remove("hidden");

      els.suggestionsBox.querySelectorAll("[data-sug-idx]").forEach((el) => {
        el.addEventListener("click", () => {
          const picked = list[Number(el.dataset.sugIdx)];
          addItemToList({
            query: picked.name,
            ean: picked.ean,
            quantity: els.itemQty.value,
            allowEquivalent: els.itemEquiv.checked,
          });
          els.itemSearch.value = "";
          els.suggestionsBox.classList.add("hidden");
        });
      });
    } catch {
      els.suggestionsBox.classList.add("hidden");
    }
  }, 350);
});

document.addEventListener("click", (e) => {
  if (!e.target.closest(".search-wrap")) {
    els.suggestionsBox.classList.add("hidden");
  }
});

els.addItemBtn.addEventListener("click", () => {
  const baseQuery = els.itemSearch.value.trim();
  const size = els.itemSize.value.trim();
  const fullQuery =
    size && !new RegExp(`\\b${size.replace(/\s+/g, "\\s*")}\\b`, "i").test(baseQuery)
      ? `${baseQuery} ${size}`.trim()
      : baseQuery;
  addItemToList({
    query: fullQuery,
    altBrands: parseAltBrandsInput(els.itemAltBrands.value),
    quantity: els.itemQty.value,
    allowEquivalent: els.itemEquiv.checked,
    preferCheapest: els.itemCheapest.checked,
  });
  els.itemSearch.value = "";
  els.itemAltBrands.value = "";
  els.itemSize.value = "";
  els.itemCheapest.checked = false;
  els.suggestionsBox.classList.add("hidden");
});

els.itemSearch.addEventListener("keydown", (e) => {
  if (e.key === "Enter") {
    e.preventDefault();
    els.addItemBtn.click();
  }
});

els.loadPresetBtn.addEventListener("click", async () => {
  const res = await fetch(apiUrl("/api/preset/cesta-sp"));
  const data = await res.json();
  state.items = data.items || [];
  renderShoppingList();
});

els.clearListBtn.addEventListener("click", () => {
  state.items = [];
  renderShoppingList();
});

async function loadSavedLists() {
  let serverLists = [];
  try {
    const res = await fetch(apiUrl("/api/lists"), { headers: authHeaders() });
    if (res.ok) {
      const data = await res.json();
      serverLists = data.lists || [];
    }
  } catch {
    // fallback to local lists
  }

  const localLists = loadLocalSavedLists();
  const byKey = new Map();
  for (const l of serverLists) byKey.set(l.id || l.name, l);
  for (const l of localLists) {
    if (!byKey.has(l.id) && ![...byKey.values()].some((s) => s.name === l.name)) {
      byKey.set(l.id || l.name, l);
    }
  }
  state.savedLists = [...byKey.values()];

  if (state.savedLists.length === 0) {
    els.savedListsBar.classList.add("hidden");
    return;
  }
  els.savedListsBar.classList.remove("hidden");
  els.savedListsBar.innerHTML = state.savedLists
    .map(
      (l, idx) =>
        `<button class="btn btn-secondary btn-sm" data-load-list="${idx}">${escapeHtml(l.name)} (${l.items.length})</button>`,
    )
    .join("");

  els.savedListsBar.querySelectorAll("[data-load-list]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const picked = state.savedLists[Number(btn.dataset.loadList)];
      state.items = structuredClone(picked.items);
      els.cepInput.value = picked.cep;
      renderShoppingList();
      void checkCep();
      showToast(`Lista "${picked.name}" carregada!`);
    });
  });
}

async function loadActiveAlerts() {
  try {
    const res = await fetch(apiUrl("/api/alerts"), { headers: authHeaders() });
    const data = await res.json();
    state.activeAlerts = data.alerts || [];
    if (state.activeAlerts.length === 0) {
      els.activeAlertsBox.classList.add("hidden");
      return;
    }
    els.activeAlertsBox.classList.remove("hidden");
    els.activeAlertsList.innerHTML = state.activeAlerts
      .map(
        (a) => `
        <li>
          <span>${escapeHtml(a.query)} &le; <strong>${brl(a.targetPrice)}</strong></span>
          <button class="remove-btn" data-del-alert="${escapeHtml(a.id)}" title="Remover alerta">×</button>
        </li>
      `,
      )
      .join("");
    els.activeAlertsList.querySelectorAll("[data-del-alert]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        await fetch(apiUrl(`/api/alerts/${encodeURIComponent(btn.dataset.delAlert)}`), {
          method: "DELETE",
          headers: authHeaders(),
        });
        await loadActiveAlerts();
        showToast("Alerta removido");
      });
    });
  } catch {
    // ignore
  }
}

els.saveListBtn.addEventListener("click", async () => {
  if (state.items.length === 0) {
    showToast("Adicione pelo menos 1 item antes de salvar.");
    return;
  }
  const name = prompt("Nome para salvar esta lista:", `Compras ${new Date().toLocaleDateString("pt-BR")}`);
  if (!name) return;
  const entry = {
    id: `local-${Date.now()}`,
    name: name.trim(),
    cep: state.cep,
    items: structuredClone(state.items),
    updatedAt: new Date().toISOString(),
  };
  saveLocalSavedList(entry);
  let savedOnServer = false;
  try {
    const res = await fetch(apiUrl("/api/lists"), {
      method: "POST",
      headers: authHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({ name: entry.name, cep: entry.cep, items: entry.items }),
    });
    savedOnServer = res.ok;
  } catch {
    // already saved locally
  }
  await loadSavedLists();
  showToast(savedOnServer ? "Lista salva na conta e no navegador!" : "Lista salva no navegador!");
});

function formatListAsText() {
  return state.items
    .map((item) => {
      const qtyPrefix = item.quantity > 1 ? `${item.quantity}x ` : "";
      const alts = item.altBrands?.length ? ` | ${item.altBrands.join(" | ")}` : "";
      return `${qtyPrefix}${item.query}${alts}`;
    })
    .join("\n");
}

function triggerDownload(filename, content, mimeType) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

els.exportListBtn.addEventListener("click", () => {
  if (state.items.length === 0) {
    showToast("Sua lista está vazia.");
    return;
  }
  els.exportListPreview.value = formatListAsText();
  els.exportListModal.classList.remove("hidden");
});
els.exportListClose.addEventListener("click", () => els.exportListModal.classList.add("hidden"));
els.exportListModal.addEventListener("click", (e) => {
  if (e.target === els.exportListModal) els.exportListModal.classList.add("hidden");
});

els.downloadListTxtBtn.addEventListener("click", () => {
  const dateStr = new Date().toISOString().slice(0, 10);
  triggerDownload(`lista-compras-${dateStr}.txt`, formatListAsText(), "text/plain;charset=utf-8;");
  showToast("Lista .TXT baixada!");
});

els.downloadListJsonBtn.addEventListener("click", () => {
  const dateStr = new Date().toISOString().slice(0, 10);
  const payload = JSON.stringify(
    { cep: state.cep, exportedAt: new Date().toISOString(), items: state.items },
    null,
    2,
  );
  triggerDownload(`lista-compras-${dateStr}.json`, payload, "application/json;charset=utf-8;");
  showToast("Backup .JSON baixado!");
});

els.importListFile.addEventListener("change", async (e) => {
  const file = e.target.files?.[0];
  e.target.value = "";
  if (!file) return;
  try {
    const text = await file.text();
    if (file.name.toLowerCase().endsWith(".json")) {
      const parsed = JSON.parse(text);
      const items = Array.isArray(parsed) ? parsed : parsed.items;
      if (!Array.isArray(items) || items.length === 0) throw new Error("Arquivo JSON sem itens válidos.");
      state.items = items;
      if (parsed.cep && typeof parsed.cep === "string") {
        els.cepInput.value = parsed.cep;
        void checkCep();
      }
    } else {
      const imported = parseBulkListText(text, true);
      if (imported.length === 0) throw new Error("Nenhum item encontrado no arquivo.");
      state.items = imported;
    }
    renderShoppingList();
    els.exportListModal.classList.add("hidden");
    showToast(`${state.items.length} itens importados do arquivo!`);
  } catch (err) {
    showToast(err.message || "Erro ao importar arquivo.");
  }
});

els.copyListTxtBtn.addEventListener("click", async () => {
  const text = formatListAsText();
  try {
    await navigator.clipboard.writeText(text);
    showToast("Lista copiada!");
  } catch {
    prompt("Copie sua lista abaixo:", text);
  }
});

els.shareListWhatsappBtn.addEventListener("click", () => {
  const text = `Minha lista de compras (${state.items.length} itens):\n\n${formatListAsText()}`;
  window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, "_blank", "noopener,noreferrer");
});

els.shareListTelegramBtn.addEventListener("click", () => {
  const text = `Minha lista de compras (${state.items.length} itens):\n\n${formatListAsText()}`;
  const pageUrl = window.location.href.split("?")[0];
  window.open(
    `https://t.me/share/url?url=${encodeURIComponent(pageUrl)}&text=${encodeURIComponent(text)}`,
    "_blank",
    "noopener,noreferrer",
  );
});

els.shareListEmailBtn.addEventListener("click", () => {
  const text = `Minha lista de compras (${state.items.length} itens):\n\n${formatListAsText()}`;
  window.location.href = `mailto:?subject=${encodeURIComponent("Minha lista de compras")}&body=${encodeURIComponent(text)}`;
});

async function runComparison(forceRefresh = false) {
  if (state.items.length === 0) {
    els.resultsError.textContent = "Adicione pelo menos 1 item antes de comparar.";
    els.resultsError.classList.remove("hidden");
    return;
  }

  const rawCep = els.cepInput.value.replace(/\D/g, "");
  if (rawCep.length !== 8) {
    els.resultsError.textContent = "Informe um CEP válido com 8 dígitos.";
    els.resultsError.classList.remove("hidden");
    return;
  }
  state.cep = rawCep;

  els.resultsError.classList.add("hidden");
  els.resultsEmpty.classList.add("hidden");
  els.resultsContent.classList.add("hidden");
  els.exportActions.classList.add("hidden");
  els.resultsLoading.classList.remove("hidden");
  els.compareBtn.disabled = true;
  els.refreshBtn.disabled = true;

  try {
    const res = await fetch(apiUrl("/api/compare"), {
      method: "POST",
      headers: authHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({
        cep: state.cep,
        items: state.items,
        forceRefresh,
      }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Erro ao comparar preços");

    state.lastComparison = data;
    state.cepInfo = data.cepInfo;
    state.regions = data.allRegions || data.results.map((r) => r.region);

    // Pre-select retailers that found at least 1 item (or all if none)
    const withHits = data.results.filter((r) => r.foundCount > 0);
    state.selectedRetailers = new Set((withHits.length > 0 ? withHits : data.results).map((r) => r.retailerSlug));

    renderRetailerBadges();
    renderComparison();
  } catch (err) {
    els.resultsError.textContent = err.message;
    els.resultsError.classList.remove("hidden");
  } finally {
    els.resultsLoading.classList.add("hidden");
    els.compareBtn.disabled = false;
    els.refreshBtn.disabled = false;
  }
}

function getFilteredSortedResults() {
  if (!state.lastComparison) return [];
  const list = state.lastComparison.results.filter((r) => state.selectedRetailers.has(r.retailerSlug));

  return [...list].sort((a, b) => {
    if (a.foundCount === 0 && b.foundCount > 0) return 1;
    if (b.foundCount === 0 && a.foundCount > 0) return -1;
    if (state.sortBy === "coverage") {
      if (b.foundCount !== a.foundCount) return b.foundCount - a.foundCount;
      return a.itemsSubtotal - b.itemsSubtotal;
    }
    if (state.sortBy === "subtotal") {
      return a.itemsSubtotal - b.itemsSubtotal;
    }
    const totalA = a.totalWithDelivery ?? a.itemsSubtotal;
    const totalB = b.totalWithDelivery ?? b.itemsSubtotal;
    return totalA - totalB;
  });
}

function getFilteredItemIndices(results) {
  const search = state.tableSearch.trim().toLowerCase();
  const indices = [];
  for (let i = 0; i < state.items.length; i++) {
    const item = state.items[i];
    if (search && !item.query.toLowerCase().includes(search)) continue;

    if (state.itemFilter === "promo") {
      const hasPromo = results.some((r) => r.items[i]?.offer?.isPromo);
      if (!hasPromo) continue;
    } else if (state.itemFilter === "missing") {
      const hasMissing = results.some((r) => !r.items[i]?.offer);
      if (!hasMissing) continue;
    }
    indices.push(i);
  }
  return indices;
}

function syncViewToggleButtons() {
  els.viewTableBtn.classList.toggle("active", state.viewMode === "table");
  els.viewCardsBtn.classList.toggle("active", state.viewMode === "cards");
  els.tableViewWrap.classList.toggle("hidden", state.viewMode !== "table");
  els.cardsViewWrap.classList.toggle("hidden", state.viewMode !== "cards");
}

function renderComparison() {
  const data = state.lastComparison;
  if (!data) return;

  const { cepInfo, splitBasket, triggeredAlerts } = data;
  els.compareMeta.textContent = `CEP ${cepInfo.cep} (${cepInfo.city}/${cepInfo.state}) · Atualizado às ${formatTime(data.comparedAt)}`;
  els.resultsContent.classList.remove("hidden");
  els.exportActions.classList.remove("hidden");
  syncViewToggleButtons();

  // Retailer filter chips
  els.retailerFilterChips.innerHTML = data.results
    .map((r) => {
      const selected = state.selectedRetailers.has(r.retailerSlug);
      return `<button type="button" class="chip ${selected ? "selected" : ""}" data-toggle-retailer="${escapeHtml(r.retailerSlug)}">${
        selected ? "✓" : "+"
      } ${escapeHtml(r.retailerName)} (${r.foundCount}/${state.items.length})</button>`;
    })
    .join("");

  els.retailerFilterChips.querySelectorAll("[data-toggle-retailer]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const slug = btn.dataset.toggleRetailer;
      if (state.selectedRetailers.has(slug)) {
        if (state.selectedRetailers.size > 1) state.selectedRetailers.delete(slug);
      } else {
        state.selectedRetailers.add(slug);
      }
      renderComparison();
    });
  });

  if (triggeredAlerts && triggeredAlerts.length > 0) {
    els.alertsTriggered.classList.remove("hidden");
    els.alertsTriggered.innerHTML =
      `<strong>Alertas de preço atingidos:</strong><br/>` +
      triggeredAlerts
        .map(
          (t) =>
            `• <strong>${escapeHtml(t.productName)}</strong> por <strong>${brl(t.currentPrice)}</strong> em ${escapeHtml(
              t.retailerName,
            )} (alvo: ${brl(t.alert.targetPrice)}) — <a href="${escapeHtml(t.url)}" target="_blank" rel="noopener noreferrer">ver oferta</a>`,
        )
        .join("<br/>");
  } else {
    els.alertsTriggered.classList.add("hidden");
  }

  if (splitBasket && splitBasket.coveredCount > 0 && splitBasket.storesUsed.length > 1) {
    els.splitBasketBanner.classList.remove("hidden");
    const savingsText =
      splitBasket.savingsVsBestSingle && splitBasket.savingsVsBestSingle > 0
        ? ` (economia de <strong>${brl(splitBasket.savingsVsBestSingle)}</strong> nos itens em relação à compra em 1 único mercado)`
        : "";
    els.splitBasketBanner.innerHTML = `<strong>Compra dividida (${splitBasket.coveredCount}/${splitBasket.totalItems} itens):</strong> menor soma combinada de <strong>${brl(
      splitBasket.splitSubtotal,
    )}</strong> dividindo entre ${escapeHtml(splitBasket.storesUsed.join(", "))}${savingsText}.`;
  } else {
    els.splitBasketBanner.classList.add("hidden");
  }

  const results = getFilteredSortedResults();
  const bestSlug = results.find((r) => r.foundCount > 0)?.retailerSlug;

  // Global missing items (not found in ANY currently selected supermarket)
  const missingEverywhere = state.items.filter((_, idx) =>
    results.length > 0 && results.every((r) => !r.items[idx]?.offer),
  );
  if (missingEverywhere.length > 0) {
    els.missingGlobalBanner.classList.remove("hidden");
    els.missingGlobalBanner.innerHTML = `
      <div class="missing-banner-head">
        <strong>Não encontrados em nenhum mercado selecionado (${missingEverywhere.length}):</strong>
        <button class="mini-link" id="copy-global-missing-btn" type="button">Copiar faltantes</button>
      </div>
      <ul class="missing-items-ul">
        ${missingEverywhere.map((it) => `<li>${escapeHtml(it.query)}</li>`).join("")}
      </ul>
    `;
    const copyBtn = document.getElementById("copy-global-missing-btn");
    if (copyBtn) {
      copyBtn.addEventListener("click", async () => {
        const text = missingEverywhere.map((it) => `${it.quantity > 1 ? `${it.quantity}x ` : ""}${it.query}`).join("\n");
        try {
          await navigator.clipboard.writeText(text);
          showToast("Itens faltantes copiados!");
        } catch {
          showToast("Não foi possível copiar automaticamente.");
        }
      });
    }
  } else {
    els.missingGlobalBanner.classList.add("hidden");
  }

  els.summaryCards.innerHTML = results
    .map((r) => {
      const isBest = r.retailerSlug === bestSlug;
      const freteLabel = r.shipping.cheapestDelivery
        ? `${brl(r.shipping.cheapestDelivery.price)} (${escapeHtml(r.shipping.cheapestDelivery.name)})`
        : r.shipping.supported
          ? "Retirada / Indisponível"
          : "Calculado no checkout";
      const totalLabel =
        r.totalWithDelivery !== null
          ? brl(r.totalWithDelivery)
          : r.foundCount > 0
            ? `${brl(r.itemsSubtotal)} + frete`
            : "Indisponível";

      const autoCartUrl = buildAutoCartUrl(r);
      const cartActionHtml =
        r.foundCount > 0
          ? `<div class="card-cart-actions">${
              autoCartUrl
                ? `<a class="btn btn-primary btn-sm card-cart-btn" href="${escapeHtml(autoCartUrl)}" target="_blank" rel="noopener noreferrer">Montar carrinho (${r.foundCount})</a>
                   <button class="mini-link" data-open-links="${escapeHtml(r.retailerSlug)}">Links individuais</button>`
                : `<button class="btn btn-secondary btn-sm card-cart-btn" data-open-links="${escapeHtml(r.retailerSlug)}">Abrir itens no site (${r.foundCount})</button>`
            }</div>`
          : "";

      const missingInStore = (r.items || []).filter((m) => !m?.offer).map((m) => m.item);
      const missingStoreHtml =
        missingInStore.length > 0
          ? `<details class="missing-list-box">
               <summary>Faltaram ${missingInStore.length} ${missingInStore.length === 1 ? "item" : "itens"} neste mercado</summary>
               <ul class="missing-items-ul">
                 ${missingInStore.map((it) => `<li>${escapeHtml(it.query)}</li>`).join("")}
               </ul>
               <button class="mini-link" data-copy-missing="${escapeHtml(r.retailerSlug)}" type="button">Copiar faltantes</button>
             </details>`
          : "";

      return `
        <div class="card ${isBest ? "best" : ""}">
          <div class="card-top">
            <span class="card-name">${escapeHtml(r.retailerName)}</span>
            <span class="badge ${r.fromCache ? "" : "ok"}">${r.fromCache ? "cache" : "ao vivo"} · ${formatTime(r.collectedAt)}</span>
          </div>
          <div class="card-total">${totalLabel}</div>
          <div class="card-line">Itens encontrados: <strong>${r.foundCount}/${state.items.length}</strong> (${r.exactEanCount} EAN exato)</div>
          <div class="card-line">Subtotal dos itens: ${brl(r.itemsSubtotal)}</div>
          <div class="card-line">Frete: ${freteLabel}</div>
          ${r.shipping.note ? `<div class="card-warn">${escapeHtml(r.shipping.note)}</div>` : ""}
          ${missingStoreHtml}
          ${cartActionHtml}
        </div>
      `;
    })
    .join("");

  els.summaryCards.querySelectorAll("[data-copy-missing]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const slug = btn.dataset.copyMissing;
      const r = results.find((x) => x.retailerSlug === slug);
      if (!r) return;
      const missing = (r.items || []).filter((m) => !m?.offer).map((m) => m.item);
      const text = missing.map((it) => `${it.quantity > 1 ? `${it.quantity}x ` : ""}${it.query}`).join("\n");
      try {
        await navigator.clipboard.writeText(text);
        showToast(`Faltantes de ${r.retailerName} copiados!`);
      } catch {
        showToast("Não foi possível copiar automaticamente.");
      }
    });
  });

  const visibleIndices = getFilteredItemIndices(results);
  els.visibleItemsCount.textContent = String(visibleIndices.length);

  renderTableView(results, visibleIndices);
  renderCardsView(results, visibleIndices);
  bindRowActions();
}

function buildAutoCartUrl(r) {
  if (r.region?.platform !== "vtex") return null;
  const matched = (r.items || []).filter((m) => m?.offer?.externalSkuId && m.offer.url);
  if (matched.length === 0) return null;
  try {
    const origin = new URL(matched[0].offer.url).origin;
    const parts = matched.map(
      (m) =>
        `sku=${encodeURIComponent(m.offer.externalSkuId)}&qty=${encodeURIComponent(
          String(m.item.quantity || 1),
        )}&seller=${encodeURIComponent(m.offer.sellerId || "1")}&sc=1`,
    );
    return `${origin}/checkout/cart/add?${parts.join("&")}`;
  } catch {
    return null;
  }
}

function openCartLinksModal(retailerSlug) {
  const r = state.lastComparison?.results?.find((x) => x.retailerSlug === retailerSlug);
  if (!r) return;
  const matched = r.items.filter((m) => m?.offer);
  const autoUrl = buildAutoCartUrl(r);
  els.cartLinksTitle.textContent = `Comprar no ${r.retailerName} (${matched.length} itens)`;
  const intro = autoUrl
    ? `<p class="paste-hint">Este mercado aceita carrinho automático: <a href="${escapeHtml(autoUrl)}" target="_blank" rel="noopener noreferrer"><strong>Abrir carrinho preenchido</strong></a> ou abra item por item abaixo.</p>`
    : `<p class="paste-hint">Este mercado exige adicionar os itens na sua sessão do site. Clique em cada item abaixo para abrir direto na página do produto:</p>`;
  const listHtml = matched
    .map(
      (m) => `
      <li>
        <label>
          <input type="checkbox" />
          <span><strong>${m.item.quantity}x</strong> ${escapeHtml(m.offer.name)} — <strong>${brl(m.lineTotal)}</strong></span>
        </label>
        <a class="btn btn-secondary btn-sm card-cart-btn" href="${escapeHtml(m.offer.url)}" target="_blank" rel="noopener noreferrer">Abrir</a>
      </li>
    `,
    )
    .join("");
  els.cartLinksBody.innerHTML = `${intro}<ul class="cart-checklist">${listHtml}</ul>`;
  els.cartLinksModal.classList.remove("hidden");
}

function renderAltBrandSelector(retailerSlug, idx, m) {
  const alts = m?.alternatives || [];
  if (alts.length === 0) return "";
  const opts = [];
  if (m.offer) {
    opts.push(
      `<option value="" selected>Trocar marca (${alts.length} ${alts.length === 1 ? "opção" : "opções"})</option>`,
    );
  } else {
    opts.push(`<option value="" selected>Escolher outra marca (${alts.length})</option>`);
  }
  alts.forEach((alt, aIdx) => {
    const label = alt.brand ? `${alt.brand} — ${alt.name}` : alt.name;
    const shortLabel = label.length > 44 ? `${label.slice(0, 41)}...` : label;
    opts.push(`<option value="${aIdx}">${escapeHtml(shortLabel)} (${brl(alt.price)})</option>`);
  });
  return `<select class="alt-brand-select" data-swap-retailer="${escapeHtml(retailerSlug)}" data-swap-idx="${idx}">${opts.join("")}</select>`;
}

function swapOfferBrand(retailerSlug, idx, altIndex) {
  const results = state.lastComparison?.results;
  if (!results) return;
  const retailer = results.find((r) => r.retailerSlug === retailerSlug);
  const m = retailer?.items[idx];
  if (!m || !m.alternatives || !m.alternatives[altIndex]) return;

  const chosen = m.alternatives[altIndex];
  const prev = m.offer;
  m.alternatives.splice(altIndex, 1);
  if (prev) m.alternatives.unshift(prev);
  m.offer = chosen;
  m.matchKind = "equivalent";
  m.note = "Marca escolhida manualmente";
  m.lineTotal = Math.round(chosen.price * m.item.quantity * 100) / 100;

  retailer.exactEanCount = retailer.items.filter((x) => x.matchKind === "exact_ean").length;
  retailer.equivalentCount = retailer.items.filter((x) => x.matchKind === "equivalent").length;
  retailer.foundCount = retailer.exactEanCount + retailer.equivalentCount;
  retailer.missingCount = retailer.items.length - retailer.foundCount;
  retailer.itemsSubtotal = Math.round(retailer.items.reduce((s, x) => s + x.lineTotal, 0) * 100) / 100;
  retailer.totalWithDelivery = retailer.shipping?.cheapestDelivery
    ? Math.round((retailer.itemsSubtotal + retailer.shipping.cheapestDelivery.price) * 100) / 100
    : null;

  // Recalculate splitBasket subtotal
  if (state.lastComparison.splitBasket) {
    let splitTotal = 0;
    let covered = 0;
    const used = new Set();
    for (let i = 0; i < state.items.length; i++) {
      let bestPrice = Infinity;
      let bestLine = 0;
      let bestName = "";
      for (const r of results) {
        const it = r.items[i];
        if (it?.offer && it.offer.price < bestPrice) {
          bestPrice = it.offer.price;
          bestLine = it.lineTotal;
          bestName = r.retailerName;
        }
      }
      if (bestPrice < Infinity) {
        splitTotal += bestLine;
        covered += 1;
        used.add(bestName);
      }
    }
    state.lastComparison.splitBasket.itemsSubtotal = Math.round(splitTotal * 100) / 100;
    state.lastComparison.splitBasket.coveredCount = covered;
    state.lastComparison.splitBasket.retailersUsed = [...used];
  }

  renderComparison();
  showToast(`Marca trocada para ${chosen.brand || chosen.name}`);
}

function renderTableView(results, visibleIndices) {
  const headerCells = results.map((r) => `<th>${escapeHtml(r.retailerName)}</th>`).join("");
  const rowsHtml = visibleIndices
    .map((idx) => {
      const item = state.items[idx];
      let minPrice = Infinity;
      for (const r of results) {
        const m = r.items[idx];
        if (m?.offer && m.offer.price < minPrice) minPrice = m.offer.price;
      }

      const cells = results
        .map((r) => {
          const m = r.items[idx];
          if (!m || !m.offer) {
            return `<td><span class="tag tag-miss">Indisponível</span><div class="cell-unit">${escapeHtml(m?.note || "")}</div>${renderAltBrandSelector(r.retailerSlug, idx, m)}</td>`;
          }
          const isCheapest = m.offer.price === minPrice;
          const matchTag =
            m.matchKind === "exact_ean"
              ? `<span class="tag tag-ean">EAN exato</span>`
              : `<span class="tag tag-eq">${escapeHtml(m.note?.startsWith("2ª marca") ? m.note : "Equivalente")}</span>`;
          const promoTag = m.offer.isPromo
            ? `<span class="tag tag-promo">${escapeHtml(m.offer.promoLabel || "Oferta")}</span>`
            : "";

          return `
            <td class="${isCheapest ? "cell-best" : ""}">
              <div class="cell-price">${brl(m.offer.price)}${
                item.quantity > 1 ? ` <span class="cell-unit">(x${item.quantity} = ${brl(m.lineTotal)})</span>` : ""
              }</div>
              <div class="cell-unit">${brl(m.offer.unitPrice)}/${escapeHtml(m.offer.pkg.baseUnit)}</div>
              <div class="cell-name"><a href="${escapeHtml(m.offer.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(m.offer.name)}</a></div>
              <div>${matchTag}${promoTag}</div>
              ${renderAltBrandSelector(r.retailerSlug, idx, m)}
            </td>
          `;
        })
        .join("");

      const rowEan = item.ean || results.map((r) => r.items[idx]?.offer?.ean).find(Boolean) || "";
      return `
        <tr>
          <td>
            <strong>${escapeHtml(item.query)}</strong>
            <div class="cell-unit">Qtd: ${item.quantity}${rowEan ? ` · EAN ${escapeHtml(rowEan)}` : ""}</div>
            <div class="row-actions">
              ${rowEan ? `<button class="mini-link" data-history-ean="${escapeHtml(rowEan)}" data-history-title="${escapeHtml(item.query)}">Histórico</button>` : ""}
              <button class="mini-link" data-alert-idx="${idx}" data-alert-ean="${escapeHtml(rowEan)}" data-alert-min="${Number.isFinite(minPrice) ? minPrice.toFixed(2) : ""}">Criar alerta</button>
            </div>
          </td>
          ${cells}
        </tr>
      `;
    })
    .join("");

  els.comparisonTable.innerHTML = `
    <thead>
      <tr>
        <th style="min-width: 190px;">Produto da lista</th>
        ${headerCells}
      </tr>
    </thead>
    <tbody>${rowsHtml || `<tr><td colspan="${results.length + 1}" style="text-align:center;color:var(--muted);">Nenhum item corresponde ao filtro atual.</td></tr>`}</tbody>
  `;
}

function renderCardsView(results, visibleIndices) {
  if (visibleIndices.length === 0) {
    els.cardsViewWrap.innerHTML = `<div class="empty-state">Nenhum item corresponde ao filtro atual.</div>`;
    return;
  }

  els.cardsViewWrap.innerHTML = visibleIndices
    .map((idx) => {
      const item = state.items[idx];
      const rowEan = item.ean || results.map((r) => r.items[idx]?.offer?.ean).find(Boolean) || "";

      const entries = results
        .map((r) => ({ retailerSlug: r.retailerSlug, retailerName: r.retailerName, match: r.items[idx] }))
        .sort((a, b) => {
          const pa = a.match?.offer?.price ?? Infinity;
          const pb = b.match?.offer?.price ?? Infinity;
          return pa - pb;
        });

      const minPrice = entries[0]?.match?.offer?.price ?? Infinity;

      const offersHtml = entries
        .map(({ retailerSlug, retailerName, match }) => {
          if (!match || !match.offer) {
            return `
              <div class="offer-row">
                <div class="offer-row-left">
                  <strong>${escapeHtml(retailerName)}</strong>
                  <div class="cell-unit">${escapeHtml(match?.note || "Indisponível")}</div>
                  ${renderAltBrandSelector(retailerSlug, idx, match)}
                </div>
                <span class="tag tag-miss">Indisponível</span>
              </div>
            `;
          }
          const isBest = match.offer.price === minPrice;
          const matchTag =
            match.matchKind === "exact_ean"
              ? `<span class="tag tag-ean">EAN exato</span>`
              : `<span class="tag tag-eq">${escapeHtml(match.note?.startsWith("2ª marca") ? match.note : "Equivalente")}</span>`;
          const promoTag = match.offer.isPromo
            ? `<span class="tag tag-promo">${escapeHtml(match.offer.promoLabel || "Oferta")}</span>`
            : "";

          return `
            <div class="offer-row ${isBest ? "best" : ""}">
              <div class="offer-row-left">
                <strong>${escapeHtml(retailerName)}</strong> ${matchTag}${promoTag}
                <div class="cell-name"><a href="${escapeHtml(match.offer.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(match.offer.name)}</a></div>
                ${renderAltBrandSelector(retailerSlug, idx, match)}
              </div>
              <div class="offer-row-right">
                <div class="cell-price">${brl(match.offer.price)}</div>
                <div class="cell-unit">${brl(match.offer.unitPrice)}/${escapeHtml(match.offer.pkg.baseUnit)}</div>
              </div>
            </div>
          `;
        })
        .join("");

      return `
        <div class="item-card">
          <div class="item-card-header">
            <div>
              <strong>${escapeHtml(item.query)}</strong>
              <div class="cell-unit">Qtd: ${item.quantity}${rowEan ? ` · EAN ${escapeHtml(rowEan)}` : ""}</div>
            </div>
            <div class="row-actions">
              ${rowEan ? `<button class="mini-link" data-history-ean="${escapeHtml(rowEan)}" data-history-title="${escapeHtml(item.query)}">Histórico</button>` : ""}
              <button class="mini-link" data-alert-idx="${idx}" data-alert-ean="${escapeHtml(rowEan)}" data-alert-min="${Number.isFinite(minPrice) ? minPrice.toFixed(2) : ""}">Criar alerta</button>
            </div>
          </div>
          <div class="item-card-offers">${offersHtml}</div>
        </div>
      `;
    })
    .join("");
}

function bindRowActions() {
  document.querySelectorAll("[data-open-links]").forEach((btn) => {
    btn.addEventListener("click", () => openCartLinksModal(btn.dataset.openLinks));
  });

  document.querySelectorAll("[data-swap-retailer]").forEach((sel) => {
    sel.addEventListener("change", () => {
      if (sel.value === "") return;
      swapOfferBrand(sel.dataset.swapRetailer, Number(sel.dataset.swapIdx), Number(sel.value));
    });
  });

  document.querySelectorAll("[data-history-ean]").forEach((btn) => {
    btn.addEventListener("click", () => {
      void openHistoryModal(btn.dataset.historyEan, btn.dataset.historyTitle);
    });
  });

  document.querySelectorAll("[data-alert-idx]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const idx = Number(btn.dataset.alertIdx);
      const item = state.items[idx];
      const suggested = btn.dataset.alertMin
        ? (Number(btn.dataset.alertMin) * 0.95).toFixed(2)
        : "";
      const raw = prompt(
        `Avisar quando "${item.query}" ficar igual ou abaixo de (R$):`,
        suggested,
      );
      if (!raw) return;
      const targetPrice = Number.parseFloat(raw.replace(",", "."));
      if (!Number.isFinite(targetPrice) || targetPrice <= 0) return;
      await fetch(apiUrl("/api/alerts"), {
        method: "POST",
        headers: authHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({
          query: item.query,
          ean: btn.dataset.alertEan || null,
          cep: state.cep,
          targetPrice,
        }),
      });
      await loadActiveAlerts();
      showToast(`Alerta salvo: ${item.query} <= ${brl(targetPrice)}`);
    });
  });
}

async function openHistoryModal(ean, title) {
  els.historyTitle.textContent = `Histórico — ${title} (EAN ${ean})`;
  els.historyBody.innerHTML = `<p style="color:var(--muted)">Carregando histórico...</p>`;
  els.historyModal.classList.remove("hidden");
  try {
    const res = await fetch(apiUrl(`/api/history?ean=${encodeURIComponent(ean)}`));
    const data = await res.json();
    const points = data.points || [];
    if (points.length === 0) {
      els.historyBody.innerHTML = `<p style="color:var(--muted)">Ainda não há registros históricos para este EAN.</p>`;
      return;
    }
    els.historyBody.innerHTML = `
      <table>
        <thead>
          <tr><th>Data</th><th>Mercado</th><th>Preço</th><th>Unitário</th></tr>
        </thead>
        <tbody>
          ${points
            .map(
              (p) => `
            <tr>
              <td>${escapeHtml(p.recordedDate)}</td>
              <td>${escapeHtml(p.retailerName)}</td>
              <td><strong>${brl(p.price)}</strong>${p.isPromo ? ' <span class="tag tag-promo">Oferta</span>' : ""}</td>
              <td>${brl(p.unitPrice)}/${escapeHtml(p.baseUnit)}</td>
            </tr>
          `,
            )
            .join("")}
        </tbody>
      </table>
    `;
  } catch {
    els.historyBody.innerHTML = `<p style="color:var(--danger)">Erro ao carregar histórico.</p>`;
  }
}

function exportCsv() {
  if (!state.lastComparison) return;
  const results = getFilteredSortedResults();
  const headers = [
    "Produto",
    "Quantidade",
    "EAN",
    ...results.flatMap((r) => [`${r.retailerName} (R$)`, `${r.retailerName} (Unitário)`]),
  ];

  const rows = state.items.map((item, idx) => {
    const rowEan = item.ean || results.map((r) => r.items[idx]?.offer?.ean).find(Boolean) || "";
    const cols = [
      item.query,
      String(item.quantity),
      rowEan,
      ...results.flatMap((r) => {
        const m = r.items[idx];
        if (!m?.offer) return ["Indisponível", ""];
        return [
          m.offer.price.toFixed(2).replace(".", ","),
          `${m.offer.unitPrice.toFixed(2).replace(".", ",")}/${m.offer.pkg.baseUnit}`,
        ];
      }),
    ];
    return cols.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(";");
  });

  const csv = "\uFEFF" + [headers.join(";"), ...rows].join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `comparativo-mercados-${state.cep}.csv`;
  a.click();
  URL.revokeObjectURL(url);
  showToast("CSV exportado!");
}

function buildShareSummary() {
  if (!state.lastComparison) return null;
  const { cepInfo, splitBasket } = state.lastComparison;
  const results = getFilteredSortedResults();
  const lines = [
    `Comparativo de Supermercados — CEP ${cepInfo.cep} (${cepInfo.city}/${cepInfo.state})`,
    `Lista com ${state.items.length} itens:`,
    "",
  ];

  for (const r of results) {
    const frete = r.shipping.cheapestDelivery
      ? `frete ${brl(r.shipping.cheapestDelivery.price)}`
      : r.shipping.supported
        ? "retirada/indisp."
        : "frete no checkout";
    const total = r.totalWithDelivery !== null ? brl(r.totalWithDelivery) : `${brl(r.itemsSubtotal)} + frete`;
    lines.push(`• ${r.retailerName}: ${total} (${r.foundCount}/${state.items.length} itens, ${frete})`);
  }

  if (splitBasket && splitBasket.storesUsed.length > 1) {
    lines.push("");
    lines.push(
      `Compra dividida (${splitBasket.coveredCount}/${splitBasket.totalItems}): ${brl(splitBasket.splitSubtotal)} (${splitBasket.storesUsed.join(" + ")})`,
    );
  }

  const pageUrl = window.location.href.split("?")[0];
  lines.push("");
  lines.push(`Compare também: ${pageUrl}`);

  return {
    title: `Comparativo de Supermercados — CEP ${cepInfo.cep}`,
    text: lines.join("\n"),
    url: pageUrl,
  };
}

async function copyWhatsappSummary() {
  const summary = buildShareSummary();
  if (!summary) return;
  try {
    await navigator.clipboard.writeText(summary.text);
    showToast("Resumo copiado para a área de transferência!");
  } catch {
    prompt("Copie o resumo abaixo:", summary.text);
  }
}

function shareViaWhatsapp() {
  const summary = buildShareSummary();
  if (!summary) return;
  window.open(`https://wa.me/?text=${encodeURIComponent(summary.text)}`, "_blank", "noopener,noreferrer");
}

function shareViaTelegram() {
  const summary = buildShareSummary();
  if (!summary) return;
  const url = `https://t.me/share/url?url=${encodeURIComponent(summary.url)}&text=${encodeURIComponent(summary.text)}`;
  window.open(url, "_blank", "noopener,noreferrer");
}

function shareViaEmail() {
  const summary = buildShareSummary();
  if (!summary) return;
  const mailto = `mailto:?subject=${encodeURIComponent(summary.title)}&body=${encodeURIComponent(summary.text)}`;
  window.location.href = mailto;
}

async function shareNative() {
  const summary = buildShareSummary();
  if (!summary) return;
  if (navigator.share) {
    try {
      await navigator.share({ title: summary.title, text: summary.text, url: summary.url });
      return;
    } catch (err) {
      if (err && err.name === "AbortError") return;
    }
  }
  await copyWhatsappSummary();
}

els.sortSelect.addEventListener("change", () => {
  state.sortBy = els.sortSelect.value;
  renderComparison();
});

els.itemFilterSelect.addEventListener("change", () => {
  state.itemFilter = els.itemFilterSelect.value;
  renderComparison();
});

els.tableSearch.addEventListener("input", () => {
  state.tableSearch = els.tableSearch.value;
  renderComparison();
});

els.viewTableBtn.addEventListener("click", () => {
  state.viewMode = "table";
  syncViewToggleButtons();
});

els.viewCardsBtn.addEventListener("click", () => {
  state.viewMode = "cards";
  syncViewToggleButtons();
});

els.exportCsvBtn.addEventListener("click", exportCsv);
els.copyWhatsappBtn.addEventListener("click", () => void copyWhatsappSummary());
els.shareWhatsappBtn.addEventListener("click", shareViaWhatsapp);
els.shareTelegramBtn.addEventListener("click", shareViaTelegram);
els.shareEmailBtn.addEventListener("click", shareViaEmail);
if (navigator.share && els.shareNativeBtn) {
  els.shareNativeBtn.classList.remove("hidden");
  els.shareNativeBtn.addEventListener("click", () => void shareNative());
}
els.historyClose.addEventListener("click", () => els.historyModal.classList.add("hidden"));
els.historyModal.addEventListener("click", (e) => {
  if (e.target === els.historyModal) els.historyModal.classList.add("hidden");
});

function parseBulkListText(rawText, allowEquivalent) {
  const lines = String(rawText || "")
    .split(/\r?\n|;/)
    .map((line) => line.replace(/^\s*(?:[-*•–—]|\d+[.)])\s*/, "").trim())
    .filter(Boolean);

  const parsed = [];
  for (const line of lines) {
    let qty = 1;
    let query = line
      .replace(/\s*\|\s*[^|]+$/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    if (!query) continue;

    // Leading quantity: "2x arroz 5kg", "2 x arroz 5kg", "3 pacotes arroz 5kg" or "2 arroz 5kg"
    const leadX = query.match(/^(\d{1,2})\s*[xX×]\s+(.+)$/);
    const leadNum = !leadX ? query.match(/^(\d{1,2})\s+(?!(?:kg|g|gr|ml|l|lt|lts|litros?|rolos?|un)\b)(.+)$/i) : null;
    const trailX = !leadX && !leadNum ? query.match(/^(.+?)\s*(?:[xX×]\s*(\d{1,2})|\((\d{1,2})\))$/) : null;

    if (leadX) {
      qty = Math.max(1, Math.min(50, Number(leadX[1]) || 1));
      query = leadX[2].trim();
    } else if (leadNum) {
      qty = Math.max(1, Math.min(50, Number(leadNum[1]) || 1));
      query = leadNum[2].trim();
    } else if (trailX) {
      qty = Math.max(1, Math.min(50, Number(trailX[2] || trailX[3]) || 1));
      query = trailX[1].trim();
    }

    if (query.length < 2) continue;
    let altBrands;
    const altSplit = query.split(/\s+(?:ou|\|)\s+/i);
    if (altSplit.length > 1) {
      query = altSplit[0].trim();
      altBrands = altSplit
        .slice(1)
        .map((s) => s.trim())
        .filter(Boolean);
    }
    parsed.push({
      id: `item-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      query,
      altBrands,
      quantity: qty,
      allowEquivalent,
    });
  }
  return parsed;
}

function applyPastedList(replaceAndCompare) {
  const imported = parseBulkListText(els.pasteTextarea.value, els.pasteEquiv.checked);
  if (imported.length === 0) {
    showToast("Cole pelo menos 1 produto válido.");
    return;
  }
  state.items = replaceAndCompare ? imported : [...state.items, ...imported];
  renderShoppingList();
  els.pasteModal.classList.add("hidden");
  els.pasteTextarea.value = "";
  showToast(`${imported.length} ${imported.length === 1 ? "item importado" : "itens importados"}!`);
  if (replaceAndCompare) {
    void runComparison(false);
  }
}

els.pasteListBtn.addEventListener("click", () => {
  els.pasteModal.classList.remove("hidden");
  els.pasteTextarea.focus();
});
els.pasteClose.addEventListener("click", () => els.pasteModal.classList.add("hidden"));
els.pasteModal.addEventListener("click", (e) => {
  if (e.target === els.pasteModal) els.pasteModal.classList.add("hidden");
});
els.pasteAppendBtn.addEventListener("click", () => applyPastedList(false));
els.pasteReplaceBtn.addEventListener("click", () => applyPastedList(true));

els.cartLinksClose.addEventListener("click", () => els.cartLinksModal.classList.add("hidden"));
els.cartLinksModal.addEventListener("click", (e) => {
  if (e.target === els.cartLinksModal) els.cartLinksModal.classList.add("hidden");
});

els.cepCheckBtn.addEventListener("click", () => void checkCep());
els.compareBtn.addEventListener("click", () => void runComparison(false));
els.refreshBtn.addEventListener("click", () => void runComparison(true));

async function loadAuthChallenge() {
  if (!els.authCaptchaPrompt) return;
  els.authCaptchaPrompt.textContent = "Carregando...";
  els.authCaptchaAnswer.value = "";
  state.challengeToken = "";
  try {
    const res = await fetch(apiUrl("/api/auth/challenge"));
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Erro ao carregar desafio.");
    state.challengeToken = data.challengeToken || "";
    els.authCaptchaPrompt.textContent = data.prompt || "Quanto é 2 + 2?";
  } catch {
    els.authCaptchaPrompt.textContent = "Clique em Trocar";
  }
}

function openVerifyStep(email, delivery, devCode) {
  state.pendingVerifyEmail = email;
  state.pendingVerifyDelivery = delivery || "preview";
  state.pendingVerifyDevCode = devCode || "";
  els.verifyError.classList.add("hidden");
  els.verifyCodeInput.value = "";
  renderAccountUI();
  els.verifyCodeInput.focus();
}

function renderAccountUI() {
  if (state.user) {
    const firstName = escapeHtml(state.user.name.split(" ")[0]);
    els.accountBtn.innerHTML = `<span class="hide-mobile">Conta: </span>${firstName}`;
    els.accountModalTitle.textContent = "Minha conta";
    els.accountGuestView.classList.add("hidden");
    els.accountVerifyView.classList.add("hidden");
    els.accountUserView.classList.remove("hidden");
    els.accountUserName.textContent = state.user.name;
    els.accountUserEmail.textContent = state.user.email;
  } else if (state.pendingVerifyEmail) {
    els.accountBtn.innerHTML = `<span class="hide-mobile">Entrar / Criar conta</span><span class="show-mobile">Entrar</span>`;
    els.accountModalTitle.textContent = "Confirmar conta";
    els.accountUserView.classList.add("hidden");
    els.accountGuestView.classList.add("hidden");
    els.accountVerifyView.classList.remove("hidden");
    els.verifyEmailLabel.textContent = state.pendingVerifyEmail;
    if (state.pendingVerifyDevCode) {
      els.verifyDeliveryHint.textContent =
        "Envio automático de e-mail ainda não configurado no servidor. Use o código abaixo para confirmar sua conta agora:";
      els.verifyDevBox.innerHTML = `Código de confirmação: <strong style="font-size:1.15rem;letter-spacing:3px;">${escapeHtml(state.pendingVerifyDevCode)}</strong>`;
      els.verifyDevBox.classList.remove("hidden");
    } else {
      els.verifyDeliveryHint.textContent =
        "Digite o código de 6 dígitos enviado para o seu e-mail (verifique também a caixa de spam).";
      els.verifyDevBox.classList.add("hidden");
    }
  } else {
    els.accountBtn.innerHTML = `<span class="hide-mobile">Entrar / Criar conta</span><span class="show-mobile">Entrar</span>`;
    els.accountModalTitle.textContent = state.authMode === "register" ? "Criar conta" : "Entrar na conta";
    els.accountUserView.classList.add("hidden");
    els.accountVerifyView.classList.add("hidden");
    els.accountGuestView.classList.remove("hidden");
    els.tabLoginBtn.classList.toggle("active", state.authMode === "login");
    els.tabRegisterBtn.classList.toggle("active", state.authMode === "register");
    const isReg = state.authMode === "register";
    els.authNameWrap.classList.toggle("hidden", !isReg);
    els.authName.required = isReg;
    els.authCaptchaWrap.classList.toggle("hidden", !isReg);
    els.authCaptchaAnswer.required = isReg;
    els.authSubmitBtn.textContent = isReg ? "Criar conta" : "Entrar";
  }
}

async function restoreSession() {
  if (!getAuthToken()) {
    state.user = null;
    renderAccountUI();
    return;
  }
  try {
    const res = await fetch(apiUrl("/api/auth/me"), { headers: authHeaders() });
    if (!res.ok) {
      setAuthToken("");
      state.user = null;
    } else {
      const data = await res.json();
      state.user = data.user || null;
      if (state.user?.defaultCep && state.user.defaultCep.length === 8) {
        els.cepInput.value = `${state.user.defaultCep.slice(0, 5)}-${state.user.defaultCep.slice(5)}`;
      }
    }
  } catch {
    state.user = null;
  }
  renderAccountUI();
}

els.accountBtn.addEventListener("click", () => {
  els.authError.classList.add("hidden");
  els.verifyError.classList.add("hidden");
  renderAccountUI();
  els.accountModal.classList.remove("hidden");
  if (!state.user && state.authMode === "register" && !state.pendingVerifyEmail) {
    void loadAuthChallenge();
  }
});
els.accountClose.addEventListener("click", () => els.accountModal.classList.add("hidden"));
els.accountModal.addEventListener("click", (e) => {
  if (e.target === els.accountModal) els.accountModal.classList.add("hidden");
});
els.tabLoginBtn.addEventListener("click", () => {
  state.authMode = "login";
  state.pendingVerifyEmail = "";
  els.authError.classList.add("hidden");
  renderAccountUI();
});
els.tabRegisterBtn.addEventListener("click", () => {
  state.authMode = "register";
  state.pendingVerifyEmail = "";
  els.authError.classList.add("hidden");
  renderAccountUI();
  void loadAuthChallenge();
});
els.authCaptchaRefresh.addEventListener("click", () => void loadAuthChallenge());

els.authForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  els.authError.classList.add("hidden");
  els.authSubmitBtn.disabled = true;
  try {
    const endpoint = state.authMode === "register" ? "/api/auth/register" : "/api/auth/login";
    const payload =
      state.authMode === "register"
        ? {
            name: els.authName.value.trim(),
            email: els.authEmail.value.trim(),
            password: els.authPassword.value,
            defaultCep: state.cep,
            challengeToken: state.challengeToken,
            challengeAnswer: els.authCaptchaAnswer.value.trim(),
            website: els.authWebsite.value,
          }
        : {
            email: els.authEmail.value.trim(),
            password: els.authPassword.value,
          };
    const res = await fetch(apiUrl(endpoint), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (data.requiresVerification) {
      openVerifyStep(data.email || els.authEmail.value.trim(), data.emailDelivery, data.devCode);
      showToast("Confirme o código de 6 dígitos para ativar sua conta.");
      return;
    }
    if (!res.ok) {
      if (state.authMode === "register") void loadAuthChallenge();
      throw new Error(data.error || "Erro ao autenticar.");
    }
    setAuthToken(data.token);
    state.user = data.user;
    state.pendingVerifyEmail = "";
    els.authForm.reset();
    renderAccountUI();
    els.accountModal.classList.add("hidden");
    await Promise.all([loadSavedLists(), loadActiveAlerts()]);
    showToast("Login realizado!");
  } catch (err) {
    els.authError.textContent = err.message;
    els.authError.classList.remove("hidden");
  } finally {
    els.authSubmitBtn.disabled = false;
  }
});

els.verifyForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  els.verifyError.classList.add("hidden");
  els.verifySubmitBtn.disabled = true;
  try {
    const res = await fetch(apiUrl("/api/auth/verify"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: state.pendingVerifyEmail,
        code: els.verifyCodeInput.value.trim(),
      }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Código inválido.");
    setAuthToken(data.token);
    state.user = data.user;
    state.pendingVerifyEmail = "";
    state.pendingVerifyDevCode = "";
    els.authForm.reset();
    els.verifyForm.reset();
    renderAccountUI();
    els.accountModal.classList.add("hidden");
    await Promise.all([loadSavedLists(), loadActiveAlerts()]);
    showToast("Conta confirmada com sucesso!");
  } catch (err) {
    els.verifyError.textContent = err.message;
    els.verifyError.classList.remove("hidden");
  } finally {
    els.verifySubmitBtn.disabled = false;
  }
});

els.verifyResendBtn.addEventListener("click", async () => {
  els.verifyError.classList.add("hidden");
  els.verifyResendBtn.disabled = true;
  try {
    const res = await fetch(apiUrl("/api/auth/resend-code"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: state.pendingVerifyEmail }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Erro ao reenviar código.");
    state.pendingVerifyDelivery = data.emailDelivery || "preview";
    state.pendingVerifyDevCode = data.devCode || "";
    renderAccountUI();
    showToast(data.emailDelivery === "sent" ? "Novo código enviado para o seu e-mail!" : "Novo código gerado!");
  } catch (err) {
    els.verifyError.textContent = err.message;
    els.verifyError.classList.remove("hidden");
  } finally {
    els.verifyResendBtn.disabled = false;
  }
});

els.verifyBackBtn.addEventListener("click", () => {
  state.pendingVerifyEmail = "";
  state.pendingVerifyDevCode = "";
  els.verifyError.classList.add("hidden");
  renderAccountUI();
});

els.logoutBtn.addEventListener("click", async () => {
  await fetch(apiUrl("/api/auth/logout"), { method: "POST", headers: authHeaders() }).catch(() => {});
  setAuthToken("");
  state.user = null;
  renderAccountUI();
  els.accountModal.classList.add("hidden");
  await Promise.all([loadSavedLists(), loadActiveAlerts()]);
  showToast("Você saiu da conta.");
});

els.deleteAccountBtn.addEventListener("click", async () => {
  const confirmed = confirm(
    "Tem certeza que deseja excluir sua conta e apagar permanentemente todas as suas listas salvas e alertas de preço?",
  );
  if (!confirmed) return;
  els.deleteAccountBtn.disabled = true;
  try {
    const res = await fetch(apiUrl("/api/auth/account"), {
      method: "DELETE",
      headers: authHeaders(),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Erro ao excluir conta.");
    setAuthToken("");
    state.user = null;
    renderAccountUI();
    els.accountModal.classList.add("hidden");
    await Promise.all([loadSavedLists(), loadActiveAlerts()]);
    showToast("Conta e dados excluídos permanentemente.");
  } catch (err) {
    showToast(err.message);
  } finally {
    els.deleteAccountBtn.disabled = false;
  }
});

function applyTheme(theme) {
  const isDark = theme === "dark";
  document.documentElement.setAttribute("data-theme", isDark ? "dark" : "light");
  if (els.themeToggleBtn) {
    els.themeToggleBtn.innerHTML = isDark
      ? `<span class="hide-mobile">Tema </span>Claro`
      : `<span class="hide-mobile">Tema </span>Escuro`;
    els.themeToggleBtn.setAttribute("aria-pressed", String(isDark));
  }
  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) metaTheme.setAttribute("content", isDark ? "#0b1120" : "#0f766e");
  try {
    localStorage.setItem(THEME_KEY, isDark ? "dark" : "light");
  } catch {
    // ignore
  }
}

let fontScale = 100;
function applyFontScale(next) {
  fontScale = Math.min(130, Math.max(90, next));
  document.documentElement.style.fontSize = `${fontScale}%`;
  try {
    localStorage.setItem(FONT_SCALE_KEY, String(fontScale));
  } catch {
    // ignore
  }
}

let highContrast = false;
function applyContrast(enabled) {
  highContrast = Boolean(enabled);
  if (highContrast) document.documentElement.setAttribute("data-contrast", "high");
  else document.documentElement.removeAttribute("data-contrast");
  if (els.contrastToggleBtn) {
    els.contrastToggleBtn.setAttribute("aria-pressed", String(highContrast));
    els.contrastToggleBtn.classList.toggle("active", highContrast);
  }
  try {
    localStorage.setItem(CONTRAST_KEY, highContrast ? "high" : "normal");
  } catch {
    // ignore
  }
}

function initAccessibilityAndTheme() {
  let savedTheme = "";
  try {
    savedTheme = localStorage.getItem(THEME_KEY) || "";
    const savedScale = Number(localStorage.getItem(FONT_SCALE_KEY));
    if (savedScale >= 90 && savedScale <= 130) applyFontScale(savedScale);
    if (localStorage.getItem(CONTRAST_KEY) === "high") applyContrast(true);
  } catch {
    // ignore
  }
  const prefersDark = window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches;
  applyTheme(savedTheme || (prefersDark ? "dark" : "light"));

  els.themeToggleBtn?.addEventListener("click", () => {
    const current = document.documentElement.getAttribute("data-theme");
    applyTheme(current === "dark" ? "light" : "dark");
  });
  els.contrastToggleBtn?.addEventListener("click", () => applyContrast(!highContrast));
  els.fontDecBtn?.addEventListener("click", () => applyFontScale(fontScale - 10));
  els.fontIncBtn?.addEventListener("click", () => applyFontScale(fontScale + 10));

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      [els.accountModal, els.pasteModal, els.exportListModal, els.cartLinksModal, els.historyModal].forEach((m) =>
        m?.classList.add("hidden"),
      );
    }
  });
}

// Bootstrap
initAccessibilityAndTheme();
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  });
}

(async function init() {
  await restoreSession();
  let restoredLocal = false;
  try {
    const savedRaw = localStorage.getItem(CURRENT_LIST_KEY);
    if (savedRaw) {
      const saved = JSON.parse(savedRaw);
      if (saved.cep && typeof saved.cep === "string") {
        els.cepInput.value = saved.cep.length === 8 ? `${saved.cep.slice(0, 5)}-${saved.cep.slice(5)}` : saved.cep;
      }
      if (Array.isArray(saved.items) && saved.items.length > 0) {
        state.items = saved.items;
        restoredLocal = true;
      }
    }
  } catch {
    // ignore
  }
  await checkCep();
  await Promise.all([loadSavedLists(), loadActiveAlerts()]);
  if (!restoredLocal) {
    try {
      const res = await fetch(apiUrl("/api/preset/cesta-sp"));
      const data = await res.json();
      state.items = data.items || [];
    } catch {
      state.items = [];
    }
  }
  renderShoppingList();
})();
