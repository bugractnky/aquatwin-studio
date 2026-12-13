import { test, expect } from "@playwright/test";

test("language switches in place and persists across workspaces and reloads", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("Dil", { exact: true }).selectOption("en");
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(page.getByRole("heading", { name: "Mission control" })).toBeVisible();
  await expect(page.getByText("SYNTHETIC DATA", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Measurement records", exact: true }).click();
  await page.getByRole("searchbox").fill("S02");
  await page.getByLabel("Language", { exact: true }).selectOption("tr");
  await expect(page.getByRole("searchbox")).toHaveValue("S02");
  await expect(page.getByRole("heading", { name: "Ölçüm kayıtları" }).first()).toBeVisible();
  await page.getByRole("button", { name: "API çalışma alanı" }).click();
  await page.getByLabel("Dil", { exact: true }).selectOption("en");
  await page.reload();
  await expect(page.getByRole("heading", { name: "API workspace" })).toBeVisible();
  await expect(page.getByLabel("Language", { exact: true })).toHaveValue("en");
  await page.setViewportSize({ width: 375, height: 812 });
  await page.getByRole("button", { name: "Back to synthetic demo" }).click();
  await expect(page.getByLabel("Language", { exact: true })).toBeInViewport();
  await expect(page.getByRole("button", { name: "API workspace" })).toBeInViewport();
  await page.getByLabel("Language", { exact: true }).selectOption("tr");
  await expect(page.locator("html")).toHaveAttribute("lang", "tr");
  await expect(page.getByRole("heading", { name: "Görev kontrolü" })).toBeVisible();
});
