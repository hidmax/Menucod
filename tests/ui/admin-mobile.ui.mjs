import { test } from "node:test";

import { adminUrl, createChecker, launchBrowser, openAdmin, screenshot, skip } from "./support.mjs";

test("Админка на телефоне (360 px)", { skip }, async (t) => {
  const { check, report } = createChecker();
  const browser = await launchBrowser();
  try {
    const { context, page, errors } = await openAdmin(browser, { width: 360, height: 780 });
    await page.goto(adminUrl("menu"), { waitUntil: "networkidle" });

    await page.getByRole("button", { name: "Быстрое меню" }).click();
    await page.locator("#quick-menu").waitFor({ state: "visible" });
    await page.waitForTimeout(350);
    const box = await page.locator("#quick-menu").boundingBox();
    check(
      "быстрое меню помещается в экран",
      box && box.x >= 0 && box.x + box.width <= 360,
      JSON.stringify(box),
    );
    await screenshot(page, "mobile-quick-menu.png");
    await page.keyboard.press("Escape");
    await page.waitForTimeout(350);

    await page
      .locator(
        'section:has(> div h2:has-text("Разделы")) ul li button:has-text("Проверка состояний")',
      )
      .first()
      .click();
    await page.waitForTimeout(400);
    await page
      .getByRole("button", { name: /Перетащить блюдо/ })
      .first()
      .locator("xpath=following-sibling::button[1]")
      .click();
    await page.waitForTimeout(500);
    check(
      "карточка блюда открывается поверх страницы",
      (await page.getByRole("dialog", { name: "Карточка блюда" }).count()) === 1,
    );
    await page.keyboard.press("Escape");
    await page.waitForTimeout(300);

    await page.getByRole("button", { name: "Предпросмотр в смартфоне" }).click();
    await page.waitForTimeout(500);
    check(
      "превью открывается кнопкой",
      (await page.getByRole("heading", { name: "Живое превью" }).locator("visible=true").count()) >=
        1,
    );
    await screenshot(page, "mobile-preview.png");
    await page.getByRole("button", { name: "Закрыть" }).first().click();

    for (const name of ["menu", "settings", "qr"]) {
      await page.goto(adminUrl(name), { waitUntil: "networkidle" });
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      check(`страница «${name}» без горизонтальной прокрутки`, overflow <= 0, String(overflow));
    }
    check("нет ошибок JS", errors.length === 0, errors.join(" || "));
    await context.close();
  } finally {
    await browser.close();
  }
  await report(t);
});
