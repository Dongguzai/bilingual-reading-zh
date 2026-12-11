"use strict";

const NOTE_BLOCKS = "p,h1,h2,h3,h4,h5,h6,li,td,th";
const CARD_BLOCKS = ".xhs-row-title,.xhs-desc,p.xhs-detail";
const LINE = "bilingual-reader-translation";
const WORKBENCH_FILE = "小红书 AI 自媒体/00 小红书选题工作台.md";
const SKIP = ".internal-embed,.markdown-embed,.metadata-container,.frontmatter," +
  ".frontmatter-container,.mod-header,.mod-footer,.cm-editor,.callout-icon," +
  '.mermaid,.math,.dataview,[class^="block-language-"],[class*=" block-language-"],' +
  "pre,script,style,textarea,svg,." + LINE;
const MEDIA = "audio,video,img,iframe,input,select,button:not(.xhs-note-link)";
const PREVIEWS = ".markdown-reading-view .markdown-preview-view";
const UI_TEXT = ".tag,.heading-collapse-indicator,.list-collapse-indicator,.footnote-ref," +
  ".copy-code-button,.heading-copy-link,.list-bullet,." + LINE;

function likelyForeign(text) {
  let words = text.replace(/(?:https?:\/\/|www\.)\S+|[\w.+-]+@[\w.-]+\.[\w-]+/giu, "");
  if (/\p{Script=Han}/u.test(words)) {
    words = words.replace(/\b(?:[A-Z\d]{1,8}|Codex|GitHub|OpenAI|Claude(?: Code)?|ChatGPT|Obsidian|Blender|Figma)\b/gu, "");
  }
  return [...words].some(c => /\p{L}/u.test(c) && !/\p{Script=Han}/u.test(c));
}

// Only serialize author-visible prose. Inline code stays on the user's device.
function contentFor(el) {
  const tokens = [];
  let prefix = "BRCODE";
  while (el.textContent.includes(prefix)) prefix += "X";
  function read(node) {
    if (node.nodeType === 3) return node.nodeValue;
    if (node.nodeType !== 1 || node.matches(UI_TEXT)) return "";
    if (node !== el && (node.matches(SKIP + "," + MEDIA + ",ul,ol,table") || node.matches(NOTE_BLOCKS))) return "";
    if (node.tagName === "BR") return "\n";
    if (node.tagName === "CODE") {
      tokens.push(node.textContent);
      return "⟦" + prefix + tokens.length + "⟧";
    }
    return Array.from(node.childNodes, read).join("");
  }
  const source = read(el).trim();
  const prose = source.replace(new RegExp("⟦" + prefix + "\\d+⟧", "g"), "");
  return {source, tokens, prefix, prose};
}

function restore(text, content) {
  for (let i = 0; i < content.tokens.length; ++i) {
    if (!text.includes("⟦" + content.prefix + (i + 1) + "⟧")) {
      throw new Error("译文缺少行内代码占位符");
    }
  }
  return text.replace(new RegExp("⟦" + content.prefix + "(\\d+)⟧", "g"),
    (token, index) => content.tokens[Number(index) - 1] ?? token);
}

function matchTypography(el, line) {
  // The workbench puts the visible title in a button inside its heading.
  const source = el.querySelector(":scope > .xhs-note-link") ||
    (el.matches("pre") && el.querySelector(":scope > code")) || el;
  const style = el.ownerDocument.defaultView.getComputedStyle(source);
  for (const key of ["fontSize", "fontWeight", "lineHeight"]) {
    if (line.style[key] !== style[key]) line.style[key] = style[key];
  }
}

// The workbench stores captured prose using four-space indentation. Only recognize
// its exact note schema, authored headings and captured text. Other PREs stay private.
const SOURCE_HEADINGS = new Set(["平台正文", "Get 笔记原始内容", "Get 笔记摘要"]);
const SOURCE_FOLDERS = /^小红书 AI 自媒体\/(?:01 选题雷达|02 爆款素材库)\//;

function workbenchProse(app, view) {
  if (!SOURCE_FOLDERS.test(view.file.path)) return [];
  const metadata = app.metadataCache?.getFileCache(view.file);
  if (!["radar", "material"].includes(metadata?.frontmatter?.xhs_kind)) return [];
  const lines = view.getViewData().split(/\r?\n/u);
  const blocks = [];
  for (const h of metadata.headings || []) {
    if (h.level !== 2 || !SOURCE_HEADINGS.has(h.heading)) continue;
    let i = h.position.start.line;
    if (lines[i] !== "## " + h.heading) continue;
    while (lines[++i] === "") { /* Blank lines between heading and body. */ }
    const start = i;
    const body = [];
    while (lines[i]?.startsWith("    ")) body.push(lines[i++].slice(4));
    if (body.length) blocks.push({start, title: h.heading, source: body.join("\n").trim()});
  }
  return blocks;
}

function precedingHeading(el, root) {
  for (let node = el; node && node !== root; node = node.parentElement) {
    let previous = node.previousElementSibling;
    while (previous?.classList.contains(LINE)) previous = previous.previousElementSibling;
    if (!previous) continue;
    const heading = previous.matches("h2") ? previous : previous.lastElementChild;
    if (!heading?.matches("h2")) return "";
    return contentFor(heading).prose;
  }
  return "";
}

class Reader {
  constructor(plugin, options) {
    this.plugin = plugin;
    this.options = options;
    this.watchers = new Map();
    this.rows = new Map();
    this.sectionPaths = new WeakMap();
    this.sectionRows = new WeakMap();
    this.started = false;
    this.timer = null;
  }

  start() {
    if (this.started) return;
    this.started = true;
    this.plugin.registerMarkdownPostProcessor((section, ctx) => {
      // Renderers may call this on detached sections or on unrelated hover previews.
      // Only scan content once a section belongs to an eligible, open reading pane.
      if (this.started) {
        this.sectionPaths.set(section, ctx.sourcePath);
        if (SOURCE_FOLDERS.test(ctx.sourcePath)) {
          for (const pre of section.querySelectorAll("pre")) {
            const info = ctx.getSectionInfo?.(pre);
            if (info) this.sectionRows.set(pre, info.lineStart);
          }
        }
        this.schedule();
      }
    });
    const workspace = this.plugin.app.workspace;
    for (const event of ["layout-change", "active-leaf-change", "file-open", "css-change", "resize"]) {
      this.plugin.registerEvent(workspace.on(event, () => this.schedule()));
    }
    workspace.onLayoutReady(() => this.schedule());
  }

  schedule() {
    if (!this.started || this.timer !== null) return;
    this.timer = setTimeout(() => {
      this.timer = null;
      this.sync();
    }, 0);
  }

  refresh() {
    this.clearRows();
    this.schedule();
  }

  cleanupRow(el, row) {
    clearTimeout(row.waiting);
    this.rows.delete(el);
    row.line.remove();
  }

  clearRows() {
    for (const [el, row] of this.rows) this.cleanupRow(el, row);
  }

  stop() {
    this.started = false;
    clearTimeout(this.timer);
    this.timer = null;
    for (const observer of this.watchers.values()) observer.disconnect();
    this.watchers.clear();
    this.clearRows();
  }

  watch(root) {
    if (this.watchers.has(root)) return;
    const observer = new root.ownerDocument.defaultView.MutationObserver(records => {
      const own = node => (node.nodeType === 1 ? node : node.parentElement)?.closest("." + LINE);
      const changed = records.some(record => {
        if (own(record.target)) return false;
        if (record.type === "characterData") return true;
        return [...record.addedNodes, ...record.removedNodes].some(node => !own(node));
      });
      if (changed) this.schedule();
    });
    observer.observe(root, {childList: true, characterData: true, subtree: true});
    this.watchers.set(root, observer);
  }

  sync() {
    if (!this.started) return;
    const roots = new Set();
    const found = new Set();
    const workspace = this.plugin.app.workspace;
    if (this.options.enabled()) {
      for (const leaf of workspace.getLeavesOfType("markdown")) {
        const {view} = leaf;
        const path = view.file?.path;
        if (!path || !view.contentEl?.isConnected || !this.options.inScope(path) ||
            view.getMode?.() !== "preview") continue;
        roots.add(view.contentEl);
        this.watch(view.contentEl);
        const preview = view.contentEl.querySelector(PREVIEWS);
        if (preview) {
          const proseBlocks = preview.querySelector("pre") ? workbenchProse(this.plugin.app, view) : [];
          this.scan(preview, proseBlocks.length ? NOTE_BLOCKS + ",pre" : NOTE_BLOCKS, path, found, proseBlocks);
        }
      }
      if (this.options.inScope(WORKBENCH_FILE)) {
        for (const leaf of workspace.getLeavesOfType("xhs-workbench")) {
          const root = leaf.view.contentEl;
          if (!root?.isConnected) continue;
          roots.add(root);
          this.watch(root);
          this.scan(root, CARD_BLOCKS, "", found);
        }
      }
    }
    for (const [root, observer] of this.watchers) {
      if (!roots.has(root)) { observer.disconnect(); this.watchers.delete(root); }
    }
    for (const [el, row] of this.rows) if (!found.has(el)) this.cleanupRow(el, row);
  }

  scan(root, selector, path, found, proseBlocks = []) {
    for (const el of root.querySelectorAll(selector)) {
      const isCapture = el.matches("pre");
      if ((isCapture ? el.parentElement : el).closest(SKIP) ||
          (path && el.closest("[contenteditable=true]"))) continue;
      if (path) {
        let inOtherNote = false;
        for (let parent = el; parent && parent !== root; parent = parent.parentElement) {
          const sourcePath = this.sectionPaths.get(parent);
          if (sourcePath && sourcePath !== path) { inOtherNote = true; break; }
        }
        if (inOtherNote) continue;
      }
      let content;
      if (isCapture) {
        const code = el.querySelector(":scope > code");
        if (!code || code.className || el.matches('[class*="language-"]')) continue;
        const source = code.textContent.trim();
        const row = this.sectionRows.get(el);
        const title = precedingHeading(el, root);
        if (!proseBlocks.some(b => b.source === source && (b.start === row || b.title === title))) continue;
        content = {source, prose: source, prefix: "BRCODE", tokens: []};
      } else content = contentFor(el);
      if (!likelyForeign(content.prose)) continue;
      found.add(el);
      const row = this.rows.get(el);
      const signature = JSON.stringify([content.source, content.tokens]);
      if (row?.signature === signature && (row.line.isConnected || row.skip)) {
        if (row.line.dataset.state === "ready") matchTypography(el, row.line);
        continue;
      }
      if (row) this.cleanupRow(el, row);
      const line = el.ownerDocument.createElement("span");
      line.className = LINE;
      line.lang = "zh-Hans";
      line.hidden = true;
      // Keep valid table/list structure, as well as anchors and buttons in the original.
      if (el.matches("li,td,th")) el.prepend(line);
      else el.before(line);
      const next = {line, signature, skip: false, waiting: null};
      this.rows.set(el, next);
      this.translate(el, next, content);
    }
  }

  async translate(el, row, content) {
    const {line} = row;
    const current = () => this.started && this.options.enabled() && this.rows.get(el) === row && line.isConnected;
    line.hidden = true;
    line.dataset.state = "pending";
    line.textContent = "正在翻译…";
    row.waiting = setTimeout(() => { if (current()) line.hidden = false; }, 550);
    try {
      const translated = await this.options.translate(content.source);
      if (!current()) return;
      if (!translated || translated.trim() === content.source) {
        row.skip = true;
        line.remove();
        return;
      }
      line.textContent = restore(translated, content);
      matchTypography(el, line);
      line.dataset.state = "ready";
      line.hidden = false;
    } catch (error) {
      if (!current()) return;
      line.hidden = false;
      line.dataset.state = "error";
      line.textContent = "译文暂不可用 ";
      const retry = el.ownerDocument.createElement("button");
      retry.type = "button";
      retry.textContent = "重试";
      const detail = String(error?.message || "").slice(0, 180);
      retry.setAttribute("aria-label", detail ? "重试这段翻译。" + detail : "重试这段翻译");
      if (detail) retry.title = detail;
      retry.onclick = () => { if (current()) this.translate(el, row, content); };
      line.append(retry);
    } finally { clearTimeout(row.waiting); }
  }
}

module.exports = { Reader };
