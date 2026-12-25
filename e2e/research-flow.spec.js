import { test, expect } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { openPage } from "./pages.js";

const api = process.env.E2E_API_URL || "http://127.0.0.1:8000";
const token = process.env.AQUATWIN_INGEST_TOKEN;
const headers = { Authorization: `Bearer ${token}` };

// Four stations around (100, 60): outside the default box, so the view has to follow the measurements.
function packet(mission, reference, month, station) {
  return {
    schema_version: 1, id: randomUUID(), mission_id: mission.id,
    device_id: "E2E-RESEARCH", station_id: `RESEARCH-${station}`, source: "simulated",
    measured_at: `2026-${String(month).padStart(2, "0")}-15T09:00:00Z`,
    target_depth_m: 2, actual_depth_m: 2,
    position: { local_x_m: 100 + (station % 2 ? 10 : -10), local_north_m: 60 + (station < 2 ? -8 : 8), reference_id: reference },
    parameters: {
      temp: { value: 18 + month + station, unit: "degC", sensor_id: "E2E-RESEARCH-TEMP" },
      do: { value: 9 - month / 2 - station / 10, unit: "mg/L", sensor_id: "E2E-RESEARCH-DO" },
    },
    quality: "valid", quality_reason: "Synthetic research test, no physical measurement or calibration.", raw_samples: [],
  };
}
async function seed(request) {
  const reference = `research-e2e-${randomUUID().slice(0, 8)}`;
  const mission = { id: randomUUID(), name: `Research E2E ${randomUUID()}`, source: "simulated" };
  expect((await request.post(`${api}/api/v1/missions`, { headers, data: mission })).status()).toBe(201);
  const packets = [1, 2].flatMap((month) => [0, 1, 2, 3].map((station) => packet(mission, reference, month, station)));
  for (const data of packets)
    expect((await request.post(`${api}/api/v1/measurements`, { headers, data })).status()).toBe(201);
  expect((await request.post(`${api}/api/v1/measurements`, { headers, data: packets[0] })).status()).toBe(200);
  return { mission, reference };
}
const fits = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

test("one click opens the 4D view: calculated, in 3D, with every period ready to replay", async ({ page, request }) => {
  test.setTimeout(90000);
  test.skip(!token, "Set AQUATWIN_INGEST_TOKEN to match the isolated test API");
  const { mission, reference } = await seed(request);
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  // The mission is the only remembered choice; parallel tests may add newer missions.
  await page.addInitScript((id) => localStorage.setItem("aquatwin-api-mission", id), mission.id);
  await page.goto("/");
  await openPage(page, "4D görünüm");
  await expect(page.getByRole("combobox", { name: "Görev", exact: true })).toHaveValue(mission.id);
  const panel = page.getByRole("region", { name: "Araştırma ve 4D analiz", exact: true });
  const results = panel.getByLabel("Araştırma sonuçları", { exact: true });
  await expect(results).toBeVisible({ timeout: 35000 });
  const twin = results.getByRole("region", { name: "Araştırma verilerinin üç boyutlu görünümü", exact: true });
  await expect(twin).toBeVisible();
  await expect.poll(async () => await twin.locator("canvas").count() > 0 || await twin.getByText(/WebGL kullanılamıyor/).count() > 0).toBe(true);
  if (await twin.locator("canvas").count()) {
    await expect(twin.locator("canvas")).toBeVisible();
    await twin.getByRole("button", { name: "Sağa döndür", exact: true }).click();
    // The wheel moves the page even while the pointer is over the picture.
    await page.evaluate(() => window.scrollTo(0, 0));
    await twin.locator("canvas").hover();
    const before = await page.evaluate(() => window.scrollY);
    await page.mouse.wheel(0, 150);
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(before);
  }
  const timeline = results.getByRole("group", { name: "4D zaman çizelgesi", exact: true });
  const slider = timeline.getByRole("slider", { name: "Tarihsel dönem" });
  const now = results.getByRole("complementary", { name: "Gösterilen dönem", exact: true });
  await expect(slider).toHaveValue("1");
  await expect(timeline.getByRole("status")).toContainText("Şubat 2026 · 2/2");
  await expect(now).toContainText("21,5 °C");
  await panel.screenshot({ path: "test-results/research-desktop.png" });

  await timeline.getByRole("button", { name: /^Oca 2026/ }).click();
  await expect(slider).toHaveValue("0");
  await expect(now).toContainText("Ocak 2026");
  await expect(now).toContainText("20,5 °C");
  await timeline.getByRole("button", { name: "Oynat", exact: true }).click();
  await expect(slider).toHaveValue("1", { timeout: 15000 });
  await expect(timeline.getByRole("button", { name: "Oynat", exact: true })).toBeVisible();
  await timeline.getByRole("button", { name: "Önceki dönem", exact: true }).click();
  await expect(slider).toHaveValue("0");

  const scale = panel.getByRole("combobox", { name: "Renk ölçeği", exact: true });
  await expect(scale).toHaveValue("fixed");
  const ticks = results.locator(".research-key .scale-ticks");
  await expect(ticks).toHaveText("1522,530");
  await scale.selectOption("own");
  await expect(ticks).not.toHaveText("1522,530");
  await expect(now).toContainText("Renkler yalnız bu dönem içindir");
  await scale.selectOption("fixed");
  await expect(ticks).toHaveText("1522,530");

  await panel.getByRole("combobox", { name: "Ne gösterilsin?", exact: true }).selectOption("do");
  await expect(now).toContainText("8,35 mg/L", { timeout: 35000 });
  await expect(now).toContainText("Ocak 2026");
  await panel.getByRole("combobox", { name: "Dönem", exact: true }).selectOption("year");
  await expect(timeline.getByRole("status")).toContainText("2026 · 1/1", { timeout: 35000 });

  await page.reload();
  await expect(page.getByRole("combobox", { name: "Görev", exact: true })).toHaveValue(mission.id);
  await expect(results).toBeVisible({ timeout: 35000 });
  await expect(panel.getByLabel("Araştırma koordinat referansı", { exact: true })).toHaveValue(reference);
  expect(errors).toEqual([]);
});

test("research compares API models, displays separate uncertainty and keeps settings available", async ({ page, request }) => {
  test.setTimeout(90000);
  test.skip(!token, "Set AQUATWIN_INGEST_TOKEN to match the isolated test API");
  const { mission, reference } = await seed(request);
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.addInitScript(() => localStorage.setItem("aquatwin-source", "api"));
  await page.goto("/");
  const choice = page.getByRole("combobox", { name: "Görev", exact: true });
  await choice.selectOption(mission.id);
  await openPage(page, "4D görünüm");
  await expect(choice).toHaveValue(mission.id);
  const panel = page.getByRole("region", { name: "Araştırma ve 4D analiz", exact: true });
  const results = panel.getByLabel("Araştırma sonuçları", { exact: true });
  await expect(results).toBeVisible({ timeout: 35000 });

  await panel.getByRole("button", { name: "2D harita", exact: true }).click();
  await expect(results.getByRole("img", { name: "Su kalitesi 2D derinlik haritası" })).toBeVisible();
  await panel.getByRole("combobox", { name: "Gösterim", exact: true }).selectOption("std");
  await expect(results.getByRole("img", { name: "GP standart sapma 2D derinlik haritası" })).toBeVisible();
  await expect(results).toContainText("GP standart sapması");
  await panel.getByText("Tahminler ne kadar tutuyor?", { exact: true }).click();
  const comparison = panel.getByRole("table", { name: "İstasyon dışarıda bırakmalı model karşılaştırması" });
  await expect(comparison).toContainText("Gaussian Process");

  await panel.getByRole("button", { name: "Görevleri ve ayarları değiştir", exact: true }).click();
  await expect(panel.getByLabel("Araştırma koordinat referansı", { exact: true })).toHaveValue(reference);
  await expect(panel.getByLabel("Doğu alt sınırı (m)", { exact: true })).toHaveValue("85");
  await expect(panel.getByLabel("Kuzey üst sınırı (m)", { exact: true })).toHaveValue("73");
  await panel.getByRole("button", { name: "Yalnız bu görev", exact: true }).click();
  await panel.getByLabel("Destek yarıçapı (m)", { exact: true }).fill("40");
  await expect(results).toContainText("Ayarlar veya görev listesi değişti");
  await panel.getByRole("button", { name: "Araştırmayı hesapla", exact: true }).click();
  await expect(results).not.toContainText("Ayarlar veya görev listesi değişti", { timeout: 35000 });
  await expect(results).toContainText("1 görev, 2 dönem, 8 ölçüm.");

  // A calculation is a snapshot; a later measurement (a fifth station) is announced, not mixed in.
  expect((await request.post(`${api}/api/v1/measurements`, { headers, data: packet(mission, reference, 2, 4) })).status()).toBe(201);
  await expect(results).toContainText("Bu hesaptan sonra yeni ölçüm geldi", { timeout: 15000 });
  await results.getByRole("button", { name: "Yeniden hesapla", exact: true }).click();
  await expect(results).toContainText("1 görev, 2 dönem, 9 ölçüm.", { timeout: 35000 });
  await expect(results).not.toContainText("Bu hesaptan sonra yeni ölçüm geldi");

  await page.getByLabel("Dil", { exact: true }).selectOption("en");
  await expect(page.getByRole("combobox", { name: "Mission", exact: true })).toHaveValue(mission.id);
  await expect(page.getByLabel("Research results", { exact: true })).toContainText("1 mission, 2 periods, 9 observations.");
  await expect(page.getByLabel("Research coordinate reference", { exact: true })).toHaveValue(reference);
  await page.getByLabel("Language", { exact: true }).selectOption("tr");
  const download = page.waitForEvent("download");
  await results.getByRole("button", { name: "Araştırma JSON indir", exact: true }).click();
  expect((await download).suggestedFilename()).toContain("aquatwin-research-");

  await page.setViewportSize({ width: 390, height: 844 });
  await expect(panel).toBeVisible();
  expect(await fits(page)).toBe(true);
  await panel.screenshot({ path: "test-results/research-mobile.png" });
  await panel.getByRole("button", { name: "3D görünüm", exact: true }).click();
  await expect(results.getByRole("region", { name: "Araştırma verilerinin üç boyutlu görünümü", exact: true })).toBeVisible();
  expect(await fits(page)).toBe(true);
  expect(errors).toEqual([]);
});
