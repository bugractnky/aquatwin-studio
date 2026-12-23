// Opens a page from the side menu; on narrow screens the menu is behind a button.
export async function openPage(page, name) {
  const menu = page.getByRole("button", { name: /^(Menüyü aç|Open menu)$/ });
  const item = page
    .getByRole("navigation")
    .getByRole("button", { name, exact: true });
  await menu.or(item).first().waitFor();
  if (await menu.isVisible()) await menu.click();
  await item.click();
}

// Starts in the API workspace with no page or mission remembered.
export async function openApi(page) {
  await page.addInitScript(() => {
    if (!localStorage.getItem("aquatwin-source"))
      localStorage.setItem("aquatwin-source", "api");
  });
  await page.goto("/");
}
