import { expect, test } from "@playwright/test";
import { createProject, signUp } from "./helpers.ts";

test("a new account sees what to do first, and that Virtax isn't connected", async ({ page }) => {
  test.skip(Boolean(process.env.VIRTAX_API), "This server has a cluster");
  await signUp(page);
  await expect(page.getByText("Machines can't be made until Virtax is connected.")).toBeVisible();
  await page.getByRole("link", { name: "Open Settings" }).click();
  await page.getByLabel("Control API address").fill("127.0.0.9");
  await page.getByLabel("API key").fill("not-a-real-key");
  await page.getByRole("button", { name: "Check and save" }).click();
  await expect(page.getByRole("alert").filter({ hasText: /can't reach this cluster/ })).toBeVisible({ timeout: 40_000 });
});

test("project settings: a network policy and a secret that is never shown", async ({ page }) => {
  await signUp(page);
  await createProject(page, "Orderbook");
  await page.getByRole("button", { name: "Add a policy" }).click();
  await page.getByLabel("Name").fill("Mirror");
  await page.getByLabel("Addresses").fill("example.com");
  await expect(page.getByText(/isn't an address/)).toBeVisible();
  await page.getByLabel("Addresses").fill("203.0.113.0/24 tcp 443");
  await page.getByRole("button", { name: "Add policy" }).click();
  await expect(page.getByText("Only the addresses you list: 203.0.113.0/24 tcp 443")).toBeVisible();
  await page.getByRole("button", { name: "Add a secret" }).click();
  await page.getByLabel("Name").fill("DEPLOY_TOKEN");
  await page.getByLabel("Value").fill("very-secret");
  await page.getByRole("button", { name: "Save secret" }).click();
  await expect(page.getByText("DEPLOY_TOKEN")).toBeVisible();
  await page.reload();
  await expect(page.getByText("DEPLOY_TOKEN")).toBeVisible();
  expect(await page.content()).not.toContain("very-secret");
  await page.getByRole("button", { name: "Delete DEPLOY_TOKEN" }).click();
  await page.getByRole("button", { name: "Delete secret" }).click();
  await expect(page.getByText("None yet.")).toBeVisible();
});

test("an API key is shown once and works", async ({ page, playwright }) => {
  await signUp(page);
  await page.goto("/app/settings/keys");
  await page.getByRole("button", { name: "Create a key" }).click();
  await page.getByLabel("Name").fill("Laptop");
  await page.getByRole("button", { name: "Create key" }).click();
  const key = await page.getByRole("dialog").getByText(/^nvk_/).innerText();
  const api = await playwright.request.newContext({ baseURL: "http://localhost:3100", extraHTTPHeaders: { authorization: `Bearer ${key.trim()}` } });
  expect((await api.get("/api/v1/projects")).status()).toBe(200);
  await page.keyboard.press("Escape");
  await expect(page.getByText(key.trim())).toHaveCount(0);
  await page.getByRole("button", { name: "Revoke Laptop" }).click();
  await page.getByRole("button", { name: "Revoke key" }).click();
  await expect(page.getByText(/None yet/)).toBeVisible();
  expect((await api.get("/api/v1/projects")).status()).toBe(401);
});

test("the keyboard alone finds and opens a page, and the theme is remembered", async ({ page }) => {
  await signUp(page);
  await page.keyboard.press("Control+k");
  await expect(page.getByPlaceholder(/Find an execution/)).toBeFocused();
  await page.keyboard.type("usage");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { level: 1, name: "Usage" })).toBeVisible();
  await expect(page.locator("html")).toHaveClass(/dark/);
  await page.getByRole("button", { name: "Switch between light and dark" }).first().click();
  await page.reload();
  await expect(page.locator("html")).not.toHaveClass(/dark/);
});

test("the execution form won't send what can't run, and keeps what was typed", async ({ page }) => {
  await signUp(page);
  await createProject(page, "Forms");
  await page.goto("/app/executions/new");
  await page.getByLabel("Name", { exact: true }).fill("Nothing to start from");
  await page.getByRole("button", { name: "Use the four demo engineers" }).click();
  await page.getByRole("button", { name: "Run 4 branches" }).click();
  await expect(page).toHaveURL(/executions\/new/);
  await expect(page.getByLabel("Name", { exact: true })).toHaveValue("Nothing to start from");
});
