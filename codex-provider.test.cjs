"use strict";

const assert = require("node:assert/strict");
const {test} = require("node:test");
const fs = require("node:fs/promises");
const path = require("node:path");
const {EventEmitter} = require("node:events");
const Module = require("node:module");
const {createRequire} = Module;
const ownRequire = createRequire(__filename);

async function fixture(inventory, output) {
  const calls = [];
  const src = await fs.readFile(path.join(__dirname, "codex-provider.js"), "utf8");
  const m = new Module("fixture", module);
  m.require = id => {
    if (id === "node:fs/promises") return {
      ...fs, access: async () => {}, stat: async () => ({isFile: () => true})
    };
    if (id === "node:child_process") return {execFile(bin, args, opts, callback) {
      const stdin = new EventEmitter();
      stdin.end = async input => {
        const files = await fs.readdir(opts.cwd);
        calls.push({args, cwd: opts.cwd, input, opts, files});
        if (args.includes("list")) { callback(null, inventory, ""); return; }
        if (output instanceof Error) { callback(output, "", "private diagnostic"); return; }
        callback(null, output, "private diagnostic");
      };
      return {stdin};
    }};
    return ownRequire(id);
  };
  m._compile(src, path.join(__dirname,"codex-provider.js"));
  return {translate:m.exports.translateCodex, calls};
}

test("Codex translates via stdin, disables tools, validates out-of-order IDs and cleans temporary files", async () => {
  const f = await fixture('[{"name":"sample","enabled":true}]','{"items":[{"id":1,"zh":"今日拍摄。"},{"id":0,"zh":"打开文件。"}]}');
  assert.deepEqual(await f.translate(["Open the file.", "Shoot today."]), ["打开文件。","今日拍摄。"]);
  assert.equal(f.calls.length,2);
  const {args,input,cwd,opts,files}=f.calls[1];
  assert.equal(opts.shell, false);
  assert.equal(opts.maxBuffer, 4 * 1024 * 1024);
  assert.deepEqual(files, ["schema.json"]);
  assert.equal(args[args.indexOf("--output-schema") + 1], path.join(cwd, "schema.json"));
  assert.ok(!args.includes("--output-last-message") && !args.includes("-o"));
  assert.ok(args.includes('--ignore-user-config') && args.includes('read-only'));
  assert.ok(args.includes('mcp_servers.sample={enabled=false,command="unused"}'));
  assert.ok(args.includes('features.shell_tool=false') && args.includes('features.hooks=false'));
  assert.ok(input.includes("Open the file.") && !args.some(v=>v.includes("Open the file.")));
  await assert.rejects(fs.stat(cwd), {code:"ENOENT"});
});

test("Codex discards diagnostics on output overflow and removes the temporary directory", async () => {
  const overflow = Object.assign(new Error("private stdout"), {code: "ERR_CHILD_PROCESS_STDIO_MAXBUFFER"});
  const f = await fixture("[]", overflow);
  await assert.rejects(f.translate(["Test sentence."]), {message: "Codex 输出过大。"});
  await assert.rejects(fs.stat(f.calls[1].cwd), {code: "ENOENT"});
});

test("unparseable MCP inventory aborts before sending any user text", async () => {
  const f=await fixture("invalid","");
  await assert.rejects(f.translate(["Do it."]),/扩展清单/);
  assert.equal(f.calls.length,1);
  assert.equal(f.calls[0].input,"");
  await assert.rejects(fs.stat(f.calls[0].cwd), {code:"ENOENT"});
});

test("rejects invalid ID set or excessive input and keeps blank response for proper names", async () => {
  const f=await fixture("[]",'{"items":[{"id":2,"zh":"x"}]}');
  await assert.rejects(f.translate(["A"]),/对应/);
  await assert.rejects(f.translate(["X".repeat(2501)]),/2500/);
  assert.deepEqual(await f.translate([]),[]);
  const same=await fixture("[]",'{"items":[{"id":0,"zh":""}]}');
  assert.deepEqual(await same.translate(["OpenAI"]),[""]);
});
