import { test } from "node:test";

import { createChecker, launchBrowser, screenshot, skip, ui } from "./support.mjs";

const WARNING_TEXT = "Онлайн-заказа нет — соберите список и позовите официанта";

async function openMenu(browser, width, height = 844) {
  const context = await browser.newContext({ viewport: { width, height }, hasTouch: true });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message.slice(0, 160)));
  await page.goto(`${ui.baseUrl}/r/${ui.venueSlug}`, { waitUntil: "networkidle" });
  return { context, page, errors };
}

/** Строки сетки: у каждой карточки есть соседка по ширине списка, пустых мест справа нет. */
function readGridRows() {
  return [...document.querySelectorAll(".is-grid .list")].map((list) => {
    const bounds = list.getBoundingClientRect();
    const cards = [...list.querySelectorAll(".dish")].map((node) => {
      const box = node.getBoundingClientRect();
      return {
        layout: node.className.split(/\s+/).at(-1),
        top: box.top,
        left: box.left,
        right: box.right,
      };
    });
    const rows = [];
    for (const card of cards) {
      const row = rows.find((candidate) => Math.abs(candidate.top - card.top) < 2);
      if (row) row.cards.push(card);
      else rows.push({ top: card.top, cards: [card] });
    }
    return {
      listLeft: bounds.left,
      listRight: bounds.right,
      rows: rows.map((row) => ({
        count: row.cards.length,
        layouts: row.cards.map((card) => card.layout),
        left: Math.min(...row.cards.map((card) => card.left)),
        right: Math.max(...row.cards.map((card) => card.right)),
      })),
    };
  });
}

/** Нижняя строка карточки: граммовка слева, крупная цена, жёлтая кнопка «+». В обоих режимах одна и та же. */
function readCardMetrics() {
  const rect = (node) => node.getBoundingClientRect();
  const priceRow = (card) => {
    const price = card.querySelector(".dish-foot .price");
    const weights = card.querySelector(".dish-foot .weights");
    const add = card.querySelector(".dish-foot .add");
    if (!price || !add) return null;
    const priceBox = rect(price);
    const addBox = rect(add);
    const addStyle = getComputedStyle(add);
    const weightsBox = weights ? rect(weights) : null;
    return {
      gap: Math.round(addBox.left - priceBox.right),
      priceFont: Number.parseFloat(getComputedStyle(price).fontSize),
      priceWeight: Number(getComputedStyle(price).fontWeight),
      weightsFont: weights ? Number.parseFloat(getComputedStyle(weights).fontSize) : null,
      weightsFirst: weightsBox
        ? weightsBox.right <= priceBox.left + 1 || weightsBox.bottom <= priceBox.top + 1
        : true,
      centered:
        Math.abs((priceBox.top + priceBox.bottom) / 2 - (addBox.top + addBox.bottom) / 2) <= 3,
      addBg: addStyle.backgroundColor,
      addColor: addStyle.color,
      addRound: Math.abs(addBox.width - addBox.height) <= 1,
    };
  };
  const firstWith = (selector) =>
    [...document.querySelectorAll(selector)].find(
      (card) => card.querySelector(".weights") && card.querySelector(".add"),
    );
  const blocks = {};
  for (const layout of ["tile", "wide", "row"]) {
    const card = firstWith(`.dish.${layout}`);
    if (card) blocks[layout] = priceRow(card);
  }
  const row = [...document.querySelectorAll(".dish.row")].find((card) =>
    card.querySelector(".add"),
  );
  let plain = null;
  if (row) {
    const box = rect(row);
    const style = getComputedStyle(row);
    plain = {
      width: Math.round(box.width),
      height: Math.round(box.height),
      radius: style.borderRadius,
      border: style.borderTopWidth,
      background: style.backgroundColor,
      nameFont: getComputedStyle(row.querySelector(".dish-name")).fontSize,
      name: row.querySelector(".dish-name").textContent,
    };
  }
  const tab = document.querySelector(".rail .tab.is-on");
  const tabStyle = tab ? getComputedStyle(tab) : null;
  return {
    blocks,
    plain,
    tab: tabStyle ? { bg: tabStyle.backgroundColor, color: tabStyle.color } : null,
  };
}

for (const width of [360, 440]) {
  test(
    `Меню для гостей ${width} px: сетка без пустот, карточки без фото, крупные шрифты`,
    { skip },
    async (t) => {
      const { check, report } = createChecker();
      const browser = await launchBrowser();
      try {
        const { context, page, errors } = await openMenu(browser, width);

        const tileRatios = await page.evaluate(() =>
          [...document.querySelectorAll(".is-grid .dish.tile .dish-img-btn")]
            .slice(0, 6)
            .map((node) => {
              const box = node.getBoundingClientRect();
              return Math.round((box.width / box.height) * 100) / 100;
            }),
        );
        check(
          "плитки блюд с фото квадратные (1:1)",
          tileRatios.length > 0 && tileRatios.every((ratio) => ratio === 1),
          JSON.stringify(tileRatios),
        );
        check("в карточках блюд нет перцев", (await page.locator(".dish .spicy").count()) === 0);

        const loaded = await page
          .locator(".dish-img img")
          .first()
          .evaluate((node) => node instanceof HTMLImageElement && node.naturalWidth > 0);
        check("фото блюда реально загружается (не блокируется CSP)", loaded === true);

        const plain = await page.evaluate(() =>
          [...document.querySelectorAll(".dish.row")].map((node) => ({
            images: node.querySelectorAll("img, .dish-img, .dish-img-btn, .ph, .coin").length,
            name: Boolean(node.querySelector(".dish-name")?.textContent?.trim()),
            price: Boolean(node.querySelector(".price")?.textContent?.trim()),
            control:
              Boolean(node.querySelector(".add, .qty")) ||
              node.querySelector(".price")?.textContent?.trim() === "Уточняйте у официанта",
            description: Boolean(node.querySelector(".dish-desc")),
          })),
        );
        check("на стенде есть блюда без фото", plain.length > 0);
        check(
          "у блюда без фото нет ни фото, ни заглушки с иконкой",
          plain.every((card) => card.images === 0),
          JSON.stringify(plain),
        );
        check(
          "у блюда без фото остаются название, цена и кнопка добавления",
          plain.every((card) => card.name && card.price && card.control && !card.description),
          JSON.stringify(plain),
        );

        const grids = await page.evaluate(readGridRows);
        const gaps = [];
        for (const grid of grids) {
          const full = grid.listRight - grid.listLeft;
          for (const row of grid.rows) {
            const filled = row.right - row.left;
            const expected = row.layouts.length === 2 && row.layouts.every((l) => l === "tile");
            if (Math.abs(filled - full) > 2)
              gaps.push(`ряд не на всю ширину: ${JSON.stringify(row)}`);
            if (row.layouts.includes("tile") && !expected)
              gaps.push(`плитка одна в ряду: ${JSON.stringify(row)}`);
          }
        }
        check(
          "в сетке нет пустых мест: каждый ряд занимает всю ширину",
          gaps.length === 0,
          gaps.join(" | "),
        );
        check(
          "в сетке есть плитки, широкие карточки или строки без фото",
          grids.some((grid) => grid.rows.some((row) => row.layouts.length > 0)),
        );
        await screenshot(page, `public-grid-${width}.png`);

        const sizes = await page.evaluate(() => {
          const px = (selector) => {
            const node = document.querySelector(selector);
            return node ? Number.parseFloat(getComputedStyle(node).fontSize) : 0;
          };
          const tab = document.querySelector(".rail .tab");
          const tabStyle = tab ? getComputedStyle(tab) : null;
          return {
            tab: px(".rail .tab"),
            tabHeight: tab ? tab.getBoundingClientRect().height : 0,
            tabEllipsis: tabStyle?.textOverflow,
            tabMaxWidth: Math.max(
              ...[...document.querySelectorAll(".rail .tab")].map(
                (node) => node.getBoundingClientRect().width,
              ),
            ),
            tileName: px(".dish.tile .dish-name"),
            price: px(".dish .price"),
            body: px(".public-menu"),
            catTitle: px(".cat-head h2"),
          };
        });
        check(
          "названия разделов в верхней ленте не мельче 16 px",
          sizes.tab >= 16,
          JSON.stringify(sizes),
        );
        check("кнопки разделов не ниже 44 px", sizes.tabHeight >= 44, String(sizes.tabHeight));
        const smooth = await page.evaluate(() => ({
          stickyBlur: getComputedStyle(document.querySelector(".pm .sticky")).backdropFilter,
          snap: getComputedStyle(document.documentElement).scrollSnapType,
          bodySnap: getComputedStyle(document.body).scrollSnapType,
        }));
        check(
          "главная прокручивается мягко: без прилипания и без размытия под лентой разделов",
          smooth.stickyBlur === "none" && smooth.snap === "none" && smooth.bodySnap === "none",
          JSON.stringify(smooth),
        );
        check(
          "длинные названия разделов обрезаются, а не растягивают ленту",
          sizes.tabEllipsis === "ellipsis" && sizes.tabMaxWidth <= 245,
          JSON.stringify(sizes),
        );
        check(
          "названия блюд в плитках не мельче 16 px",
          sizes.tileName >= 16,
          String(sizes.tileName),
        );
        check("цена не мельче 16 px", sizes.price >= 16, String(sizes.price));
        check("основной шрифт меню не мельче 16 px", sizes.body >= 16, String(sizes.body));

        const gridMetrics = await page.evaluate(readCardMetrics);

        await page.locator(".view button").first().click();
        await page.waitForTimeout(400);
        const listMetrics = await page.evaluate(readCardMetrics);
        const blocks = [...Object.values(gridMetrics.blocks), ...Object.values(listMetrics.blocks)];
        check(
          "есть карточки с ценой, граммовкой и кнопкой «+»",
          blocks.length >= 3,
          String(blocks.length),
        );
        check(
          "в нижней строке граммовка слева, затем цена, затем кнопка «+» рядом с ценой",
          blocks.every(
            (block) => block.weightsFirst && block.centered && block.gap >= 6 && block.gap <= 16,
          ),
          JSON.stringify(blocks),
        );
        check(
          "цена крупная и жирная",
          blocks.every((block) => block.priceFont >= 20 && block.priceWeight >= 600),
          JSON.stringify(blocks.map((block) => [block.priceFont, block.priceWeight])),
        );
        check(
          "граммовка не мельче 15 px",
          blocks.every((block) => block.weightsFont === null || block.weightsFont >= 15),
          JSON.stringify(blocks.map((block) => block.weightsFont)),
        );
        check(
          "кнопка «+» круглая и залита цветом активного раздела вверху",
          [gridMetrics, listMetrics].every(
            (metrics) =>
              metrics.tab !== null &&
              Object.values(metrics.blocks).every(
                (block) =>
                  block.addRound &&
                  block.addBg === metrics.tab.bg &&
                  block.addColor === metrics.tab.color,
              ),
          ),
          JSON.stringify({
            grid: gridMetrics.blocks,
            list: listMetrics.blocks,
            tab: gridMetrics.tab,
          }),
        );
        check(
          "зазор между ценой и кнопкой одинаковый на строках и в списке",
          new Set(
            [...Object.values(listMetrics.blocks), gridMetrics.blocks.row]
              .filter(Boolean)
              .map((block) => block.gap),
          ).size === 1,
          JSON.stringify(blocks),
        );
        check(
          "блюдо без фото выглядит одинаково в режиме сетки и в режиме списка",
          gridMetrics.plain !== null &&
            JSON.stringify(gridMetrics.plain) === JSON.stringify(listMetrics.plain),
          `${JSON.stringify(gridMetrics.plain)} vs ${JSON.stringify(listMetrics.plain)}`,
        );
        const listShape = await page.evaluate(() => {
          const list = document.querySelector(".list").getBoundingClientRect();
          const cards = [...document.querySelectorAll(".list .dish")];
          return {
            notFullWidth: cards.filter((card) => {
              const box = card.getBoundingClientRect();
              return Math.abs(box.width - list.width) > 2;
            }).length,
            photoWidths: [...document.querySelectorAll(".list .dish-img-btn")].map((node) =>
              Math.round(node.getBoundingClientRect().width),
            ),
          };
        });
        check(
          "в списке каждое блюдо занимает отдельную строку",
          listShape.notFullWidth === 0,
          JSON.stringify(listShape),
        );
        check(
          "в списке фото маленькие",
          listShape.photoWidths.length > 0 &&
            listShape.photoWidths.every((w) => w >= 90 && w <= 140),
          JSON.stringify(listShape.photoWidths),
        );
        const list = await page.evaluate(() => ({
          rowsWithPhoto: [...document.querySelectorAll(".dish.tile, .dish.wide")].every((node) =>
            Boolean(node.querySelector(".dish-img img")),
          ),
          plainImages: [...document.querySelectorAll(".dish.row")].reduce(
            (sum, node) => sum + node.querySelectorAll("img, .dish-img-btn").length,
            0,
          ),
          overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        }));
        check(
          "в списке фото только у блюд с фото",
          list.rowsWithPhoto && list.plainImages === 0,
          JSON.stringify(list),
        );
        check("в списке нет горизонтальной прокрутки", list.overflow <= 0, String(list.overflow));
        await screenshot(page, `public-list-${width}.png`);

        check("нет ошибок JS", errors.length === 0, errors.join(" || "));
        await context.close();
      } finally {
        await browser.close();
      }
      await report(t);
    },
  );
}

async function openFirstDish(page) {
  await page.locator(".is-grid .dish.tile .dish-text").first().click();
  await page.waitForTimeout(600);
}

async function currentDishName(page) {
  const label = await page.locator(".dish-view").getAttribute("aria-label");
  return (label ?? "").replace(/^Блюдо:\s*/, "");
}

/** Карточка блюда в главном меню целиком на экране. */
async function menuCardVisible(page, name) {
  return page.evaluate((dishName) => {
    const card = [...document.querySelectorAll(".public-menu [data-menu-dish]")].find(
      (node) => node.querySelector(".dish-name")?.textContent === dishName,
    );
    if (!card) return false;
    const box = card.getBoundingClientRect();
    return box.height > 0 && box.top >= 0 && box.bottom <= window.innerHeight;
  }, name);
}

test(
  "Просмотр блюда: непрерывная лента, как в Instagram, только вертикальная прокрутка",
  { skip },
  async (t) => {
    const { check, report } = createChecker();
    const browser = await launchBrowser();
    try {
      const { context, page, errors } = await openMenu(browser, 390);
      await openFirstDish(page);
      const dialog = page.getByRole("dialog", { name: /^Блюдо:/ });
      const firstLabel = await dialog.getAttribute("aria-label");

      check("стрелок «предыдущее / следующее» нет", (await page.locator(".ds-nav").count()) === 0);
      const snap = await page
        .locator(".dv-scroll")
        .evaluate((node) => getComputedStyle(node).scrollSnapType);
      check("лента не прилипает постранично, а листается мягко", /none/.test(snap), snap);

      await page.keyboard.press("ArrowRight");
      await page.waitForTimeout(300);
      check(
        "клавиша «вправо» блюдо не меняет",
        (await dialog.getAttribute("aria-label")) === firstLabel,
      );
      await page.locator(".dv-scroll").evaluate((node) => {
        const touch = (x) => new Touch({ identifier: 1, target: node, clientX: x, clientY: 300 });
        const fire = (type, x) =>
          node.dispatchEvent(
            new TouchEvent(type, {
              bubbles: true,
              cancelable: true,
              touches: type === "touchend" ? [] : [touch(x)],
              changedTouches: [touch(x)],
            }),
          );
        fire("touchstart", 320);
        fire("touchmove", 60);
        fire("touchend", 60);
      });
      await page.waitForTimeout(400);
      check("свайп вбок блюдо не меняет", (await dialog.getAttribute("aria-label")) === firstLabel);

      const geometry = () =>
        page.locator(".dv-scroll").evaluate((scroller) => {
          const top = scroller.getBoundingClientRect().top;
          const pages = [...scroller.querySelectorAll("[data-dish-id]")].map(
            (node) => node.getBoundingClientRect().top - top,
          );
          return {
            scrollTop: Math.round(scroller.scrollTop),
            client: scroller.clientHeight,
            pages,
          };
        });
      const opened = await geometry();
      check(
        "открытое блюдо стоит в начале ленты",
        opened.pages.some((value) => Math.abs(value) <= 2),
        JSON.stringify(opened.pages.slice(0, 4)),
      );

      await page.mouse.move(195, 500);
      await page.mouse.wheel(0, 300);
      await page.waitForTimeout(900);
      const soft = await geometry();
      check(
        "мягкая прокрутка не прыгает к началу следующего блюда",
        Math.abs(soft.scrollTop - 300) <= 6,
        JSON.stringify({ scrollTop: soft.scrollTop }),
      );
      const nextTop = soft.pages.find((value) => value > 0);
      check(
        "следующее блюдо уже видно под текущим",
        nextTop !== undefined && nextTop < soft.client - 40,
        JSON.stringify({ nextTop, client: soft.client }),
      );
      await screenshot(page, "public-dish-feed.png");

      await page.mouse.wheel(0, 2200);
      await page.waitForTimeout(900);
      const farLabel = await dialog.getAttribute("aria-label");
      check(
        "прокрутка вниз открывает следующие блюда",
        farLabel !== firstLabel,
        `${firstLabel} -> ${farLabel}`,
      );

      await page.mouse.wheel(0, -6000);
      await page.waitForTimeout(900);
      check(
        "прокрутка вверх возвращает первое блюдо",
        (await dialog.getAttribute("aria-label")) === firstLabel,
        String(await dialog.getAttribute("aria-label")),
      );

      await page.keyboard.press("Escape");
      await page.waitForTimeout(300);
      check("Esc закрывает просмотр", (await page.locator(".dish-view").count()) === 0);

      await page.locator(".dish-text").filter({ hasText: "Суп дня" }).first().click();
      await page.waitForTimeout(500);
      const plain = await page.evaluate(() => {
        const current = [...document.querySelectorAll("[data-dish-id].no-photo")].find((node) =>
          node.querySelector(".ds-name")?.textContent?.includes("Суп дня"),
        );
        return {
          found: Boolean(current),
          photo: current ? current.querySelectorAll(".ds-photo, .coin").length : -1,
          price: Boolean(current?.querySelector(".price")?.textContent?.trim()),
          add:
            Boolean(current?.querySelector(".add, .qty")) ||
            current?.querySelector(".price")?.textContent?.trim() === "Уточняйте у официанта",
        };
      });
      check(
        "в открытом блюде без фото нет блока фото и заглушки",
        plain.found && plain.photo === 0,
        JSON.stringify(plain),
      );
      check(
        "у блюда без фото остаются название, цена и добавление",
        plain.price && plain.add,
        JSON.stringify(plain),
      );
      await screenshot(page, "public-dish-no-photo.png");

      check("нет ошибок JS", errors.length === 0, errors.join(" || "));
      await context.close();
    } finally {
      await browser.close();
    }
    await report(t);
  },
);

test(
  "Просмотр блюда: верхнее меню разделов работает как на главной, выход возвращает к тому же блюду",
  { skip },
  async (t) => {
    const { check, report } = createChecker();
    const browser = await launchBrowser();
    try {
      const { context, page, errors } = await openMenu(browser, 390);

      const tabs = page.locator(".rail .tab");
      const tabCount = await tabs.count();
      check("в верхнем меню несколько разделов", tabCount >= 4, String(tabCount));

      // Главная: тап по разделу прокручивает к нему, активная вкладка видна в ленте.
      await tabs.nth(3).click();
      await page.waitForTimeout(1200);
      const mainTab = await page.evaluate(() => {
        const rail = document.querySelector(".rail");
        const on = rail.querySelector(".tab.is-on");
        const railBox = rail.getBoundingClientRect();
        const box = on.getBoundingClientRect();
        return {
          name: on.textContent,
          visible: box.left >= railBox.left - 1 && box.right <= railBox.right + 1,
        };
      });
      check("на главной активная вкладка видна в ленте", mainTab.visible, JSON.stringify(mainTab));

      await page.evaluate(() => window.scrollTo(0, 0));
      await openFirstDish(page);
      const viewTabs = page.locator(".dish-view .rail .tab");
      check(
        "в просмотре блюда те же разделы, что на главной",
        (await viewTabs.count()) === tabCount,
        `${await viewTabs.count()} vs ${tabCount}`,
      );

      await viewTabs.nth(3).click();
      await page.waitForTimeout(700);
      check(
        "тап по разделу в просмотре не выходит на главную",
        (await page.locator(".dish-view").count()) === 1,
      );
      const viewTab = await page.evaluate(() => {
        const rail = document.querySelector(".dish-view .rail");
        const on = rail.querySelector(".tab.is-on");
        const railBox = rail.getBoundingClientRect();
        const box = on.getBoundingClientRect();
        const page = [...document.querySelectorAll("[data-dish-id]")].find((node) => {
          const scroller = node.closest(".dv-scroll").getBoundingClientRect();
          const top = node.getBoundingClientRect().top - scroller.top;
          return top >= -2 && top <= scroller.height * 0.2;
        });
        return {
          name: on.textContent,
          visible: box.left >= railBox.left - 1 && box.right <= railBox.right + 1,
          pageCategory: page?.querySelector(".ds-cat")?.textContent,
        };
      });
      check(
        "тап по разделу в просмотре открывает первое блюдо этого раздела",
        viewTab.name === mainTab.name && viewTab.pageCategory === mainTab.name,
        JSON.stringify({ viewTab, mainTab }),
      );
      check(
        "в просмотре активная вкладка видна в ленте, как на главной",
        viewTab.visible,
        JSON.stringify(viewTab),
      );

      await page.mouse.move(195, 500);
      await page.mouse.wheel(0, 3000);
      await page.waitForTimeout(1200);
      const followed = await page.evaluate(() => {
        const rail = document.querySelector(".dish-view .rail");
        const on = rail.querySelector(".tab.is-on");
        const railBox = rail.getBoundingClientRect();
        const box = on.getBoundingClientRect();
        return {
          name: on.textContent,
          visible: box.left >= railBox.left - 1 && box.right <= railBox.right + 1,
        };
      });
      check(
        "при прокрутке ленты активный раздел меняется и лента разделов следует за ним",
        followed.name !== mainTab.name && followed.visible,
        JSON.stringify(followed),
      );
      await screenshot(page, "public-dish-rail.png");

      // Баннера и крестика нет, вместо них кнопка «домой» внизу слева.
      check(
        "в просмотре нет баннера заведения и крестика",
        (await page.locator(".dish-view .dv-banner, .dish-view .dv-close").count()) === 0 &&
          (await page.getByRole("button", { name: "Закрыть просмотр" }).count()) === 0,
      );
      const homeButton = page.getByRole("button", { name: "Вернуться в меню" });
      check("в просмотре есть кнопка «домой»", await homeButton.isVisible());
      const home = await page.evaluate(() => {
        const view = document.querySelector(".dish-view").getBoundingClientRect();
        const button = document.querySelector(".dish-view .dv-home").getBoundingClientRect();
        const head = document.querySelector(".dish-view .dv-head").getBoundingClientRect();
        return {
          left: Math.round(button.left - view.left),
          bottom: Math.round(view.bottom - button.bottom),
          size: Math.round(button.width),
          svg: Boolean(document.querySelector(".dish-view .dv-home svg")),
          headHeight: Math.round(head.height),
        };
      });
      check(
        "кнопка «домой» круглая, слева внизу, как стрелка «наверх»",
        home.left >= 8 && home.left <= 16 && home.bottom >= 8 && home.size >= 44 && home.svg,
        JSON.stringify(home),
      );
      check(
        "сверху в просмотре остаётся только лента разделов",
        home.headHeight <= 64,
        String(home.headHeight),
      );

      // «Домой»: возврат на главную к тому же блюду.
      const name = await currentDishName(page);
      await homeButton.click();
      await page.waitForTimeout(500);
      check("«домой» закрывает просмотр", (await page.locator(".dish-view").count()) === 0);
      check(
        "после «домой» главное меню показывает то же блюдо",
        await menuCardVisible(page, name),
        name,
      );
      await screenshot(page, "public-dish-return.png");

      // Esc возвращает так же.
      await page.locator(".public-menu [data-menu-dish] .dish-text").first().click();
      await page.waitForTimeout(500);
      await page.mouse.move(195, 500);
      await page.mouse.wheel(0, 1500);
      await page.waitForTimeout(900);
      const escName = await currentDishName(page);
      await page.keyboard.press("Escape");
      await page.waitForTimeout(500);
      check(
        "после Esc главное меню показывает то же блюдо",
        await menuCardVisible(page, escName),
        escName,
      );

      check("нет ошибок JS", errors.length === 0, errors.join(" || "));
      await context.close();
    } finally {
      await browser.close();
    }
    await report(t);
  },
);

test(
  "Кнопка «назад» телефона и браузера: закрывает окно меню, а не уходит со страницы",
  { skip },
  async (t) => {
    const { check, report } = createChecker();
    const browser = await launchBrowser();
    try {
      const { context, page, errors } = await openMenu(browser, 390);
      const menuUrl = page.url();
      const state = () =>
        page.evaluate(() => ({
          dish: Boolean(document.querySelector(".dish-view")),
          search: Boolean(document.querySelector(".search")),
          sheet: Boolean(document.querySelector(".sheet")),
          loaded: Boolean(document.querySelector(".public-menu")),
          path: location.pathname,
        }));

      await openFirstDish(page);
      await page.mouse.move(195, 500);
      await page.mouse.wheel(0, 1500);
      await page.waitForTimeout(900);
      const name = await currentDishName(page);
      await page.goBack();
      await page.waitForTimeout(700);
      const afterBack = await state();
      check(
        "«назад» закрывает просмотр блюда и остаётся в меню",
        !afterBack.dish && afterBack.loaded && page.url() === menuUrl,
        JSON.stringify(afterBack),
      );
      check("«назад» возвращает к тому же блюду", await menuCardVisible(page, name), name);

      await page.goForward();
      await page.waitForTimeout(500);
      check(
        "«вперёд» не ломает меню",
        (await state()).loaded && (await page.locator(".dish-view").count()) === 0,
      );

      await openFirstDish(page);
      await page.locator(".dish-view .icon-btn").click();
      await page.waitForTimeout(400);
      check("поиск открылся поверх просмотра", (await state()).search);
      await page.goBack();
      await page.waitForTimeout(600);
      const afterSearchBack = await state();
      check(
        "«назад» сначала закрывает поиск, просмотр остаётся",
        !afterSearchBack.search && afterSearchBack.dish,
        JSON.stringify(afterSearchBack),
      );
      await page.goBack();
      await page.waitForTimeout(600);
      check("второе «назад» закрывает просмотр", !(await state()).dish);

      await page.locator(".sticky .icon-btn").first().click();
      await page.waitForTimeout(400);
      check("поиск на главной открылся", (await state()).search);
      await page.goBack();
      await page.waitForTimeout(600);
      check("«назад» закрывает поиск на главной", !(await state()).search);

      await page.locator(".dish .add").first().click();
      await page.locator(".tray").click();
      await page.waitForTimeout(700);
      check("«Мой выбор» открылся", (await state()).sheet);
      await page.goBack();
      await page.waitForTimeout(600);
      const afterCart = await state();
      check(
        "«назад» закрывает «Мой выбор», список сохраняется",
        !afterCart.sheet && (await page.locator(".tray").count()) === 1,
        JSON.stringify(afterCart),
      );

      // Закрытие кнопкой «домой» не оставляет лишней записи: следующее «назад» выходит со страницы меню.
      await openFirstDish(page);
      await page.getByRole("button", { name: "Вернуться в меню" }).click();
      await page.waitForTimeout(700);
      check("«домой» закрыла просмотр", !(await state()).dish);
      const stateAfterClose = await page.evaluate(() => window.history.state?.pmLayers ?? 0);
      check(
        "после «домой» окон в истории не осталось",
        stateAfterClose === 0,
        String(stateAfterClose),
      );
      await page.goBack();
      await page.waitForTimeout(700);
      check(
        "после «домой» одно «назад» уходит со страницы меню, лишних записей нет",
        page.url() !== menuUrl,
        page.url(),
      );

      check("нет ошибок JS", errors.length === 0, errors.join(" || "));
      await context.close();
    } finally {
      await browser.close();
    }
    await report(t);
  },
);

for (const width of [360, 440]) {
  test(`Мой выбор ${width} px: предупреждение «Онлайн-заказа нет» заметно`, { skip }, async (t) => {
    const { check, report } = createChecker();
    const browser = await launchBrowser();
    try {
      const { context, page, errors } = await openMenu(browser, width, 780);
      await page.locator(".dish .add").first().click();
      await page.locator(".tray").click();
      const dialog = page.getByRole("dialog", { name: "Список для заказа" });
      await dialog.waitFor({ state: "visible" });
      await page.waitForTimeout(800);

      const warning = await page.evaluate(() => {
        const node = document.querySelector(".cart-warning");
        if (!node) return null;
        const box = node.getBoundingClientRect();
        const style = getComputedStyle(node);
        const text = getComputedStyle(node.querySelector("p"));
        const picked = document.querySelector(".picked")?.getBoundingClientRect();
        return {
          text: node.textContent?.replace(/\s+/g, " ").trim(),
          font: Number.parseFloat(text.fontSize),
          border: Number.parseFloat(style.borderTopWidth),
          background: style.backgroundColor,
          top: box.top,
          bottom: box.bottom,
          viewport: window.innerHeight,
          aboveList: picked ? box.bottom <= picked.top : false,
          icon: Boolean(node.querySelector("svg")),
        };
      });
      check("предупреждение есть в корзине", warning !== null);
      check(
        "текст предупреждения совпадает со SPEC",
        warning?.text === WARNING_TEXT,
        warning?.text,
      );
      check(
        "шрифт предупреждения не мельче 16 px",
        (warning?.font ?? 0) >= 16,
        String(warning?.font),
      );
      check(
        "предупреждение выделено рамкой, заливкой и иконкой",
        (warning?.border ?? 0) >= 1 &&
          warning?.background !== "rgba(0, 0, 0, 0)" &&
          warning?.icon === true,
        JSON.stringify(warning),
      );
      check("предупреждение стоит выше списка блюд", warning?.aboveList === true);
      check(
        "предупреждение видно без прокрутки",
        warning !== null && warning.bottom <= warning.viewport,
        JSON.stringify(warning),
      );
      await screenshot(page, `public-cart-${width}.png`);

      check("нет ошибок JS", errors.length === 0, errors.join(" || "));
      await context.close();
    } finally {
      await browser.close();
    }
    await report(t);
  });
}

test(
  "Просмотр блюда: компактная страница, цена и «+» справа как на главной, аллергены, разделитель",
  { skip },
  async (t) => {
    const { check, report } = createChecker();
    const browser = await launchBrowser();
    try {
      const { context, page, errors } = await openMenu(browser, 390);
      const main = await page.evaluate(readCardMetrics);
      const mainBlock = main.blocks.row ?? main.blocks.tile;

      await openFirstDish(page);
      const measure = () =>
        page.evaluate(() => {
          const scroller = document.querySelector(".dv-scroll");
          const top = scroller.getBoundingClientRect().top;
          const current = [...scroller.querySelectorAll("[data-dish-id]")].find((node) => {
            const offset = node.getBoundingClientRect().top - top;
            return offset > -4 && offset < scroller.clientHeight * 0.2;
          });
          if (!current) return null;
          const rect = (node) => node?.getBoundingClientRect();
          const body = rect(current.querySelector(".dv-body"));
          const photo = rect(current.querySelector(".ds-photo"));
          const cat = rect(current.querySelector(".ds-cat"));
          const buy = current.querySelector(".ds-foot .buy");
          const price = current.querySelector(".ds-foot .buy .price");
          const weights = current.querySelector(".ds-foot .weights");
          const control = current.querySelector(".ds-foot .add, .ds-foot .qty");
          const activeTab = document.querySelector(".dish-view .tab.is-on");
          const allergens = current.querySelector(".ds-allergens");
          const style = getComputedStyle(current);
          return {
            photoToCategory: photo && cat ? Math.round(cat.top - photo.bottom) : null,
            categoryFromTop: cat ? Math.round(cat.top - rect(current).top) : null,
            buyRightGap: buy ? Math.round(body.right - 20 - rect(buy).right) : null,
            priceFont: price ? Number.parseFloat(getComputedStyle(price).fontSize) : null,
            weightsFont: weights ? Number.parseFloat(getComputedStyle(weights).fontSize) : null,
            weightsFirst:
              weights && price
                ? rect(weights).right <= rect(price).left + 1 ||
                  rect(weights).bottom <= rect(price).top + 1
                : null,
            addBg: control ? getComputedStyle(control).backgroundColor : null,
            addColor: control ? getComputedStyle(control).color : null,
            tabBg: activeTab ? getComputedStyle(activeTab).backgroundColor : null,
            tabColor: activeTab ? getComputedStyle(activeTab).color : null,
            plusGap: control && price ? Math.round(rect(control).left - rect(price).right) : null,
            allergenHeight: allergens ? Math.round(rect(allergens).height) : null,
            allergenTitle: allergens
              ? Number.parseFloat(getComputedStyle(allergens.querySelector("h4")).fontSize)
              : null,
            allergenChip: allergens
              ? Number.parseFloat(getComputedStyle(allergens.querySelector(".al span")).fontSize)
              : null,
            separator: Number.parseFloat(style.borderBottomWidth),
            separatorColor: style.borderBottomColor,
            viewBackground: getComputedStyle(document.querySelector(".dish-view")).backgroundColor,
            nameFont: Number.parseFloat(
              getComputedStyle(current.querySelector(".ds-name")).fontSize,
            ),
            height: Math.round(rect(current).height),
          };
        });

      const withPhoto = await measure();
      check("страница блюда с фото найдена", withPhoto !== null);
      check(
        "между фото и названием раздела небольшой отступ",
        withPhoto.photoToCategory !== null && withPhoto.photoToCategory <= 16,
        String(withPhoto.photoToCategory),
      );
      check(
        "на странице блюда цена и «+» прижаты к правому краю",
        withPhoto.buyRightGap !== null && Math.abs(withPhoto.buyRightGap) <= 2,
        String(withPhoto.buyRightGap),
      );
      check(
        "на странице блюда граммовка слева, цена крупная, «+» рядом",
        withPhoto.weightsFirst === true &&
          withPhoto.priceFont >= 22 &&
          withPhoto.weightsFont >= 15 &&
          withPhoto.plusGap === mainBlock.gap,
        JSON.stringify({ withPhoto, mainBlock }),
      );
      check(
        "на странице блюда кнопка «+» цвета активного раздела",
        withPhoto.addBg !== null &&
          withPhoto.addBg === withPhoto.tabBg &&
          withPhoto.addColor === withPhoto.tabColor,
        JSON.stringify(withPhoto),
      );
      check(
        "аллергены компактные",
        withPhoto.allergenHeight !== null &&
          withPhoto.allergenHeight <= 100 &&
          withPhoto.allergenTitle <= 12 &&
          withPhoto.allergenChip <= 13.5,
        JSON.stringify(withPhoto),
      );
      check(
        "разделитель между блюдами толстый и отличается от фона",
        withPhoto.separator >= 12 && withPhoto.separatorColor !== withPhoto.viewBackground,
        JSON.stringify({ s: withPhoto.separator, c: withPhoto.separatorColor }),
      );
      await screenshot(page, "public-dish-page.png");

      await page.keyboard.press("Escape");
      await page.waitForTimeout(300);
      await page.locator(".dish.row .dish-text").first().click();
      await page.waitForTimeout(600);
      const plain = await measure();
      check("страница блюда без фото найдена", plain !== null);
      check(
        "у блюда без фото цена и «+» справа, граммовка слева, как на главной",
        plain.buyRightGap !== null &&
          Math.abs(plain.buyRightGap) <= 2 &&
          plain.weightsFirst !== false &&
          plain.plusGap === mainBlock.gap &&
          plain.priceFont >= 22,
        JSON.stringify({ plain, mainBlock }),
      );
      check(
        "страница блюда без фото компактная",
        plain.categoryFromTop <= 24 && plain.nameFont <= 30 && plain.height <= 340,
        JSON.stringify(plain),
      );
      await screenshot(page, "public-dish-page-no-photo.png");

      check("нет ошибок JS", errors.length === 0, errors.join(" || "));
      await context.close();
    } finally {
      await browser.close();
    }
    await report(t);
  },
);

test(
  "Просмотр блюда: «Мой выбор» и стрелка наверх внутри просмотра, лента не прилипает при прокрутке",
  { skip },
  async (t) => {
    const { check, report } = createChecker();
    const browser = await launchBrowser();
    try {
      const { context, page, errors } = await openMenu(browser, 390);
      await openFirstDish(page);
      const dialog = page.getByRole("dialog", { name: /^Блюдо:/ });
      const firstLabel = await dialog.getAttribute("aria-label");

      check(
        "стрелки наверх в начале ленты нет",
        (await page.locator(".dish-view .to-top:not(.dv-home)").count()) === 0,
      );
      check(
        "«Мой выбор» пуст, пока ничего не добавлено",
        (await page.locator(".tray").count()) === 0,
      );

      await page.locator(".dish-view [data-dish-id] .add").first().click();
      await page.waitForTimeout(300);
      const stepper = await page.evaluate(() => {
        const qty = document.querySelector(".dish-view [data-dish-id] .qty");
        const tab = document.querySelector(".dish-view .tab.is-on");
        return {
          qty: qty?.querySelector("b")?.textContent,
          sameColor:
            qty && tab
              ? getComputedStyle(qty).backgroundColor === getComputedStyle(tab).backgroundColor
              : false,
        };
      });
      check(
        "кнопка «+» добавляет блюдо, счётчик того же цвета, что активный раздел",
        stepper.qty === "1" && stepper.sameColor,
        JSON.stringify(stepper),
      );
      await page.waitForTimeout(400);
      const tray = page.locator(".tray");
      check("«Мой выбор» появился в просмотре блюда", await tray.isVisible());
      const stacking = await page.evaluate(() => {
        const box = document.querySelector(".tray").getBoundingClientRect();
        const top = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
        return {
          onTop: Boolean(top?.closest(".tray")),
          bottom: Math.round(window.innerHeight - box.bottom),
        };
      });
      check(
        "«Мой выбор» лежит поверх просмотра и доступен для нажатия",
        stacking.onTop,
        JSON.stringify(stacking),
      );

      // Непрерывная прокрутка с инерцией: лента не должна дёргаться к верху блюда.
      const drift = await page.locator(".dv-scroll").evaluate(async (scroller) => {
        const start = scroller.scrollTop;
        const frame = () => new Promise((resolve) => requestAnimationFrame(resolve));
        for (let index = 0; index < 90; index += 1) {
          scroller.scrollTop += 22;
          await frame();
        }
        const expected = start + 90 * 22;
        await new Promise((resolve) => setTimeout(resolve, 900));
        return { expected, actual: Math.round(scroller.scrollTop) };
      });
      check(
        "при непрерывной прокрутке лента не прилипает к верху блюда",
        Math.abs(drift.actual - drift.expected) <= 3,
        JSON.stringify(drift),
      );
      check(
        "после прокрутки текущее блюдо сменилось",
        (await dialog.getAttribute("aria-label")) !== firstLabel,
      );

      const top = page.locator(".dish-view .to-top:not(.dv-home)");
      check("стрелка наверх появилась после прокрутки", await top.isVisible());
      const raised = await page.evaluate(() => {
        const arrow = document
          .querySelector(".dish-view .to-top:not(.dv-home)")
          .getBoundingClientRect();
        const tray = document.querySelector(".tray").getBoundingClientRect();
        return arrow.bottom <= tray.top + 1;
      });
      check("стрелка не перекрывает «Мой выбор»", raised);
      const homeAboveTray = await page.evaluate(() => {
        const home = document.querySelector(".dish-view .dv-home").getBoundingClientRect();
        const tray = document.querySelector(".tray").getBoundingClientRect();
        const arrow = document
          .querySelector(".dish-view .to-top:not(.dv-home)")
          .getBoundingClientRect();
        return {
          aboveTray: home.bottom <= tray.top + 1,
          sameLineAsArrow: Math.abs(home.bottom - arrow.bottom) <= 1,
          leftOfArrow: home.right < arrow.left,
        };
      });
      check(
        "кнопка «домой» стоит слева, на одной линии со стрелкой, над «Мой выбор»",
        homeAboveTray.aboveTray && homeAboveTray.sameLineAsArrow && homeAboveTray.leftOfArrow,
        JSON.stringify(homeAboveTray),
      );
      await top.click();
      await page.waitForTimeout(1500);
      const afterTop = await page
        .locator(".dv-scroll")
        .evaluate((node) => Math.round(node.scrollTop));
      check("стрелка возвращает к началу ленты", afterTop <= 2, String(afterTop));
      check(
        "после стрелки текущее блюдо снова первое",
        (await dialog.getAttribute("aria-label")) === firstLabel,
        String(await dialog.getAttribute("aria-label")),
      );
      check(
        "после возврата наверх стрелка скрыта",
        (await page.locator(".dish-view .to-top:not(.dv-home)").count()) === 0,
      );

      await tray.click();
      const sheet = page.getByRole("dialog", { name: "Список для заказа" });
      await sheet.waitFor({ state: "visible" });
      await page.waitForTimeout(700);
      const layers = await page.evaluate(() => {
        const box = document.querySelector(".sheet").getBoundingClientRect();
        const hit = document.elementFromPoint(box.left + box.width / 2, box.top + 80);
        const scrim = document.querySelector(".scrim").getBoundingClientRect();
        const behind = document.elementFromPoint(scrim.left + 5, scrim.top + 5);
        return {
          sheetOnTop: Boolean(hit?.closest(".sheet")),
          scrimCoversView: Boolean(behind?.closest(".scrim")),
          warning: Boolean(document.querySelector(".sheet .cart-warning")),
        };
      });
      check(
        "«Мой выбор» открывается поверх просмотра блюда, с предупреждением",
        layers.sheetOnTop && layers.scrimCoversView && layers.warning,
        JSON.stringify(layers),
      );
      await screenshot(page, "public-dish-cart.png");

      await page.goBack();
      await page.waitForTimeout(600);
      check(
        "«назад» закрывает «Мой выбор», а просмотр блюда остаётся",
        (await page.locator(".sheet").count()) === 0 &&
          (await page.locator(".dish-view").count()) === 1,
      );
      await page.goBack();
      await page.waitForTimeout(600);
      check("второе «назад» закрывает просмотр", (await page.locator(".dish-view").count()) === 0);

      check("нет ошибок JS", errors.length === 0, errors.join(" || "));
      await context.close();
    } finally {
      await browser.close();
    }
    await report(t);
  },
);

for (const width of [320, 360]) {
  test(
    `Узкий экран ${width} px: длинные названия и пятизначные цены не наезжают друг на друга`,
    { skip },
    async (t) => {
      const { check, report } = createChecker();
      const browser = await launchBrowser();
      try {
        const { context, page, errors } = await openMenu(browser, width);

        // Подменяем текст прямо в странице: так видно худший случай без правки меню.
        await page.evaluate(() => {
          const long = "Château Margaux Premier Grand Cru Classé 2009, Бордо, красное сухое вино";
          for (const card of document.querySelectorAll(".dish")) {
            const name = card.querySelector(".dish-name");
            const price = card.querySelector(".price");
            if (name) name.textContent = long;
            if (price) price.textContent = "250 000 ₽";
          }
        });

        const rows = await page.evaluate(() => {
          const rect = (node) => node.getBoundingClientRect();
          return [...document.querySelectorAll(".dish")].map((card) => {
            const box = rect(card);
            const name = card.querySelector(".dish-name");
            const meta = card.querySelector(".buy");
            const foot = card.querySelector(".dish-foot");
            const control = card.querySelector(".add, .qty");
            const style = getComputedStyle(name);
            return {
              layout: card.className.split(/\s+/).at(-1),
              nameToPrice: Math.round(rect(meta).left - rect(name).right),
              sameLine: rect(name).bottom > rect(meta).top && rect(name).top < rect(meta).bottom,
              clamped: style.overflow === "hidden" && Number(style.webkitLineClamp) >= 2,
              cut: name.scrollHeight > name.clientHeight + 1,
              footInside: foot.scrollWidth <= foot.clientWidth + 1,
              controlInside: control ? rect(control).right <= box.right + 0.5 : true,
              priceInside: rect(meta).right <= box.right + 0.5 && rect(meta).left >= box.left - 0.5,
              pageOverflow:
                document.documentElement.scrollWidth - document.documentElement.clientWidth,
            };
          });
        });
        const plainRows = rows.filter((row) => row.layout === "row");
        check("есть строки без фото", plainRows.length > 0, String(plainRows.length));
        check(
          "название в строке без фото не упирается в цену: между ними зазор",
          plainRows.every((row) => !row.sameLine || row.nameToPrice >= 8),
          JSON.stringify(plainRows.slice(0, 3)),
        );
        check(
          "длинное название обрезается многоточием, а не вылезает",
          plainRows.every((row) => row.clamped && row.cut),
          JSON.stringify(plainRows.slice(0, 3)),
        );
        check(
          "цена пять-шесть знаков и «+» целиком внутри карточки (плитки, строки, широкие)",
          rows.every((row) => row.footInside && row.controlInside && row.priceInside),
          JSON.stringify(
            rows
              .filter((row) => !(row.footInside && row.controlInside && row.priceInside))
              .slice(0, 3),
          ),
        );
        check(
          "нет горизонтальной прокрутки страницы",
          rows.every((row) => row.pageOverflow <= 0),
          String(rows[0]?.pageOverflow),
        );
        await screenshot(page, `public-narrow-${width}.png`);

        check("нет ошибок JS", errors.length === 0, errors.join(" || "));
        await context.close();
      } finally {
        await browser.close();
      }
      await report(t);
    },
  );
}

test(
  "Иконки разделов: без цветной подложки, на светлой теме тёмные, на тёмной светлые",
  { skip },
  async (t) => {
    const { check, report } = createChecker();
    const browser = await launchBrowser();
    try {
      const readIcon = async (slug) => {
        const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
        const page = await context.newPage();
        await page.goto(`${ui.baseUrl}/r/${slug}`, { waitUntil: "networkidle" });
        const icon = await page.evaluate(() => {
          const coin = document.querySelector(".cat-head .coin");
          const svg = coin?.querySelector("svg");
          const style = getComputedStyle(coin);
          const rgb = (value) =>
            value
              .match(/\d+(\.\d+)?/g)
              ?.slice(0, 3)
              .map(Number) ?? [0, 0, 0];
          const [r, g, b] = rgb(getComputedStyle(svg).color);
          const bg = getComputedStyle(document.querySelector(".app")).backgroundColor;
          const [br, bgc, bb] = rgb(bg);
          const lum = (red, green, blue) => 0.2126 * red + 0.7152 * green + 0.0722 * blue;
          return {
            background: style.backgroundColor,
            image: style.backgroundImage,
            shadow: style.boxShadow,
            iconLum: lum(r, g, b),
            pageLum: lum(br, bgc, bb),
            hasSvg: Boolean(svg),
            size: Math.round(svg.getBoundingClientRect().width),
          };
        });
        await screenshot(page, `public-icons-${slug}.png`);
        await context.close();
        return icon;
      };
      const light = await readIcon(ui.venueSlug);
      const dark = await readIcon(`${ui.venueSlug}-dark`);
      for (const [name, icon] of [
        ["светлой", light],
        ["тёмной", dark],
      ]) {
        check(
          `на ${name} теме у иконки раздела нет цветной подложки`,
          icon.hasSvg &&
            icon.background === "rgba(0, 0, 0, 0)" &&
            icon.image === "none" &&
            icon.shadow === "none",
          JSON.stringify(icon),
        );
      }
      check(
        "на светлой теме иконка тёмная",
        light.iconLum < 90 && light.pageLum > 200,
        JSON.stringify(light),
      );
      check(
        "на тёмной теме иконка светлая",
        dark.iconLum > 165 && dark.pageLum < 60,
        JSON.stringify(dark),
      );
      check("иконка раздела не мельче 28 px", light.size >= 28 && dark.size >= 28);
    } finally {
      await browser.close();
    }
    await report(t);
  },
);

test("Меню для гостей: граммовка через слэш и раздел «О заведении»", { skip }, async (t) => {
  const { check, report } = createChecker();
  const browser = await launchBrowser();
  try {
    const { context, page, errors } = await openMenu(browser, 390);

    const weights = await page.evaluate(() => {
      const card = [...document.querySelectorAll(".dish")].find((node) =>
        node.querySelector(".dish-name")?.textContent?.includes("Ассорти на три соуса"),
      );
      return card?.querySelector(".weights")?.textContent?.trim() ?? null;
    });
    check(
      "граммовка через слэш выводится как «500 / 300 / 200 г»",
      weights === "500 / 300 / 200 г",
      String(weights),
    );

    await page.getByRole("button", { name: "О заведении" }).first().click();
    const sheet = page.getByRole("dialog", { name: "Информация о заведении" });
    await sheet.waitFor({ state: "visible" });
    await page.waitForTimeout(500);
    const about = await sheet.evaluate((node) => {
      const term = [...node.querySelectorAll("dt")].find((dt) => dt.textContent === "О заведении");
      const text = term?.nextElementSibling?.textContent ?? null;
      const box = node.querySelector(".sheet-scroll")?.getBoundingClientRect();
      return {
        text,
        insideScreen: box ? box.right <= window.innerWidth + 1 : false,
        pageOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      };
    });
    check(
      "в окне «О заведении» есть описание заведения",
      Boolean(about.text),
      JSON.stringify(about),
    );
    check(
      "описание не выходит за ширину экрана",
      about.insideScreen && about.pageOverflow <= 0,
      JSON.stringify(about),
    );
    await screenshot(page, "public-about.png");

    check("нет ошибок JS", errors.length === 0, errors.join(" || "));
    await context.close();
  } finally {
    await browser.close();
  }
  await report(t);
});
