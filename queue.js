"use strict";
const { createHash } = require("node:crypto");

function splitText(text) {
  // Keep newlines and sentence boundaries where possible, including subtitle cues.
  const result = [];
  while (text.length > 2500) {
    const window = text.slice(0, 2500);
    const separators = [...window.matchAll(/[。！？.!?]\s+|\n+|\s+/gu)];
    let cut = separators.findLast(m => m.index >= 1000)?.index ?? window.length;
    const leftToken = text.lastIndexOf("⟦", cut - 1);
    if (leftToken > 0 && leftToken > text.lastIndexOf("⟧", cut - 1) &&
        /^⟦BRCODEX*\d+⟧/u.test(text.slice(leftToken))) cut = leftToken;
    if (/[\uD800-\uDBFF]/.test(text[cut - 1])) cut--;
    result.push(text.slice(0, cut));
    text = text.slice(cut);
  }
  if (text) result.push(text);
  return result;
}

class TranslationQueue {
  constructor({cached, context, run, persist}) {
    this.cached = cached;
    this.context = context;
    this.run = run;
    this.persist = persist;
    this.jobs = new Map();
    this.epoch = 0;
  }

  invalidate() {
    this.epoch++;
    clearTimeout(this.timer);
    this.timer = null;
    for (const job of this.jobs.values()) job.reject(new Error("翻译设置已更新"));
    this.jobs.clear();
  }

  async text(source) {
    const parts = splitText(source);
    const results = await Promise.all(parts.map(part => this.part(part.trim())));
    if (results.every((result,i) => !result || result === parts[i].trim())) return "";
    return parts.map((part,i) => results[i]
      ? part.replace(/^(\s*)[\s\S]*?(\s*)$/u, (_, left, right) => left + results[i] + right)
      : part).join("");
  }

  part(source) {
    if (!source) return Promise.resolve("");
    const id = createHash("sha256").update(JSON.stringify([this.context(), source])).digest("hex");
    if (this.cached.has(id)) return Promise.resolve(this.cached.get(id));
    if (this.jobs.has(id)) return this.jobs.get(id).promise;
    let resolve, reject;
    const promise = new Promise((yes,no) => { resolve = yes; reject = no; });
    this.jobs.set(id, { id, source, promise, resolve, reject });
    this.schedule();
    return promise;
  }

  schedule() {
    if (this.running || this.timer || !this.jobs.size) return;
    this.timer = setTimeout(() => this.flush(), 80);
  }

  async flush() {
    this.timer = null;
    this.running = true;
    const epoch = this.epoch;
    try {
      while (this.jobs.size && epoch === this.epoch) {
        const batch = [...this.jobs.values()].slice(0,8);
        const result = await this.run(batch.map(job => job.source));
        if (this.epoch !== epoch) break;
        if (!Array.isArray(result) || result.length !== batch.length || result.some(s => typeof s !== "string"))
          throw new Error("译文与原文未能一一对应");
        const placeholders = value => (value.match(/⟦BRCODEX*\d+⟧/gu) || []).sort().join("|");
        for (const [i, job] of batch.entries()) {
          if (result[i] && placeholders(result[i]) !== placeholders(job.source))
            throw new Error("译文中的行内代码标记不完整，请重试。");
        }
        for (const [i,job] of batch.entries()) {
          this.cached.set(job.id, result[i]);
          this.jobs.delete(job.id);
          job.resolve(result[i]);
        }
        while (this.cached.size > 2000) this.cached.delete(this.cached.keys().next().value);
        await this.persist();
      }
    } catch (err) {
      if (epoch === this.epoch) {
        for (const job of this.jobs.values()) job.reject(err);
        this.jobs.clear();
      }
    } finally {
      this.running = false;
      this.schedule();
    }
  }
}
module.exports = { TranslationQueue, splitText };
