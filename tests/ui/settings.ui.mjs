import { test } from "node:test";

import { adminUrl, createChecker, launchBrowser, openAdmin, screenshot, skip } from "./support.mjs";

test("Оформление: режимы темы и поля карточки блюда", { skip }, async (t) => {
  const { check, report } = createChecker();
  const browser = await launchBrowser();
  try {
    const { context, page, errors } = await openAdmin(browser, { width: 1440, height: 900 });
    await page.goto(adminUrl("settings"), { waitUntil: "networkidle" });

    const heads = await page.locator("main h2:visible").allInnerTexts();
    const iColors = heads.findIndex((head) => head.startsWith("Цвета"));
    const iFields = heads.findIndex((head) => head.startsWith("Поля карточки"));
    const iContacts = heads.findIndex((head) => head.startsWith("Контакты"));
    check(
      "«Поля карточки блюда» стоят между «Цвета и шрифт» и «Контакты»",
      iColors >= 0 && iFields === iColors + 1 && iContacts === iFields + 1,
      heads.slice(0, 6).join(" | "),
    );

    const allergens = page.locator("label:visible", { hasText: "Аллергены" }).first();
    const allergensInput = allergens.locator("input");
    const was = await allergensInput.isChecked();
    await allergens.click();
    await page.waitForTimeout(700);
    check("переключатель «Аллергены» работает", (await allergensInput.isChecked()) !== was);
    await allergens.click();
    await page.waitForTimeout(600);
    check("после возврата состояние прежнее", (await allergensInput.isChecked()) === was);

    const aside = await page.locator("aside:visible").first().innerText();
    check(
      "в превью нет переключателя темы",
      !/Как сохранено|Светлая|Тёмная/.test(aside.split("\n").slice(0, 3).join(" ")),
    );

    const modes = page.getByRole("radiogroup", { name: "Тема меню" });
    const labels = (await modes.getByRole("radio").allInnerTexts()).join("|");
    check(
      "три режима: Светлая, Тёмная, Свои цвета",
      labels === "Светлая|Тёмная|Свои цвета",
      labels,
    );

    const bg = page.locator('input[name="backgroundColor"]');
    await modes.getByRole("radio", { name: "Светлая" }).click();
    check(
      "«Светлая»: цвета зафиксированы",
      (await bg.isDisabled().catch(() => false)) || (await bg.getAttribute("readonly")) !== null,
    );
    const lightBg = await bg.inputValue();
    await modes.getByRole("radio", { name: "Тёмная" }).click();
    const darkBg = await bg.inputValue();
    check("светлая и тёмная темы различаются", lightBg !== darkBg, `${lightBg} / ${darkBg}`);
    await page.waitForTimeout(400);
    const previewBg = await page
      .locator("aside:visible .pm")
      .first()
      .evaluate((node) => getComputedStyle(node).getPropertyValue("--m-bg").trim());
    check(
      "превью меняет тему вместе с «Цвета и шрифт»",
      previewBg.toUpperCase() === darkBg.toUpperCase(),
      previewBg,
    );

    await modes.getByRole("radio", { name: "Свои цвета" }).click();
    await bg.fill("#112233");
    await page.locator('input[name="accentColor"]').fill("#44AA66");
    check("«Свои цвета» редактируются", (await bg.inputValue()) === "#112233");
    await modes.getByRole("radio", { name: "Светлая" }).click();
    await modes.getByRole("radio", { name: "Свои цвета" }).click();
    check(
      "при возврате в «Свои цвета» значения сохранились",
      (await bg.inputValue()) === "#112233",
    );

    await page.getByRole("button", { name: /Сохранить настройки/ }).click();
    await page.waitForTimeout(1500);
    await page.reload({ waitUntil: "networkidle" });
    const reloaded = page.getByRole("radiogroup", { name: "Тема меню" });
    check(
      "после сохранения «Свои цвета» и значения на месте",
      (await reloaded.getByRole("radio", { name: "Свои цвета" }).getAttribute("aria-checked")) ===
        "true" &&
        (await page.locator('input[name="backgroundColor"]').inputValue()).toUpperCase() ===
          "#112233",
    );

    await reloaded.getByRole("radio", { name: "Тёмная" }).click();
    await page.getByRole("button", { name: /Сохранить настройки/ }).click();
    await page.waitForTimeout(1500);
    await page.reload({ waitUntil: "networkidle" });
    const afterDark = page.getByRole("radiogroup", { name: "Тема меню" });
    check(
      "«Тёмная» сохраняется",
      (await afterDark.getByRole("radio", { name: "Тёмная" }).getAttribute("aria-checked")) ===
        "true",
    );
    await afterDark.getByRole("radio", { name: "Свои цвета" }).click();
    check(
      "свои цвета не потерялись после сохранения тёмной темы",
      (await page.locator('input[name="backgroundColor"]').inputValue()).toUpperCase() ===
        "#112233",
    );
    await screenshot(page, "settings-colors.png", { fullPage: true });

    // Возвращаем светлую тему, чтобы не влиять на другие сценарии.
    await afterDark.getByRole("radio", { name: "Светлая" }).click();
    await page.getByRole("button", { name: /Сохранить настройки/ }).click();
    await page.waitForTimeout(1200);

    check("нет ошибок JS", errors.length === 0, errors.join(" || "));
    await context.close();
  } finally {
    await browser.close();
  }
  await report(t);
});

test(
  "Оформление: узкого баннера в блюде нет, значки разделов меняют цвет вместе с темой",
  { skip },
  async (t) => {
    const { check, report } = createChecker();
    const browser = await launchBrowser();
    try {
      const { context, page, errors } = await openAdmin(browser, { width: 1440, height: 900 });
      await page.goto(adminUrl("settings"), { waitUntil: "networkidle" });

      check(
        "карточки «Узкий баннер в блюде» нет",
        (await page.getByText("Узкий баннер").count()) === 0,
      );
      check(
        "остались главный баннер и логотип",
        (await page.getByText("Главный баннер").count()) >= 1 &&
          (await page.getByText("Логотип", { exact: true }).count()) >= 1,
      );
      check(
        "в блоке картинок два поля загрузки: баннер и логотип",
        (await page.locator('main input[type="file"]').count()) === 2,
        String(await page.locator('main input[type="file"]').count()),
      );

      const modes = page.getByRole("radiogroup", { name: "Тема меню" });
      const read = () =>
        page.locator("[data-icon-preview]").evaluate((node) => {
          const rgb = (value) =>
            value
              .match(/\d+(\.\d+)?/g)
              .slice(0, 3)
              .map(Number);
          const lum = ([r, g, b]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
          const style = getComputedStyle(node);
          return {
            mode: node.getAttribute("data-icon-preview"),
            icons: node.querySelectorAll("svg").length,
            iconLum: Math.round(lum(rgb(style.color))),
            bgLum: Math.round(lum(rgb(style.backgroundColor))),
          };
        });
      await modes.getByRole("radio", { name: "Светлая" }).click();
      await page.waitForTimeout(300);
      const light = await read();
      await modes.getByRole("radio", { name: "Тёмная" }).click();
      await page.waitForTimeout(300);
      const dark = await read();
      check(
        "в карточке темы показан набор из 13 значков",
        light.icons === 13 && dark.icons === 13,
        JSON.stringify({ light, dark }),
      );
      check(
        "на светлой теме значки тёмные на светлом фоне",
        light.mode === "light" && light.iconLum < 90 && light.bgLum > 200,
        JSON.stringify(light),
      );
      check(
        "на тёмной теме значки светлые на тёмном фоне",
        dark.mode === "dark" && dark.iconLum > 165 && dark.bgLum < 60,
        JSON.stringify(dark),
      );
      await screenshot(page, "settings-icons-dark.png");

      check("нет ошибок JS", errors.length === 0, errors.join(" || "));
      await context.close();
    } finally {
      await browser.close();
    }
    await report(t);
  },
);

test("Настройки: поле «О заведении» до 1 000 символов со счётчиком", { skip }, async (t) => {
  const { check, report } = createChecker();
  const browser = await launchBrowser();
  try {
    const { context, page, errors } = await openAdmin(browser, { width: 1440, height: 900 });
    await page.goto(adminUrl("settings"), { waitUntil: "networkidle" });

    const field = page.locator('textarea[name="about"]');
    check("поле «О заведении» есть в настройках", (await field.count()) === 1);
    check("поле ограничено 1 000 символами", (await field.getAttribute("maxlength")) === "1000");
    const counter = page.getByText(/\/ 1\s?000$/).first();
    await field.fill("Пробное описание");
    await page.waitForTimeout(200);
    check(
      "счётчик показывает длину текста",
      (await counter.innerText()).trim().startsWith("16 "),
      await counter.innerText(),
    );
    check("нет ошибок JS", errors.length === 0, errors.join(" || "));
    await context.close();
  } finally {
    await browser.close();
  }
  await report(t);
});
