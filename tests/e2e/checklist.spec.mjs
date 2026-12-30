import { test, expect } from "@playwright/test";

test.describe("CheckSync Mobile E2E (360×780)", () => {
  let consoleErrors = [];
  let pageErrors = [];

  test.beforeEach(async ({ page }) => {
    consoleErrors = [];
    pageErrors = [];

    page.on("pageerror", (err) => pageErrors.push(err.message));
    page.on("console", (msg) => {
      if (msg.type() !== "error") return;
      const text = msg.text();
      // Ignore expected offline/sandbox external requests (Google Fonts / Firebase CDN if offline)
      if (
        text.includes("fonts.googleapis.com") ||
        text.includes("fonts.gstatic.com") ||
        text.includes("ERR_TUNNEL_CONNECTION_FAILED") ||
        text.includes("ERR_NAME_NOT_RESOLVED") ||
        text.includes("firebase-applet-config.json")
      ) {
        return;
      }
      consoleErrors.push(text);
    });

    await page.goto("/");
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    await expect(page.locator("#active-list-title")).toHaveText("Viagem");
  });

  test.afterEach(async () => {
    expect(pageErrors, "Uncaught page errors").toEqual([]);
    expect(consoleErrors, "Unexpected console/CSP errors").toEqual([]);
  });

  test("Fluxo 1: CRUD completo de listas e itens, Desfazer e Resetar", async ({ page }) => {
    // 1. Criar nova lista
    await page.click("#btn-new-list");
    await expect(page.locator("#modal-list")).toBeVisible();
    await page.fill("#list-name-input", "Trabalho");
    await page.click("#btn-save-list");
    await expect(page.locator("#active-list-title")).toHaveText("Trabalho");
    await expect(page.locator(".empty-title")).toHaveText("Sua lista está vazia");

    // 2. Adicionar item com quantidade 3 e "Adicionar outro"
    await page.click("#btn-add-item");
    await expect(page.locator("#modal-item")).toBeVisible();
    await expect(page.locator("#btn-save-add-another")).toBeVisible();
    await page.fill("#item-name-input", "Notebook");
    await page.click("#btn-qty-plus");
    await page.click("#btn-qty-plus");
    await expect(page.locator("#item-qty-value")).toHaveText("3");
    await page.fill("#item-category-input", "Escritório");
    await page.click("#btn-save-add-another");

    // Modal permanece aberto para o 2º item com quantidade resetada para 1
    await expect(page.locator("#modal-item")).toBeVisible();
    await expect(page.locator("#item-qty-value")).toHaveText("1");
    await page.fill("#item-name-input", "Mouse");
    await page.click("#btn-save-item");
    await expect(page.locator("#modal-item")).toBeHidden();

    await expect(page.locator("#progress-text")).toHaveText("0 / 2 itens");
    await expect(page.locator(".item-qty-badge")).toHaveText("×3");

    // 3. Editar item e validar layout 50/50 dos 2 botões
    await page.locator('[data-action="edit"]').first().click();
    await expect(page.locator("#modal-item")).toBeVisible();
    await expect(page.locator("#btn-save-add-another")).toBeHidden();
    const cancelBox = await page.locator("#btn-cancel-item").boundingBox();
    const saveBox = await page.locator("#btn-save-item").boundingBox();
    expect(Math.abs(cancelBox.width - saveBox.width)).toBeLessThanOrEqual(8);
    await page.fill("#item-name-input", "Notebook Pro");
    await page.click("#btn-save-item");
    await expect(page.locator(".item-label-btn").first()).toHaveText("Notebook Pro");

    // 4. Remover item + Desfazer
    await page.locator('[data-action="delete"]').nth(1).click();
    await expect(page.locator("#progress-text")).toHaveText("0 / 1 item");
    await page.locator(".toast-undo-btn").click();
    await expect(page.locator("#progress-text")).toHaveText("0 / 2 itens");

    // 5. Marcar todos -> 100% banner -> Resetar lista
    await page.locator(".item-check-btn").nth(0).click();
    await page.locator(".item-check-btn").nth(1).click();
    await expect(page.locator("#progress-text")).toHaveText("2 / 2 itens");
    await expect(page.locator("#complete-banner")).toBeVisible();

    await page.click("#btn-complete-reset");
    await expect(page.locator("#modal-reset")).toBeVisible();
    await page.click("#btn-confirm-reset");
    await expect(page.locator("#progress-text")).toHaveText("0 / 2 itens");
    await expect(page.locator("#complete-banner")).toBeHidden();

    // 6. Renomear, duplicar e excluir lista
    await page.locator('[data-action="edit-active-list"]').click();
    await page.fill("#list-name-input", "Escritório");
    await page.click("#btn-save-list");
    await expect(page.locator("#active-list-title")).toHaveText("Escritório");

    await page.locator('[data-action="edit-active-list"]').click();
    await page.click("#btn-duplicate-list");
    await expect(page.locator("#active-list-title")).toHaveText("Escritório (cópia)");

    await page.locator('[data-action="edit-active-list"]').click();
    await page.click("#btn-delete-list");
    await expect(page.locator("#modal-delete-list")).toBeVisible();
    await page.click("#btn-confirm-delete-list");
    await expect(page.locator("#active-list-title")).toHaveText("Escritório");
  });

  test("Fluxo 2: Busca sem acentos, Acordeão, Pendentes 1º, Ocultar feitos e ⇅ Ordenar", async ({ page }) => {
    // 1. Busca sem acento com debounce
    await page.fill("#search-input", "eletronicos");
    await expect(page.locator(".checklist-item")).toHaveCount(2);
    await page.click("#btn-clear-search");
    await expect(page.locator(".checklist-item")).toHaveCount(9);

    // 2. Recolher e expandir todas as categorias
    await page.click("#btn-toggle-collapse-all");
    await expect(page.locator(".category-card.is-collapsed")).toHaveCount(4);
    await page.click("#btn-toggle-collapse-all");
    await expect(page.locator(".category-card.is-collapsed")).toHaveCount(0);

    // 3. Marcar primeiro item e testar Pendentes 1º
    await page.locator(".item-check-btn").first().click();
    await expect(page.locator("#progress-text")).toHaveText("1 / 9 itens");
    await page.click("#btn-sort-pending");
    await expect(page.locator(".category-card").first().locator(".item-label-btn").first()).toHaveText(
      "Cartões e reserva do hotel"
    );

    // 4. Ocultar feitos + ativar ⇅ Ordenar desativa Ocultar feitos e Pendentes 1º
    await page.locator(".hide-completed-row").click();
    await expect(page.locator("#toggle-hide-completed")).toBeChecked();
    await expect(page.locator(".checklist-item")).toHaveCount(8);

    await page.click("#btn-reorder-mode");
    await expect(page.locator("#toggle-hide-completed")).not.toBeChecked();
    await expect(page.locator("#btn-sort-pending")).toHaveAttribute("aria-pressed", "false");
    await expect(page.locator(".checklist-item")).toHaveCount(9);

    // Mover 1ª categoria (Documentos) para baixo -> Roupas vira a 1ª
    await page.locator('[data-action="move-cat-down"]').first().click();
    await expect(page.locator(".category-title").first()).toHaveText("Roupas");
  });

  test("Fluxo 3: Persistência localStorage, fallback em JSON corrompido e zero overflow em 360px", async ({ page }) => {
    // Marca item e recarrega para validar persistência
    await page.locator(".item-check-btn").first().click();
    await expect(page.locator("#progress-text")).toHaveText("1 / 9 itens");
    await page.reload();
    await expect(page.locator("#progress-text")).toHaveText("1 / 9 itens");

    // Verifica zero overflow horizontal em 360px
    const overflow = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth
    }));
    expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.clientWidth);

    // Simula localStorage corrompido -> deve recuperar templates padrão sem erro
    await page.evaluate(() => localStorage.setItem("checksync_state_v2", "{corrupted_json"));
    await page.reload();
    await expect(page.locator("#active-list-title")).toHaveText("Viagem");
    await expect(page.locator("#progress-text")).toHaveText("0 / 9 itens");
  });
});
