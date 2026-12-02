import { test } from "node:test";

import { adminUrl, createChecker, launchBrowser, openAdmin, skip, ui } from "./support.mjs";

test("Админка: быстрое меню и панель заведения", { skip }, async (t) => {
  const { check, report } = createChecker();
  const browser = await launchBrowser();
  try {
    const { context, page, errors } = await openAdmin(browser, { width: 1440, height: 900 });
    await page.goto(`${ui.baseUrl}/dashboard`, { waitUntil: "networkidle" });
    const quick = page.locator("#quick-menu");
    check("быстрое меню закрыто по умолчанию", !(await quick.isVisible()));

    await page.getByRole("button", { name: "Быстрое меню" }).click();
    await quick.waitFor({ state: "visible" });
    check(
      "в меню есть список заведений",
      (await quick.getByRole("list", { name: "Переключатель заведений" }).count()) === 1,
    );
    await quick.getByRole("button", { name: /светлая тема/ }).click();
    check(
      "заведение раскрывается и показывает подтемы",
      (await quick.getByRole("link", { name: "Меню", exact: true }).count()) === 1 &&
        (await quick.getByRole("link", { name: /Оформление и контакты/ }).count()) === 1,
    );
    await page.keyboard.press("Escape");
    await page.waitForTimeout(350);
    check("Esc закрывает быстрое меню", !(await quick.isVisible()));

    await page.getByRole("button", { name: "Быстрое меню" }).click();
    await quick.waitFor({ state: "visible" });
    await quick.getByRole("link", { name: "Меню", exact: true }).first().click();
    await page.waitForURL(`**/venues/${ui.venueId}/menu`);
    await page.waitForTimeout(400);
    check("переход в «Меню» закрывает быстрое меню", !(await quick.isVisible()));

    const bar = page.getByRole("navigation", { name: "Страницы заведения" });
    check("панель заведения: 3 вкладки", (await bar.getByRole("link").count()) === 3);
    await bar.getByRole("link", { name: "Оформление" }).click();
    await page.waitForURL(adminUrl("settings"));
    await bar.getByRole("link", { name: "Меню" }).click();
    await page.waitForURL(adminUrl("menu"));
    check("вкладки «Оформление» и «Меню» переключают страницы", true);
    check("нет ошибок JS", errors.length === 0, errors.join(" || "));
    await context.close();
  } finally {
    await browser.close();
  }
  await report(t);
});
