import { expect, test } from "@playwright/test";

// Needs a test member: E2E_EMAIL and E2E_PASSWORD (use a test Supabase
// project, these tests click through the real app).
const email = process.env.E2E_EMAIL;
const password = process.env.E2E_PASSWORD;

test.describe("signed-in member", () => {
  test.skip(!email || !password, "E2E_EMAIL / E2E_PASSWORD not set");

  test.beforeEach(async ({ page }) => {
    await page.goto("/login");
    await page.getByLabel(/e-?mail/i).fill(email!);
    await page.getByLabel(/wachtwoord|password/i).fill(password!);
    await page.getByRole("button", { name: /inloggen|log in|sign in/i }).click();
    await expect(page).toHaveURL(/\/dashboard/);
  });

  test("dashboard, search and the main pages open", async ({ page }) => {
    await page.keyboard.press("/");
    await expect(page.getByRole("combobox")).toBeVisible();
    await page.keyboard.press("Escape");
    for (const path of ["/collections", "/vanavond", "/scannen", "/wishlist", "/statistieken", "/releases", "/meldingen", "/profile"]) {
      const res = await page.goto(path);
      expect(res?.status(), path).toBeLessThan(400);
      await expect(page.locator("h1").first()).toBeVisible();
    }
  });

  test("import and the insurance report open", async ({ page }) => {
    await page.goto("/collections/import");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.getByRole("button", { name: /csv|xml/i })).toBeVisible();
    await page.goto("/collections/print");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.getByText(/inboedelverzekering|home insurance/i)).toBeVisible();
  });

  test("a known release lets a member suggest metadata", async ({ page }) => {
    await page.goto("/catalogus");
    const link = page.locator('a[href^="/uitgave/"]').first();
    test.skip((await link.count()) === 0, "no public releases in this catalogue");
    await link.click();
    await expect(page.getByRole("heading", { name: /Vul aan of meld een fout|Suggest or report an error/i })).toBeVisible();
    const submit = page.getByRole("button", { name: /Voorstel versturen|Send suggestion/i });
    await expect(submit).toBeVisible();
    const unchanged = page.getByText(/Pas minstens één veld aan|Change at least one field/i);
    if (await unchanged.count()) await expect(submit).toBeDisabled();
    await expect(page.getByRole("link", { name: /Inloggen om aan te vullen|Sign in to suggest/i })).toHaveCount(0);
  });

  test("scan page switches between its tabs", async ({ page }) => {
    await page.goto("/scannen");
    await page.getByRole("tab", { name: /meerdere|several/i }).click();
    await expect(page).toHaveURL(/modus=meerdere/);
    await page.getByRole("tab", { name: /winkel|shop/i }).click();
    await expect(page).toHaveURL(/modus=winkel/);
  });
});
