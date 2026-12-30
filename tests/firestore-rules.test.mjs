import test, { before, after, beforeEach } from "node:test";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  initializeTestEnvironment,
  assertSucceeds,
  assertFails
} from "@firebase/rules-unit-testing";
import {
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  collection,
  setLogLevel
} from "firebase/firestore";

setLogLevel("silent");

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const rules = fs.readFileSync(path.join(rootDir, "firestore.rules"), "utf-8");

const ADMIN_UID = "admin-uid-1";
const ADMIN_EMAIL = "sergiovictor10.sv10@gmail.com";
const COLLAB_UID = "collab-uid-2";
const COLLAB_UID_PUB = "collab-uid-2-pub";
const COLLAB_EMAIL = "familia@gmail.com";
const STRANGER_UID = "stranger-uid-3";
const STRANGER_EMAIL = "estranho@gmail.com";

let testEnv;
let adminDb;
let collabDb;
let strangerDb;
let anonDb;

function validChecklistData(overrides = {}) {
  const now = 1700000000000;
  return {
    ownerId: ADMIN_UID,
    name: "Viagem",
    items: [{ id: "i1", text: "Passaporte", category: "Documentos", checked: false, qty: 1 }],
    isPublicView: false,
    sharedWithEmails: [COLLAB_EMAIL],
    createdAt: now,
    updatedAt: now + 10,
    ...overrides
  };
}

function validPublicData(overrides = {}) {
  return {
    name: "Viagem",
    items: [{ id: "i1", text: "Passaporte", category: "Documentos", checked: false, qty: 1 }],
    updatedAt: 1700000000020,
    ...overrides
  };
}

before(async () => {
  testEnv = await initializeTestEnvironment({
    projectId: "demo-checksync",
    firestore: {
      host: "127.0.0.1",
      port: 8080,
      rules
    }
  });
  adminDb = testEnv.authenticatedContext(ADMIN_UID, {
    email: ADMIN_EMAIL,
    email_verified: true
  }).firestore();
  collabDb = testEnv.authenticatedContext(COLLAB_UID, {
    email: "Familia@Gmail.com", // testa normalização case-insensitive
    email_verified: true
  }).firestore();
  strangerDb = testEnv.authenticatedContext(STRANGER_UID, {
    email: STRANGER_EMAIL,
    email_verified: true
  }).firestore();
  anonDb = testEnv.unauthenticatedContext().firestore();
});

beforeEach(async () => {
  await testEnv.clearFirestore();
});

after(async () => {
  await testEnv.cleanup();
});

test("Admin verificado pode criar, ler, editar e excluir sua própria lista", async () => {
  const ref = doc(adminDb, "checklists", "lst_1");
  await assertSucceeds(setDoc(ref, validChecklistData()));
  await assertSucceeds(getDoc(ref));
  await assertSucceeds(updateDoc(ref, { name: "Viagem SP", updatedAt: 1700000000100 }));
  await assertSucceeds(deleteDoc(ref));
});

test("Usuário autenticado não-admin NÃO pode criar lista no Firestore", async () => {
  await assertFails(
    setDoc(doc(strangerDb, "checklists", "lst_unauth"), validChecklistData({ ownerId: STRANGER_UID }))
  );
});

test("Colaborador convidado lê e edita APENAS items/updatedAt, sendo bloqueado em name/sharedWithEmails/delete", async () => {
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), "checklists", "lst_shared"), validChecklistData());
  });

  const ref = doc(collabDb, "checklists", "lst_shared");
  await assertSucceeds(getDoc(ref));
  await assertSucceeds(
    updateDoc(ref, {
      items: [{ id: "i1", text: "Passaporte", category: "Documentos", checked: true, qty: 1 }],
      updatedAt: 1700000000500
    })
  );

  // Bloqueado em campos protegidos e delete
  await assertFails(updateDoc(ref, { name: "Hackeado", updatedAt: 1700000000600 }));
  await assertFails(updateDoc(ref, { isPublicView: true, updatedAt: 1700000000600 }));
  await assertFails(updateDoc(ref, { sharedWithEmails: [], updatedAt: 1700000000600 }));
  await assertFails(deleteDoc(ref));
});

test("Estranho autenticado e visitante anônimo NÃO conseguem ler /checklists", async () => {
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), "checklists", "lst_priv"), validChecklistData());
  });

  await assertFails(getDoc(doc(strangerDb, "checklists", "lst_priv")));
  await assertFails(getDoc(doc(anonDb, "checklists", "lst_priv")));
  await assertFails(getDocs(collection(anonDb, "checklists")));
});

test("Espelho público /publicChecklists: anônimo pode get por ID mas NUNCA list; zero PII permitido", async () => {
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const bypassDb = ctx.firestore();
    await setDoc(
      doc(bypassDb, "checklists", "lst_pub"),
      validChecklistData({ isPublicView: true })
    );
    await setDoc(
      doc(bypassDb, "checklists", "lst_priv_mirror"),
      validChecklistData({ isPublicView: false })
    );
  });

  // Dono pode criar espelho quando isPublicView == true e sem PII
  await assertSucceeds(setDoc(doc(adminDb, "publicChecklists", "lst_pub"), validPublicData()));
  // Rejeita se tentar gravar PII (ownerId / sharedWithEmails) no espelho público
  await assertFails(
    setDoc(doc(adminDb, "publicChecklists", "lst_pub"), {
      ...validPublicData(),
      sharedWithEmails: [COLLAB_EMAIL]
    })
  );
  // Rejeita criar espelho se isPublicView == false na lista pai
  await assertFails(
    setDoc(doc(adminDb, "publicChecklists", "lst_priv_mirror"), validPublicData())
  );

  // Visitante anônimo pode ler por ID exato, mas NUNCA listar a coleção
  await assertSucceeds(getDoc(doc(anonDb, "publicChecklists", "lst_pub")));
  await assertFails(getDocs(collection(anonDb, "publicChecklists")));

  // Colaborador convidado pode atualizar itens no espelho mantendo o mesmo name, mas não alterar name
  await assertSucceeds(
    setDoc(doc(collabDb, "publicChecklists", "lst_pub"), validPublicData({ updatedAt: 1700000000900 }))
  );
  await assertFails(
    setDoc(doc(collabDb, "publicChecklists", "lst_pub"), validPublicData({ name: "Outro Nome" }))
  );
});
