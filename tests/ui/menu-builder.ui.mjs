import { test } from "node:test";

import {
  adminUrl,
  createChecker,
  launchBrowser,
  openAdmin,
  screenshot,
  skip,
  solidPng,
} from "./support.mjs";

const SECTIONS = 'section:has(> div h2:has-text("Разделы")) ul li';
const sectionButton = (page, name) =>
  page.locator(`${SECTIONS} button:has-text("${name}")`).first();

test("Конструктор меню: разделы, блюда, превью-телефон", { skip }, async (t) => {
  const { check, report } = createChecker();
  const browser = await launchBrowser();
  try {
    const { context, page, errors } = await openAdmin(browser, { width: 1440, height: 900 });
    await page.goto(adminUrl("menu"), { waitUntil: "networkidle" });

    // Стартовое состояние
    check("слева «Разделы»", (await page.getByRole("heading", { name: /^Разделы/ }).count()) === 1);
    check(
      "у «Разделы» только кнопка «Добавить»",
      (await page.getByRole("button", { name: "Добавить", exact: true }).count()) === 1 &&
        (await page.getByRole("button", { name: "Сверху" }).count()) === 0,
    );
    check(
      "в конструкторе нет блока «Поля карточки блюда»",
      (await page.getByText("Поля карточки блюда").locator("visible=true").count()) === 0,
    );
    check(
      "в начале видны только разделы и превью",
      (await page.getByText("Выберите раздел").locator("visible=true").count()) === 1 &&
        (await page
          .getByRole("heading", { name: /^Блюда/ })
          .locator("visible=true")
          .count()) === 0,
    );

    // Превью-телефон
    const frame = page.locator("aside:visible [data-preview-scroll]").first();
    const size = await frame.evaluate((node) => [node.clientWidth, node.clientHeight]);
    check(
      "экран превью — iPhone 16 Pro Max (440×956)",
      size[0] === 440 && size[1] === 956,
      size.join("×"),
    );
    const asideText = await page.locator("aside:visible").first().innerText();
    check(
      "в «Живое превью» нет описаний и переключателя темы",
      !/Так меню увидит|Как сохранено|Светлая|Тёмная/.test(
        asideText.split("\n").slice(0, 3).join(" "),
      ),
    );
    check("в превью есть кнопки «+»", (await page.locator("aside:visible button.add").count()) > 0);
    await page.locator("aside:visible button.add").first().click();
    await page.waitForTimeout(400);
    check(
      "«+» в превью добавляет блюдо в «Мой выбор»",
      (await page.locator("aside:visible .tray").count()) === 1 ||
        (await page.locator("aside:visible .qty").count()) >= 1,
    );
    check(
      "в превью нет перцев на карточках блюд",
      (await page.locator("aside:visible .dish .spicy").count()) === 0,
    );
    await screenshot(page, "builder-start.png");

    // Раздел -> блюда
    await sectionButton(page, "Проверка состояний").click();
    await page.waitForTimeout(500);
    check(
      "клик по разделу открывает «Блюда»",
      (await page
        .getByRole("heading", { name: /^Блюда/ })
        .locator("visible=true")
        .count()) === 1,
    );
    check("превью прокручено к разделу", (await frame.evaluate((node) => node.scrollTop)) > 100);
    check(
      "у блюд есть номера и маркер «Без цены»",
      (await page.getByText("Без цены").count()) >= 1 &&
        (await page.getByLabel(/Позиция 1/).count()) >= 1,
    );

    // Новый раздел со своей иконкой
    await page.getByRole("button", { name: "Добавить", exact: true }).first().click();
    await page.waitForTimeout(400);
    const formText = await page.locator("form:visible").first().innerText();
    const at = {
      name: formText.indexOf("Название раздела"),
      own: formText.indexOf("Своя иконка"),
      preset: formText.indexOf("готовый значок"),
    };
    check(
      "в форме раздела: название → своя иконка → готовые значки",
      at.name >= 0 && at.own > at.name && at.preset > at.own,
      JSON.stringify(at),
    );
    const iconGroups = await page.evaluate(() => {
      const group = document.querySelector('[data-icon-group="sections"]');
      const tiles = group ? [...group.querySelectorAll("button")] : [];
      const style = tiles[0] ? getComputedStyle(tiles[0]) : null;
      return {
        count: tiles.length,
        labels: tiles.map((tile) => tile.getAttribute("title")),
        bg: style?.backgroundColor,
        color: style?.color,
        other: document.querySelectorAll('[data-icon-group="other"] button').length,
      };
    });
    check(
      "в форме раздела есть набор значков под разделы меню",
      iconGroups.count === 13 &&
        ["Мезе", "Холодные закуски", "Супы", "Мангал", "Мучные изделия", "Соусы"].every((label) =>
          iconGroups.labels.includes(label),
        ),
      JSON.stringify(iconGroups),
    );
    check(
      "значки показаны в цветах темы меню: фон и цвет светлой темы",
      iconGroups.bg === "rgb(246, 240, 230)" && iconGroups.color === "rgb(42, 33, 26)",
      JSON.stringify(iconGroups),
    );
    check(
      "прежние значки остались отдельным блоком",
      iconGroups.other === 28,
      String(iconGroups.other),
    );
    await page.getByRole("button", { name: "Иконка: Супы" }).click();
    check(
      "значок выбирается нажатием",
      (await page.getByRole("button", { name: "Иконка: Супы" }).getAttribute("aria-pressed")) ===
        "true",
    );
    check(
      "в форме раздела нет «Где показать» и «Архивировать»",
      (await page.getByText("Где показать").count()) === 0 &&
        (await page
          .getByRole("button", { name: /Архивировать/ })
          .locator("visible=true")
          .count()) === 0,
    );
    await page.getByLabel("Название раздела").fill("Автотест раздел");
    await page.getByLabel("Своя иконка: выбрать файл").setInputFiles({
      name: "icon.png",
      mimeType: "image/png",
      buffer: await solidPng(300, 300, { r: 200, g: 40, b: 40, alpha: 1 }),
    });
    await page.waitForSelector('img[alt="Своя иконка"]');
    const iconSize = await page
      .locator('img[alt="Своя иконка"]')
      .first()
      .evaluate((node) => [node.naturalWidth, node.naturalHeight]);
    check(
      "своя иконка сжата до ≤50×50",
      iconSize[0] > 0 && iconSize[0] <= 50 && iconSize[1] <= 50,
      iconSize.join("×"),
    );
    await screenshot(page, "builder-category-form.png");
    await page.getByRole("button", { name: "Добавить раздел" }).click();
    await page.waitForTimeout(900);

    const names = () => page.locator(`${SECTIONS} button:has(span.truncate)`).allInnerTexts();
    check("новый раздел встал первым", /Автотест раздел/.test((await names())[0] ?? ""));
    await page.getByRole("button", { name: "Опустить раздел Автотест раздел ниже" }).click();
    await page.waitForTimeout(600);
    const afterMove = await names();
    check(
      "стрелка «ниже» переставляет раздел",
      !/Автотест раздел/.test(afterMove[0] ?? "") && /Автотест раздел/.test(afterMove[1] ?? ""),
    );

    // Удаление раздела
    await sectionButton(page, "Мезе").click();
    await page.getByRole("button", { name: "Удалить раздел Мезе" }).click();
    await page.waitForTimeout(300);
    check(
      "непустой раздел удалить нельзя: сообщение вместо окна",
      (await page.getByText(/есть блюда \(4\)/).count()) >= 1 &&
        (await page.getByRole("dialog").count()) === 0,
    );
    await sectionButton(page, "Автотест раздел").click();
    await page.getByRole("button", { name: "Удалить раздел Автотест раздел" }).click();
    await page.waitForTimeout(300);
    check(
      "пустой раздел удаляется только после подтверждения",
      (await page
        .getByRole("dialog")
        .getByRole("button", { name: "Удалить", exact: true })
        .count()) === 1,
    );
    await page.getByRole("dialog").getByRole("button", { name: "Отмена" }).click();

    // Новое блюдо с фото
    await sectionButton(page, "Автотест раздел").click();
    await page.waitForTimeout(400);
    await page.getByRole("button", { name: "Добавить", exact: true }).nth(1).click();
    await page.waitForTimeout(400);
    const labels = await page.locator("form label, form h3").allInnerTexts();
    let position = -1;
    let orderOk = true;
    for (const label of [
      "Название",
      "Фото блюда",
      "Описание",
      "Цена и вес",
      "Белки, жиры, углеводы",
      "Аллергены",
    ]) {
      const index = labels.findIndex((value, i) => i > position && value.startsWith(label));
      if (index < 0) {
        orderOk = false;
        break;
      }
      position = index;
    }
    check("порядок полей карточки блюда соблюдён", orderOk, labels.join(" | "));
    await page.getByLabel("Название", { exact: true }).fill("Автотест блюдо");
    await page.getByLabel("Фото блюда: выбрать файл").setInputFiles({
      name: "wide.png",
      mimeType: "image/png",
      buffer: await solidPng(1600, 900, { r: 30, g: 120, b: 200, alpha: 1 }),
    });
    await page.waitForSelector("text=Загружено:");
    check(
      "широкое фото обрезано до квадрата",
      /900 × 900/.test(await page.locator("text=Загружено:").innerText()),
    );
    const photoBox = await page
      .locator('form img[alt^="Фото:"]')
      .first()
      .evaluate((node) => {
        const box = node.parentElement.getBoundingClientRect();
        return box.width / box.height;
      });
    check("превью фото в карточке блюда 1:1", Math.abs(photoBox - 1) < 0.03, photoBox.toFixed(2));
    await page.getByLabel("Цена, ₽").fill("500");
    await page.getByLabel("Свой аллерген").fill("кориандр");
    await page.getByRole("button", { name: "Сохранить" }).click();
    await page.waitForTimeout(1200);
    check(
      "блюдо сохранилось и видно в списке",
      (await page.getByText("Автотест блюдо").count()) >= 1,
    );
    check(
      "превью показывает новое блюдо",
      (await frame.evaluate((node) => node.innerText.includes("Автотест блюдо"))) === true,
    );
    const insideFrame = await page.evaluate(() => {
      const scroller = [...document.querySelectorAll("aside [data-preview-scroll]")].find(
        (node) => node.getBoundingClientRect().width > 0,
      );
      const dishView = scroller?.querySelector(".dish-view");
      if (!scroller || !dishView) return null;
      const a = dishView.getBoundingClientRect();
      const b = scroller.parentElement.parentElement.getBoundingClientRect();
      return (
        a.left >= b.left - 1 &&
        a.right <= b.right + 1 &&
        a.top >= b.top - 1 &&
        a.bottom <= b.bottom + 1
      );
    });
    check(
      "открытое в превью блюдо не выходит за рамку телефона",
      insideFrame === true,
      String(insideFrame),
    );
    await screenshot(page, "builder-dish-saved.png");

    // Стоп-лист
    await page.getByRole("button", { name: "Закрыть карточку" }).click();
    await page.waitForTimeout(300);
    await page.getByLabel("Стоп-лист: Автотест блюдо").check({ force: true });
    await page.waitForTimeout(700);
    check(
      "стоп-лист переключается",
      await page.getByLabel("Стоп-лист: Автотест блюдо").isChecked(),
    );
    await page.getByLabel("Стоп-лист: Автотест блюдо").uncheck({ force: true });
    await page.waitForTimeout(500);

    const thumb = await page
      .locator("ul li img")
      .first()
      .evaluate((node) => {
        const box = node.closest("span").getBoundingClientRect();
        return box.width / box.height;
      });
    check("миниатюры блюд в списке квадратные", Math.abs(thumb - 1) < 0.03, thumb.toFixed(2));

    // Перенос перетаскиванием на раздел
    const grip = page.getByRole("button", { name: "Перетащить блюдо «Автотест блюдо»" });
    const target = page.locator(`${SECTIONS}:has(button:has-text("Проверка состояний"))`).first();
    const gripBox = await grip.boundingBox();
    const targetBox = await target.boundingBox();
    if (gripBox && targetBox) {
      await page.mouse.move(gripBox.x + gripBox.width / 2, gripBox.y + gripBox.height / 2);
      await page.mouse.down();
      await page.mouse.move(gripBox.x + 40, gripBox.y + 20, { steps: 5 });
      await page.mouse.move(targetBox.x + targetBox.width / 2, targetBox.y + targetBox.height / 2, {
        steps: 25,
      });
      await page.waitForTimeout(250);
      await page.mouse.up();
      await page.waitForTimeout(1500);
    }
    check(
      "перетаскивание блюда на раздел переносит его",
      (await page.getByText("Блюдо перенесено в раздел").count()) >= 1,
    );

    // Удаление теперь пустого раздела
    const before = (await names()).filter((name) => /Автотест раздел/.test(name)).length;
    await sectionButton(page, "Автотест раздел").click();
    await page.getByRole("button", { name: "Удалить раздел Автотест раздел" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Удалить", exact: true }).click();
    await page.waitForTimeout(1000);
    const after = (await names()).filter((name) => /Автотест раздел/.test(name)).length;
    check("пустой раздел удалён", after === before - 1, `${before} -> ${after}`);

    check("нет ошибок JS", errors.length === 0, errors.join(" || "));
    await context.close();
  } finally {
    await browser.close();
  }
  await report(t);
});
