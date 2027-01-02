/**
 * CheckSync — Checklist Reutilizável de Viagem e Trabalho
 * Arquitetura: HTML5 + CSS3 + ES Modules puro
 * - Offline-first com localStorage
 * - Firebase Auth (Google Sign-In) + Firestore (checksync-db)
 * - Compartilhamento com família/amigos:
 *   * Sem login: visualização somente leitura via /publicChecklists/{id} (zero PII)
 *   * Com login Google (e-mail convidado): edição de itens em tempo real em /checklists/{id}
 */

const STORAGE_KEY = "checksync_state_v2";
const LEGACY_STORAGE_KEY = "checksync_state_v1";
const FIREBASE_CDN_VERSION = "10.14.1";
const CLOUD_WRITE_DEBOUNCE_MS = 300;
const SEARCH_DEBOUNCE_MS = 120;

/* ==========================================================================
   1. TEMPLATES PADRÃO (MODO LOCAL)
   ========================================================================== */
function createDefaultLists() {
  const now = Date.now();
  return [
    {
      id: "tpl-viagem",
      name: "Viagem",
      ownerId: null,
      isPublicView: false,
      sharedWithEmails: [],
      createdAt: now,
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
      ownerId: null,
      isPublicView: false,
      sharedWithEmails: [],
      createdAt: now + 1,
      updatedAt: now + 1,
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
   2. ESTADO DA APLICAÇÃO & NUVEM (FIREBASE)
   ========================================================================== */
const state = {
  lists: [],
  activeListId: null,
  readonlyList: null, // Lista pública aberta via ?list=ID sem permissão de edição
  isLoadingCloudList: false,
  hideCompleted: false,
  sortPendingFirst: false,
  collapsedCategories: {},
  searchQuery: "",
  listModalMode: "create", // 'create' | 'manage'
  editingQty: 1,
  reorderMode: false
};

const cloud = {
  available: false,
  auth: null,
  db: null,
  api: null,
  user: null,
  ownerAdminEmail: "",
  ownLists: [],
  sharedLists: [],
  unsubOwn: null,
  unsubShared: null,
  unsubPublic: null,
  writeTimers: new Map(),
  pendingLists: new Map(),
  isApplyingRemote: false,
  hasInitializedOwn: false,
  hasInitializedShared: false,
  requestedListId: null
};

const OperationType = {
  CREATE: "create",
  UPDATE: "update",
  DELETE: "delete",
  LIST: "list",
  GET: "get",
  WRITE: "write"
};

/* ==========================================================================
   3. REFERÊNCIAS DO DOM
   ========================================================================== */
const dom = {
  btnShare: document.getElementById("btn-share"),
  btnCopyLink: document.getElementById("btn-copy-link"),
  btnAuth: document.getElementById("btn-auth"),
  authAvatar: document.getElementById("auth-avatar"),
  authLabel: document.getElementById("auth-label"),
  listTabs: document.getElementById("list-tabs"),
  btnNewList: document.getElementById("btn-new-list"),
  activeListTitle: document.getElementById("active-list-title"),
  offlinePill: document.getElementById("offline-pill"),
  sharedListBadge: document.getElementById("shared-list-badge"),
  progressText: document.getElementById("progress-text"),
  progressBarContainer: document.getElementById("progress-bar-container"),
  progressBarFill: document.getElementById("progress-bar-fill"),
  readonlyBanner: document.getElementById("readonly-banner"),
  btnReadonlySignin: document.getElementById("btn-readonly-signin"),
  completeBanner: document.getElementById("complete-banner"),
  btnCompleteReset: document.getElementById("btn-complete-reset"),
  toggleHideCompleted: document.getElementById("toggle-hide-completed"),
  searchInput: document.getElementById("search-input"),
  btnClearSearch: document.getElementById("btn-clear-search"),
  btnSortPending: document.getElementById("btn-sort-pending"),
  btnReorderMode: document.getElementById("btn-reorder-mode"),
  btnToggleCollapseAll: document.getElementById("btn-toggle-collapse-all"),
  checklistContainer: document.getElementById("checklist-container"),
  btnAddItem: document.getElementById("btn-add-item"),
  btnResetList: document.getElementById("btn-reset-list"),

  // Modal Item
  modalItem: document.getElementById("modal-item"),
  modalItemTitle: document.getElementById("modal-item-title"),
  formItem: document.getElementById("form-item"),
  itemIdInput: document.getElementById("item-id-input"),
  itemNameInput: document.getElementById("item-name-input"),
  btnQtyMinus: document.getElementById("btn-qty-minus"),
  btnQtyPlus: document.getElementById("btn-qty-plus"),
  itemQtyValue: document.getElementById("item-qty-value"),
  itemCategoryInput: document.getElementById("item-category-input"),
  categorySuggestions: document.getElementById("category-suggestions"),
  btnSaveAddAnother: document.getElementById("btn-save-add-another"),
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

  // Modal Compartilhar
  modalShare: document.getElementById("modal-share"),
  modalShareTitle: document.getElementById("modal-share-title"),
  shareNeedsAuth: document.getElementById("share-needs-auth"),
  btnShareSignin: document.getElementById("btn-share-signin"),
  shareOwnerPanel: document.getElementById("share-owner-panel"),
  togglePublicView: document.getElementById("toggle-public-view"),
  formInviteEmail: document.getElementById("form-invite-email"),
  inviteEmailInput: document.getElementById("invite-email-input"),
  invitedEmailsList: document.getElementById("invited-emails-list"),
  btnCopyShareLink: document.getElementById("btn-copy-share-link"),
  shareCollabNote: document.getElementById("share-collab-note"),

  // Modal Reset & Excluir Lista
  modalReset: document.getElementById("modal-reset"),
  btnConfirmReset: document.getElementById("btn-confirm-reset"),
  modalDeleteList: document.getElementById("modal-delete-list"),
  modalDeleteListTitle: document.getElementById("modal-delete-list-title"),
  modalDeleteListDesc: document.getElementById("modal-delete-list-desc"),
  btnConfirmDeleteList: document.getElementById("btn-confirm-delete-list"),

  // Modal Conta & Backup
  modalAccount: document.getElementById("modal-account"),
  accountSignedOut: document.getElementById("account-signed-out"),
  accountSignedIn: document.getElementById("account-signed-in"),
  accountModalAvatar: document.getElementById("account-modal-avatar"),
  accountUserName: document.getElementById("account-user-name"),
  accountUserEmail: document.getElementById("account-user-email"),
  accountSyncPill: document.getElementById("account-sync-pill"),
  btnGoogleSignIn: document.getElementById("btn-google-signin"),
  btnGoogleSignOut: document.getElementById("btn-google-signout"),

  toastContainer: document.getElementById("toast-container")
};

/* ==========================================================================
   4. UTILITÁRIOS & PERMISSÕES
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

function normalizeQty(q) {
  const n = parseInt(q, 10);
  if (!Number.isFinite(n) || n < 1) return 1;
  return Math.min(99, n);
}

function normalizeSearch(str) {
  return String(str || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

function isValidEmailFormat(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email);
}

function isOwnerAdminUser() {
  if (!cloud.user || !cloud.user.emailVerified) return false;
  if (cloud.ownerAdminEmail) {
    return (cloud.user.email || "").toLowerCase() === cloud.ownerAdminEmail;
  }
  // Sem e-mail admin configurado no front-end, permite tentativa (regras do Firestore validam no servidor)
  return cloud.ownLists.length > 0 || !cloud.hasInitializedOwn || cloud.sharedLists.length === 0;
}

function countOwnedLists() {
  return state.lists.filter((l) => isCurrentListOwner(l)).length;
}

function sanitizeItems(rawItems) {
  if (!Array.isArray(rawItems)) return [];
  return rawItems
    .filter((it) => it && typeof it.text === "string" && it.text.trim())
    .slice(0, 300)
    .map((it) => ({
      id: String(it.id || generateId("itm")),
      text: String(it.text).trim().slice(0, 120),
      category: normalizeCategory(it.category),
      checked: Boolean(it.checked),
      qty: normalizeQty(it.qty)
    }));
}

function getActiveList() {
  if (state.readonlyList) return state.readonlyList;
  return state.lists.find((l) => l.id === state.activeListId) || state.lists[0] || null;
}

function isReadonlyMode() {
  return Boolean(state.readonlyList);
}

function isCurrentListOwner(list = getActiveList()) {
  if (!list || state.readonlyList) return false;
  if (!cloud.user) return true; // Modo local offline: usuário é dono local
  return !list.ownerId || list.ownerId === cloud.user.uid;
}

function canEditItems(list = getActiveList()) {
  return Boolean(list && !state.readonlyList);
}

function getCategoryKey(listId, categoryName) {
  return `${listId}::${categoryName}`;
}

function getShareUrl(listId) {
  const url = new URL(window.location.href);
  url.search = "";
  url.searchParams.set("list", listId);
  return url.toString();
}

async function copyText(text) {
  if (navigator.clipboard && window.isSecureContext) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fallback abaixo
    }
  }
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    ta.remove();
    return ok;
  } catch {
    return false;
  }
}

function handleFirestoreError(error, operationType, path) {
  const errInfo = {
    code: error?.code || "unknown",
    error: error instanceof Error ? error.message : String(error),
    operationType,
    path
  };
  console.error("Firestore Error:", JSON.stringify(errInfo));
  if (dom.accountSyncPill) {
    dom.accountSyncPill.textContent = "Erro ao sincronizar (usando cópia local)";
  }
}

/* ==========================================================================
   5. TOASTS ACESSÍVEIS (COM SUPORTE A "DESFAZER")
   ========================================================================== */
function showToast(message, type = "info", { duration = 2600, actionLabel = null, onAction = null } = {}) {
  const toast = document.createElement("div");
  toast.className = `toast toast-${type}`;
  toast.setAttribute("role", "status");

  const msgEl = document.createElement("span");
  msgEl.className = "toast-message";
  msgEl.textContent = message;
  toast.appendChild(msgEl);

  let closed = false;
  let timer = null;
  const close = () => {
    if (closed) return;
    closed = true;
    if (timer) clearTimeout(timer);
    toast.classList.add("is-leaving");
    setTimeout(() => toast.remove(), 180);
  };

  if (actionLabel && typeof onAction === "function") {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "toast-undo-btn";
    btn.textContent = actionLabel;
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      onAction();
      close();
    });
    toast.appendChild(btn);
  }

  const closeBtn = document.createElement("button");
  closeBtn.type = "button";
  closeBtn.className = "toast-close-btn";
  closeBtn.setAttribute("aria-label", "Fechar notificação");
  closeBtn.innerHTML = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>`;
  closeBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    close();
  });
  toast.appendChild(closeBtn);

  toast.addEventListener("click", close);

  dom.toastContainer.appendChild(toast);
  timer = setTimeout(close, duration);
}

/* ==========================================================================
   6. PERSISTÊNCIA LOCAL (localStorage)
   ========================================================================== */
function sanitizeLists(rawLists) {
  if (!Array.isArray(rawLists)) return [];
  const now = Date.now();
  return rawLists
    .filter((l) => l && typeof l.name === "string" && l.name.trim())
    .map((l, idx) => {
      const createdAt = Number(l.createdAt) || Number(l.updatedAt) || now + idx;
      const updatedAt = Math.max(createdAt, Number(l.updatedAt) || createdAt);
      const emails = Array.isArray(l.sharedWithEmails)
        ? [...new Set(l.sharedWithEmails.map((e) => String(e).trim().toLowerCase()).filter(isValidEmailFormat))].slice(0, 25)
        : [];
      return {
        id: String(l.id || generateId("lst")).slice(0, 64),
        ownerId: l.ownerId ? String(l.ownerId) : null,
        name: String(l.name).trim().slice(0, 60),
        isPublicView: Boolean(l.isPublicView),
        sharedWithEmails: emails,
        createdAt,
        updatedAt,
        items: sanitizeItems(l.items)
      };
    });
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
    // Fallback para templates padrão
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
    showToast("Não foi possível salvar localmente.", "warning");
  }
}

/* ==========================================================================
   7. FIREBASE AUTH + FIRESTORE (PROPRIETÁRIO, CONVIDADOS & LINK PÚBLICO)
   ========================================================================== */
function renderAvatarEl(container, photoURL, fallbackInitial) {
  container.textContent = "";
  if (typeof photoURL === "string" && /^https:\/\//i.test(photoURL)) {
    const img = document.createElement("img");
    img.src = photoURL;
    img.alt = "";
    img.referrerPolicy = "no-referrer";
    container.appendChild(img);
  } else {
    container.textContent = fallbackInitial;
  }
}

function renderAuthUI() {
  const user = cloud.user;
  if (user) {
    const firstName = (user.displayName || user.email || "Conta").split(" ")[0];
    const initial = firstName.charAt(0).toUpperCase();

    dom.btnAuth.classList.add("is-signed-in");
    dom.authLabel.textContent = firstName;
    renderAvatarEl(dom.authAvatar, user.photoURL, initial);

    dom.accountSignedOut.hidden = true;
    dom.accountSignedIn.hidden = false;
    dom.accountUserName.textContent = user.displayName || "Conta Google";
    dom.accountUserEmail.textContent = user.email || "";
    renderAvatarEl(dom.accountModalAvatar, user.photoURL, initial);
    dom.accountSyncPill.textContent = navigator.onLine
      ? "Sincronizado na nuvem"
      : "Offline (sincroniza ao reconectar)";
  } else {
    dom.btnAuth.classList.remove("is-signed-in", "is-syncing");
    dom.authLabel.textContent = "Entrar";
    dom.authAvatar.innerHTML = `
      <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true">
        <path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.55-.2-2.27H12v4.3h6.45a5.52 5.52 0 0 1-2.39 3.62v3h3.87c2.26-2.08 3.56-5.15 3.56-8.65z"/>
        <path fill="#34A853" d="M12 24c3.24 0 5.95-1.07 7.93-2.91l-3.87-3c-1.07.72-2.45 1.15-4.06 1.15-3.12 0-5.77-2.11-6.72-4.95H1.28v3.09A12 12 0 0 0 12 24z"/>
        <path fill="#FBBC05" d="M5.28 14.29A7.2 7.2 0 0 1 4.9 12c0-.79.14-1.56.38-2.29V6.62H1.28a12 12 0 0 0 0 10.76l4-3.09z"/>
        <path fill="#EA4335" d="M12 4.76c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.28 6.62l4 3.09C6.23 6.87 8.88 4.76 12 4.76z"/>
      </svg>
    `;
    dom.accountSignedOut.hidden = false;
    dom.accountSignedIn.hidden = true;
  }
}

function cleanupCloudListeners() {
  if (cloud.unsubOwn) { cloud.unsubOwn(); cloud.unsubOwn = null; }
  if (cloud.unsubShared) { cloud.unsubShared(); cloud.unsubShared = null; }
  if (cloud.unsubPublic) { cloud.unsubPublic(); cloud.unsubPublic = null; }
  cloud.writeTimers.forEach((t) => clearTimeout(t));
  cloud.writeTimers.clear();
  cloud.pendingLists.clear();
}

function flushPendingCloudWrites() {
  if (!cloud.available || !cloud.user || cloud.pendingLists.size === 0) return;
  const listsToFlush = Array.from(cloud.pendingLists.values());
  cloud.writeTimers.forEach((t) => clearTimeout(t));
  cloud.writeTimers.clear();
  cloud.pendingLists.clear();
  listsToFlush.forEach((list) => {
    pushListToCloudImmediate(list);
  });
}

async function initFirebaseCloud() {
  try {
    const resp = await fetch("./firebase-applet-config.json", { cache: "no-store" });
    if (!resp.ok) {
      state.isLoadingCloudList = false;
      renderChecklist();
      return;
    }
    const config = await resp.json();
    if (!config?.apiKey || !config?.projectId) {
      state.isLoadingCloudList = false;
      renderChecklist();
      return;
    }

    cloud.ownerAdminEmail = typeof config.ownerAdminEmail === "string"
      ? config.ownerAdminEmail.trim().toLowerCase()
      : "";

    const [appMod, authMod, fsMod] = await Promise.all([
      import(`https://www.gstatic.com/firebasejs/${FIREBASE_CDN_VERSION}/firebase-app.js`),
      import(`https://www.gstatic.com/firebasejs/${FIREBASE_CDN_VERSION}/firebase-auth.js`),
      import(`https://www.gstatic.com/firebasejs/${FIREBASE_CDN_VERSION}/firebase-firestore.js`)
    ]);

    const app = appMod.initializeApp(config);
    cloud.auth = authMod.getAuth(app);

    // Ativa cache persistente offline nativo do Firestore v10 (com fallback seguro)
    try {
      const cacheSettings = fsMod.persistentLocalCache({
        tabManager: fsMod.persistentMultipleTabManager()
      });
      cloud.db = config.firestoreDatabaseId
        ? fsMod.initializeFirestore(app, { localCache: cacheSettings }, config.firestoreDatabaseId)
        : fsMod.initializeFirestore(app, { localCache: cacheSettings });
    } catch {
      cloud.db = config.firestoreDatabaseId
        ? fsMod.getFirestore(app, config.firestoreDatabaseId)
        : fsMod.getFirestore(app);
    }

    cloud.api = {
      GoogleAuthProvider: authMod.GoogleAuthProvider,
      signInWithPopup: authMod.signInWithPopup,
      signOut: authMod.signOut,
      onAuthStateChanged: authMod.onAuthStateChanged,
      collection: fsMod.collection,
      doc: fsMod.doc,
      query: fsMod.query,
      where: fsMod.where,
      onSnapshot: fsMod.onSnapshot,
      setDoc: fsMod.setDoc,
      updateDoc: fsMod.updateDoc,
      deleteDoc: fsMod.deleteDoc
    };
    cloud.available = true;

    cloud.api.onAuthStateChanged(cloud.auth, (user) => {
      cleanupCloudListeners();
      cloud.user = user || null;
      cloud.ownLists = [];
      cloud.sharedLists = [];
      cloud.hasInitializedOwn = false;
      cloud.hasInitializedShared = false;
      state.readonlyList = null;
      renderAuthUI();

      if (user) {
        subscribeAuthenticatedChecklists(user);
      } else if (cloud.requestedListId) {
        state.isLoadingCloudList = true;
        renderChecklist();
        subscribePublicReadonlyList(cloud.requestedListId);
      } else {
        state.isLoadingCloudList = false;
        loadLocalState();
        renderAll();
      }
    });
  } catch {
    cloud.available = false;
    state.isLoadingCloudList = false;
    renderChecklist();
  }
}

function mapDocToList(docSnap) {
  const d = docSnap.data();
  const createdAt = Number(d.createdAt) || Date.now();
  return {
    id: docSnap.id,
    ownerId: d.ownerId || null,
    name: String(d.name || "Lista").slice(0, 60),
    isPublicView: Boolean(d.isPublicView),
    sharedWithEmails: Array.isArray(d.sharedWithEmails)
      ? d.sharedWithEmails.map((e) => String(e).toLowerCase())
      : [],
    createdAt,
    updatedAt: Math.max(createdAt, Number(d.updatedAt) || createdAt),
    items: sanitizeItems(d.items)
  };
}

function mergeAndRenderCloudLists() {
  const byId = new Map();
  cloud.ownLists.forEach((l) => byId.set(l.id, l));
  cloud.sharedLists.forEach((l) => {
    if (!byId.has(l.id)) byId.set(l.id, l);
  });

  const merged = Array.from(byId.values()).sort((a, b) => a.createdAt - b.createdAt);
  const bothInitialized = cloud.hasInitializedOwn && cloud.hasInitializedShared;

  if (merged.length > 0) {
    cloud.isApplyingRemote = true;
    state.lists = merged;
    state.isLoadingCloudList = false;

    if (cloud.requestedListId && merged.some((l) => l.id === cloud.requestedListId)) {
      state.activeListId = cloud.requestedListId;
      state.readonlyList = null;
      if (cloud.unsubPublic) { cloud.unsubPublic(); cloud.unsubPublic = null; }
    } else if (!state.lists.some((l) => l.id === state.activeListId)) {
      state.activeListId = state.lists[0].id;
    }

    saveLocalState();
    renderAll();
    cloud.isApplyingRemote = false;
  } else if (bothInitialized && !cloud.requestedListId) {
    // Usuário logado sem listas próprias nem compartilhadas (ex.: acesso revogado)
    cloud.isApplyingRemote = true;
    state.lists = [];
    state.activeListId = null;
    state.isLoadingCloudList = false;
    saveLocalState();
    renderAll();
    cloud.isApplyingRemote = false;
  }

  // Se pediu ?list=ID e o usuário logado NÃO é dono nem convidado, tenta espelho público somente leitura
  if (cloud.requestedListId && bothInitialized && !byId.has(cloud.requestedListId) && !cloud.unsubPublic) {
    state.isLoadingCloudList = true;
    renderChecklist();
    subscribePublicReadonlyList(cloud.requestedListId);
  }
}

function subscribeAuthenticatedChecklists(user) {
  const { collection, query, where, onSnapshot } = cloud.api;

  // 1. Listas próprias do usuário
  const qOwn = query(collection(cloud.db, "checklists"), where("ownerId", "==", user.uid));
  cloud.unsubOwn = onSnapshot(
    qOwn,
    async (snapshot) => {
      if (snapshot.metadata?.hasPendingWrites) return;
      const own = [];
      snapshot.forEach((docSnap) => own.push(mapDocToList(docSnap)));
      cloud.ownLists = own;

      // Primeiro login do administrador sem listas na nuvem: migra listas locais
      if (!cloud.hasInitializedOwn && own.length === 0 && isOwnerAdminUser() && state.lists.length > 0 && !cloud.requestedListId) {
        cloud.hasInitializedOwn = true;
        const migrated = await Promise.all(
          state.lists.map((l) => {
            l.ownerId = user.uid;
            return pushListToCloudImmediate(l, { isCreate: true, silentPermissionError: true });
          })
        );
        if (migrated.some(Boolean)) {
          showToast("Suas listas locais foram sincronizadas com sua conta Google!", "success");
          return;
        }
      }

      cloud.hasInitializedOwn = true;
      mergeAndRenderCloudLists();
      dom.btnAuth.classList.remove("is-syncing");
      renderAuthUI();
    },
    (err) => {
      cloud.hasInitializedOwn = true;
      handleFirestoreError(err, OperationType.LIST, "checklists(own)");
      mergeAndRenderCloudLists();
    }
  );

  // 2. Listas compartilhadas com o e-mail Google verificado do usuário
  const userEmail = (user.email || "").toLowerCase();
  if (user.emailVerified && userEmail) {
    const qShared = query(
      collection(cloud.db, "checklists"),
      where("sharedWithEmails", "array-contains", userEmail)
    );
    cloud.unsubShared = onSnapshot(
      qShared,
      (snapshot) => {
        if (snapshot.metadata?.hasPendingWrites) return;
        const shared = [];
        snapshot.forEach((docSnap) => shared.push(mapDocToList(docSnap)));
        cloud.sharedLists = shared;
        cloud.hasInitializedShared = true;
        mergeAndRenderCloudLists();
      },
      (err) => {
        cloud.hasInitializedShared = true;
        handleFirestoreError(err, OperationType.LIST, "checklists(shared)");
        mergeAndRenderCloudLists();
      }
    );
  } else {
    cloud.hasInitializedShared = true;
  }
}

function subscribePublicReadonlyList(listId) {
  if (!cloud.available || !cloud.api) {
    state.isLoadingCloudList = false;
    return;
  }
  const { doc, onSnapshot } = cloud.api;
  const ref = doc(cloud.db, "publicChecklists", listId);

  cloud.unsubPublic = onSnapshot(
    ref,
    (snap) => {
      state.isLoadingCloudList = false;
      if (!snap.exists()) {
        state.readonlyList = null;
        renderAll();
        showToast(
          "Esta lista é privada ou não existe. Entre com Google se você foi convidado.",
          "warning",
          { duration: 4500 }
        );
        return;
      }

      const d = snap.data();
      state.readonlyList = {
        id: snap.id,
        ownerId: null,
        name: String(d.name || "Lista Compartilhada").slice(0, 60),
        isPublicView: true,
        sharedWithEmails: [],
        createdAt: Number(d.updatedAt) || Date.now(),
        updatedAt: Number(d.updatedAt) || Date.now(),
        items: sanitizeItems(d.items)
      };
      renderAll();
    },
    (err) => {
      state.isLoadingCloudList = false;
      handleFirestoreError(err, OperationType.GET, `publicChecklists/${listId}`);
      state.readonlyList = null;
      renderAll();
    }
  );
}

function buildOwnerPayload(list, ownerId) {
  const createdAt = Number(list.createdAt) || Date.now();
  const updatedAt = Math.max(createdAt, Number(list.updatedAt) || Date.now());
  return {
    ownerId,
    name: String(list.name).trim().slice(0, 60),
    items: sanitizeItems(list.items),
    isPublicView: Boolean(list.isPublicView),
    sharedWithEmails: Array.isArray(list.sharedWithEmails)
      ? [...new Set(list.sharedWithEmails.map((e) => String(e).trim().toLowerCase()).filter(isValidEmailFormat))].slice(0, 25)
      : [],
    createdAt,
    updatedAt
  };
}

function buildPublicMirrorPayload(list) {
  return {
    name: String(list.name).trim().slice(0, 60),
    items: sanitizeItems(list.items),
    updatedAt: Math.max(1, Number(list.updatedAt) || Date.now())
  };
}

async function syncPublicMirror(list) {
  if (!cloud.available || !cloud.user || !list || !list.isPublicView) return;
  const { doc, setDoc } = cloud.api;
  const pubRef = doc(cloud.db, "publicChecklists", list.id);

  try {
    await setDoc(pubRef, buildPublicMirrorPayload(list));
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `publicChecklists/${list.id}`);
  }
}

async function deletePublicMirror(listId) {
  if (!cloud.available || !cloud.user || !listId) return;
  const { doc, deleteDoc } = cloud.api;
  try {
    await deleteDoc(doc(cloud.db, "publicChecklists", listId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `publicChecklists/${listId}`);
  }
}

async function pushListToCloudImmediate(list, { isCreate = false, removePublicMirror = false, silentPermissionError = false } = {}) {
  if (!cloud.available || !cloud.user || !list || cloud.isApplyingRemote || state.readonlyList) return false;

  // Cancela qualquer escrita agendada pendente para esta lista (evita escrita duplicada/corrida)
  const prevTimer = cloud.writeTimers.get(list.id);
  if (prevTimer) {
    clearTimeout(prevTimer);
    cloud.writeTimers.delete(list.id);
  }
  cloud.pendingLists.delete(list.id);

  const { doc, setDoc, updateDoc } = cloud.api;
  const ref = doc(cloud.db, "checklists", list.id);
  const path = `checklists/${list.id}`;

  try {
    dom.btnAuth.classList.add("is-syncing");

    if (isCurrentListOwner(list)) {
      const payload = buildOwnerPayload(list, cloud.user.uid);
      await setDoc(ref, payload);
    } else {
      // Colaborador convidado: atualiza APENAS items e updatedAt (conforme firestore.rules)
      const items = sanitizeItems(list.items);
      const updatedAt = Math.max(Number(list.createdAt) || Date.now(), Number(list.updatedAt) || Date.now());
      await updateDoc(ref, { items, updatedAt });
    }

    // Só escreve ou remove espelho público quando realmente necessário (evita deleteDoc em toda edição privada)
    if (list.isPublicView) {
      await syncPublicMirror(list);
    } else if (removePublicMirror && isCurrentListOwner(list)) {
      await deletePublicMirror(list.id);
    }

    dom.btnAuth.classList.remove("is-syncing");
    return true;
  } catch (err) {
    dom.btnAuth.classList.remove("is-syncing");
    handleFirestoreError(err, isCreate ? OperationType.CREATE : OperationType.UPDATE, path);
    if (err?.code === "permission-denied" && !silentPermissionError) {
      if (isCreate) {
        // Reverte criação otimista caso usuário não seja o administrador
        const idx = state.lists.findIndex((l) => l.id === list.id);
        if (idx !== -1) {
          state.lists.splice(idx, 1);
          state.activeListId = state.lists[0]?.id || null;
          saveLocalState();
          renderAll();
        }
        showToast(
          "Apenas a conta administradora pode criar novas listas na nuvem. Você pode editar listas compartilhadas com você.",
          "warning",
          { duration: 4800 }
        );
      } else {
        showToast(
          "Sem permissão para salvar alterações nesta lista. Seu acesso pode ter sido removido.",
          "warning",
          { duration: 4200 }
        );
      }
    }
    return false;
  }
}

function scheduleCloudSyncList(list) {
  if (!cloud.available || !cloud.user || !list || cloud.isApplyingRemote || state.readonlyList) return;
  dom.btnAuth.classList.add("is-syncing");

  const prevTimer = cloud.writeTimers.get(list.id);
  if (prevTimer) clearTimeout(prevTimer);

  cloud.pendingLists.set(list.id, list);
  const timer = setTimeout(() => {
    cloud.writeTimers.delete(list.id);
    cloud.pendingLists.delete(list.id);
    pushListToCloudImmediate(list);
  }, CLOUD_WRITE_DEBOUNCE_MS);

  cloud.writeTimers.set(list.id, timer);
}

async function deleteListFromCloud(listId) {
  if (!cloud.available || !cloud.user || !listId) return;
  const prevTimer = cloud.writeTimers.get(listId);
  if (prevTimer) {
    clearTimeout(prevTimer);
    cloud.writeTimers.delete(listId);
  }
  cloud.pendingLists.delete(listId);
  const { doc, deleteDoc } = cloud.api;
  try {
    // Remove espelho público primeiro (se existir), depois o documento principal
    await deleteDoc(doc(cloud.db, "publicChecklists", listId)).catch(() => {});
    await deleteDoc(doc(cloud.db, "checklists", listId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `checklists/${listId}`);
  }
}

async function handleGoogleSignIn() {
  const standaloneUrl = new URL(window.location.href);
  if (standaloneUrl.hostname === "127.0.0.1") {
    standaloneUrl.hostname = "localhost";
    window.location.replace(standaloneUrl.toString());
    return;
  }

  if (!cloud.available) {
    showToast("Sem conexão com a nuvem no momento. Tente novamente online.", "warning");
    return;
  }

  dom.btnGoogleSignIn.disabled = true;
  dom.btnShareSignin.disabled = true;
  try {
    const provider = new cloud.api.GoogleAuthProvider();
    await cloud.api.signInWithPopup(cloud.auth, provider);
    closeModal(dom.modalAccount);
    closeModal(dom.modalShare);
    showToast("Conectado com Google!", "success");
  } catch (err) {
    const code = err?.code || "";
    if (code === "auth/popup-closed-by-user" || code === "auth/cancelled-popup-request") {
      showToast("Login cancelado.", "info", { duration: 2200 });
    } else if (code === "auth/popup-blocked") {
      showToast("Pop-up bloqueado pelo navegador. Permita pop-ups para entrar com Google.", "warning", { duration: 4500 });
    } else if (code === "auth/unauthorized-domain") {
      showToast("Domínio ainda em propagação no Firebase Auth. Aguarde ~1 min e recarregue.", "warning", { duration: 4500 });
    } else {
      showToast("Não foi possível entrar com Google.", "error");
    }
  } finally {
    dom.btnGoogleSignIn.disabled = false;
    dom.btnShareSignin.disabled = false;
  }
}

async function handleGoogleSignOut() {
  if (!cloud.available || !cloud.auth) return;
  try {
    await cloud.api.signOut(cloud.auth);
    closeModal(dom.modalAccount);
    showToast("Você saiu da conta. Modo local ativo.", "info");
  } catch {
    showToast("Erro ao sair da conta.", "error");
  }
}

/* ==========================================================================
   8. COMPARTILHAMENTO (MODAL + COPIAR LINK)
   ========================================================================== */
function openShareModal() {
  const list = getActiveList();
  if (!list) return;

  dom.modalShareTitle.textContent = `Compartilhar "${list.name}"`;

  if (!cloud.user) {
    dom.shareNeedsAuth.hidden = false;
    dom.shareOwnerPanel.hidden = true;
    dom.shareCollabNote.hidden = true;
  } else if (isCurrentListOwner(list)) {
    dom.shareNeedsAuth.hidden = true;
    dom.shareOwnerPanel.hidden = false;
    dom.shareCollabNote.hidden = true;
    dom.togglePublicView.checked = Boolean(list.isPublicView);
    renderInvitedEmails(list);
  } else {
    dom.shareNeedsAuth.hidden = true;
    dom.shareOwnerPanel.hidden = true;
    dom.shareCollabNote.hidden = false;
  }

  openModal(dom.modalShare);
}

function renderInvitedEmails(list) {
  dom.invitedEmailsList.innerHTML = "";
  const emails = list.sharedWithEmails || [];

  if (emails.length === 0) {
    const p = document.createElement("p");
    p.className = "invited-empty";
    p.textContent = "Nenhum e-mail convidado ainda.";
    dom.invitedEmailsList.appendChild(p);
    return;
  }

  emails.forEach((email) => {
    const row = document.createElement("div");
    row.className = "invited-item";

    const span = document.createElement("span");
    span.className = "invited-email";
    span.textContent = email;

    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "btn-remove-invite";
    btn.dataset.removeEmail = email;
    btn.setAttribute("aria-label", `Remover acesso de ${email}`);
    btn.innerHTML = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>`;

    row.append(span, btn);
    dom.invitedEmailsList.appendChild(row);
  });
}

async function handleCopyCurrentLink() {
  const list = getActiveList();
  if (!list) return;

  if (!cloud.user && !state.readonlyList) {
    showToast("Entre com Google primeiro para gerar um link sincronizado.", "warning");
    openShareModal();
    return;
  }

  const url = getShareUrl(list.id);
  const ok = await copyText(url);
  if (!ok) {
    showToast("Não foi possível copiar automaticamente.", "warning");
    return;
  }

  showToast("Link copiado!", "success", { duration: 2200 });
}

/* ==========================================================================
   9. MUTAÇÕES DE ESTADO (CRUD, DUPLICAR, DESFAZER, BACKUP)
   ========================================================================== */
function commitChange(syncList = getActiveList()) {
  if (state.readonlyList) return;
  if (syncList) {
    syncList.updatedAt = Math.max(Number(syncList.createdAt) || Date.now(), Date.now());
  }
  saveLocalState();
  if (syncList) scheduleCloudSyncList(syncList);
  renderAll();
}

function switchActiveList(listId) {
  if (state.readonlyList) {
    state.readonlyList = null;
    cloud.requestedListId = null;
    if (cloud.unsubPublic) { cloud.unsubPublic(); cloud.unsubPublic = null; }
    try {
      const url = new URL(window.location.href);
      url.searchParams.delete("list");
      window.history.replaceState({}, "", url.toString());
    } catch {}
  }

  if (state.activeListId === listId) {
    renderAll();
    return;
  }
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
  if (!canEditItems()) return;
  const list = getActiveList();
  const item = list.items.find((it) => it.id === itemId);
  if (!item) return;
  const hadFocusOnItem = document.activeElement?.closest(".checklist-item")?.dataset.itemId === itemId;
  item.checked = !item.checked;
  list.updatedAt = Math.max(Number(list.createdAt) || Date.now(), Date.now());
  saveLocalState();
  scheduleCloudSyncList(list);
  renderSummaryAndControls();
  renderChecklist();
  if (hadFocusOnItem) {
    const nextBtn = dom.checklistContainer.querySelector(
      `.checklist-item[data-item-id="${CSS.escape(itemId)}"] .item-check-btn`
    );
    if (nextBtn) nextBtn.focus({ preventScroll: true });
  }
}

function upsertItem({ id, text, category, qty = 1 }) {
  if (!canEditItems()) return;
  const list = getActiveList();

  const cleanText = text.trim();
  if (!cleanText) return;
  const cleanCategory = normalizeCategory(category);
  const cleanQty = normalizeQty(qty);

  if (id) {
    const existing = list.items.find((it) => it.id === id);
    if (existing) {
      existing.text = cleanText;
      existing.category = cleanCategory;
      existing.qty = cleanQty;
      showToast("Item atualizado.", "success", { duration: 2200 });
    }
  } else {
    if (list.items.length >= 300) {
      showToast("Limite de 300 itens por lista atingido.", "warning");
      return;
    }
    list.items.push({
      id: generateId("itm"),
      text: cleanText,
      category: cleanCategory,
      checked: false,
      qty: cleanQty
    });
    delete state.collapsedCategories[getCategoryKey(list.id, cleanCategory)];
    showToast("Item adicionado.", "success", { duration: 2200 });
  }

  commitChange(list);
}

function deleteItemWithUndo(itemId) {
  if (!canEditItems()) return;
  const list = getActiveList();
  const idx = list.items.findIndex((it) => it.id === itemId);
  if (idx === -1) return;

  const listId = list.id;
  const [removed] = list.items.splice(idx, 1);
  commitChange(list);

  showToast(`"${removed.text}" removido.`, "info", {
    duration: 5000,
    actionLabel: "Desfazer",
    onAction: () => {
      const targetList = state.lists.find((l) => l.id === listId);
      if (!targetList) return;
      const insertAt = Math.min(idx, targetList.items.length);
      targetList.items.splice(insertAt, 0, removed);
      commitChange(targetList);
      showToast("Item restaurado.", "success", { duration: 2000 });
    }
  });
}

function resetActiveList() {
  if (!canEditItems()) return;
  const list = getActiveList();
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

  commitChange(list);
  showToast("Checklist resetado! Pronto para reutilizar.", "success");
}

function getActiveCategoryNames(list = getActiveList()) {
  if (!list || !Array.isArray(list.items)) return [];
  return [...new Set(list.items.map((it) => normalizeCategory(it.category)))];
}

function areAllCategoriesCollapsed(list = getActiveList()) {
  const cats = getActiveCategoryNames(list);
  if (cats.length === 0) return false;
  return cats.every((cat) => Boolean(state.collapsedCategories[getCategoryKey(list.id, cat)]));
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
  renderSummaryAndControls();
  renderChecklist();
}

function toggleAllCategoriesCollapsed() {
  const list = getActiveList();
  const cats = getActiveCategoryNames(list);
  if (!list || cats.length === 0) return;

  const shouldExpand = areAllCategoriesCollapsed(list);
  cats.forEach((cat) => {
    const key = getCategoryKey(list.id, cat);
    if (shouldExpand) {
      delete state.collapsedCategories[key];
    } else {
      state.collapsedCategories[key] = true;
    }
  });
  saveLocalState();
  renderSummaryAndControls();
  renderChecklist();
}

function moveCategory(categoryName, direction) {
  if (!canEditItems()) return;
  const list = getActiveList();
  if (!list || list.items.length < 2) return;

  const order = [];
  const byCat = new Map();
  list.items.forEach((it) => {
    const cat = normalizeCategory(it.category);
    if (!byCat.has(cat)) {
      byCat.set(cat, []);
      order.push(cat);
    }
    byCat.get(cat).push(it);
  });

  const idx = order.indexOf(categoryName);
  const targetIdx = idx + direction;
  if (idx === -1 || targetIdx < 0 || targetIdx >= order.length) return;

  [order[idx], order[targetIdx]] = [order[targetIdx], order[idx]];
  list.items = order.flatMap((cat) => byCat.get(cat));
  commitChange(list);
}

function moveItemInCategory(itemId, direction) {
  if (!canEditItems()) return;
  const list = getActiveList();
  if (!list) return;

  const idx = list.items.findIndex((it) => it.id === itemId);
  if (idx === -1) return;
  const cat = normalizeCategory(list.items[idx].category);

  const sameCatIndices = [];
  list.items.forEach((it, i) => {
    if (normalizeCategory(it.category) === cat) sameCatIndices.push(i);
  });

  const pos = sameCatIndices.indexOf(idx);
  const targetPos = pos + direction;
  if (pos === -1 || targetPos < 0 || targetPos >= sameCatIndices.length) return;

  const swapIdx = sameCatIndices[targetPos];
  [list.items[idx], list.items[swapIdx]] = [list.items[swapIdx], list.items[idx]];
  commitChange(list);
}

function createList(name) {
  if (cloud.user && !isOwnerAdminUser()) {
    showToast("Apenas a conta administradora pode criar novas listas na nuvem.", "warning", { duration: 4200 });
    return;
  }

  const cleanName = name.trim();
  if (!cleanName) return;
  const now = Date.now();

  const newList = {
    id: generateId("lst"),
    ownerId: cloud.user ? cloud.user.uid : null,
    name: cleanName.slice(0, 60),
    isPublicView: false,
    sharedWithEmails: [],
    createdAt: now,
    updatedAt: now,
    items: []
  };

  state.readonlyList = null;
  state.lists.push(newList);
  state.activeListId = newList.id;
  state.searchQuery = "";
  dom.searchInput.value = "";
  dom.btnClearSearch.hidden = true;
  saveLocalState();
  pushListToCloudImmediate(newList, { isCreate: true });
  renderAll();
  showToast(`Lista "${newList.name}" criada.`, "success");
}

function renameActiveList(newName) {
  const list = getActiveList();
  const cleanName = newName.trim();
  if (!list || !cleanName || !isCurrentListOwner(list)) return;

  list.name = cleanName.slice(0, 60);
  commitChange(list);
  showToast("Lista renomeada.", "success", { duration: 2200 });
}

function duplicateActiveList() {
  if (cloud.user && !isOwnerAdminUser()) {
    showToast("Apenas a conta administradora pode criar novas listas na nuvem.", "warning", { duration: 4200 });
    return;
  }
  const list = getActiveList();
  if (!list) return;
  const now = Date.now();

  const copyName = `${list.name} (cópia)`.slice(0, 60);
  const copy = {
    id: generateId("lst"),
    ownerId: cloud.user ? cloud.user.uid : null,
    name: copyName,
    isPublicView: false,
    sharedWithEmails: [],
    createdAt: now,
    updatedAt: now,
    items: list.items.map((it) => ({
      id: generateId("itm"),
      text: it.text,
      category: it.category,
      checked: false,
      qty: normalizeQty(it.qty)
    }))
  };

  state.lists.push(copy);
  state.activeListId = copy.id;
  saveLocalState();
  pushListToCloudImmediate(copy, { isCreate: true });
  renderAll();
  showToast(`Lista duplicada como "${copyName}".`, "success");
}

function deleteActiveList() {
  const active = getActiveList();
  if (!active || !isCurrentListOwner(active)) return;
  if (countOwnedLists() <= 1) {
    showToast("Mantenha pelo menos uma lista própria ativa.", "warning");
    return;
  }

  const idx = state.lists.findIndex((l) => l.id === active.id);
  state.lists.splice(idx, 1);

  const next = state.lists[Math.max(0, idx - 1)];
  state.activeListId = next.id;
  saveLocalState();
  deleteListFromCloud(active.id);
  renderAll();
  showToast(`Lista "${active.name}" excluída.`, "info");
}

/* ==========================================================================
   10. RENDERIZAÇÃO DA INTERFACE
   ========================================================================== */
function renderTabs() {
  const frag = document.createDocumentFragment();
  const active = getActiveList();

  const tabsSource = state.readonlyList ? [state.readonlyList, ...state.lists] : state.lists;

  tabsSource.forEach((list) => {
    const isActive = Boolean(active && list.id === active.id);
    const isEditable = isActive && isCurrentListOwner(list);
    const pill = document.createElement("div");
    pill.className = `tab-pill${isActive ? " is-active" : ""}${isEditable ? " is-editable" : ""}`;

    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "tab-btn";
    btn.setAttribute("role", "tab");
    btn.setAttribute("aria-selected", String(isActive));
    btn.dataset.listId = list.id;
    btn.textContent = list.name;
    pill.appendChild(btn);

    if (isEditable) {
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

  // Esconde botão "+" se usuário logado não for o administrador
  dom.btnNewList.hidden = Boolean(cloud.user && !isOwnerAdminUser());
}

function renderSummaryAndControls() {
  const list = getActiveList();
  const total = list ? list.items.length : 0;
  const completed = list ? list.items.filter((i) => i.checked).length : 0;
  const percent = total > 0 ? Math.round((completed / total) * 100) : 0;
  const isComplete = total > 0 && completed === total;

  dom.activeListTitle.textContent = list ? list.name : "CheckSync";
  dom.offlinePill.hidden = navigator.onLine;

  const isSharedWithMe = Boolean(
    list && !state.readonlyList && cloud.user && list.ownerId && list.ownerId !== cloud.user.uid
  );
  const invitedCount = list && Array.isArray(list.sharedWithEmails) ? list.sharedWithEmails.length : 0;
  const isPublic = Boolean(list && list.isPublicView);
  const isSharedByMe = Boolean(list && !state.readonlyList && (isPublic || invitedCount > 0));

  if (state.readonlyList) {
    dom.sharedListBadge.hidden = false;
    dom.sharedListBadge.textContent = "Somente leitura";
  } else if (isSharedWithMe) {
    dom.sharedListBadge.hidden = false;
    dom.sharedListBadge.textContent = "Compartilhada";
  } else if (isPublic && invitedCount > 0) {
    dom.sharedListBadge.hidden = false;
    dom.sharedListBadge.textContent = `Público · ${invitedCount}`;
  } else if (isPublic) {
    dom.sharedListBadge.hidden = false;
    dom.sharedListBadge.textContent = "Link público";
  } else if (invitedCount > 0) {
    dom.sharedListBadge.hidden = false;
    dom.sharedListBadge.textContent = `${invitedCount} ${invitedCount === 1 ? "convidado" : "convidados"}`;
  } else {
    dom.sharedListBadge.hidden = true;
  }

  dom.btnShare.classList.toggle("is-active", isSharedByMe);
  // Só exibe o atalho rápido 🔗 no topo quando a lista já estiver compartilhada
  dom.btnCopyLink.hidden = !(isSharedByMe || isSharedWithMe || state.readonlyList);

  const itemWord = total === 1 ? "item" : "itens";
  dom.progressText.textContent = `${completed} / ${total} ${itemWord}`;
  dom.progressText.classList.toggle("is-complete", isComplete);

  dom.progressBarFill.style.width = `${percent}%`;
  dom.progressBarFill.classList.toggle("is-complete", isComplete);
  dom.progressBarContainer.setAttribute("aria-valuenow", String(percent));

  dom.toggleHideCompleted.checked = state.hideCompleted;
  dom.btnSortPending.setAttribute("aria-pressed", String(state.sortPendingFirst));
  dom.btnReorderMode.setAttribute("aria-pressed", String(state.reorderMode));

  const catsCount = getActiveCategoryNames(list).length;
  const allCollapsed = areAllCategoriesCollapsed(list);
  dom.btnToggleCollapseAll.hidden = catsCount === 0;
  dom.btnToggleCollapseAll.setAttribute("aria-pressed", String(allCollapsed));
  const collapseLabel = allCollapsed ? "Expandir todas as categorias" : "Recolher todas as categorias";
  dom.btnToggleCollapseAll.setAttribute("aria-label", collapseLabel);
  dom.btnToggleCollapseAll.title = collapseLabel;
  dom.btnToggleCollapseAll.innerHTML = allCollapsed
    ? `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="7 15 12 20 17 15"></polyline><polyline points="7 9 12 4 17 9"></polyline></svg>`
    : `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="7 20 12 15 17 20"></polyline><polyline points="7 4 12 9 17 4"></polyline></svg>`;

  const readonly = isReadonlyMode();
  dom.btnReorderMode.hidden = readonly;
  dom.readonlyBanner.hidden = !readonly;
  dom.completeBanner.hidden = !(isComplete && !readonly);
  dom.btnAddItem.disabled = readonly;
  dom.btnResetList.disabled = readonly;
  dom.btnAddItem.style.opacity = readonly ? "0.45" : "";
  dom.btnResetList.style.opacity = readonly ? "0.45" : "";
}

function renderChecklist() {
  const list = getActiveList();
  const readonly = isReadonlyMode();
  dom.checklistContainer.innerHTML = "";

  if (state.isLoadingCloudList) {
    const wrap = document.createElement("div");
    wrap.className = "empty-state";
    wrap.setAttribute("role", "status");
    const spinner = document.createElement("div");
    spinner.className = "loading-spinner";
    spinner.setAttribute("aria-hidden", "true");
    const h3 = document.createElement("h3");
    h3.className = "empty-title";
    h3.textContent = "Carregando lista...";
    const p = document.createElement("p");
    p.className = "empty-text";
    p.textContent = "Conectando à nuvem para sincronizar os itens.";
    wrap.append(spinner, h3, p);
    dom.checklistContainer.appendChild(wrap);
    return;
  }

  if (!list) {
    dom.checklistContainer.appendChild(
      createEmptyState({
        icon: "list",
        title: "Nenhuma lista disponível",
        text: cloud.user
          ? "Nenhuma lista compartilhada com sua conta no momento."
          : "Crie sua primeira lista para começar.",
        ctaLabel: !cloud.user || isOwnerAdminUser() ? "+ Nova lista" : null,
        onCta: !cloud.user || isOwnerAdminUser() ? () => openListModal("create") : null
      })
    );
    return;
  }

  if (list.items.length === 0) {
    dom.checklistContainer.appendChild(
      createEmptyState({
        icon: "list",
        title: "Sua lista está vazia",
        text: readonly
          ? "Esta lista compartilhada ainda não possui itens."
          : "Adicione o primeiro item para organizar sua viagem ou rotina.",
        ctaLabel: readonly ? null : "+ Adicionar item",
        onCta: readonly ? null : () => openItemModal()
      })
    );
    return;
  }

  const query = normalizeSearch(state.searchQuery);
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
  const showReorder = state.reorderMode && !readonly && !query;

  visibleGroups.forEach(([categoryName, group], groupIdx) => {
    const isCollapsed = !query && Boolean(state.collapsedCategories[getCategoryKey(list.id, categoryName)]);

    const card = document.createElement("section");
    card.className = `category-card${isCollapsed ? " is-collapsed" : ""}`;
    card.setAttribute("aria-label", `Categoria ${categoryName}`);

    const headerBtn = document.createElement("button");
    headerBtn.type = "button";
    headerBtn.className = "category-header-btn";
    headerBtn.dataset.action = "toggle-category";
    headerBtn.dataset.category = categoryName;
    headerBtn.setAttribute("aria-expanded", String(!isCollapsed));

    const headerLeft = document.createElement("span");
    headerLeft.className = "category-header-left";
    headerLeft.innerHTML = `
      <svg class="category-chevron" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <polyline points="6 9 12 15 18 9"></polyline>
      </svg>
    `;

    const title = document.createElement("h3");
    title.className = "category-title";
    title.textContent = categoryName;
    headerLeft.appendChild(title);

    const count = document.createElement("span");
    count.className = `category-count${group.completed === group.total ? " is-done" : ""}`;
    count.textContent = `${group.completed}/${group.total}`;

    headerBtn.append(headerLeft, count);

    let headerContainer = headerBtn;
    if (showReorder && visibleGroups.length > 1) {
      const rowWrap = document.createElement("div");
      rowWrap.className = "category-header-row";

      const catArrows = document.createElement("div");
      catArrows.className = "reorder-btns";

      const upBtn = document.createElement("button");
      upBtn.type = "button";
      upBtn.className = "reorder-btn";
      upBtn.dataset.action = "move-cat-up";
      upBtn.dataset.category = categoryName;
      upBtn.disabled = groupIdx === 0;
      upBtn.setAttribute("aria-label", `Mover categoria ${categoryName} para cima`);
      upBtn.textContent = "↑";

      const downBtn = document.createElement("button");
      downBtn.type = "button";
      downBtn.className = "reorder-btn";
      downBtn.dataset.action = "move-cat-down";
      downBtn.dataset.category = categoryName;
      downBtn.disabled = groupIdx === visibleGroups.length - 1;
      downBtn.setAttribute("aria-label", `Mover categoria ${categoryName} para baixo`);
      downBtn.textContent = "↓";

      catArrows.append(upBtn, downBtn);
      rowWrap.append(headerBtn, catArrows);
      headerContainer = rowWrap;
    }

    const ul = document.createElement("ul");
    ul.className = "item-list";

    const itemsToRender =
      state.sortPendingFirst && !showReorder
        ? [...group.visibleItems].sort((a, b) => Number(a.checked) - Number(b.checked))
        : group.visibleItems;

    itemsToRender.forEach((item, itemIdx) => {
      const li = document.createElement("li");
      li.className = `checklist-item${item.checked ? " is-checked" : ""}`;
      li.dataset.itemId = item.id;

      const checkBtn = document.createElement("button");
      checkBtn.type = "button";
      checkBtn.className = "item-check-btn";
      checkBtn.dataset.action = "toggle";
      checkBtn.disabled = readonly;
      checkBtn.setAttribute("role", "checkbox");
      checkBtn.setAttribute("aria-checked", String(Boolean(item.checked)));
      checkBtn.setAttribute("aria-label", `${item.checked ? "Desmarcar" : "Marcar"} ${item.text}`);
      checkBtn.innerHTML = `
        <span class="checkbox-visual" aria-hidden="true">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">
            <polyline points="20 6 9 17 4 12"></polyline>
          </svg>
        </span>
      `;

      const labelBtn = document.createElement("button");
      labelBtn.type = "button";
      labelBtn.className = "item-label-btn";
      labelBtn.dataset.action = "toggle";
      labelBtn.disabled = readonly;
      labelBtn.textContent = item.text;

      li.append(checkBtn, labelBtn);

      const qty = normalizeQty(item.qty);
      if (qty > 1) {
        const qtyBadge = document.createElement("span");
        qtyBadge.className = "item-qty-badge";
        qtyBadge.textContent = `×${qty}`;
        qtyBadge.setAttribute("aria-label", `Quantidade ${qty}`);
        li.appendChild(qtyBadge);
      }

      if (showReorder) {
        const itemArrows = document.createElement("div");
        itemArrows.className = "reorder-btns";

        const upItem = document.createElement("button");
        upItem.type = "button";
        upItem.className = "reorder-btn";
        upItem.dataset.action = "move-item-up";
        upItem.disabled = itemIdx === 0;
        upItem.setAttribute("aria-label", `Mover ${item.text} para cima`);
        upItem.textContent = "↑";

        const downItem = document.createElement("button");
        downItem.type = "button";
        downItem.className = "reorder-btn";
        downItem.dataset.action = "move-item-down";
        downItem.disabled = itemIdx === itemsToRender.length - 1;
        downItem.setAttribute("aria-label", `Mover ${item.text} para baixo`);
        downItem.textContent = "↓";

        itemArrows.append(upItem, downItem);
        li.appendChild(itemArrows);
      } else if (!readonly) {
        const actionsWrap = document.createElement("div");
        actionsWrap.className = "item-row-actions";

        const editBtn = document.createElement("button");
        editBtn.type = "button";
        editBtn.className = "item-action-btn";
        editBtn.dataset.action = "edit";
        editBtn.setAttribute("aria-label", `Editar ${item.text}`);
        editBtn.title = "Editar item";
        editBtn.innerHTML = `
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"></path>
          </svg>
        `;

        const delBtn = document.createElement("button");
        delBtn.type = "button";
        delBtn.className = "item-action-btn item-delete-btn";
        delBtn.dataset.action = "delete";
        delBtn.setAttribute("aria-label", `Remover ${item.text}`);
        delBtn.title = "Remover item";
        delBtn.innerHTML = `
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M3 6h18"></path>
            <path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"></path>
            <path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"></path>
          </svg>
        `;

        actionsWrap.append(editBtn, delBtn);
        li.appendChild(actionsWrap);
      }

      ul.appendChild(li);
    });

    card.append(headerContainer, ul);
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
    iconEl.innerHTML = `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg>`;
  } else if (icon === "search") {
    iconEl.innerHTML = `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line></svg>`;
  } else {
    iconEl.innerHTML = `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="8" y1="6" x2="21" y2="6"></line><line x1="8" y1="12" x2="21" y2="12"></line><line x1="8" y1="18" x2="21" y2="18"></line><line x1="3" y1="6" x2="3.01" y2="6"></line><line x1="3" y1="12" x2="3.01" y2="12"></line><line x1="3" y1="18" x2="3.01" y2="18"></line></svg>`;
  }

  const h3 = document.createElement("h3");
  h3.className = "empty-title";
  h3.textContent = title;

  const p = document.createElement("p");
  p.className = "empty-text";
  p.textContent = text;

  wrapper.append(iconEl, h3, p);

  if (ctaLabel && typeof onCta === "function") {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "btn-secondary empty-cta";
    btn.textContent = ctaLabel;
    btn.addEventListener("click", onCta);
    wrapper.appendChild(btn);
  }

  return wrapper;
}

function renderAll() {
  renderTabs();
  renderSummaryAndControls();
  renderChecklist();
}

/* ==========================================================================
   11. MODAIS / BOTTOM SHEETS
   ========================================================================== */
const modalFocusReturnMap = new WeakMap();

function getVisibleModals() {
  return [
    dom.modalItem,
    dom.modalList,
    dom.modalShare,
    dom.modalReset,
    dom.modalDeleteList,
    dom.modalAccount
  ].filter((m) => m && !m.hidden);
}

function getFocusableElements(container) {
  return Array.from(
    container.querySelectorAll(
      'button:not([disabled]):not([hidden]), input:not([disabled]):not([type="hidden"]):not([hidden]), [tabindex]:not([tabindex="-1"])'
    )
  ).filter((el) => el.offsetParent !== null);
}

function openModal(modalEl) {
  if (document.activeElement instanceof HTMLElement) {
    modalFocusReturnMap.set(modalEl, document.activeElement);
  }
  modalEl.hidden = false;
  document.body.style.overflow = "hidden";
}

function closeModal(modalEl) {
  modalEl.hidden = true;
  if (getVisibleModals().length === 0) {
    document.body.style.overflow = "";
  }
  const returnFocusTo = modalFocusReturnMap.get(modalEl);
  modalFocusReturnMap.delete(modalEl);
  if (returnFocusTo && returnFocusTo.isConnected) {
    returnFocusTo.focus({ preventScroll: true });
  }
}

function openItemModal(itemToEdit = null) {
  if (!canEditItems()) return;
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

  state.editingQty = normalizeQty(itemToEdit?.qty);
  dom.itemQtyValue.textContent = String(state.editingQty);

  dom.modalItemTitle.textContent = itemToEdit ? "Editar Item" : "Novo Item";
  dom.btnSaveItem.textContent = itemToEdit ? "Salvar" : "Adicionar";
  dom.btnSaveAddAnother.hidden = Boolean(itemToEdit);
  const actionsRow = dom.formItem.querySelector(".modal-actions");
  if (actionsRow) {
    actionsRow.classList.toggle("modal-actions-3", !itemToEdit);
  }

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
  // Só abre o teclado automaticamente ao criar item novo; ao editar, mantém os botões visíveis
  if (!itemToEdit) {
    setTimeout(() => dom.itemNameInput.focus(), 60);
  }
}

function openListModal(mode) {
  state.listModalMode = mode;
  const active = getActiveList();

  if (mode === "manage" && active && isCurrentListOwner(active)) {
    dom.modalListTitle.textContent = `Editar "${active.name}"`;
    dom.listNameInput.value = active.name;
    dom.btnSaveList.textContent = "Salvar nome";
    dom.btnDuplicateList.querySelector("span").textContent = `Duplicar "${active.name}"`;
    dom.btnDeleteList.textContent = `Excluir "${active.name}"`;
    dom.listManageActions.hidden = Boolean(cloud.user && !isOwnerAdminUser());
    dom.listDangerZone.hidden = countOwnedLists() <= 1;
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
   12. EVENTOS
   ========================================================================== */
function bindEvents() {
  dom.listTabs.addEventListener("click", (e) => {
    if (e.target.closest('[data-action="edit-active-list"]')) {
      openListModal("manage");
      return;
    }
    const tab = e.target.closest(".tab-btn");
    if (tab?.dataset.listId) {
      if (state.readonlyList && tab.dataset.listId === state.readonlyList.id) return;
      switchActiveList(tab.dataset.listId);
    }
  });

  dom.btnShare.addEventListener("click", openShareModal);
  dom.btnCopyLink.addEventListener("click", handleCopyCurrentLink);
  dom.btnCopyShareLink.addEventListener("click", handleCopyCurrentLink);

  dom.btnAuth.addEventListener("click", () => {
    renderAuthUI();
    openModal(dom.modalAccount);
  });
  dom.btnGoogleSignIn.addEventListener("click", handleGoogleSignIn);
  dom.btnShareSignin.addEventListener("click", handleGoogleSignIn);
  dom.btnReadonlySignin.addEventListener("click", handleGoogleSignIn);
  dom.btnGoogleSignOut.addEventListener("click", handleGoogleSignOut);

  dom.btnNewList.addEventListener("click", () => openListModal("create"));

  // Toggle visualização pública
  dom.togglePublicView.addEventListener("change", async (e) => {
    const list = getActiveList();
    if (!list || !isCurrentListOwner(list)) return;
    const wasPublic = Boolean(list.isPublicView);
    list.isPublicView = e.target.checked;
    list.updatedAt = Math.max(Number(list.createdAt) || Date.now(), Date.now());
    saveLocalState();
    await pushListToCloudImmediate(list, { removePublicMirror: wasPublic && !list.isPublicView });
    renderSummaryAndControls();
    showToast(
      list.isPublicView
        ? "Visualização pública ativada! Quem tiver o link pode ver sem login."
        : "Visualização pública desativada.",
      "success"
    );
  });

  // Convidar e-mail Google
  dom.formInviteEmail.addEventListener("submit", async (e) => {
    e.preventDefault();
    const list = getActiveList();
    if (!list || !isCurrentListOwner(list)) return;

    const email = dom.inviteEmailInput.value.trim().toLowerCase();
    if (!isValidEmailFormat(email)) {
      showToast("Digite um e-mail válido (ex.: nome@gmail.com).", "warning");
      return;
    }
    if (cloud.user?.email && email === cloud.user.email.toLowerCase()) {
      showToast("Você já é o dono desta lista.", "info");
      return;
    }

    list.sharedWithEmails = Array.isArray(list.sharedWithEmails) ? list.sharedWithEmails : [];
    if (list.sharedWithEmails.includes(email)) {
      showToast("Este e-mail já está convidado.", "info");
      return;
    }
    if (list.sharedWithEmails.length >= 25) {
      showToast("Limite de 25 convidados por lista atingido.", "warning");
      return;
    }

    list.sharedWithEmails.push(email);
    dom.inviteEmailInput.value = "";
    list.updatedAt = Math.max(Number(list.createdAt) || Date.now(), Date.now());
    saveLocalState();
    renderInvitedEmails(list);
    renderSummaryAndControls();
    await pushListToCloudImmediate(list);
    showToast(`${email} convidado para editar esta lista!`, "success");
  });

  // Remover e-mail convidado
  dom.invitedEmailsList.addEventListener("click", async (e) => {
    const btn = e.target.closest("[data-remove-email]");
    if (!btn) return;
    const list = getActiveList();
    if (!list || !isCurrentListOwner(list)) return;

    const email = btn.dataset.removeEmail;
    list.sharedWithEmails = (list.sharedWithEmails || []).filter((em) => em !== email);
    list.updatedAt = Math.max(Number(list.createdAt) || Date.now(), Date.now());
    saveLocalState();
    renderInvitedEmails(list);
    renderSummaryAndControls();
    await pushListToCloudImmediate(list);
    showToast(`Acesso de ${email} removido.`, "info");
  });

  dom.toggleHideCompleted.addEventListener("change", (e) => {
    state.hideCompleted = e.target.checked;
    if (state.hideCompleted && state.reorderMode) {
      state.reorderMode = false;
    }
    saveLocalState();
    renderAll();
  });

  dom.btnSortPending.addEventListener("click", () => {
    state.sortPendingFirst = !state.sortPendingFirst;
    if (state.sortPendingFirst) state.reorderMode = false;
    saveLocalState();
    renderAll();
  });

  dom.btnReorderMode.addEventListener("click", () => {
    state.reorderMode = !state.reorderMode;
    if (state.reorderMode) {
      state.sortPendingFirst = false;
      state.hideCompleted = false;
      saveLocalState();
    }
    renderAll();
  });

  dom.btnToggleCollapseAll.addEventListener("click", toggleAllCategoriesCollapsed);

  let searchTimer = null;
  dom.searchInput.addEventListener("input", (e) => {
    state.searchQuery = e.target.value;
    dom.btnClearSearch.hidden = state.searchQuery.length === 0;
    if (searchTimer) clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      searchTimer = null;
      renderChecklist();
    }, SEARCH_DEBOUNCE_MS);
  });

  dom.btnClearSearch.addEventListener("click", () => {
    if (searchTimer) {
      clearTimeout(searchTimer);
      searchTimer = null;
    }
    state.searchQuery = "";
    dom.searchInput.value = "";
    dom.btnClearSearch.hidden = true;
    renderChecklist();
    dom.searchInput.focus();
  });

  dom.checklistContainer.addEventListener("click", (e) => {
    const actionEl = e.target.closest("[data-action]");
    if (!actionEl) return;

    const action = actionEl.dataset.action;

    if (action === "toggle-category") {
      toggleCategoryCollapsed(actionEl.dataset.category);
      return;
    }
    if (action === "move-cat-up") {
      moveCategory(actionEl.dataset.category, -1);
      return;
    }
    if (action === "move-cat-down") {
      moveCategory(actionEl.dataset.category, 1);
      return;
    }

    if (!canEditItems()) return;

    const itemEl = actionEl.closest(".checklist-item");
    const itemId = itemEl?.dataset.itemId;
    if (!itemId) return;

    if (action === "toggle") {
      toggleItemChecked(itemId);
    } else if (action === "edit") {
      const list = getActiveList();
      const item = list?.items.find((it) => it.id === itemId);
      if (item) openItemModal(item);
    } else if (action === "delete") {
      deleteItemWithUndo(itemId);
    } else if (action === "move-item-up") {
      moveItemInCategory(itemId, -1);
    } else if (action === "move-item-down") {
      moveItemInCategory(itemId, 1);
    }
  });

  dom.btnAddItem.addEventListener("click", () => {
    if (!canEditItems()) return;
    openItemModal();
  });

  dom.btnResetList.addEventListener("click", () => {
    if (!canEditItems()) return;
    const list = getActiveList();
    if (!list || list.items.length === 0) {
      showToast("Não há itens para resetar nesta lista.", "info");
      return;
    }
    openModal(dom.modalReset);
  });

  dom.btnCompleteReset.addEventListener("click", () => {
    if (!canEditItems()) return;
    openModal(dom.modalReset);
  });

  dom.btnQtyMinus.addEventListener("click", () => {
    state.editingQty = Math.max(1, state.editingQty - 1);
    dom.itemQtyValue.textContent = String(state.editingQty);
  });

  dom.btnQtyPlus.addEventListener("click", () => {
    state.editingQty = Math.min(99, state.editingQty + 1);
    dom.itemQtyValue.textContent = String(state.editingQty);
  });

  const submitItemForm = ({ keepOpen = false } = {}) => {
    const name = dom.itemNameInput.value.trim();
    if (!name) {
      showToast("Digite o nome do item.", "warning");
      dom.itemNameInput.focus();
      return;
    }
    upsertItem({
      id: dom.itemIdInput.value || null,
      text: name,
      category: dom.itemCategoryInput.value,
      qty: state.editingQty
    });
    if (keepOpen) {
      dom.itemNameInput.value = "";
      state.editingQty = 1;
      dom.itemQtyValue.textContent = "1";
      dom.itemNameInput.focus();
    } else {
      closeModal(dom.modalItem);
    }
  };

  dom.formItem.addEventListener("submit", (e) => {
    e.preventDefault();
    submitItemForm({ keepOpen: false });
  });

  dom.btnSaveAddAnother.addEventListener("click", () => {
    submitItemForm({ keepOpen: true });
  });

  dom.itemCategoryInput.addEventListener("input", () => {
    const val = dom.itemCategoryInput.value.trim().toLowerCase();
    dom.categorySuggestions.querySelectorAll(".chip-btn").forEach((c) => {
      c.classList.toggle("is-active", c.textContent.toLowerCase() === val);
    });
  });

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

  dom.btnDuplicateList.addEventListener("click", () => {
    closeModal(dom.modalList);
    duplicateActiveList();
  });

  dom.btnDeleteList.addEventListener("click", () => {
    const active = getActiveList();
    if (!active) return;
    closeModal(dom.modalList);
    dom.modalDeleteListTitle.textContent = `Excluir "${active.name}"?`;
    dom.modalDeleteListDesc.textContent = `Tem certeza que deseja excluir a lista "${active.name}" permanentemente? Esta ação não pode ser desfeita.`;
    openModal(dom.modalDeleteList);
  });

  dom.btnConfirmDeleteList.addEventListener("click", () => {
    closeModal(dom.modalDeleteList);
    deleteActiveList();
  });

  dom.btnConfirmReset.addEventListener("click", () => {
    closeModal(dom.modalReset);
    resetActiveList();
  });

  document.querySelectorAll("[data-close-modal]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const target = document.getElementById(btn.dataset.closeModal);
      if (target) closeModal(target);
    });
  });

  [dom.modalItem, dom.modalList, dom.modalShare, dom.modalReset, dom.modalDeleteList, dom.modalAccount].forEach((modal) => {
    modal.addEventListener("click", (e) => {
      if (e.target === modal) closeModal(modal);
    });
  });

  document.addEventListener("keydown", (e) => {
    const visibleModals = getVisibleModals();
    if (visibleModals.length === 0) return;
    const topModal = visibleModals[visibleModals.length - 1];

    if (e.key === "Escape") {
      closeModal(topModal);
      return;
    }

    if (e.key === "Tab") {
      const focusables = getFocusableElements(topModal);
      if (focusables.length === 0) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }
  });

  const handleNetworkChange = () => {
    renderAuthUI();
    renderSummaryAndControls();
    if (navigator.onLine) {
      flushPendingCloudWrites();
    }
  };
  window.addEventListener("online", handleNetworkChange);
  window.addEventListener("offline", handleNetworkChange);
  window.addEventListener("pagehide", flushPendingCloudWrites);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") {
      flushPendingCloudWrites();
    }
  });
}

/* ==========================================================================
   13. SERVICE WORKER (PWA) & DICA DE INSTALAÇÃO NO iOS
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
    } catch {}
  });
}

function setupPwaInstallPrompt() {
  const banner = document.getElementById("pwa-install-banner");
  const installBtn = document.getElementById("btn-pwa-install");
  const dismissBtn = document.getElementById("btn-dismiss-pwa-banner");
  if (!banner || !installBtn || !dismissBtn) return;

  const isStandalone =
    window.navigator.standalone === true ||
    window.matchMedia?.("(display-mode: standalone)").matches;
  if (isStandalone) return;

  let deferredPrompt = null;

  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferredPrompt = e;
    let dismissed = false;
    try {
      dismissed = localStorage.getItem("checksync_pwa_banner_dismissed") === "1";
    } catch {}
    if (!dismissed) {
      banner.hidden = false;
    }
  });

  installBtn.addEventListener("click", async () => {
    if (!deferredPrompt) return;
    deferredPrompt.prompt();
    const choice = await deferredPrompt.userChoice;
    deferredPrompt = null;
    banner.hidden = true;
    if (choice?.outcome === "accepted") {
      showToast("CheckSync instalado na tela inicial!", "success");
    }
  });

  dismissBtn.addEventListener("click", () => {
    banner.hidden = true;
    try {
      localStorage.setItem("checksync_pwa_banner_dismissed", "1");
    } catch {}
  });

  window.addEventListener("appinstalled", () => {
    deferredPrompt = null;
    banner.hidden = true;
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

  const hadController = Boolean(navigator.serviceWorker.controller);
  let isReloading = false;

  // Recarrega automaticamente quando uma nova versão do Service Worker assume o controle
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (!hadController || isReloading) return;
    isReloading = true;
    window.location.reload();
  });

  window.addEventListener("load", async () => {
    try {
      const reg = await navigator.serviceWorker.register("./sw.js", {
        scope: "./",
        updateViaCache: "none"
      });
      // Verifica se há nova versão ao voltar para o app (PWA aberto da tela inicial)
      document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "visible") {
          reg.update().catch(() => {});
        }
      });
    } catch {}
  });
}

/* ==========================================================================
   14. INICIALIZAÇÃO
   ========================================================================== */
function init() {
  const params = new URLSearchParams(window.location.search);
  const requested = params.get("list");
  if (requested && /^[a-zA-Z0-9_-]{1,64}$/.test(requested.trim())) {
    cloud.requestedListId = requested.trim();
    state.isLoadingCloudList = true;
  }

  loadLocalState();
  bindEvents();
  setupPwaInstallPrompt();
  setupIosInstallBanner();
  registerServiceWorker();
  renderAll();
  renderAuthUI();
  initFirebaseCloud();
}

init();
