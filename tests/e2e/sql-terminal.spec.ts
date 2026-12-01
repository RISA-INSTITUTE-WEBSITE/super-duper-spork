import { expect, test } from "@playwright/test";

import { setLabSession } from "../fixtures/lab-session";

test("SQLite supports joins, rollback, isolation and reset", async ({ page }) => {
  test.setTimeout(420_000);
  await setLabSession(page, "admin");
  await page.goto("/workspace");
  await page.getByRole("button", { name: "Database" }).click();
  const sql = page.getByRole("region", { name: "SQL Terminal" });
  const editor = sql.getByRole("textbox", { name: "SQL editor" });
  const run = sql.getByRole("button", { name: "Run SQL" });
  const output = sql.locator("pre");

  async function execute(query: string, expected: string) {
    await editor.fill(query);
    await run.click();
    await expect(output).toContainText(expected, { timeout: 190_000 });
    await expect(run).toBeEnabled();
  }

  await execute(
    "CREATE TABLE modules (student TEXT, title TEXT); INSERT INTO modules VALUES ('Ada', 'Physics; Lab'); SELECT students.name, modules.title FROM students JOIN modules ON students.name = modules.student;",
    "Ada | Physics; Lab",
  );
  await execute(
    "BEGIN; UPDATE students SET score = 100 WHERE name = 'Ada'; ROLLBACK; SELECT score FROM students WHERE name = 'Ada';",
    "82",
  );
  await page.getByRole("button", { name: "Physics" }).click();
  await page.getByRole("button", { name: "Database" }).click();
  await execute("SELECT title FROM modules;", "Physics; Lab");
  await execute("ATTACH DATABASE ':memory:' AS other;", "SQL error:");
  await execute("SELECT * FROM nonexistent;", "no such table");
  await execute("SELECT 'RISA 🧪' AS sample;", "RISA 🧪");
  page.once("dialog", (dialog) => dialog.accept());
  await sql.getByRole("button", { name: "Reset database" }).click();
  await execute("SELECT * FROM modules;", "no such table");
  await execute("SELECT COUNT(*) AS count FROM students;", "3");
  await expect(sql.locator("iframe")).toHaveAttribute("sandbox", "allow-scripts");
});
