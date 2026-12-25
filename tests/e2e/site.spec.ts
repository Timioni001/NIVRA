import { expect, test } from "@playwright/test";
import { createProject, signUp } from "./helpers.ts";

test("the landing page says what NIVRA does and shows the recorded run", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Fork compute. Multiply intelligence.");
  await page.getByRole("group", { name: "Branches" }).getByRole("button", { name: /Fewer queries/ }).click();
  await expect(page.getByText("Report queries")).toBeVisible();
  await page.getByRole("button", { name: "One machine, forked" }).click();
  await expect(page.getByText("Fork four machines")).toBeVisible();
});

test("no page scrolls sideways, at any width", async ({ page }) => {
  await signUp(page);
  await createProject(page, "Widths");
  for (const width of [320, 768, 1440, 2560]) {
    await page.setViewportSize({ width, height: 800 });
    for (const path of ["/", "/docs", "/app", "/app/projects", "/app/executions/new", "/app/templates/new", "/app/settings", "/app/settings/keys", "/app/usage"]) {
      await page.goto(path);
      await expect(page.locator("h1")).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), `${path} at ${width}`).toBeLessThanOrEqual(0);
    }
  }
});

test("signed out, a deep link asks for sign-in and then opens what was asked for", async ({ page }) => {
  const email = await signUp(page);
  await page.context().clearCookies();
  await page.goto("/app/usage");
  await expect(page).toHaveURL(/\/login\?next=/);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill("wrong password");
  await page.getByRole("button", { name: /sign in/i }).click();
  await expect(page.getByRole("alert").filter({ hasText: /wrong/ })).toBeVisible();
  await page.getByLabel("Password").fill("correct horse battery");
  await page.getByRole("button", { name: /sign in/i }).click();
  await expect(page).toHaveURL(/\/app\/usage$/);
});

test("a page or a thing that isn't there says so", async ({ page }) => {
  await signUp(page);
  await page.goto("/nowhere");
  await expect(page.getByRole("heading", { name: "There is no page here" })).toBeVisible();
  await page.goto(`/app/executions/exe_${"0".repeat(25)}`);
  await expect(page.getByRole("alert")).toBeVisible();
});
