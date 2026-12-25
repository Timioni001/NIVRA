/** The whole path in the browser, on a real Virtax cluster. */
import { expect, test } from "@playwright/test";
import { createProject, signUp } from "./helpers.ts";

const image = process.env.NIVRA_TEST_IMAGE ?? "docker.io/library/busybox:1.37";
const slow = { timeout: 240_000 };

test("build a template, run two branches, read the patch, restore a checkpoint, fork it, clean up", async ({ page }) => {
  await signUp(page);
  await createProject(page, "Cluster");
  await page.goto("/app/templates/new");
  await page.getByLabel("Name", { exact: true }).fill("tiny");
  await page.getByLabel("Image").fill(image);
  await page.getByLabel("Memory").selectOption("256");
  await page.getByLabel(/Setup commands/).fill("echo first > /workspace/note.txt");
  await page.getByRole("button", { name: "Build template" }).click();
  await expect(page.getByRole("link", { name: "Start an execution" })).toBeVisible(slow);

  await page.getByRole("link", { name: "Start an execution" }).click();
  await page.getByLabel("Name", { exact: true }).fill("Two notes");
  await page.getByPlaceholder("Name branch A").fill("Left");
  await page.getByPlaceholder("Name branch B").fill("Right");
  await page.getByLabel("Command").nth(0).fill("echo left >> note.txt; echo said-left");
  await page.getByLabel("Command").nth(1).fill("echo right >> note.txt; echo said-right");
  await page.getByRole("button", { name: "Run 2 branches" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Two notes" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Run again" })).toBeVisible(slow);
  await page.getByRole("tab", { name: "Logs" }).click();
  await expect(page.getByText("said-left", { exact: true })).toBeVisible();
  await page.getByRole("tab", { name: "Patch" }).click();
  await expect(page.getByText("left", { exact: true })).toBeVisible();

  await page.goto("/app/checkpoints");
  await page.getByRole("link", { name: "Two notes A" }).click();
  await page.getByRole("link", { name: "Restore it" }).click();
  await page.getByLabel("Name", { exact: true }).fill("Restored");
  await page.getByRole("button", { name: "Create environment" }).click();
  await expect(page.getByLabel("Command")).toBeVisible(slow);
  await page.getByLabel("Command").fill("cat note.txt");
  await page.getByRole("button", { name: "Run", exact: true }).click();
  await expect(page.getByRole("log").getByText(/first\s+left/)).toBeVisible();

  await page.getByRole("link", { name: "Fork it" }).click();
  await page.getByLabel("Name", { exact: true }).fill("Pair");
  await page.getByRole("button", { name: "Fork 2 machines" }).click();
  await expect(page.getByText("Ready", { exact: true })).toHaveCount(2, slow);

  // Leave nothing on the cluster.
  const ids = async (kind: string) => ((await (await page.request.get(`/api/v1/${kind}?limit=100`)).json()) as { data: { id: string }[] }).data.map((x) => x.id);
  const drop = async (kind: string) => { for (const id of await ids(kind)) await page.request.delete(`/api/v1/${kind}/${id}`, { headers: { origin: "http://localhost:3100" } }); };
  await drop("environments"); await drop("templates");
  await expect.poll(async () => (await ids("environments")).length, slow).toBe(0);
  await drop("checkpoints");
  await expect.poll(async () => (await ids("checkpoints")).length, slow).toBe(0);
});
