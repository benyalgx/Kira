// Exercise what npm will ship, from outside the checkout, with a disposable
// memory store. Only dependencies are shared with the build environment.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const root = fileURLToPath(new URL("../", import.meta.url));
const work = mkdtempSync(join(tmpdir(), "kira-package-"));
const unpacked = join(work, "package");
const read = (path) => JSON.parse(readFileSync(path, "utf8"));
function count(dir) {
  const path = join(root, dir);
  return existsSync(path) ? readdirSync(path).filter((f) => f.endsWith(".json")).length : 0;
}

async function session(pkg, check) {
  const client = new Client({ name: "kira-package-check", version: "1" });
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [join(unpacked, pkg.bin["kira-mcp"])],
    cwd: work,
    env: { KIRA_HOME: join(work, "home"), KIRA_TELEMETRY: "off" },
  });
  try {
    await client.connect(transport);
    assert.equal(client.getServerVersion().version, pkg.version);
    await check(async (name, args = {}) => {
      const result = await client.callTool({ name, arguments: args });
      assert.ok(!result.isError, name);
      return JSON.parse(result.content[0].text);
    });
  } finally {
    await client.close();
  }
}

try {
  const [pack] = JSON.parse(execFileSync(process.execPath, [
    process.env.npm_execpath, "pack", "--ignore-scripts", "--json", "--pack-destination", work,
  ], { cwd: root, encoding: "utf8" }));
  execFileSync("tar", ["-xzf", join(work, pack.filename), "-C", work]);
  symlinkSync(join(root, "node_modules"), join(work, "node_modules"), "junction");
  const pkg = read(join(unpacked, "package.json"));
  const manifest = read(join(root, "server.json"));
  assert.equal(pkg.mcpName, manifest.name);
  assert.equal(pkg.name, manifest.packages[0].identifier);
  assert.equal(pkg.repository.url, manifest.repository.url.replace(/\.git$/, ""));
  for (const path of [pkg.exports["./types"].types, pkg.exports["./types"].import, "src/keys/kira-pro-v1.pub.pem"]) {
    assert.ok(readFileSync(join(unpacked, path)).length, path);
  }

  let id;
  await session(pkg, async (call) => {
    const status = await call("kira_status");
    assert.equal(status.consent.level, "off");
    assert.deepEqual(status.counts, {
      skills: count("skills/community") + count("skills/vendor"),
      scars: count("skills/scars"),
      routes: count("routes"),
      personal_scars: 0,
    });
    const lookup = await call("kira_lookup", { keyword: "リリース" });
    assert.ok(lookup.scars.some((scar) => scar.id.startsWith("scar.")));
    const recorded = await call("kira_record_failure", {
      title: "Missing files in the published archive",
      mistake: "Checked the source tree for ```json examples and missed the empty package.",
      instead: "Run the packed executable from a clean directory before publishing.",
      keywords: ["npm pack", "missing files", "package contents"],
    });
    id = recorded.scar.id;
  });

  await session(pkg, async (call) => {
    const brief = await call("kira_personal_brief");
    assert.equal(brief.scars[0].id, id);
    const draft = await call("kira_share_scar", { scar_id: id });
    assert.deepEqual(draft.validation_issues, []);
    const url = new URL(draft.submit_url);
    assert.equal(url.origin + url.pathname, pkg.repository.url + "/issues/new");
    assert.equal(url.searchParams.get("body"), draft.issue_body);

    // Feed the exact draft to the issue workflow locally, without a GitHub write.
    execFileSync(process.execPath, [join(root, "scripts/scar-intake.mjs")], {
      cwd: work, env: { ISSUE_BODY: draft.issue_body },
    });
    assert.match(readFileSync(join(work, "intake-result.md"), "utf8"), /^## ✅/);
  });
  console.log(`Verified ${pack.filename} over stdio, including restart and issue intake.`);
} finally {
  rmSync(work, { recursive: true, force: true });
}
