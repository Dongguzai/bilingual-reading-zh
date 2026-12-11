"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const {JSDOM} = require("jsdom");
const {Reader} = require("./reader");

const wait = () => new Promise(resolve => setTimeout(resolve, 20));
const LINE = ".bilingual-reader-translation";
function setup(note, translate) {
  const dom = new JSDOM("<main><div class='markdown-reading-view'><div class='markdown-preview-view'></div></div></main><aside></aside>");
  const doc = dom.window.document;
  const preview = doc.querySelector(".markdown-preview-view");
  preview.innerHTML = note;
  const state = {scope: "reading/", enabled: true, mode: "preview"};
  const md = {file: {path:"reading/page.md"}, getMode: () => state.mode, contentEl: doc.querySelector("main")};
  const cards = {contentEl: doc.querySelector("aside")};
  const events = {};
  const plugin = {
    registerMarkdownPostProcessor: fn => { plugin.post = fn; }, registerEvent() {},
    app: {workspace: { getLeavesOfType: type => [{view: type === "markdown" ? md : cards}],
      on: (event, fn) => {events[event] = fn;}, onLayoutReady: fn => fn() }}
  };
  const calls = [];
  const reader = new Reader(plugin, { enabled: () => state.enabled, inScope: path => path.startsWith(state.scope),
    translate: source => {calls.push(source); return translate(source);} });
  reader.start();
  return {dom, doc, preview, state, md, plugin, reader, calls, events};
}

test("normal reading panes, inline code, links, lists, tables, folder boundaries", async () => {
  const s = setup('<h2>Test heading</h2><p>项目里用 AI</p><p>Open <a href="https://example.org">the page</a> and run <code>example(42)</code></p>' +
    '<div class="metadata-container"><p>private metadata</p></div><pre><code>program</code></pre><div class="internal-embed"><p>other note</p></div>' +
    '<ul><li>Hello world<ul><li>inner item</li></ul></li></ul><table><tbody><tr><td>Table text</td></tr></tbody></table>',
    async text => '中文·'+text);
  await wait();
  assert.deepEqual(s.calls, ['Test heading','Open the page and run ⟦BRCODE1⟧', 'Hello world','inner item','Table text']);
  assert.equal(s.doc.querySelectorAll(LINE+'[data-state="ready"]').length,5);
  assert.ok(s.preview.textContent.includes("中文·Open the page and run example(42)"));
  assert.equal(s.preview.querySelector('a').href,"https://example.org/");
  assert.equal(s.preview.querySelector('td').firstElementChild.matches(LINE),true);
  s.state.scope="private/"; s.reader.refresh(); await wait();
  assert.equal(s.preview.querySelectorAll(LINE).length,0);
  s.state.scope="reading/";s.state.mode="source";s.reader.refresh();await wait();
  assert.equal(s.calls.length,5);
  s.reader.stop();s.dom.window.close();
});

test("detached and out-of-scope sections, async result, rerenders, retry, unload", async () => {
  let fail = true;
  const s=setup("", async text => {if(fail) throw Error("test failure"); return "测试";});
  const foreign=s.doc.createElement("section");foreign.innerHTML="<p>private text</p>";
  s.plugin.post(foreign,{sourcePath:"private/secret.md"});s.preview.append(foreign);
  const section=s.doc.createElement("section");section.innerHTML="<p>record a video</p>";
  s.plugin.post(section,{sourcePath:"reading/page.md"});
  await wait();assert.equal(s.calls.length,0);
  s.preview.append(section);await wait();
  assert.deepEqual(s.calls,["record a video"]);assert.ok(section.querySelector('button'));
  await wait();assert.equal(s.calls.length,1);fail=false;section.querySelector('button').click();await wait();
  assert.equal(section.querySelector(LINE).textContent,"测试");
  section.querySelector('p').textContent="Make a new clip";await wait();
  assert.equal(s.calls.at(-1),"Make a new clip");assert.equal(section.querySelectorAll(LINE).length,1);
  assert.equal(section.querySelector('p').textContent,"Make a new clip");
  s.reader.stop(); assert.equal(s.doc.querySelectorAll(LINE).length,0);s.dom.window.close();
});

test("optional card support and disabling with a request in flight", async () => {
  let finish;
  const s=setup("",text=>new Promise(resolve=>{finish=resolve;}));
  const aside=s.doc.querySelector("aside");
  aside.innerHTML='<h3 class="xhs-row-title"><button class="xhs-note-link">News title</button></h3>';
  await wait();assert.equal(s.calls.length,0);
  s.state.scope="小红书 AI 自媒体/";s.reader.refresh();await wait();assert.deepEqual(s.calls,["News title"]);
  s.state.enabled=false;s.reader.refresh();finish("新闻标题");await wait();assert.equal(aside.querySelector(LINE),null);
  s.reader.stop();s.dom.window.close();
});

test("recovers only workbench-authored indented excerpts, not arbitrary fenced code", async () => {
  const body = "## 平台正文\n\n    Read the full story.\n    Continue here.\n\n## Get 笔记摘要\n\n```\nnot prose\n```\n\n## Others\n\n    avoid this";
  const s = setup('<div><h2>平台正文</h2></div><div><pre><code>Read the full story.\nContinue here.\n</code></pre></div>' +
    '<h2>Get 笔记摘要</h2><pre><code>not prose</code></pre><h2>其他</h2><pre><code>avoid this</code></pre>', async text=>"中文："+text);
  s.md.file.path="小红书 AI 自媒体/02 爆款素材库/test.md";s.state.scope="小红书 AI 自媒体/";
  s.md.getViewData=()=>body;
  const metadata={frontmatter:{xhs_kind:"material"},headings:[
    {level:2,heading:"平台正文",position:{start:{line:0}}},
    {level:2,heading:"Get 笔记摘要",position:{start:{line:5}}}]};
  s.plugin.app.metadataCache={getFileCache:()=>metadata};
  await wait();
  assert.ok(s.calls.includes("Read the full story.\nContinue here."));
  assert.ok(!s.calls.includes("not prose") && !s.calls.includes("avoid this"));
  assert.equal(s.doc.querySelector("pre").textContent,"Read the full story.\nContinue here.\n");
  metadata.frontmatter.xhs_kind="unknown";
  s.calls.length=0;s.reader.refresh();await wait();assert.ok(!s.calls.some(t=>t.startsWith("Read the full story.")));
  s.reader.stop();s.dom.window.close();
});

test("ready translations match each source's size and weight and track theme changes", async () => {
  const s = setup("", async () => "测试译文");
  const doc = s.doc;
  const css = doc.createElement("style");
  css.textContent = ".xhs-note-link{font-size:17px;font-weight:700;line-height:24px}" +
    ".xhs-desc{font-size:13px;font-weight:400;line-height:21px}";
  doc.head.append(css);
  const cards = doc.querySelector("aside");
  cards.innerHTML = '<h3 class="xhs-row-title" style="font-size:20px"><button class="xhs-note-link">First title</button></h3>' +
    '<p class="xhs-desc">Description text</p>';
  s.state.scope = "小红书 AI 自媒体/";
  s.reader.refresh();
  await wait();
  function compare(source, translation) {
    const original = s.dom.window.getComputedStyle(source);
    const translated = s.dom.window.getComputedStyle(translation);
    for (const key of ["fontSize", "fontWeight", "lineHeight"]) {
      assert.ok(original[key]);
      assert.equal(translated[key], original[key], key);
    }
  }
  const heading = cards.querySelector("h3");
  const title = heading.querySelector("button");
  const body = cards.querySelector("p");
  compare(title, heading.previousElementSibling);
  compare(body, body.previousElementSibling);
  title.style.fontSize = "22px";
  s.events["css-change"]();
  await wait();
  compare(title, heading.previousElementSibling);
  assert.equal(s.calls.length, 2, "restyling should not request another translation");
  s.reader.stop();
  s.dom.window.close();
});
