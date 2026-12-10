import { test, expect } from "@playwright/test";
import { openAs } from "./_db";

// RM-20: the unit filter works with the keyboard alone (ARIA combobox + listbox).
test("RM-20: нэгжийн шүүлтүүрийг зөвхөн гараар сонгоно", async ({ browser }) => {
  const { ctx, page } = await openAs(browser, "admin.a");
  await page.goto("/hr");
  const trigger = page.getByRole("button", { name: "Бүгд нэгж", exact: true });
  await trigger.focus();
  await page.keyboard.press("ArrowDown");

  const search = page.getByRole("combobox", { name: "Нэгж хайх" });
  await expect(search).toBeFocused();
  const list = page.getByRole("listbox");
  // Opens on the current selection ("all")
  await expect(list.getByRole("option", { name: "Бүгд нэгж" })).toHaveAttribute("aria-selected", "true");

  // Typing filters (typeahead) and highlights the first match
  await page.keyboard.type("Тест хүний нөөцийн");
  const match = list.getByRole("option", { name: /Тест хүний нөөцийн хэлтэс А/ });
  await expect(match).toBeVisible();
  await expect(search).toHaveAttribute("aria-activedescendant", (await match.getAttribute("id"))!);

  // End / Home move the highlight; Enter picks; focus returns to the trigger
  await page.keyboard.press("Home");
  await expect(search).toHaveAttribute("aria-activedescendant", (await list.getByRole("option").first().getAttribute("id"))!);
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect(list).toBeHidden();
  const picked = page.getByRole("button", { name: /Тест хүний нөөцийн хэлтэс А/ });
  await expect(picked).toBeFocused();

  // No match + Enter keeps the current value
  await page.keyboard.press("ArrowDown");
  await page.keyboard.type("zzzz-байхгүй");
  await expect(page.getByRole("status").filter({ hasText: "Нэгж олдсонгүй" })).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(list).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(picked).toBeFocused();

  // Escape closes without changing the value
  await page.keyboard.press("ArrowDown");
  await expect(list).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(list).toBeHidden();
  await expect(picked).toBeFocused();
  await ctx.close();
});
