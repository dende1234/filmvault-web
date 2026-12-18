import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

// Pages anyone can open. Each must render and have no serious or critical
// accessibility problems (axe-core, WCAG 2 A/AA).
const PAGES = ["/voorbeeld", "/login", "/register", "/gids", "/privacy", "/feedback", "/catalogus"];

for (const path of PAGES) {
  test(`${path} renders and is accessible`, async ({ page }) => {
    const res = await page.goto(path);
    expect(res?.status(), `status of ${path}`).toBeLessThan(400);
    await expect(page.locator("main, form, h1").first()).toBeVisible();
    const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
    const serious = violations.filter((v) => v.impact === "serious" || v.impact === "critical");
    expect(serious.map((v) => `${v.id}: ${v.nodes.length}× ${v.help}`)).toEqual([]);
  });
}

test("signed-out visitors are sent to the login page", async ({ page }) => {
  await page.goto("/dashboard");
  await expect(page).toHaveURL(/\/login/);
});

test("the tonight picker asks signed-out visitors to log in", async ({ page }) => {
  await page.goto("/vanavond");
  await expect(page).toHaveURL(/\/login/);
});

test("collection import, the insurance report and the CSV export ask you to log in", async ({ page }) => {
  await page.goto("/collections/import");
  await expect(page).toHaveURL(/\/login/);
  await page.goto("/collections/print");
  await expect(page).toHaveURL(/\/login/);
  await page.goto("/api/export");
  await expect(page).toHaveURL(/\/login/);
});

test("a release page stays public when the barcode is unknown", async ({ page }) => {
  const response = await page.goto("/uitgave/ab");
  expect(response?.status()).toBe(404);
  await expect(page).not.toHaveURL(/\/login/);
});

test("a catalogue release stays public and points signed-out visitors at login", async ({ page }) => {
  const direct = await page.goto("/uitgave/8712345678901");
  expect(direct?.status(), "release page").toBeLessThan(500);
  await expect(page).not.toHaveURL(/\/login/);
  const signIn = page.getByRole("link", { name: /Inloggen om aan te vullen|Sign in to suggest/i });
  const add = page.getByRole("link", { name: /Toevoegen aan mijn collectie|Add to my collection/ });
  if (await add.count()) {
    await expect(add.first()).toHaveAttribute("href", /\/register\?ref=uitgave&next=%2Fuitgave%2F/);
  }
  if (await signIn.count()) {
    await expect(signIn).toHaveAttribute("href", /\/login\?next=%2Fuitgave%2F/);
    const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
    const serious = violations.filter((v) => v.impact === "serious" || v.impact === "critical");
    expect(serious.map((v) => `${v.id}: ${v.nodes.length}× ${v.help}`)).toEqual([]);
  }
});

test("release suggestions ask signed-out visitors to log in", async ({ page }) => {
  const res = await page.goto("/admin/metadata-suggestions");
  expect(res?.status(), "metadata suggestions").toBeLessThan(400);
  await expect(page).toHaveURL(/\/login/);
});

test("login keeps a release page as the return path", async ({ page }) => {
  await page.goto("/login?next=%2Fuitgave%2F8712345678901");
  await expect(page.getByLabel(/e-?mail/i)).toBeVisible();
  await expect(page).toHaveURL(/\/login\?next=/);
  await expect(page.getByRole("link", { name: /Registreer|Register/ })).toHaveAttribute("href", /\/register\?next=%2Fuitgave%2F8712345678901/);
});

test("register names itself and keeps the return path", async ({ page }) => {
  await page.goto("/register?ref=uitgave&next=%2Fuitgave%2F8712345678901");
  await expect(page).toHaveTitle(/Gratis account aanmaken|Create a free account/);
  await expect(page.getByRole("heading", { name: /Account aanmaken|Create account/ })).toBeVisible();
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", /\/register$/);
  await expect(page.getByRole("link", { name: /Log in|Inloggen/ })).toHaveAttribute(
    "href",
    /\/login\?ref=uitgave&next=%2Fuitgave%2F8712345678901/,
  );
});

test("title overview pages stay public", async ({ page }) => {
  for (const path of ["/titel/film/0", "/titel/movie/550", "/titel/serie/-5", "/titel/film/abc"]) {
    const response = await page.goto(path);
    expect(response?.status(), path).toBe(404);
    await expect(page).not.toHaveURL(/\/login/);
  }
  for (const path of ["/titel/film/603", "/titel/serie/1399"]) {
    const response = await page.goto(path);
    expect(response?.status(), path).toBeLessThan(500);
    await expect(page).not.toHaveURL(/\/login/);
    const add = page.getByRole("link", { name: /Toevoegen aan mijn collectie|Add to my collection/ });
    if (await add.count()) {
      await expect(add.first()).toHaveAttribute("href", /\/register\?ref=titel&next=%2Ftitel%2F/);
    }
  }
});

test("robots lets search engines read title pages", async ({ request }) => {
  const response = await request.get("/robots.txt");
  expect(response.status()).toBe(200);
  const body = await response.text();
  expect(body).toContain("/titel");
  expect(body).toContain("/catalogus");
  expect(body).toContain("/uitgave");
});

test("the sitemap stays available", async ({ request }) => {
  const response = await request.get("/sitemap.xml");
  expect(response.status()).toBe(200);
  const body = await response.text();
  expect(body).toContain("/catalogus");
});

test("the film-list admin pages ask signed-out visitors to log in", async ({ page }) => {
  await page.goto("/admin/manage-films");
  await expect(page).toHaveURL(/\/login/);
  await page.goto("/admin/manage-films/00000000-0000-4000-8000-000000000001");
  await expect(page).toHaveURL(/\/login/);
});

test("the missing-metadata filter still sends signed-out visitors to login", async ({ page }) => {
  const res = await page.goto("/admin/manage-films?meta=missing");
  expect(res?.status(), "missing-metadata filter").toBeLessThan(400);
  await expect(page).toHaveURL(/\/login/);
  await expect(page.getByLabel(/e-?mail/i)).toBeVisible();
  const edit = await page.goto("/admin/manage-films/00000000-0000-4000-8000-000000000001?meta=missing");
  expect(edit?.status(), "edit page with the filter").toBeLessThan(400);
  await expect(page).toHaveURL(/\/login/);
});


test("sample collection can be filtered and demonstrates shopping without an account", async ({ page }) => {
  await page.goto("/voorbeeld");
  await page.getByRole("textbox").fill("Inception");
  await expect(page.getByText("Inception", { exact: true })).toBeVisible();
  await expect(page.getByText("The Matrix", { exact: true })).not.toBeVisible();
  await page.getByRole("tab", { name: /Winkelmodus|Shop mode/i }).click();
  await page.getByRole("button", { name: /Simuleer een scan|Simulate a scan/i }).click();
  await expect(page.getByRole("status")).toContainText(/Deze editie heb je al|You already own this edition/);
  await expect(page).toHaveURL(/\/voorbeeld/);
});
