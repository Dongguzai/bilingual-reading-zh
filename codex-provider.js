"use strict";

const fs = require("node:fs/promises");
const {X_OK} = require("node:fs").constants;
const {execFile} = require("node:child_process");
const os = require("node:os");
const path = require("node:path");
const {instructions, decodeItems} = require("./engine");

const translationSchema = {
  type: "object", additionalProperties: false, required: ["items"],
  properties: {items: {type: "array", items: {
    type: "object", additionalProperties: false, required: ["id", "zh"],
    properties: {id: {type: "integer"}, zh: {type: "string"}}
  }}}
};

async function findCodex() {
  const executable = process.platform === "win32" ? "codex.exe" : "codex";
  const candidates = [];
  if (process.platform === "darwin") {
    for (const app of ["ChatGPT.app", "Codex.app"]) {
      const root = path.join("/Applications", app, "Contents", "Resources");
      for (const suffix of ["codex-cli/CodexCLI.app/Contents/MacOS/codex", "codex-cli/bin/codex", "codex"]) {
        candidates.push(path.join(root, suffix));
      }
    }
    candidates.push("/opt/homebrew/bin/codex", "/usr/local/bin/codex");
  }
  for (const dir of (process.env.PATH || "").split(path.delimiter)) {
    if (path.isAbsolute(dir)) candidates.push(path.join(dir, executable));
  }
  for (const file of candidates) {
    try {
      await fs.access(file, X_OK);
      if ((await fs.stat(file)).isFile()) return file;
    } catch { /* Continue to the next executable. */ }
  }
  throw new Error("未找到可执行的 Codex CLI。请安装并登录 Codex，或在插件设置中选择兼容 API。");
}

function invoke(binary, args, directory, stdin, timeout) {
  return new Promise((resolve, reject) => {
    const child = execFile(binary, args, {
      cwd: directory, timeout, killSignal: "SIGKILL", windowsHide: true,
      maxBuffer: 4 * 1024 * 1024, encoding: "utf8"
    }, (error, stdout, stderr) => {
      if (!error) { resolve(stdout); return; }
      // The CLI can echo source passages or local paths, so never display raw diagnostics.
      if (error.killed) return reject(new Error("Codex 翻译超时，请稍后重试。"));
      if (/login|log in|sign in|authentication|unauthorized|401/i.test(stderr))
        return reject(new Error("Codex 登录不可用，请先在本机登录后重试。"));
      if (/quota|rate limit|429/i.test(stderr))
        return reject(new Error("Codex 已达到用量或频率限制。"));
      reject(new Error("Codex 调用失败，请检查本机登录、CLI 版本和网络，或切换到兼容 API。"));
    });
    child.stdin.on("error", () => {});
    child.stdin.end(stdin);
  });
}

function disabledServers(inventory) {
  let entries;
  try { entries = JSON.parse(inventory); } catch { /* Abort on an unknown inventory. */ }
  if (!Array.isArray(entries) || entries.some(row => !row || typeof row.name !== "string" || !/^[A-Za-z0-9_-]+$/.test(row.name))) {
    throw new Error("无法确认本机 Codex 的扩展清单，请更新 CLI 或选择兼容 API。");
  }
  return entries.flatMap(row => ["-c", 'mcp_servers.' + row.name + '={enabled=false,command="unused"}']);
}

async function translateCodex(texts) {
  if (!Array.isArray(texts) || texts.length > 8 || texts.some(t => typeof t !== "string" || t.length > 2500)) {
    throw new Error("Codex 每批最多支持 8 段，每段最多 2500 个字符。");
  }
  if (!texts.length) return [];
  const binary = await findCodex();
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "bilingual-reading-"));
  try {
    const inventory = await invoke(binary, ["--disable", "plugins", "mcp", "list", "--json"], dir, "", 12000);
    const serverFlags = disabledServers(inventory);
    const input = path.join(dir, "schema.json");
    const output = path.join(dir, "response.json");
    await fs.writeFile(input, JSON.stringify(translationSchema), {mode: 0o600});
    // Ignore user tools/profiles while allowing the CLI to resolve its own login.
    // Typed -c feature overrides are forward-compatible across desktop CLI variants.
    const featureFlags = ["hooks", "plugins", "apps", "shell_tool", "unified_exec",
      "computer_use", "multi_agent", "multi_agent_v2", "image_generation", "in_app_browser",
      "skill_mcp_dependency_install"].flatMap(name => ["-c", "features." + name + "=false"]);
    const args = ["exec", "--ephemeral", "--ignore-user-config", "--ignore-rules", "--skip-git-repo-check",
      "--sandbox", "read-only", "-c", 'approval_policy="never"', "-c", 'web_search="disabled"',
      ...featureFlags, ...serverFlags, "--color", "never", "--cd", dir,
      "--output-schema", input, "--output-last-message", output, "-"];
    const payload = JSON.stringify(texts.map((source,id) => ({id,source})));
    await invoke(binary, args, dir, instructions + "\n\n" + payload, 150000);
    if ((await fs.stat(output)).size > 4 * 1024 * 1024) throw new Error("Codex 响应过大。");
    return decodeItems(await fs.readFile(output, "utf8"), texts.length);
  } finally {
    await fs.rm(dir, {recursive: true, force: true});
  }
}

module.exports = {translateCodex};
