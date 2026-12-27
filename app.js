/**
 * CheckSync — Checklist Reutilizável de Viagem e Trabalho
 * Arquitetura: ES Modules puro (sem build), localStorage + Firebase Firestore v10+ via CDN.
 */

/* ==========================================================================
   1. CONFIGURAÇÃO DO FIREBASE (COLE SUAS CREDENCIAIS AQUI)
   --------------------------------------------------------------------------
   Para habilitar colaboração em tempo real (?id=CODIGO):
   1. Crie um projeto em https://console.firebase.google.com/
   2. Ative o Cloud Firestore e aplique as regras recomendadas no final deste arquivo.
   3. Em Configurações do Projeto -> Seus apps -> Web, copie o objeto firebaseConfig abaixo.
   Se deixado com valores padrão/vazios, o app opera 100% offline/local sem erros.
   ========================================================================== */
const firebaseConfig = {
  apiKey: "",
  authDomain: "",
  projectId: "",
  storageBucket: "",
  messagingSenderId: "",
  appId: ""
};

const FIREBASE_CDN_VERSION = "10.14.1";
const STORAGE_KEY = "checksync_state_v1";
const WRITE_DEBOUNCE_MS = 350;
const CLIENT_ID = `cli_${Math.random().toString(36).slice(2, 10)}`;

/* ==========================================================================
   2. TEMPLATES PADRÃO (MODO LOCAL)
   ========================================================================== */
function createDefaultLists() {
  const now = Date.now();
  return [
    {
      id: "tpl-viagem",
      cloudId: null,
      name: "Viagem de Fim de Semana",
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
      cloudId: null,
      name: "Revisão do Carro",
      updatedAt: now,
      items: [
        { id: "c1", text: "Calibrar pneus (incluindo estepe)", category: "Fluidos & Pneus", checked: false },
        { id: "c2", text: "Conferir nível de óleo e água do radiador", category: "Fluidos & Pneus", checked: false },
        { id: "c3", text: "Completar água do limpador de para-brisa", category: "Fluidos & Pneus", checked: false },
        { id: "c4", text: "Testar faróis, setas e luz de freio", category: "Segurança", checked: false },
        { id: "c5", text: "Verificar triângulo, macaco e chave de roda", category: "Segurança", checked: false },
        { id: "c6", text: "CRLV digital / físico e CNH em dia", category: "Documentação", checked: false },
        { id: "c7", text: "Contato do seguro / assistência 24h", category: "Documentação", checked: false },
        { id: "c8", text: "Suporte de celular e cabo carregador veicular", category: "Conforto", checked: false }
      ]
    }
  ];
}

/* ==========================================================================
   3. ESTADO DA APLICAÇÃO
   ========================================================================== */
const state = {
  lists: [],
  activeListId: null,
  hideCompleted: false,
  syncStatus: "local", // 'local' | 'synced' | 'saving' | 'offline' | 'error'
  listModalMode: "create" // 'create' | 'manage'
};

// Estado interno da sincronização Firestore
const cloud = {
  ready: false,
  initPromise: null,
  db: null,
  api: null, // { doc, onSnapshot, setDoc, getDoc }
  unsubscribe: null,
  activeCloudId: null,
  writeTimer: null,
  isApplyingRemote: false,
  lastSyncedHash: ""
};

/* ==========================================================================
   4. REFERÊNCIAS DO DOM
   ========================================================================== */
const dom = {
  syncStatus: document.getElementById("sync-status"),
  syncStatusLabel: document.getElementById("sync-status-label"),
  btnShare: document.getElementById("btn-share"),
  listTabs: document.getElementById("list-tabs"),
  btnManageList: document.getElementById("btn-manage-list"),
  btnNewList: document.getElementById("btn-new-list"),
  progressText: document.getElementById("progress-text"),
  progressBarContainer: document.getElementById("progress-bar-container"),
  progressBarFill: document.getElementById("progress-bar-fill"),
  toggleHideCompleted: document.getElementById("toggle-hide-completed"),
  checklistContainer: document.getElementById("checklist-container"),
  btnAddItem: document.getElementById("btn-add-item"),
  btnResetList: document.getElementById("btn-reset-list"),

  // Modais
  modalItem: document.getElementById("modal-item"),
  modalItemTitle: document.getElementById("modal-item-title"),
  formItem: document.getElementById("form-item"),
  itemIdInput: document.getElementById("item-id-input"),
  itemNameInput: document.getElementById("item-name-input"),
  itemCategoryInput: document.getElementById("item-category-input"),
  categorySuggestions: document.getElementById("category-suggestions"),
  btnSaveItem: document.getElementById("btn-save-item"),

  modalList: document.getElementById("modal-list"),
  modalListTitle: document.getElementById("modal-list-title"),
  formList: document.getElementById("form-list"),
  listNameInput: document.getElementById("list-name-input"),
  listDangerZone: document.getElementById("list-danger-zone"),
  btnDeleteList: document.getElementById("btn-delete-list"),
  btnSaveList: document.getElementById("btn-save-list"),

  modalReset: document.getElementById("modal-reset"),
  btnConfirmReset: document.getElementById("btn-confirm-reset"),

  modalShare: document.getElementById("modal-share"),
  shareLinkInput: document.getElementById("share-link-input"),
  btnCopyShareModal: document.getElementById("btn-copy-share-modal"),

  toastContainer: document.getElementById("toast-container")
};

/* ==========================================================================
   5. UTILITÁRIOS
   ========================================================================== */
function generateId(prefix = "id") {
  if (window.crypto?.randomUUID) {
    return `${prefix}_${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

function generateCloudCode(length = 8) {
  // Alfabeto sem caracteres ambíguos (0, O, I, l, 1)
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789abcdefghjkmnpqrstuvwxyz";
  const bytes = new Uint8Array(length);
  if (window.crypto?.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < length; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  return Array.from(bytes, (b) => chars[b % chars.length]).join("");
}

function sanitizeCode(raw) {
  if (!raw) return null;
  const cleaned = String(raw).trim().replace(/[^a-zA-Z0-9_-]/g, "");
  return cleaned.length >= 4 && cleaned.length <= 40 ? cleaned : null;
}

function normalizeCategory(cat) {
  const trimmed = (cat || "").trim();
  return trimmed || "Geral";
}

function getActiveList() {
  return state.lists.find((l) => l.id === state.activeListId) || state.lists[0] || null;
}

function serializeListForSync(list) {
  return JSON.stringify({
    name: list.name,
    items: list.items.map((it) => ({
      id: it.id,
      text: it.text,
      category: it.category,
      checked: Boolean(it.checked)
    }))
  });
}

function getShareUrl(cloudId) {
  const url = new URL(window.location.href);
  url.searchParams.set("id", cloudId);
  return url.toString();
}

function updateBrowserUrl(cloudId) {
  try {
    const url = new URL(window.location.href);
    if (cloudId) {
      url.searchParams.set("id", cloudId);
    } else {
      url.searchParams.delete("id");
    }
    window.history.replaceState({}, "", url.toString());
  } catch {
    // Ambientes com file:// podem restringir replaceState
  }
}

/* ==========================================================================
   6. TOASTS ACESSÍVEIS
   ========================================================================== */
function showToast(message, type = "info", duration = 3400) {
  const toast = document.createElement("div");
  toast.className = `toast toast-${type}`;
  toast.setAttribute("role", "status");
  toast.textContent = message;
  dom.toastContainer.appendChild(toast);

  const remove = () => {
    toast.classList.add("is-leaving");
    setTimeout(() => toast.remove(), 180);
  };

  setTimeout(remove, duration);
}

/* ==========================================================================
   7. PERSISTÊNCIA LOCAL (localStorage)
   ========================================================================== */
function loadLocalState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed.lists) && parsed.lists.length > 0) {
        state.lists = parsed.lists;
        state.activeListId = parsed.activeListId || parsed.lists[0].id;
        state.hideCompleted = Boolean(parsed.hideCompleted);
        return;
      }
    }
  } catch {
    // Fallback para templates padrão se o JSON estiver corrompido
  }

  state.lists = createDefaultLists();
  state.activeListId = state.lists[0].id;
  state.hideCompleted = false;
  saveLocalState();
}

function saveLocalState() {
  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        lists: state.lists,
        activeListId: state.activeListId,
        hideCompleted: state.hideCompleted
      })
    );
  } catch {
    showToast("Não foi possível salvar localmente (armazenamento cheio ou bloqueado).", "warning");
  }
}

/* ==========================================================================
   8. FIREBASE FIRESTORE v10+ (ES MODULES VIA CDN)
   ========================================================================== */
function isFirebaseConfigured() {
  const { apiKey, projectId } = firebaseConfig;
  if (!apiKey || !projectId) return false;
  const placeholders = ["SUA_API_KEY", "SEU_PROJECT_ID", "YOUR_API_KEY", "YOUR_PROJECT_ID"];
  return !placeholders.includes(apiKey.trim()) && !placeholders.includes(projectId.trim());
}

function setSyncStatus(status, customLabel = null) {
  state.syncStatus = status;
  const labels = {
    local: "Local",
    synced: "Sincronizado",
    saving: "Salvando...",
    offline: "Offline",
    error: "Erro de sincronização"
  };

  dom.syncStatus.className = `sync-badge sync-${status}`;
  dom.syncStatusLabel.textContent = customLabel || labels[status] || "Local";
}

async function ensureFirebaseInitialized() {
  if (!isFirebaseConfigured()) {
    return false;
  }
  if (cloud.ready) return true;
  if (cloud.initPromise) return cloud.initPromise;

  cloud.initPromise = (async () => {
    try {
      const [appMod, fsMod] = await Promise.all([
        import(`https://www.gstatic.com/firebasejs/${FIREBASE_CDN_VERSION}/firebase-app.js`),
        import(`https://www.gstatic.com/firebasejs/${FIREBASE_CDN_VERSION}/firebase-firestore.js`)
      ]);

      const app = appMod.initializeApp(firebaseConfig);
      cloud.db = fsMod.getFirestore(app);
      cloud.api = {
        doc: fsMod.doc,
        onSnapshot: fsMod.onSnapshot,
        setDoc: fsMod.setDoc,
        getDoc: fsMod.getDoc
      };
      cloud.ready = true;
      return true;
    } catch {
      cloud.initPromise = null;
      setSyncStatus("offline", "Offline (modo local)");
      showToast("Não foi possível conectar ao Firebase. Operando em modo local.", "warning");
      return false;
    }
  })();

  return cloud.initPromise;
}

function disconnectCloudListener() {
  if (cloud.unsubscribe) {
    cloud.unsubscribe();
    cloud.unsubscribe = null;
  }
  if (cloud.writeTimer) {
    clearTimeout(cloud.writeTimer);
    cloud.writeTimer = null;
  }
  cloud.activeCloudId = null;
  cloud.lastSyncedHash = "";
}

async function connectToCloudList(cloudId, { createIfMissing = false } = {}) {
  disconnectCloudListener();

  const ok = await ensureFirebaseInitialized();
  if (!ok) {
    setSyncStatus("local");
    return false;
  }

  cloud.activeCloudId = cloudId;
  setSyncStatus("saving", "Conectando...");

  const { doc, onSnapshot, getDoc, setDoc } = cloud.api;
  const docRef = doc(cloud.db, "listas", cloudId);

  try {
    // Verifica existência inicial para importar ou criar documento compartilhado
    const initialSnap = await getDoc(docRef);
    if (!initialSnap.exists()) {
      if (createIfMissing) {
        const current = getActiveList();
        if (current) {
          const payload = buildFirestorePayload(current);
          cloud.lastSyncedHash = serializeListForSync(current);
          await setDoc(docRef, payload, { merge: true });
        }
      } else {
        // Abre URL com ?id= de lista ainda não criada: cria lista vazia vinculada a esse código
        let existingLocal = state.lists.find((l) => l.cloudId === cloudId);
        if (!existingLocal) {
          existingLocal = {
            id: generateId("lst"),
            cloudId,
            name: `Lista ${cloudId.slice(0, 6)}`,
            updatedAt: Date.now(),
            items: []
          };
          state.lists.unshift(existingLocal);
          state.activeListId = existingLocal.id;
          saveLocalState();
        }
        const payload = buildFirestorePayload(existingLocal);
        cloud.lastSyncedHash = serializeListForSync(existingLocal);
        await setDoc(docRef, payload, { merge: true });
        showToast("Nova lista colaborativa iniciada com este código.", "info");
      }
    }
  } catch (err) {
    handleFirestoreError(err);
    return false;
  }

  // Listener em tempo real
  cloud.unsubscribe = onSnapshot(
    docRef,
    (snapshot) => {
      if (!snapshot.exists()) return;
      const data = snapshot.data();

      // Ignora eco imediato das próprias escritas pendentes ou idênticas
      if (snapshot.metadata?.hasPendingWrites) {
        return;
      }

      const incomingItems = Array.isArray(data.items)
        ? data.items.map((it) => ({
            id: String(it.id || generateId("itm")),
            text: String(it.text || "").slice(0, 120),
            category: normalizeCategory(it.category),
            checked: Boolean(it.checked)
          }))
        : [];

      const incomingName = String(data.name || "Lista Compartilhada").slice(0, 60);
      const incomingHash = JSON.stringify({
        name: incomingName,
        items: incomingItems
      });

      let targetList = state.lists.find((l) => l.cloudId === cloudId);
      if (!targetList) {
        targetList = {
          id: generateId("lst"),
          cloudId,
          name: incomingName,
          updatedAt: data.updatedAt || Date.now(),
          items: incomingItems
        };
        state.lists.unshift(targetList);
        state.activeListId = targetList.id;
      } else if (incomingHash !== cloud.lastSyncedHash || data.lastWriter !== CLIENT_ID) {
        cloud.isApplyingRemote = true;
        targetList.name = incomingName;
        targetList.items = incomingItems;
        targetList.updatedAt = data.updatedAt || Date.now();
        cloud.isApplyingRemote = false;
      }

      cloud.lastSyncedHash = incomingHash;
      saveLocalState();
      setSyncStatus(navigator.onLine ? "synced" : "offline");
      renderAll();
    },
    (err) => {
      handleFirestoreError(err);
    }
  );

  return true;
}

function buildFirestorePayload(list) {
  return {
    name: list.name,
    items: list.items.map((it) => ({
      id: it.id,
      text: it.text,
      category: normalizeCategory(it.category),
      checked: Boolean(it.checked)
    })),
    updatedAt: Date.now(),
    lastWriter: CLIENT_ID
  };
}

function scheduleCloudWrite(list) {
  if (!list || !list.cloudId || cloud.isApplyingRemote) return;
  if (!cloud.ready || !cloud.api || cloud.activeCloudId !== list.cloudId) return;

  const nextHash = serializeListForSync(list);
  if (nextHash === cloud.lastSyncedHash) return;

  setSyncStatus("saving");
  if (cloud.writeTimer) clearTimeout(cloud.writeTimer);

  cloud.writeTimer = setTimeout(async () => {
    cloud.writeTimer = null;
    if (!cloud.ready || !cloud.api || cloud.activeCloudId !== list.cloudId) return;

    try {
      const { doc, setDoc } = cloud.api;
      const docRef = doc(cloud.db, "listas", list.cloudId);
      const payload = buildFirestorePayload(list);
      cloud.lastSyncedHash = nextHash;
      await setDoc(docRef, payload, { merge: true });
      setSyncStatus(navigator.onLine ? "synced" : "offline");
    } catch (err) {
      handleFirestoreError(err);
    }
  }, WRITE_DEBOUNCE_MS);
}

function handleFirestoreError(err) {
  const code = err?.code || "";
  if (code === "permission-denied") {
    setSyncStatus("error", "Sem permissão");
    showToast("Permissão negada no Firestore. Verifique as regras de segurança.", "error", 4500);
  } else if (!navigator.onLine || code === "unavailable") {
    setSyncStatus("offline");
    showToast("Sem conexão. Alterações salvas localmente.", "warning");
  } else {
    setSyncStatus("error", "Erro na nuvem");
    showToast("Falha na sincronização com a nuvem. Usando cópia local.", "error");
  }
}

/* ==========================================================================
   9. MUTAÇÕES DE ESTADO (CRUD + PERSISTÊNCIA)
   ========================================================================== */
function commitActiveListChange() {
  const active = getActiveList();
  if (!active) return;
  active.updatedAt = Date.now();
  saveLocalState();
  scheduleCloudWrite(active);
  renderAll();
}

function switchActiveList(listId) {
  if (state.activeListId === listId) return;
  const next = state.lists.find((l) => l.id === listId);
  if (!next) return;

  state.activeListId = next.id;
  saveLocalState();

  if (next.cloudId) {
    updateBrowserUrl(next.cloudId);
    connectToCloudList(next.cloudId);
  } else {
    disconnectCloudListener();
    updateBrowserUrl(null);
    setSyncStatus("local");
  }

  renderAll();
}

function toggleItemChecked(itemId) {
  const list = getActiveList();
  if (!list) return;
  const item = list.items.find((it) => it.id === itemId);
  if (!item) return;
  item.checked = !item.checked;
  commitActiveListChange();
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
      showToast("Item atualizado.", "success", 2200);
    }
  } else {
    list.items.push({
      id: generateId("itm"),
      text: cleanText,
      category: cleanCategory,
      checked: false
    });
    showToast("Item adicionado.", "success", 2200);
  }

  commitActiveListChange();
}

function deleteItem(itemId) {
  const list = getActiveList();
  if (!list) return;
  const idx = list.items.findIndex((it) => it.id === itemId);
  if (idx === -1) return;
  const [removed] = list.items.splice(idx, 1);
  commitActiveListChange();
  showToast(`"${removed.text}" removido.`, "info", 2400);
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
    showToast("Todos os itens já estavam desmarcados.", "info", 2200);
    return;
  }

  commitActiveListChange();
  showToast("Checklist resetado! Pronto para reutilizar.", "success");
}

function createList(name) {
  const cleanName = name.trim();
  if (!cleanName) return;

  const newList = {
    id: generateId("lst"),
    cloudId: null,
    name: cleanName,
    updatedAt: Date.now(),
    items: []
  };

  state.lists.push(newList);
  state.activeListId = newList.id;
  disconnectCloudListener();
  updateBrowserUrl(null);
  setSyncStatus("local");
  saveLocalState();
  renderAll();
  showToast(`Lista "${cleanName}" criada.`, "success");
}

function renameActiveList(newName) {
  const list = getActiveList();
  const cleanName = newName.trim();
  if (!list || !cleanName) return;

  list.name = cleanName;
  commitActiveListChange();
  showToast("Lista renomeada.", "success", 2200);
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

  if (next.cloudId) {
    updateBrowserUrl(next.cloudId);
    connectToCloudList(next.cloudId);
  } else {
    disconnectCloudListener();
    updateBrowserUrl(null);
    setSyncStatus("local");
  }

  renderAll();
  showToast(`Lista "${active.name}" excluída.`, "info");
}

/* ==========================================================================
   10. COMPARTILHAMENTO & CLIPBOARD
   ========================================================================== */
async function copyTextWithFallback(text) {
  // 1. Clipboard API moderna
  if (navigator.clipboard && window.isSecureContext) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Continua para fallback
    }
  }

  // 2. Fallback com execCommand('copy')
  try {
    const textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.setAttribute("readonly", "");
    textarea.style.position = "fixed";
    textarea.style.opacity = "0";
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand("copy");
    textarea.remove();
    if (ok) return true;
  } catch {
    // Continua para modal manual
  }

  return false;
}

async function handleShareClick() {
  const list = getActiveList();
  if (!list) return;

  if (!isFirebaseConfigured()) {
    showToast(
      "Configure o firebaseConfig no topo do app.js para ativar links colaborativos.",
      "warning",
      4600
    );
    return;
  }

  dom.btnShare.disabled = true;
  try {
    if (!list.cloudId) {
      const code = generateCloudCode(8);
      list.cloudId = code;
      saveLocalState();
      updateBrowserUrl(code);

      const connected = await connectToCloudList(code, { createIfMissing: true });
      if (!connected) {
        // Reverte cloudId se falhar antes de persistir
        list.cloudId = null;
        saveLocalState();
        updateBrowserUrl(null);
        return;
      }
      renderAll();
    } else {
      updateBrowserUrl(list.cloudId);
    }

    const shareUrl = getShareUrl(list.cloudId);
    const copied = await copyTextWithFallback(shareUrl);

    if (copied) {
      showToast("Link colaborativo copiado! Envie para editar em tempo real.", "success");
    } else {
      dom.shareLinkInput.value = shareUrl;
      openModal(dom.modalShare);
      dom.shareLinkInput.select();
    }
  } finally {
    dom.btnShare.disabled = false;
  }
}

/* ==========================================================================
   11. RENDERIZAÇÃO DA INTERFACE
   ========================================================================== */
function renderTabs() {
  const frag = document.createDocumentFragment();
  const active = getActiveList();

  state.lists.forEach((list) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "tab-btn";
    btn.setAttribute("role", "tab");
    btn.setAttribute("aria-selected", String(active && list.id === active.id));
    btn.dataset.listId = list.id;

    if (list.cloudId) {
      const dot = document.createElement("span");
      dot.className = "tab-cloud-dot";
      dot.title = "Lista colaborativa";
      btn.appendChild(dot);
    }

    const label = document.createElement("span");
    label.textContent = list.name;
    btn.appendChild(label);

    frag.appendChild(btn);
  });

  dom.listTabs.innerHTML = "";
  dom.listTabs.appendChild(frag);

  // Atualiza estado visual do botão Compartilhar
  if (active?.cloudId) {
    dom.btnShare.classList.add("is-shared");
    dom.btnShare.querySelector("span").textContent = "Copiar link";
  } else {
    dom.btnShare.classList.remove("is-shared");
    dom.btnShare.querySelector("span").textContent = "Compartilhar";
  }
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
    if (!state.hideCompleted || !item.checked) {
      group.visibleItems.push(item);
    }
  });

  const visibleGroups = Array.from(groups.entries()).filter(
    ([, group]) => group.visibleItems.length > 0
  );

  if (visibleGroups.length === 0) {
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
    return;
  }

  const frag = document.createDocumentFragment();

  visibleGroups.forEach(([categoryName, group]) => {
    const card = document.createElement("section");
    card.className = "category-card";
    card.setAttribute("aria-label", `Categoria ${categoryName}`);

    const header = document.createElement("div");
    header.className = "category-header";

    const title = document.createElement("h2");
    title.className = "category-title";
    title.textContent = categoryName;

    const count = document.createElement("span");
    count.className = `category-count${group.completed === group.total ? " is-done" : ""}`;
    count.textContent = `${group.completed}/${group.total}`;

    header.append(title, count);

    const ul = document.createElement("ul");
    ul.className = "item-list";

    group.visibleItems.forEach((item) => {
      const li = document.createElement("li");
      li.className = `checklist-item${item.checked ? " is-checked" : ""}`;
      li.dataset.itemId = item.id;

      // Botão checkbox (44x44px mínimo)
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

      // Texto clicável (também alterna check para ergonomia mobile)
      const labelBtn = document.createElement("button");
      labelBtn.type = "button";
      labelBtn.className = "item-label-btn";
      labelBtn.dataset.action = "toggle";
      labelBtn.textContent = item.text;

      // Ações discretas (editar e remover)
      const actions = document.createElement("div");
      actions.className = "item-actions";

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

      const deleteBtn = document.createElement("button");
      deleteBtn.type = "button";
      deleteBtn.className = "item-action-btn btn-delete";
      deleteBtn.dataset.action = "delete";
      deleteBtn.setAttribute("aria-label", `Remover ${item.text}`);
      deleteBtn.title = "Remover item";
      deleteBtn.innerHTML = `
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M3 6h18"></path>
          <path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"></path>
          <path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"></path>
        </svg>
      `;

      actions.append(editBtn, deleteBtn);
      li.append(checkBtn, labelBtn, actions);
      ul.appendChild(li);
    });

    card.append(header, ul);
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
  iconEl.innerHTML =
    icon === "check"
      ? `<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg>`
      : `<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="8" y1="6" x2="21" y2="6"></line><line x1="8" y1="12" x2="21" y2="12"></line><line x1="8" y1="18" x2="21" y2="18"></line><line x1="3" y1="6" x2="3.01" y2="6"></line><line x1="3" y1="12" x2="3.01" y2="12"></line><line x1="3" y1="18" x2="3.01" y2="18"></line></svg>`;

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
   12. MODAIS / BOTTOM SHEETS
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

  // Sugestões úteis quando a lista está vazia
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
    dom.modalListTitle.textContent = "Gerenciar Lista";
    dom.listNameInput.value = active.name;
    dom.btnSaveList.textContent = "Salvar nome";
    dom.listDangerZone.hidden = state.lists.length <= 1;
  } else {
    dom.modalListTitle.textContent = "Nova Lista";
    dom.listNameInput.value = "";
    dom.btnSaveList.textContent = "Criar lista";
    dom.listDangerZone.hidden = true;
  }

  openModal(dom.modalList);
  setTimeout(() => dom.listNameInput.focus(), 60);
}

/* ==========================================================================
   13. EVENTOS
   ========================================================================== */
function bindEvents() {
  // Alternar abas
  dom.listTabs.addEventListener("click", (e) => {
    const tab = e.target.closest(".tab-btn");
    if (tab?.dataset.listId) {
      switchActiveList(tab.dataset.listId);
    }
  });

  // Gerenciar e criar listas
  dom.btnNewList.addEventListener("click", () => openListModal("create"));
  dom.btnManageList.addEventListener("click", () => openListModal("manage"));

  // Compartilhar
  dom.btnShare.addEventListener("click", handleShareClick);

  // Filtro ocultar concluídos
  dom.toggleHideCompleted.addEventListener("change", (e) => {
    state.hideCompleted = e.target.checked;
    saveLocalState();
    renderAll();
  });

  // Delegação de eventos na lista de itens
  dom.checklistContainer.addEventListener("click", (e) => {
    const actionEl = e.target.closest("[data-action]");
    if (!actionEl) return;

    const itemEl = actionEl.closest(".checklist-item");
    const itemId = itemEl?.dataset.itemId;
    if (!itemId) return;

    const action = actionEl.dataset.action;
    if (action === "toggle") {
      toggleItemChecked(itemId);
    } else if (action === "edit") {
      const list = getActiveList();
      const item = list?.items.find((it) => it.id === itemId);
      if (item) openItemModal(item);
    } else if (action === "delete") {
      deleteItem(itemId);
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

  // Sincroniza destaque de chips ao digitar categoria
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

  // Excluir lista
  dom.btnDeleteList.addEventListener("click", () => {
    closeModal(dom.modalList);
    deleteActiveList();
  });

  // Confirmar reset
  dom.btnConfirmReset.addEventListener("click", () => {
    closeModal(dom.modalReset);
    resetActiveList();
  });

  // Copiar no modal fallback
  dom.btnCopyShareModal.addEventListener("click", async () => {
    const copied = await copyTextWithFallback(dom.shareLinkInput.value);
    if (copied) {
      showToast("Link copiado!", "success", 2000);
      closeModal(dom.modalShare);
    } else {
      dom.shareLinkInput.select();
      showToast("Selecione e copie o link manualmente.", "info");
    }
  });

  // Fechar modais por botão, clique fora ou ESC
  document.querySelectorAll("[data-close-modal]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const target = document.getElementById(btn.dataset.closeModal);
      if (target) closeModal(target);
    });
  });

  [dom.modalItem, dom.modalList, dom.modalReset, dom.modalShare].forEach((modal) => {
    modal.addEventListener("click", (e) => {
      if (e.target === modal) closeModal(modal);
    });
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      [dom.modalItem, dom.modalList, dom.modalReset, dom.modalShare].forEach((modal) => {
        if (!modal.hidden) closeModal(modal);
      });
    }
  });

  // Status online / offline do navegador
  window.addEventListener("online", () => {
    if (cloud.activeCloudId) {
      setSyncStatus("synced");
      showToast("Conexão restabelecida.", "success", 2200);
    }
  });

  window.addEventListener("offline", () => {
    if (cloud.activeCloudId) {
      setSyncStatus("offline");
      showToast("Você está offline. Alterações serão sincronizadas ao reconectar.", "warning");
    }
  });
}

/* ==========================================================================
   14. REGISTRO DO SERVICE WORKER (PWA) & DICA DE INSTALAÇÃO NO iOS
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
  if (window.location.protocol !== "https:" && window.location.hostname !== "localhost" && window.location.hostname !== "127.0.0.1") {
    return;
  }

  window.addEventListener("load", async () => {
    try {
      await navigator.serviceWorker.register("./sw.js", { scope: "./" });
    } catch {
      // Silencioso para não poluir o console em ambientes restritos
    }
  });
}

/* ==========================================================================
   15. INICIALIZAÇÃO
   ========================================================================== */
async function init() {
  loadLocalState();
  bindEvents();
  setupIosInstallBanner();
  registerServiceWorker();

  const urlParams = new URLSearchParams(window.location.search);
  const sharedCode = sanitizeCode(urlParams.get("id"));

  if (sharedCode) {
    // Se já temos essa lista no cache local, ativa imediatamente
    const cached = state.lists.find((l) => l.cloudId === sharedCode);
    if (cached) {
      state.activeListId = cached.id;
    }
    renderAll();

    if (isFirebaseConfigured()) {
      await connectToCloudList(sharedCode);
    } else {
      setSyncStatus("local");
      showToast(
        "Link colaborativo detectado, mas o Firebase não está configurado. Exibindo modo local.",
        "warning",
        4600
      );
    }
  } else {
    const active = getActiveList();
    renderAll();
    if (active?.cloudId && isFirebaseConfigured()) {
      updateBrowserUrl(active.cloudId);
      await connectToCloudList(active.cloudId);
    } else {
      setSyncStatus("local");
    }
  }
}

init();

/* ==========================================================================
   REGRAS RECOMENDADAS DO CLOUD FIRESTORE (firestore.rules)
   --------------------------------------------------------------------------
   rules_version = '2';
   service cloud.firestore {
     match /databases/{database}/documents {
       match /listas/{listaId} {
         // Permite acessar, criar e atualizar uma lista conhecendo seu código (?id=CODIGO)
         allow get, create, update: if true
           && request.resource.data.keys().hasAll(['name', 'items', 'updatedAt'])
           && request.resource.data.name is string
           && request.resource.data.name.size() <= 80
           && request.resource.data.items is list
           && request.resource.data.items.size() <= 300;

         // Bloqueia listagem de todas as listas da coleção (privacidade por link)
         allow list: if false;

         // Evita exclusão remota acidental por terceiros
         allow delete: if false;
       }
     }
   }

   NOTA DE SEGURANÇA (acesso público sem autenticação):
   - O modelo acima usa "segurança por capacidade" (capability URL): apenas quem
     possui o código aleatório (?id=CODIGO) consegue ler/editar a lista, e `allow list: if false`
     impede a enumeração de listas existentes.
   - Riscos/limites: qualquer pessoa com o link pode modificar ou sobrescrever itens;
     não armazene dados sensíveis (senhas, documentos reais, dados bancários).
   - Para produção com maior controle, adicione Firebase Authentication (ex.: Anonymous Auth)
     e/ou App Check para mitigar abuso de cota.
   ========================================================================== */
