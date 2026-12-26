import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Script } from "node:vm";
import test from "node:test";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const htmlFiles = readdirSync(root, { withFileTypes: true })
  .filter((entry) => entry.isFile() && entry.name.endsWith(".html"))
  .map((entry) => entry.name)
  .sort();

test("every root HTML page loads the shared design system v4", () => {
  assert.ok(htmlFiles.length > 0, "No root HTML pages were found");
  for (const filename of htmlFiles) {
    const html = readFileSync(path.join(root, filename), "utf8");
    assert.match(
      html,
      /rocy_design_system\.css\?v=4/,
      `${filename} must load rocy_design_system.css?v=4 directly`
    );
    assert.doesNotMatch(
      html,
      /rocy_design_system\.css\?v=(?!4\b)[^"'\s]*/,
      `${filename} still references an outdated design-system version`
    );
  }
});

test("inline JavaScript in root HTML pages parses without execution", () => {
  const errors = [];
  let checked = 0;

  for (const filename of htmlFiles) {
    const html = readFileSync(path.join(root, filename), "utf8");
    const blocks = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)];

    for (let index = 0; index < blocks.length; index += 1) {
      const [, attributes, source] = blocks[index];
      if (/\bsrc\s*=/i.test(attributes) || !source.trim()) continue;

      const typeMatch = attributes.match(/\btype\s*=\s*["']([^"']+)["']/i);
      const type = typeMatch?.[1]?.trim().toLowerCase() ?? "";
      if (type === "module") continue;
      if (type && ![
        "text/javascript",
        "application/javascript",
        "text/ecmascript",
        "application/ecmascript"
      ].includes(type)) continue;

      checked += 1;
      try {
        new Script(source, { filename: `${filename}#inline-${index}` });
      } catch (error) {
        errors.push(`${filename} inline script ${index}: ${error.message}`);
      }
    }
  }

  assert.ok(checked > 0, "No inline JavaScript blocks were checked");
  assert.deepEqual(errors, [], errors.join("\n"));
});
