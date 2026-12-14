import { test, expect } from "@playwright/test";
import { randomUUID } from "node:crypto";

const api = process.env.E2E_API_URL || "http://127.0.0.1:8000";
const token = process.env.AQUATWIN_INGEST_TOKEN;

test("research compares API models, replays observed UTC periods and displays separate uncertainty", async ({ page, request }) => {
  test.setTimeout(90000);
  test.skip(!token, "Set AQUATWIN_INGEST_TOKEN to match the isolated test API");
  const headers = { Authorization: `Bearer ${token}` };
  const mission = { id: randomUUID(), name: `Research E2E ${randomUUID()}`, source: "simulated" };
  expect((await request.post(`${api}/api/v1/missions`, { headers, data: mission })).status()).toBe(201);
  const packets = [];
  for (const month of [1, 2]) {
    for (let station = 0; station < 4; station++) {
      const packet = {
        schema_version: 1, id: randomUUID(), mission_id: mission.id,
        device_id: "E2E-RESEARCH", station_id: `RESEARCH-${station}`, source: "simulated",
        measured_at: `2026-${String(month).padStart(2, "0")}-15T09:00:00Z`,
        target_depth_m: 2, actual_depth_m: 2,
        position: { local_x_m: (station % 2 ? 10 : -10), local_north_m: station < 2 ? -8 : 8, reference_id: "research-fixture-v1" },
        parameters: { temp: { value: 18 + month + station, unit: "degC", sensor_id: "E2E-RESEARCH-TEMP" } },
        quality: "valid", quality_reason: "Synthetic research test, no physical measurement or calibration.", raw_samples: [],
      };
      packets.push(packet);
      expect((await request.post(`${api}/api/v1/measurements`, { headers, data: packet })).status()).toBe(201);
    }
  }
  expect((await request.post(`${api}/api/v1/measurements`, { headers, data: packets[0] })).status()).toBe(200);
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.addInitScript(() => localStorage.setItem("aquatwin-source", "api"));
  await page.goto("/");
  await page.getByRole("combobox", { name: "Görev", exact: true }).selectOption(mission.id);
  const panel = page.getByRole("region", { name: "Araştırma ve 4D analiz", exact: true });
  await expect(panel).toBeVisible();
  await expect(panel.getByLabel("Araştırma koordinat referansı", { exact: true })).toHaveValue("research-fixture-v1");
  await panel.getByRole("button", { name: "Araştırmayı hesapla", exact: true }).click();
  const results = panel.getByLabel("Araştırma sonuçları", { exact: true });
  await expect(results).toBeVisible({ timeout: 35000 });
  await expect(results.getByRole("table", { name: "İstasyon dışarıda bırakmalı model karşılaştırması" })).toContainText("Gaussian Process");
  await expect(results.getByRole("img", { name: "Su kalitesi 2D derinlik haritası" })).toBeVisible();
  await page.getByLabel("Dil", { exact: true }).selectOption("en");
  await expect(page.getByRole("combobox", { name: "Mission", exact: true })).toHaveValue(mission.id);
  await expect(page.getByLabel("Research results", { exact: true })).toContainText("Gaussian Process");
  await expect(page.getByLabel("Research coordinate reference", { exact: true })).toHaveValue("research-fixture-v1");
  await page.getByLabel("Language", { exact: true }).selectOption("tr");
  await panel.screenshot({ path: "test-results/research-desktop.png" });
  await expect(results.getByRole("slider", { name: "Tarihsel dönem" })).toHaveValue("1");
  await results.getByRole("button", { name: "Önceki dönem", exact: true }).click();
  await expect(results.getByRole("slider", { name: "Tarihsel dönem" })).toHaveValue("0", { timeout: 35000 });
  await expect(results).toContainText("2026");
  await results.getByRole("combobox", { name: "Gösterim", exact: true }).selectOption("std");
  await expect(results.getByRole("img", { name: "GP standart sapma 2D derinlik haritası" })).toBeVisible();
  await results.getByRole("button", { name: "3D araştırma hacmi", exact: true }).click();
  const twin = results.getByRole("region", { name: "Araştırma verilerinin üç boyutlu görünümü", exact: true });
  await expect(twin).toBeVisible();
  await expect.poll(async () => await twin.locator("canvas").count() > 0 || await twin.getByText(/WebGL kullanılamıyor/).count() > 0).toBe(true);
  if (await twin.locator("canvas").count()) {
    await expect(twin.locator("canvas")).toBeVisible();
    await twin.getByRole("button", { name: "Sağa döndür", exact: true }).click();
  }
  await twin.screenshot({ path: "test-results/research-3d.png" });
  await expect(results).toContainText("GP standart sapması");
  const download = page.waitForEvent("download");
  await results.getByRole("button", { name: "Araştırma JSON indir", exact: true }).click();
  expect((await download).suggestedFilename()).toContain("aquatwin-research-");
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(panel).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await results.getByRole("button", { name: "2D derinlik dilimi", exact: true }).click();
  await panel.screenshot({ path: "test-results/research-mobile.png" });
  expect(errors).toEqual([]);
});
