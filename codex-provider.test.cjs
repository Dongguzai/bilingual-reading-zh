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
      ...fs, access: async () => {}, stat: async file => file.endsWith("response.json") ? fs.stat(file) : {isFile: () => true}
    };
    if (id === "node:child_process") return {execFile(bin, args, opts, callback) {
      const stdin = new EventEmitter();
      stdin.end = async input => {
        calls.push({args, cwd: opts.cwd, input});
        if (args.includes("list")) { callback(null, inventory, ""); return; }
        await fs.writeFile(args[args.indexOf("--output-last-message") + 1], output);
        callback(null, "", "");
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
  const {args,input,cwd}=f.calls[1];
  assert.ok(args.includes('--ignore-user-config') && args.includes('read-only'));
  assert.ok(args.includes('mcp_servers.sample={enabled=false,command="unused"}'));
  assert.ok(args.includes('features.shell_tool=false') && args.includes('features.hooks=false'));
  assert.ok(input.includes("Open the file.") && !args.some(v=>v.includes("Open the file.")));
  await assert.rejects(fs.stat(cwd), {code:"ENOENT"});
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
