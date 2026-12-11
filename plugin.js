"use strict";
const { Plugin, PluginSettingTab, Setting, SecretComponent, Notice } = require("obsidian");
const { createEngine, requestDirect, completionUrl } = require("./engine");
const { TranslationQueue } = require("./queue");
const { Reader } = require("./reader");
const { translateCodex } = require("./codex-provider");

const defaults = {
  enabled:false, folder:"", provider:"codex",
  endpoint:"https://api.openai.com/v1", model:"", secretId:""
};
const sample = "Please open the window.";
function inFolder(path, folder) {
  return !!folder && (folder === "/" || path.startsWith(folder + "/"));
}
function validate(s) {
  if (s.provider === "codex") return;
  if (s.provider !== "api") throw new Error("请选择翻译方式");
  completionUrl(s.endpoint);
  if (!s.model.trim()) throw new Error("请填写服务商提供的模型名");
}

class BilingualPlugin extends Plugin {
  async onload() {
    const data = await this.loadData() || {};
    this.settings = {...defaults,...data.settings};
    this.cache = new Map(Object.entries(data.translations || {}).filter(([k,v]) =>
      /^[a-f\d]{64}$/i.test(k) && typeof v === "string").slice(-2000));
    this.writes = Promise.resolve();
    this.queue = new TranslationQueue({
      cached:this.cache,
      context:() => {
        const s=this.settings;
        return s.provider === "codex" ? ["codex",1] : [s.endpoint,s.model,1];
      },
      run:texts => this.translateWith(this.settings,texts),
      persist:() => this.persist()
    });
    this.reader = new Reader(this, {
      enabled:() => !!this.settings.enabled && !!this.settings.folder,
      inScope:p => inFolder(p,this.settings.folder),
      translate:text => this.queue.text(text)
    });
    this.addSettingTab(new ReadingSettings(this.app,this));
    this.reader.start();
    this.addCommand({id:"toggle-reading",name:"暂停或恢复自动翻译",callback:async () => {
      const next = {...this.settings, enabled:!this.settings.enabled};
      if (next.enabled && !next.folder) {
        new Notice("请先打开 Bilingual Translation 的设置，选择翻译文件夹和服务。");
        return;
      }
      try { await this.configure(next); new Notice(next.enabled ? "已恢复自动翻译" : "已暂停自动翻译"); }
      catch(error) { new Notice(error.message); }
    }});
  }

  async translateWith(config,texts) {
    validate(config);
    if (config.provider === "codex") return translateCodex(texts);
    const apiKey = config.secretId ? await this.app.secretStorage.getSecret(config.secretId) : "";
    if (config.secretId && !apiKey) throw new Error("找不到所选密钥，请在设置中重新选择。");
    return createEngine({request:requestDirect,settings:() => ({...config,apiKey})})(texts);
  }

  async configure(next) {
    if (next.enabled) {
      if (!next.folder) throw new Error("请选择需要翻译的文件夹");
      validate(next);
    }
    this.queue.invalidate();
    this.settings = {...next};
    this.reader.refresh();
    await this.persist();
  }

  persist() {
    const write = this.writes.catch(() => {}).then(() => this.saveData({
      settings:this.settings,translations:Object.fromEntries(this.cache)
    }));
    this.writes = write;
    return write;
  }

  onunload() { this.reader?.stop(); this.queue?.invalidate(); }
}

class ReadingSettings extends PluginSettingTab {
  constructor(app,plugin) { super(app,plugin); this.plugin = plugin; }
  display() { this.draft = {...this.plugin.settings}; this.draw(); }

  draw() {
    const el=this.containerEl, draft=this.draft;
    el.empty();
    const title = el.ownerDocument.createElement("h2");
    title.textContent = "双语翻译";
    el.appendChild(title);
    new Setting(el).setName("翻译范围").setDesc("只处理所选文件夹及其子文件夹。").addDropdown(field => {
      field.addOption("","请选择文件夹").addOption("/","整个仓库");
      const folders=this.app.vault.getAllFolders(false)
        .map(f => f.path).sort((a,b) => a.localeCompare(b));
      if (draft.folder && draft.folder !== "/" && !folders.includes(draft.folder)) folders.push(draft.folder);
      for (const folder of folders) field.addOption(folder,folder);
      field.setValue(draft.folder).onChange(value => { draft.folder=value; });
    });
    new Setting(el).setName("翻译方式").setDesc(draft.provider === "codex"
      ? "测试或翻译时会启动本机 Codex，读取扩展清单以禁用扩展，并在系统临时目录写入响应格式文件。"
      : "测试或翻译时会将待译文字直接发送到下方设置的 API 地址。").addDropdown(field => field
      .addOption("codex","本机已登录的 Codex").addOption("api","兼容 OpenAI 的 API")
      .setValue(draft.provider).onChange(value => { draft.provider=value; this.draw(); }));
    if (draft.provider === "api") {
      let secretComponent;
      new Setting(el).setName("API 地址").setDesc("填服务商的基础地址，或本机模型服务地址。更换地址后请重新选择密钥。")
        .addText(field => {
          field.setValue(draft.endpoint);
          field.inputEl.addEventListener("change", () => {
            const next=field.getValue().trim();
            if (next !== draft.endpoint) {
              draft.endpoint=next; draft.secretId="";
              // Reset the credential picker without removing the focused input or buttons.
              secretComponent?.setValue("");
            }
          });
        });
      new Setting(el).setName("模型名").setDesc("填写该接口中你有权使用的模型 ID。")
        .addText(field => field.setValue(draft.model).onChange(value => { draft.model=value.trim(); }));
      new Setting(el).setName("API 密钥").setDesc("使用 Obsidian 的密钥管理。无需认证的本机服务可留空。")
        .addComponent(node => {
          secretComponent = new SecretComponent(this.app,node).setValue(draft.secretId)
            .onChange(value => { draft.secretId=value || ""; });
          return secretComponent;
        });
    }
    new Setting(el).setName("测试连接").setDesc("只发送示例句“" + sample + "”并显示实际返回的译文。")
      .addButton(btn => btn.setButtonText("测试").onClick(async () => {
        btn.setDisabled(true); status.setText("正在测试…");
        try {
          const [text]=await this.plugin.translateWith({...draft},[sample]);
          if (!text || !/\p{Script=Han}/u.test(text)) throw new Error("模型未返回中文译文，请检查所选模型");
          status.setText("测试成功 · " + text);
        } catch (err) { status.setText(err.message || "翻译失败"); }
        finally { btn.setDisabled(false); }
      }));
    const status=el.createDiv({attr:{role:"status","aria-live":"polite"}});
    new Setting(el).setName("自动翻译").setDesc("开启并保存后，阅读笔记或工作台卡片时会将需要翻译的文字发送给所选服务。服务商可能计费。")
      .addToggle(field => field.setValue(draft.enabled).onChange(value => { draft.enabled=value; }));
    new Setting(el).addButton(btn => btn.setButtonText("保存设置").setCta().onClick(async () => {
      try { await this.plugin.configure({...draft}); new Notice("双语翻译设置已保存"); }
      catch(err) { new Notice(err.message); }
    }));
    new Setting(el).setName("译文缓存").setDesc("保存在当前仓库的插件数据里，最多保留 2,000 段。")
      .addButton(btn => btn.setButtonText("清空缓存").onClick(async () => {
        this.plugin.queue.invalidate();
        this.plugin.cache.clear();
        try { await this.plugin.persist(); new Notice("译文缓存已清空"); }
        catch(err) { new Notice(err.message); }
      }));
  }
}
module.exports = BilingualPlugin;
