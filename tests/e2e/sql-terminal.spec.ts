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

test("SQL studio exposes schema, query plans, CSV and native engines", async ({
  page,
}) => {
  test.setTimeout(420_000);
  await setLabSession(page, "admin");
  await page.goto("/workspace");
  await page.getByRole("button", { name: "Database" }).click();
  const sql = page.getByRole("region", { name: "SQL Terminal" });
  const editor = sql.getByRole("textbox", { name: "SQL editor" });
  const run = sql.getByRole("button", { name: "Run SQL" });
  await run.click();
  await expect(sql.locator("pre")).toContainText("2 rows", { timeout: 190_000 });
  await expect(sql.getByText("students (table)")).toBeVisible();
  await expect(sql.getByRole("button", { name: "Export CSV" })).toBeEnabled();
  await editor.fill("SELECT * FROM students;");
  await sql.getByRole("button", { name: "Explain query" }).click();
  await expect(sql.locator("pre")).toContainText("SCAN students");
  await sql.getByText("Scripts, CSV and projects").click();
  await sql.getByRole("button", { name: "Prepare project backup" }).click();
  await expect(sql.locator("pre")).toContainText("Project ready to download.");
  await expect(sql.getByRole("button", { name: "Download project" })).toBeEnabled();
  await expect(sql.getByRole("button", { name: "Save to cloud" })).toBeEnabled();
  await sql.getByLabel("Import CSV").setInputFiles({
    name: "sample.csv",
    mimeType: "text/csv",
    buffer: Buffer.from("name,score\nDina,80\n"),
  });
  await expect(sql.locator("pre")).toContainText("1 rows imported");
  await editor.fill("SELECT * FROM csv_import;");
  await run.click();
  await expect(sql.locator("pre")).toContainText("Dina | 80");
  page.once("dialog", (dialog) => dialog.accept());
  await sql.getByLabel("Restore project", { exact: true }).setInputFiles({
    name: "project.sql",
    mimeType: "text/plain",
    buffer: Buffer.from(
      "CREATE TABLE restored (id INTEGER); INSERT INTO restored VALUES (7);",
    ),
  });
  await expect(sql.locator("pre")).toContainText("Project restored.");
  await editor.fill("SELECT * FROM restored;");
  await run.click();
  await expect(sql.locator("pre")).toContainText("7");
  await editor.fill("ATTACH DATABASE \':memory:\' AS other;");
  await run.click();
  await expect(sql.locator("pre")).toContainText("SQL error:");
  await sql.getByText("Native PostgreSQL and MySQL labs").click();
  const engine = sql.getByRole("combobox", { name: "Database engine" });
  await engine.selectOption("mysql");
  await expect(engine).toHaveValue("mysql");
  await expect(sql.getByRole("button", { name: "Run native SQL" })).toBeDisabled();
});

test("SQL IDE generates queries, schema diagrams and validates results", async ({
  page,
}) => {
  test.setTimeout(420_000);
  await setLabSession(page, "admin");
  await page.goto("/workspace");
  await page.getByRole("button", { name: "Database" }).click();
  const sql = page.getByRole("region", { name: "SQL Terminal" });
  const ide = sql.getByRole("group", { name: "SQLite development tools" });
  const editor = sql.getByRole("textbox", { name: "SQL editor", exact: true });
  const run = sql.getByRole("button", { name: "Run SQL", exact: true });
  await run.click();
  await expect(sql.locator("pre")).toContainText("2 rows", { timeout: 190_000 });
  await ide.getByText("Visual query builder", { exact: true }).click();
  await ide
    .getByRole("combobox", { name: "Table", exact: true })
    .selectOption("students", { timeout: 10000 });
  await ide
    .getByRole("combobox", { name: "Select column", exact: true })
    .selectOption("score", { timeout: 10000 });
  await ide.getByRole("button", { name: "Generate SELECT", exact: true }).click();
  await expect(editor).toHaveValue(/SELECT "score"/);
  await ide.getByText("Graphical ER diagram", { exact: true }).click();
  await expect(
    ide.getByRole("img", { name: "Table relationships diagram" }),
  ).toBeVisible();
  await editor.fill("SELECT COUNT(*) FROM students;");
  await run.click();
  await expect(sql.locator("pre")).toContainText("3");
  await ide.getByText("Profiler, tests and debugging", { exact: true }).click();
  await ide.getByLabel("Expected scalar value").fill("3");
  await ide.getByRole("button", { name: "Assert last result" }).click();
  await expect(ide.getByText("PASS: scalar matched")).toBeVisible();
  await ide.getByText("Migration and script revisions", { exact: true }).click();
  await ide.getByRole("button", { name: "Checkpoint script" }).click();
  await expect(
    ide.getByRole("button", { name: "Export revision history" }),
  ).toBeEnabled();
});
