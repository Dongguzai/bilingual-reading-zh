'use strict';
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const os = require('node:os');
const { EventEmitter } = require('node:events');
const assert = require('node:assert/strict');
const { JSDOM } = require('jsdom');
const release = process.argv[2] || path.join(__dirname,'dist','bilingual-reading-zh');
const sandbox = fs.mkdtempSync(path.join(os.tmpdir(), 'bilingual-standalone-install-'));
const vault = path.join(sandbox, 'Blank vault');
const manifest = JSON.parse(fs.readFileSync(path.join(release, 'manifest.json')));
const installation = path.join(vault, '.obsidian/plugins', manifest.id);
fs.mkdirSync(installation, { recursive: true });
for (const item of ['manifest.json', 'main.js', 'styles.css']) fs.copyFileSync(path.join(release, item), path.join(installation, item));
fs.writeFileSync(path.join(vault, '.obsidian/community-plugins.json'), JSON.stringify([manifest.id]));
const included = 'Inbox/camera.md';
const excluded = 'Private/other.md';
const source = 'Use the camera to record a short clip.';
const translated = '用相机录一小段视频。';
const japanese = '録画を開始してください。';
const translatedJp = '请开始录制。';
const code = 'console.log("never submit this code")';
const ignored = 'This private paragraph must stay local.';
const zh = '保留这段中文。';
const notes = {[included]:[source, japanese, zh, '```js\n'+code+'\n```'].join('\n\n'), [excluded]: ignored};
for (const [file, markdown] of Object.entries(notes)) {
  fs.mkdirSync(path.dirname(path.join(vault,file)), {recursive:true}); fs.writeFileSync(path.join(vault,file),markdown);
}
const dataFile=path.join(installation,'data.json');
const notices=[];
const requests=[];
const dict=new Map([[source, translated],[japanese, translatedJp]]);
function respond(options, body){
  assert.equal(options.url,'http://127.0.0.1:36000/v1/chat/completions');
  const message=JSON.parse(body); assert.equal(message.model,'test-model');
  const blocks=JSON.parse(message.messages[1].content);
  for (const item of blocks) assert.ok(dict.has(item.source), 'unexpected input '+item.source);
  requests.push(...blocks.map(i=>i.source));
  return {choices:[{finish_reason:'stop',message:{role:'assistant',content:JSON.stringify({items:blocks.map(i=>({id:i.id,zh:dict.get(i.source)}))})}}]};
}
const virtualHttp={request(url,options,callback){
  const req=new EventEmitter();
  req.end=(body)=>setTimeout(()=>{
    let answer;
    try{answer=respond({url:String(url), ...options},body);} catch(e){console.error(e);req.emit('error',e); req.emit('close');return;}
    const stream=new EventEmitter();stream.destroy=()=>{};
    stream.statusCode=200;callback(stream);
    stream.emit('data',Buffer.from(JSON.stringify(answer)));stream.emit('end');req.emit('close');
  },1);
  req.destroy=(error)=>{if(error)req.emit('error',error);req.emit('close')}; return req;
}};
async function boot(){
  const dom=new JSDOM('<main></main>',{url:'https://isolated-vault.test/',pretendToBeVisual:true});const w=dom.window;
  const doc=w.document;
  w.HTMLElement.prototype.empty=function(){ this.replaceChildren() };
  w.HTMLElement.prototype.createDiv=function(opts={}){ const div=doc.createElement('div');for(const [k,v] of Object.entries(opts.attr||{}))div.setAttribute(k,v);this.append(div);return div };
  w.HTMLElement.prototype.setText=function(value){this.textContent=value};
  class Control{
    constructor(el){ this.inputEl=el }
    addOption(id,label){ const option=doc.createElement('option');option.value=id;option.textContent=label;this.inputEl.append(option);return this }
    setValue(val){ this.inputEl.value=val;if(this.inputEl.type==='checkbox')this.inputEl.checked=!!val;return this }
    getValue(){return this.inputEl.value}
    onChange(cb){this.inputEl.addEventListener('change',()=>cb(this.inputEl.type==='checkbox'?this.inputEl.checked:this.inputEl.value));return this}
    setButtonText(s){this.inputEl.textContent=s;return this} setCta(){return this} setDisabled(v){this.inputEl.disabled=v;return this} onClick(cb){this.inputEl.onclick=cb;return this}
  }
  class Setting {
    constructor(parent){this.el=doc.createElement('div');parent.append(this.el);this.controlEl=this.el}
    setName(s){this.el.dataset.name=s;return this}setDesc(s){return this}
    add(tag,cb,type){const el=doc.createElement(tag);if(type)el.type=type;this.el.append(el);cb(new Control(el));return this}
    addDropdown(cb){return this.add('select',cb)}addButton(cb){return this.add('button',cb)}addToggle(cb){return this.add('input',cb,'checkbox')}addText(cb){return this.add('input',cb,'text')}
    addComponent(cb){cb(this.el);return this}
  }
  const classes=['Plugin','PluginSettingTab','Setting','SecretComponent','MarkdownView','MarkdownRenderChild','TFolder','TFile','Notice'];
  class Plugin{
    constructor(app,md){this.app=app;this.manifest=md;this.registrations=[];this.processors=[];this.commands={};}
    async loadData(){return fs.existsSync(dataFile)?JSON.parse(fs.readFileSync(dataFile)):null}
    async saveData(data){fs.writeFileSync(dataFile,JSON.stringify(data))}
    registerMarkdownPostProcessor(cb){this.processors.push(cb);return cb}
    register(fn){this.registrations.push(fn)} registerEvent(){} registerDomEvent(el,event,cb,...args){el.addEventListener(event,cb,...args);this.register(()=>el.removeEventListener(event,cb,...args))}
    addCommand(cmd){this.commands[cmd.id]=cmd;return cmd} addSettingTab(tab){this.tab=tab} registerInterval(id){this.register(()=>clearInterval(id))}
  }
  const obsidian=Object.fromEntries(classes.map(c=>[c,class{}]));
  Object.assign(obsidian,{Plugin, Setting, SecretComponent:class extends Control{constructor(app,parent){const el=doc.createElement('input');parent.append(el);super(el)}}, Notice:class{constructor(msg){notices.push(msg)}},PluginSettingTab:class{constructor(app,plugin){this.app=app;this.plugin=plugin;this.containerEl=doc.createElement('div')}},
      Platform:{isDesktopApp:true},normalizePath:s=>s,requestUrl:async(o)=>({status:200,json:respond(o,o.body)})});
  let ready;const leaves=[];
  const app={secretStorage:{getSecret:async()=>null},workspace:{getLeavesOfType:type=>type==='markdown'?leaves:[],onLayoutReady:fn=>{ready=fn},on:()=>({}),offref:()=>{},iterateAllLeaves:fn=>leaves.forEach(fn), getActiveViewOfType:()=>leaves[0]?.view},vault:{adapter:{getBasePath:()=>vault},getAllFolders:includeRoot=>{assert.equal(includeRoot,false);return [Object.assign(new obsidian.TFolder(),{path:"Inbox"}),Object.assign(new obsidian.TFolder(),{path:"Private"})]},getRoot:()=>({path:'/'}),configDir:'.obsidian'},metadataCache:{getFileCache:()=>null},plugins:{plugins:{}}};
  const context={module:{exports:{}},exports:{},Buffer,URL,TextEncoder,TextDecoder,console,setTimeout,clearTimeout,setInterval,clearInterval,queueMicrotask,requestAnimationFrame:w.requestAnimationFrame.bind(w),cancelAnimationFrame:w.cancelAnimationFrame.bind(w),AbortController,globalThis:null,crypto:require('node:crypto').webcrypto,window:w,document:doc, MutationObserver:w.MutationObserver,Node:w.Node,HTMLHeadingElement:w.HTMLHeadingElement,HTMLElement:w.HTMLElement,Element:w.Element,NodeFilter:w.NodeFilter, CustomEvent:w.CustomEvent, getComputedStyle:w.getComputedStyle.bind(w),activeDocument:doc,activeWindow:w,require:id=>id==='obsidian'?obsidian:['node:http','http','node:https','https'].includes(id)?virtualHttp:require(id)};
  context.globalThis=context;
  vm.runInNewContext(fs.readFileSync(path.join(installation,'main.js'),'utf8'),context,{filename:'packaged-main.js'});
  const Constructor=context.module.exports.default||context.module.exports;const plugin=new Constructor(app,manifest);
  await plugin.onload();
  ready?.();
  function openMarkdown(rel){
    const body=doc.createElement('div');body.className='workspace-leaf-content';body.dataset.type='markdown';doc.body.append(body);
    body.innerHTML='<div class="view-content"><div class="markdown-reading-view"><div class="markdown-preview-view"><div class="markdown-preview-sizer"><div class="el-p"></div></div></div></div></div>';
    const content=body.querySelector('.view-content');const section=body.querySelector('.el-p');
    if(rel===included){for(const txt of [source,japanese,zh]){const p=doc.createElement('p');p.textContent=txt;section.append(p)}const pre=doc.createElement('pre');const c=doc.createElement('code');c.className='language-js';c.textContent=code;pre.append(c);section.append(pre)}
    else{const p=doc.createElement('p');p.textContent=ignored;section.append(p)}
    const previewMode={containerEl:body.querySelector('.markdown-reading-view'),renderer:{}};
    const view=Object.assign(new obsidian.MarkdownView(),{getMode:()=> 'preview',file:{path:rel},getViewType:()=> 'markdown',containerEl:body,contentEl:content,previewMode});
    leaves.push({view});app.workspace.activeLeaf=leaves.at(-1);
    for(const cb of plugin.processors) cb(section,{sourcePath:rel,getSectionInfo:()=>null,addChild:()=>{}});
    return section;
  }
  return {plugin,doc,openMarkdown,close(){plugin.onunload?.();for(const fn of plugin.registrations.reverse())fn();dom.window.close();}};
}
const wait=t=>new Promise(r=>setTimeout(r,t));async function until(asyncFn,msg){for(let i=0;i<60;i++){if(await asyncFn())return;await wait(100)}throw Error(msg)}
(async()=>{
  const first=await boot();
  const defaultNote=first.openMarkdown(included);await wait(350);assert.deepEqual(requests,[]);assert.ok(defaultNote.textContent.includes(source));
  const tab=first.plugin.tab;tab.display();const settings=tab.containerEl;
  assert.equal(manifest.name,'Bilingual Translation');
  assert.equal(settings.querySelector('h2')?.textContent,'双语翻译');
  const set=(name,value)=>{const field=settings.querySelector('[data-name="'+name+'"] :is(select,input)');assert.ok(field,name);if(typeof value==='boolean')field.checked=value;else field.value=value;field.dispatchEvent(new first.doc.defaultView.Event('change'))};
  set('翻译范围','Inbox');set('翻译方式','api');set('API 地址','http://127.0.0.1:36000/v1');set('模型名','test-model');set('自动翻译',true);
  const save=[...settings.querySelectorAll('button')].find(b=>b.textContent==='保存设置');await save.onclick();
  assert.ok(JSON.parse(fs.readFileSync(dataFile)).settings.enabled);first.close();
  const second=await boot();const selected=second.openMarkdown(included);const unselected=second.openMarkdown(excluded);
  await until(()=>selected.textContent.includes(translated)&&selected.textContent.includes(translatedJp),'missing translated lines; current DOM '+selected.innerHTML+' notices '+JSON.stringify(notices));
  for(const [original,zhText] of dict){const node=[...selected.querySelectorAll('p')].find(el=>el.textContent===original);assert.ok(node);assert.equal(node.previousElementSibling?.textContent,zhText);assert.equal(node.previousElementSibling.hidden,false)}assert.equal(unselected.textContent,ignored);assert.deepEqual([...new Set(requests)].sort(),[source,japanese].sort());
  await until(()=>fs.readFileSync(dataFile,'utf8').includes(translated),'cache not saved');second.close();
  const before=requests.length;const third=await boot();const cached=third.openMarkdown(included);await until(()=>cached.textContent.includes(translated),'previous result not restored');await wait(350);assert.equal(requests.length,before);third.close();
  for(const [file,contents] of Object.entries(notes))assert.equal(fs.readFileSync(path.join(vault,file),'utf8'),contents);
  assert.deepEqual(fs.readdirSync(path.dirname(installation)),[manifest.id]);console.log(JSON.stringify({passed:true,tests:['fresh standalone-only install','off by default','configure and persist through settings UI callbacks','request envelope','English + Japanese with Chinese above preserved originals','folder isolation','excluded code and pure Chinese','cache persists on reopen','source Markdown bytes preserved'],provider:'virtual no-network transport',scratchVault:vault}));
})().catch(error=>{console.error(error);process.exitCode=1});
