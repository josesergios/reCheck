/**
 * CheckSync — Checklist Reutilizável de Viagem e Trabalho (100% Local & Offline)
 * Arquitetura: HTML5 + CSS3 + JavaScript puro (ES Modules), zero configuração externa.
 */

const STORAGE_KEY = "checksync_state_v2";
const LEGACY_STORAGE_KEY = "checksync_state_v1";

/* ==========================================================================
   1. TEMPLATES PADRÃO (MODO LOCAL)
   ========================================================================== */
function createDefaultLists() {
  const now = Date.now();
  return [
    {
      id: "tpl-viagem",
      name: "Viagem",
      updatedAt: now,
      items: [
        { id: "v1", text: "RG / CNH ou Passaporte", category: "Documentos", checked: false },
        { id: "v2", text: "Cartões e reserva do hotel", category: "Documentos", checked: false },
        { id: "v3", text: "Camisetas e mudas de roupa", category: "Roupas", checked: false },
        { id: "v4", text: "Casaco leve / corta-vento", category: "Roupas", checked: false },
        { id: "v5", text: "Roupas íntimas e meias", category: "Roupas", checked: false },
        { id: "v6", text: "Escova e pasta de dentes", category: "Higiene", checked: false },
        { id: "v7", text: "Desodorante e protetor solar", category: "Higiene", checked: false },
        { id: "v8", text: "Carregador de celular e cabo USB-C", category: "Eletrônicos", checked: false },
        { id: "v9", text: "Fones de ouvido e power bank", category: "Eletrônicos", checked: false }
      ]
    },
    {
      id: "tpl-carro",
      name: "Carro",
      updatedAt: now,
      items: [
        { id: "c1", text: "Calibrar pneus (incluindo estepe)", category: "Fluidos & Pneus", checked: false },
        { id: "c2", text: "Conferir nível de óleo e água do radiador", category: "Fluidos & Pneus", checked: false },
        { id: "c3", text: "Completar água do limpador de para-brisa", category: "Fluidos & Pneus", checked: false },
        { id: "c4", text: "Testar faróis, setas e luz de freio", category: "Segurança", checked: false },
        { id: "c5", text: "Verificar triângulo, macaco e chave de roda", category: "Segurança", checked: false },
        { id: "c6", text: "CRLV digital / físico e CNH em dia", category: "Documentação", checked: false },
        { id: "c7", text: "Contato do seguro / assistência 24h", category: "Documentação", checked: false },
        { id: "c8", text: "Suporte de celular e carregador veicular", category: "Conforto", checked: false }
      ]
    }
  ];
}

/* ==========================================================================
   2. ESTADO DA APLICAÇÃO
   ========================================================================== */
const state = {
  lists: [],
  activeListId: null,
  hideCompleted: false,
  sortPendingFirst: false,
  collapsedCategories: {}, // { "listId::Categoria": true }
  searchQuery: "",
  listModalMode: "create" // 'create' | 'manage'
};

/* ==========================================================================
   3. REFERÊNCIAS DO DOM
   ========================================================================== */
const dom = {
  btnBackup: document.getElementById("btn-backup"),
  listTabs: document.getElementById("list-tabs"),
  btnNewList: document.getElementById("btn-new-list"),
  progressText: document.getElementById("progress-text"),
  progressBarContainer: document.getElementById("progress-bar-container"),
  progressBarFill: document.getElementById("progress-bar-fill"),
  btnSortPending: document.getElementById("btn-sort-pending"),
  toggleHideCompleted: document.getElementById("toggle-hide-completed"),
  searchInput: document.getElementById("search-input"),
  btnClearSearch: document.getElementById("btn-clear-search"),
  checklistContainer: document.getElementById("checklist-container"),
  btnAddItem: document.getElementById("btn-add-item"),
  btnResetList: document.getElementById("btn-reset-list"),

  // Modal Item
  modalItem: document.getElementById("modal-item"),
  modalItemTitle: document.getElementById("modal-item-title"),
  formItem: document.getElementById("form-item"),
  itemIdInput: document.getElementById("item-id-input"),
  itemNameInput: document.getElementById("item-name-input"),
  itemCategoryInput: document.getElementById("item-category-input"),
  categorySuggestions: document.getElementById("category-suggestions"),
  itemDeleteZone: document.getElementById("item-delete-zone"),
  btnDeleteItem: document.getElementById("btn-delete-item"),
  btnSaveItem: document.getElementById("btn-save-item"),

  // Modal Lista
  modalList: document.getElementById("modal-list"),
  modalListTitle: document.getElementById("modal-list-title"),
  formList: document.getElementById("form-list"),
  listNameInput: document.getElementById("list-name-input"),
  listManageActions: document.getElementById("list-manage-actions"),
  btnDuplicateList: document.getElementById("btn-duplicate-list"),
  listDangerZone: document.getElementById("list-danger-zone"),
  btnDeleteList: document.getElementById("btn-delete-list"),
  btnSaveList: document.getElementById("btn-save-list"),

  // Modal Reset
  modalReset: document.getElementById("modal-reset"),
  btnConfirmReset: document.getElementById("btn-confirm-reset"),

  // Modal Backup
  modalBackup: document.getElementById("modal-backup"),
  btnExportJson: document.getElementById("btn-export-json"),
  btnImportJson: document.getElementById("btn-import-json"),
  inputImportFile: document.getElementById("input-import-file"),

  toastContainer: document.getElementById("toast-container")
};

/* ==========================================================================
   4. UTILITÁRIOS
   ========================================================================== */
function generateId(prefix = "id") {
  if (window.crypto?.randomUUID) {
    return `${prefix}_${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

function normalizeCategory(cat) {
  const trimmed = (cat || "").trim();
  return trimmed || "Geral";
}

function normalizeSearch(str) {
  return String(str || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

function getActiveList() {
  return state.lists.find((l) => l.id === state.activeListId) || state.lists[0] || null;
}

function getCategoryKey(listId, categoryName) {
  return `${listId}::${categoryName}`;
}

/* ==========================================================================
   5. TOASTS ACESSÍVEIS (COM SUPORTE A "DESFAZER")
   ========================================================================== */
function showToast(message, type = "info", { duration = 3400, actionLabel = null, onAction = null } = {}) {
  const toast = document.createElement("div");
  toast.className = `toast toast-${type}`;
  toast.setAttribute("role", "status");

  const msgEl = document.createElement("span");
  msgEl.className = "toast-message";
  msgEl.textContent = message;
  toast.appendChild(msgEl);

  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    toast.classList.add("is-leaving");
    setTimeout(() => toast.remove(), 180);
  };

  if (actionLabel && typeof onAction === "function") {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "toast-undo-btn";
    btn.textContent = actionLabel;
    btn.addEventListener("click", () => {
      onAction();
      close();
    });
    toast.appendChild(btn);
  }

  dom.toastContainer.appendChild(toast);
  setTimeout(close, duration);
}

/* ==========================================================================
   6. PERSISTÊNCIA LOCAL (localStorage)
   ========================================================================== */
function sanitizeLists(rawLists) {
  if (!Array.isArray(rawLists)) return [];
  return rawLists
    .filter((l) => l && typeof l.name === "string" && l.name.trim())
    .map((l) => ({
      id: String(l.id || generateId("lst")),
      name: String(l.name).trim().slice(0, 60),
      updatedAt: Number(l.updatedAt) || Date.now(),
      items: Array.isArray(l.items)
        ? l.items
            .filter((it) => it && typeof it.text === "string" && it.text.trim())
            .map((it) => ({
              id: String(it.id || generateId("itm")),
              text: String(it.text).trim().slice(0, 120),
              category: normalizeCategory(it.category),
              checked: Boolean(it.checked)
            }))
        : []
    }));
}

function loadLocalState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY) || localStorage.getItem(LEGACY_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      const validLists = sanitizeLists(parsed.lists);
      if (validLists.length > 0) {
        state.lists = validLists;
        state.activeListId = validLists.some((l) => l.id === parsed.activeListId)
          ? parsed.activeListId
          : validLists[0].id;
        state.hideCompleted = Boolean(parsed.hideCompleted);
        state.sortPendingFirst = Boolean(parsed.sortPendingFirst);
        state.collapsedCategories =
          parsed.collapsedCategories && typeof parsed.collapsedCategories === "object"
            ? parsed.collapsedCategories
            : {};
        saveLocalState();
        return;
      }
    }
  } catch {
    // Fallback seguro para templates padrão
  }

  state.lists = createDefaultLists();
  state.activeListId = state.lists[0].id;
  state.hideCompleted = false;
  state.sortPendingFirst = false;
  state.collapsedCategories = {};
  saveLocalState();
}

function saveLocalState() {
  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        lists: state.lists,
        activeListId: state.activeListId,
        hideCompleted: state.hideCompleted,
        sortPendingFirst: state.sortPendingFirst,
        collapsedCategories: state.collapsedCategories
      })
    );
  } catch {
    showToast("Não foi possível salvar localmente (armazenamento cheio ou bloqueado).", "warning");
  }
}

/* ==========================================================================
   7. MUTAÇÕES DE ESTADO (CRUD, DUPLICAR, DESFAZER, BACKUP)
   ========================================================================== */
function commitChange() {
  const active = getActiveList();
  if (active) active.updatedAt = Date.now();
  saveLocalState();
  renderAll();
}

function switchActiveList(listId) {
  if (state.activeListId === listId) return;
  const next = state.lists.find((l) => l.id === listId);
  if (!next) return;
  state.activeListId = next.id;
  state.searchQuery = "";
  dom.searchInput.value = "";
  dom.btnClearSearch.hidden = true;
  saveLocalState();
  renderAll();
}

function toggleItemChecked(itemId) {
  const list = getActiveList();
  if (!list) return;
  const item = list.items.find((it) => it.id === itemId);
  if (!item) return;
  item.checked = !item.checked;
  commitChange();
}

function upsertItem({ id, text, category }) {
  const list = getActiveList();
  if (!list) return;

  const cleanText = text.trim();
  if (!cleanText) return;
  const cleanCategory = normalizeCategory(category);

  if (id) {
    const existing = list.items.find((it) => it.id === id);
    if (existing) {
      existing.text = cleanText;
      existing.category = cleanCategory;
      showToast("Item atualizado.", "success", { duration: 2200 });
    }
  } else {
    list.items.push({
      id: generateId("itm"),
      text: cleanText,
      category: cleanCategory,
      checked: false
    });
    // Garante que a categoria esteja expandida ao adicionar novo item
    delete state.collapsedCategories[getCategoryKey(list.id, cleanCategory)];
    showToast("Item adicionado.", "success", { duration: 2200 });
  }

  commitChange();
}

function deleteItemWithUndo(itemId) {
  const list = getActiveList();
  if (!list) return;
  const idx = list.items.findIndex((it) => it.id === itemId);
  if (idx === -1) return;

  const listId = list.id;
  const [removed] = list.items.splice(idx, 1);
  commitChange();

  showToast(`"${removed.text}" removido.`, "info", {
    duration: 5000,
    actionLabel: "Desfazer",
    onAction: () => {
      const targetList = state.lists.find((l) => l.id === listId);
      if (!targetList) return;
      const insertAt = Math.min(idx, targetList.items.length);
      targetList.items.splice(insertAt, 0, removed);
      commitChange();
      showToast("Item restaurado.", "success", { duration: 2000 });
    }
  });
}

function resetActiveList() {
  const list = getActiveList();
  if (!list) return;
  let changed = 0;
  list.items.forEach((it) => {
    if (it.checked) {
      it.checked = false;
      changed++;
    }
  });

  if (changed === 0) {
    showToast("Todos os itens já estavam desmarcados.", "info", { duration: 2200 });
    return;
  }

  commitChange();
  showToast("Checklist resetado! Pronto para reutilizar.", "success");
}

function toggleCategoryCollapsed(categoryName) {
  const list = getActiveList();
  if (!list) return;
  const key = getCategoryKey(list.id, categoryName);
  if (state.collapsedCategories[key]) {
    delete state.collapsedCategories[key];
  } else {
    state.collapsedCategories[key] = true;
  }
  saveLocalState();
  renderChecklist();
}

function createList(name) {
  const cleanName = name.trim();
  if (!cleanName) return;

  const newList = {
    id: generateId("lst"),
    name: cleanName,
    updatedAt: Date.now(),
    items: []
  };

  state.lists.push(newList);
  state.activeListId = newList.id;
  state.searchQuery = "";
  dom.searchInput.value = "";
  dom.btnClearSearch.hidden = true;
  saveLocalState();
  renderAll();
  showToast(`Lista "${cleanName}" criada.`, "success");
}

function renameActiveList(newName) {
  const list = getActiveList();
  const cleanName = newName.trim();
  if (!list || !cleanName) return;

  list.name = cleanName;
  commitChange();
  showToast("Lista renomeada.", "success", { duration: 2200 });
}

function duplicateActiveList() {
  const list = getActiveList();
  if (!list) return;

  const copyName = `${list.name} (cópia)`.slice(0, 60);
  const copy = {
    id: generateId("lst"),
    name: copyName,
    updatedAt: Date.now(),
    items: list.items.map((it) => ({
      id: generateId("itm"),
      text: it.text,
      category: it.category,
      checked: false
    }))
  };

  state.lists.push(copy);
  state.activeListId = copy.id;
  saveLocalState();
  renderAll();
  showToast(`Lista duplicada como "${copyName}".`, "success");
}

function deleteActiveList() {
  if (state.lists.length <= 1) {
    showToast("Mantenha pelo menos uma lista ativa.", "warning");
    return;
  }
  const active = getActiveList();
  if (!active) return;

  const idx = state.lists.findIndex((l) => l.id === active.id);
  state.lists.splice(idx, 1);

  const next = state.lists[Math.max(0, idx - 1)];
  state.activeListId = next.id;
  saveLocalState();
  renderAll();
  showToast(`Lista "${active.name}" excluída.`, "info");
}

function exportBackupJson() {
  const payload = {
    app: "CheckSync",
    version: 2,
    exportedAt: new Date().toISOString(),
    lists: state.lists
  };

  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const dateTag = new Date().toISOString().slice(0, 10);

  const link = document.createElement("a");
  link.href = url;
  link.download = `checksync-backup-${dateTag}.json`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);

  showToast("Backup exportado com sucesso!", "success");
}

async function importBackupJson(file) {
  if (!file) return;
  try {
    const text = await file.text();
    const parsed = JSON.parse(text);
    const importedLists = sanitizeLists(parsed.lists || (Array.isArray(parsed) ? parsed : null));

    if (importedLists.length === 0) {
      showToast("Arquivo de backup inválido ou sem listas.", "error");
      return;
    }

    state.lists = importedLists;
    state.activeListId = importedLists[0].id;
    state.collapsedCategories = {};
    state.searchQuery = "";
    dom.searchInput.value = "";
    dom.btnClearSearch.hidden = true;
    saveLocalState();
    renderAll();
    closeModal(dom.modalBackup);
    showToast(`Backup restaurado (${importedLists.length} ${importedLists.length === 1 ? "lista" : "listas"}).`, "success");
  } catch {
    showToast("Não foi possível ler o arquivo JSON.", "error");
  }
}

/* ==========================================================================
   8. RENDERIZAÇÃO DA INTERFACE
   ========================================================================== */
function renderTabs() {
  const frag = document.createDocumentFragment();
  const active = getActiveList();

  state.lists.forEach((list) => {
    const isActive = Boolean(active && list.id === active.id);
    const pill = document.createElement("div");
    pill.className = `tab-pill${isActive ? " is-active" : ""}`;

    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "tab-btn";
    btn.setAttribute("role", "tab");
    btn.setAttribute("aria-selected", String(isActive));
    btn.dataset.listId = list.id;
    btn.textContent = list.name;
    pill.appendChild(btn);

    if (isActive) {
      const editBtn = document.createElement("button");
      editBtn.type = "button";
      editBtn.className = "tab-edit-btn";
      editBtn.dataset.action = "edit-active-list";
      editBtn.setAttribute("aria-label", `Editar lista ${list.name}`);
      editBtn.title = `Editar "${list.name}"`;
      editBtn.innerHTML = `
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"></path>
        </svg>
      `;
      pill.appendChild(editBtn);
    }

    frag.appendChild(pill);
  });

  dom.listTabs.innerHTML = "";
  dom.listTabs.appendChild(frag);
}

function renderProgress() {
  const list = getActiveList();
  const total = list ? list.items.length : 0;
  const completed = list ? list.items.filter((i) => i.checked).length : 0;
  const percent = total > 0 ? Math.round((completed / total) * 100) : 0;
  const isComplete = total > 0 && completed === total;

  const itemWord = total === 1 ? "item" : "itens";
  dom.progressText.textContent = `${completed}/${total} ${itemWord}${total > 0 ? ` · ${percent}%` : ""}`;
  dom.progressText.classList.toggle("is-complete", isComplete);

  dom.progressBarFill.style.width = `${percent}%`;
  dom.progressBarFill.classList.toggle("is-complete", isComplete);
  dom.progressBarContainer.setAttribute("aria-valuenow", String(percent));

  dom.toggleHideCompleted.checked = state.hideCompleted;
  dom.btnSortPending.setAttribute("aria-pressed", String(state.sortPendingFirst));
}

function renderChecklist() {
  const list = getActiveList();
  dom.checklistContainer.innerHTML = "";

  if (!list || list.items.length === 0) {
    dom.checklistContainer.appendChild(
      createEmptyState({
        icon: "list",
        title: "Sua lista está vazia",
        text: "Adicione o primeiro item para organizar sua viagem ou rotina de trabalho.",
        ctaLabel: "+ Adicionar item",
        onCta: () => openItemModal()
      })
    );
    return;
  }

  const query = normalizeSearch(state.searchQuery);

  // Agrupar itens por categoria mantendo a ordem de aparição
  const groups = new Map();
  list.items.forEach((item) => {
    const cat = normalizeCategory(item.category);
    if (!groups.has(cat)) {
      groups.set(cat, { total: 0, completed: 0, visibleItems: [] });
    }
    const group = groups.get(cat);
    group.total += 1;
    if (item.checked) group.completed += 1;

    const matchesSearch =
      !query ||
      normalizeSearch(item.text).includes(query) ||
      normalizeSearch(cat).includes(query);

    if (matchesSearch && (!state.hideCompleted || !item.checked)) {
      group.visibleItems.push(item);
    }
  });

  const visibleGroups = Array.from(groups.entries()).filter(
    ([, group]) => group.visibleItems.length > 0
  );

  if (visibleGroups.length === 0) {
    if (query) {
      dom.checklistContainer.appendChild(
        createEmptyState({
          icon: "search",
          title: "Nenhum item encontrado",
          text: `Nada corresponde a "${state.searchQuery.trim()}" nesta lista.`,
          ctaLabel: "Limpar busca",
          onCta: () => {
            state.searchQuery = "";
            dom.searchInput.value = "";
            dom.btnClearSearch.hidden = true;
            renderChecklist();
          }
        })
      );
    } else {
      dom.checklistContainer.appendChild(
        createEmptyState({
          icon: "check",
          title: "Tudo concluído!",
          text: "Todos os itens desta lista estão marcados e ocultos pelo filtro.",
          ctaLabel: "Mostrar concluídos",
          onCta: () => {
            state.hideCompleted = false;
            saveLocalState();
            renderAll();
          }
        })
      );
    }
    return;
  }

  const frag = document.createDocumentFragment();

  visibleGroups.forEach(([categoryName, group]) => {
    const isCollapsed = !query && Boolean(state.collapsedCategories[getCategoryKey(list.id, categoryName)]);

    const card = document.createElement("section");
    card.className = `category-card${isCollapsed ? " is-collapsed" : ""}`;
    card.setAttribute("aria-label", `Categoria ${categoryName}`);

    // Cabeçalho clicável (Acordeão)
    const headerBtn = document.createElement("button");
    headerBtn.type = "button";
    headerBtn.className = "category-header-btn";
    headerBtn.dataset.action = "toggle-category";
    headerBtn.dataset.category = categoryName;
    headerBtn.setAttribute("aria-expanded", String(!isCollapsed));

    const headerLeft = document.createElement("span");
    headerLeft.className = "category-header-left";
    headerLeft.innerHTML = `
      <svg class="category-chevron" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <polyline points="6 9 12 15 18 9"></polyline>
      </svg>
    `;

    const title = document.createElement("h2");
    title.className = "category-title";
    title.textContent = categoryName;
    headerLeft.appendChild(title);

    const count = document.createElement("span");
    count.className = `category-count${group.completed === group.total ? " is-done" : ""}`;
    count.textContent = `${group.completed}/${group.total}`;

    headerBtn.append(headerLeft, count);

    const ul = document.createElement("ul");
    ul.className = "item-list";

    // Ordena pendentes no topo quando ativado
    const itemsToRender = state.sortPendingFirst
      ? [...group.visibleItems].sort((a, b) => Number(a.checked) - Number(b.checked))
      : group.visibleItems;

    itemsToRender.forEach((item) => {
      const li = document.createElement("li");
      li.className = `checklist-item${item.checked ? " is-checked" : ""}`;
      li.dataset.itemId = item.id;

      // Checkbox grande (44x44px)
      const checkBtn = document.createElement("button");
      checkBtn.type = "button";
      checkBtn.className = "item-check-btn";
      checkBtn.dataset.action = "toggle";
      checkBtn.setAttribute("role", "checkbox");
      checkBtn.setAttribute("aria-checked", String(Boolean(item.checked)));
      checkBtn.setAttribute("aria-label", `${item.checked ? "Desmarcar" : "Marcar"} ${item.text}`);
      checkBtn.innerHTML = `
        <span class="checkbox-visual" aria-hidden="true">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">
            <polyline points="20 6 9 17 4 12"></polyline>
          </svg>
        </span>
      `;

      // Texto clicável (também alterna check)
      const labelBtn = document.createElement("button");
      labelBtn.type = "button";
      labelBtn.className = "item-label-btn";
      labelBtn.dataset.action = "toggle";
      labelBtn.textContent = item.text;

      // Botão único discreto para editar / remover no bottom-sheet
      const moreBtn = document.createElement("button");
      moreBtn.type = "button";
      moreBtn.className = "item-more-btn";
      moreBtn.dataset.action = "edit";
      moreBtn.setAttribute("aria-label", `Opções para ${item.text}`);
      moreBtn.title = "Editar ou remover item";
      moreBtn.innerHTML = `
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <circle cx="12" cy="12" r="1.4"></circle>
          <circle cx="19" cy="12" r="1.4"></circle>
          <circle cx="5" cy="12" r="1.4"></circle>
        </svg>
      `;

      li.append(checkBtn, labelBtn, moreBtn);
      ul.appendChild(li);
    });

    card.append(headerBtn, ul);
    frag.appendChild(card);
  });

  dom.checklistContainer.appendChild(frag);
}

function createEmptyState({ icon, title, text, ctaLabel, onCta }) {
  const wrapper = document.createElement("div");
  wrapper.className = "empty-state";

  const iconEl = document.createElement("div");
  iconEl.className = `empty-icon${icon === "check" ? " is-success" : ""}`;
  iconEl.setAttribute("aria-hidden", "true");

  if (icon === "check") {
    iconEl.innerHTML = `<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg>`;
  } else if (icon === "search") {
    iconEl.innerHTML = `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line></svg>`;
  } else {
    iconEl.innerHTML = `<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="8" y1="6" x2="21" y2="6"></line><line x1="8" y1="12" x2="21" y2="12"></line><line x1="8" y1="18" x2="21" y2="18"></line><line x1="3" y1="6" x2="3.01" y2="6"></line><line x1="3" y1="12" x2="3.01" y2="12"></line><line x1="3" y1="18" x2="3.01" y2="18"></line></svg>`;
  }

  const h3 = document.createElement("h3");
  h3.className = "empty-title";
  h3.textContent = title;

  const p = document.createElement("p");
  p.className = "empty-text";
  p.textContent = text;

  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "btn-secondary empty-cta";
  btn.textContent = ctaLabel;
  btn.addEventListener("click", onCta);

  wrapper.append(iconEl, h3, p, btn);
  return wrapper;
}

function renderAll() {
  renderTabs();
  renderProgress();
  renderChecklist();
}

/* ==========================================================================
   9. MODAIS / BOTTOM SHEETS
   ========================================================================== */
function openModal(modalEl) {
  modalEl.hidden = false;
  document.body.style.overflow = "hidden";
}

function closeModal(modalEl) {
  modalEl.hidden = true;
  document.body.style.overflow = "";
}

function openItemModal(itemToEdit = null) {
  const list = getActiveList();
  const existingCategories = list
    ? [...new Set(list.items.map((it) => normalizeCategory(it.category)))]
    : [];

  const suggestions =
    existingCategories.length > 0
      ? existingCategories
      : ["Documentos", "Roupas", "Higiene", "Eletrônicos", "Geral"];

  dom.itemIdInput.value = itemToEdit ? itemToEdit.id : "";
  dom.itemNameInput.value = itemToEdit ? itemToEdit.text : "";
  dom.itemCategoryInput.value = itemToEdit
    ? itemToEdit.category
    : existingCategories[0] || "";

  dom.modalItemTitle.textContent = itemToEdit ? "Editar Item" : "Novo Item";
  dom.btnSaveItem.textContent = itemToEdit ? "Salvar" : "Adicionar";
  dom.itemDeleteZone.hidden = !itemToEdit;

  dom.categorySuggestions.innerHTML = "";
  suggestions.forEach((cat) => {
    const chip = document.createElement("button");
    chip.type = "button";
    chip.className = `chip-btn${dom.itemCategoryInput.value === cat ? " is-active" : ""}`;
    chip.textContent = cat;
    chip.addEventListener("click", () => {
      dom.itemCategoryInput.value = cat;
      dom.categorySuggestions.querySelectorAll(".chip-btn").forEach((c) => {
        c.classList.toggle("is-active", c.textContent === cat);
      });
    });
    dom.categorySuggestions.appendChild(chip);
  });

  openModal(dom.modalItem);
  setTimeout(() => dom.itemNameInput.focus(), 60);
}

function openListModal(mode) {
  state.listModalMode = mode;
  const active = getActiveList();

  if (mode === "manage" && active) {
    dom.modalListTitle.textContent = `Editar "${active.name}"`;
    dom.listNameInput.value = active.name;
    dom.btnSaveList.textContent = "Salvar nome";
    dom.btnDuplicateList.querySelector("span").textContent = `Duplicar "${active.name}"`;
    dom.btnDeleteList.textContent = `Excluir "${active.name}"`;
    dom.listManageActions.hidden = false;
    dom.listDangerZone.hidden = state.lists.length <= 1;
  } else {
    dom.modalListTitle.textContent = "Nova Lista";
    dom.listNameInput.value = "";
    dom.btnSaveList.textContent = "Criar lista";
    dom.listManageActions.hidden = true;
    dom.listDangerZone.hidden = true;
  }

  openModal(dom.modalList);
  setTimeout(() => dom.listNameInput.focus(), 60);
}

/* ==========================================================================
   10. EVENTOS
   ========================================================================== */
function bindEvents() {
  // Alternar abas ou abrir edição da aba ativa
  dom.listTabs.addEventListener("click", (e) => {
    if (e.target.closest('[data-action="edit-active-list"]')) {
      openListModal("manage");
      return;
    }
    const tab = e.target.closest(".tab-btn");
    if (tab?.dataset.listId) {
      switchActiveList(tab.dataset.listId);
    }
  });

  // Backup e criação de nova lista
  dom.btnBackup.addEventListener("click", () => openModal(dom.modalBackup));
  dom.btnNewList.addEventListener("click", () => openListModal("create"));

  // Filtros e ordenação
  dom.toggleHideCompleted.addEventListener("change", (e) => {
    state.hideCompleted = e.target.checked;
    saveLocalState();
    renderAll();
  });

  dom.btnSortPending.addEventListener("click", () => {
    state.sortPendingFirst = !state.sortPendingFirst;
    saveLocalState();
    renderAll();
  });

  // Busca rápida
  dom.searchInput.addEventListener("input", (e) => {
    state.searchQuery = e.target.value;
    dom.btnClearSearch.hidden = state.searchQuery.length === 0;
    renderChecklist();
  });

  dom.btnClearSearch.addEventListener("click", () => {
    state.searchQuery = "";
    dom.searchInput.value = "";
    dom.btnClearSearch.hidden = true;
    renderChecklist();
    dom.searchInput.focus();
  });

  // Delegação de eventos na lista (acordeão, checkbox, opções do item)
  dom.checklistContainer.addEventListener("click", (e) => {
    const actionEl = e.target.closest("[data-action]");
    if (!actionEl) return;

    const action = actionEl.dataset.action;

    if (action === "toggle-category") {
      toggleCategoryCollapsed(actionEl.dataset.category);
      return;
    }

    const itemEl = actionEl.closest(".checklist-item");
    const itemId = itemEl?.dataset.itemId;
    if (!itemId) return;

    if (action === "toggle") {
      toggleItemChecked(itemId);
    } else if (action === "edit") {
      const list = getActiveList();
      const item = list?.items.find((it) => it.id === itemId);
      if (item) openItemModal(item);
    }
  });

  // Barra inferior
  dom.btnAddItem.addEventListener("click", () => openItemModal());
  dom.btnResetList.addEventListener("click", () => {
    const list = getActiveList();
    if (!list || list.items.length === 0) {
      showToast("Não há itens para resetar nesta lista.", "info");
      return;
    }
    openModal(dom.modalReset);
  });

  // Submissão de item
  dom.formItem.addEventListener("submit", (e) => {
    e.preventDefault();
    const name = dom.itemNameInput.value.trim();
    if (!name) {
      showToast("Digite o nome do item.", "warning");
      dom.itemNameInput.focus();
      return;
    }
    upsertItem({
      id: dom.itemIdInput.value || null,
      text: name,
      category: dom.itemCategoryInput.value
    });
    closeModal(dom.modalItem);
  });

  // Remover item a partir do modal (com Desfazer no toast)
  dom.btnDeleteItem.addEventListener("click", () => {
    const itemId = dom.itemIdInput.value;
    if (!itemId) return;
    closeModal(dom.modalItem);
    deleteItemWithUndo(itemId);
  });

  // Destaque de chips ao digitar categoria
  dom.itemCategoryInput.addEventListener("input", () => {
    const val = dom.itemCategoryInput.value.trim().toLowerCase();
    dom.categorySuggestions.querySelectorAll(".chip-btn").forEach((c) => {
      c.classList.toggle("is-active", c.textContent.toLowerCase() === val);
    });
  });

  // Submissão de lista
  dom.formList.addEventListener("submit", (e) => {
    e.preventDefault();
    const name = dom.listNameInput.value.trim();
    if (!name) {
      showToast("Digite um nome para a lista.", "warning");
      dom.listNameInput.focus();
      return;
    }
    if (state.listModalMode === "manage") {
      renameActiveList(name);
    } else {
      createList(name);
    }
    closeModal(dom.modalList);
  });

  // Duplicar e excluir lista
  dom.btnDuplicateList.addEventListener("click", () => {
    closeModal(dom.modalList);
    duplicateActiveList();
  });

  dom.btnDeleteList.addEventListener("click", () => {
    closeModal(dom.modalList);
    deleteActiveList();
  });

  // Confirmar reset
  dom.btnConfirmReset.addEventListener("click", () => {
    closeModal(dom.modalReset);
    resetActiveList();
  });

  // Exportar / Importar JSON
  dom.btnExportJson.addEventListener("click", exportBackupJson);
  dom.btnImportJson.addEventListener("click", () => dom.inputImportFile.click());
  dom.inputImportFile.addEventListener("change", (e) => {
    const file = e.target.files?.[0];
    if (file) importBackupJson(file);
    e.target.value = "";
  });

  // Fechar modais por botão, clique fora ou ESC
  document.querySelectorAll("[data-close-modal]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const target = document.getElementById(btn.dataset.closeModal);
      if (target) closeModal(target);
    });
  });

  [dom.modalItem, dom.modalList, dom.modalReset, dom.modalBackup].forEach((modal) => {
    modal.addEventListener("click", (e) => {
      if (e.target === modal) closeModal(modal);
    });
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      [dom.modalItem, dom.modalList, dom.modalReset, dom.modalBackup].forEach((modal) => {
        if (!modal.hidden) closeModal(modal);
      });
    }
  });
}

/* ==========================================================================
   11. SERVICE WORKER (PWA) & DICA DE INSTALAÇÃO NO iOS
   ========================================================================== */
function setupIosInstallBanner() {
  const banner = document.getElementById("ios-install-banner");
  const dismissBtn = document.getElementById("btn-dismiss-ios-banner");
  if (!banner || !dismissBtn) return;

  const ua = navigator.userAgent || "";
  const isIos =
    /iPad|iPhone|iPod/.test(ua) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const isStandalone =
    window.navigator.standalone === true ||
    window.matchMedia?.("(display-mode: standalone)").matches;
  const isSafari = /Safari/.test(ua) && !/CriOS|FxiOS|EdgiOS|OPiOS/.test(ua);

  let dismissed = false;
  try {
    dismissed = localStorage.getItem("checksync_ios_banner_dismissed") === "1";
  } catch {
    dismissed = false;
  }

  if (isIos && isSafari && !isStandalone && !dismissed) {
    banner.hidden = false;
  }

  dismissBtn.addEventListener("click", () => {
    banner.hidden = true;
    try {
      localStorage.setItem("checksync_ios_banner_dismissed", "1");
    } catch {
      // Ignora erro de quota
    }
  });
}

function registerServiceWorker() {
  if (!("serviceWorker" in navigator)) return;
  if (
    window.location.protocol !== "https:" &&
    window.location.hostname !== "localhost" &&
    window.location.hostname !== "127.0.0.1"
  ) {
    return;
  }

  window.addEventListener("load", async () => {
    try {
      await navigator.serviceWorker.register("./sw.js", { scope: "./" });
    } catch {
      // Silencioso em ambientes restritos
    }
  });
}

/* ==========================================================================
   12. INICIALIZAÇÃO
   ========================================================================== */
function init() {
  loadLocalState();
  bindEvents();
  setupIosInstallBanner();
  registerServiceWorker();
  renderAll();
}

init();
