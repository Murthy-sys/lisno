import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const blueprint = await readFile(new URL("../render.yaml", import.meta.url), "utf8");
const services = blueprint.split(/^  - type: /m).slice(1);
const build = 'NODE_OPTIONS="${NODE_OPTIONS:-} --max-old-space-size=4096" npm run build';

for (const [name, install, output] of [
  ["lisno-api", "npm ci", "startCommand: npm start"],
  ["lisno-frontend", "npm ci --prefix ../backend --include=dev && npm ci --include=dev", "staticPublishPath: dist"],
]) {
  test(`${name} scopes its 4096 MiB heap limit to the build`, () => {
    const lines = services
      .map((service) => service.split(/\r?\n/))
      .find((block) => block.includes(`    name: ${name}`));
    assert.ok(lines, `Missing Render service ${name}`);
    assert.ok(lines.includes(`    ${output}`), `Expected ${output}`);
    assert.equal(
      lines.find((line) => line.startsWith("    buildCommand: ")),
      `    buildCommand: ${install} && ${build}`
    );
    assert.doesNotMatch(lines.filter((line) => !line.startsWith("    buildCommand: ")).join("\n"),
      /--max[-_]old[-_]space[-_]size/);
  });
}
