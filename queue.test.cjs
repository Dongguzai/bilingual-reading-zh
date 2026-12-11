const {test}=require("node:test");
const assert=require("node:assert/strict");
const {TranslationQueue,splitText}=require("./queue");
const delay=ms=>new Promise(r=>setTimeout(r,ms));
const setup=(run,persist=async()=>{})=>new TranslationQueue({cached:new Map(),context:()=>["test"],run,persist});
test("long input splits losslessly without breaking code markers or surrogate pairs",()=>{
  for (const text of ["🎥".repeat(1500),"英".repeat(2495)+"⟦BRCODE1⟧"+"文".repeat(15),"English is great. ".repeat(1000)]) {
    const parts=splitText(text);
    assert.equal(parts.join(""),text);
    assert.ok(parts.every(p=>p.length<=2500&&!/^[\uDC00-\uDFFF]/.test(p)&&!/[\uD800-\uDBFF]$/.test(p)));
    if(text.includes("⟦"))assert.ok(parts.some(p=>p.includes("⟦BRCODE1⟧")));
  }
});
test("requests batch, deduplicate, cache identity and retain paragraph spacing",async()=>{
  const calls=[]; const q=setup(async ss=>{calls.push(ss);return ss.map(s=>s==="NASA"?"":"已翻译")});
  const result=await Promise.all(["Hello","Hello","NASA"," Hello "].map(t=>q.text(t)));
  assert.deepEqual(result,["已翻译","已翻译",""," 已翻译 "]);assert.deepEqual(calls,[["Hello","NASA"]]);
  await q.text("NASA");assert.equal(calls.length,1);
});
test("changed settings discard in-flight replies",async()=>{
  let unblock;
  const q=setup(async ss=>ss.includes("old")?new Promise(r=>{unblock=r}):["新"]);
  const old=q.text("old"); const rejected=assert.rejects(old,/设置已更新/);
  await delay(150);q.invalidate();
  const updated=q.text("new");unblock(["旧"]);await rejected;
  assert.equal(await updated,"新"); assert.deepEqual([...q.cached.values()],["新"]);
});
test("bad inline-code result not cached; retry is fresh",async()=>{
  let attempt=0;const q=setup(async()=>[attempt++?"一些 ⟦BRCODE1⟧":"缺少标记"]);
  await assert.rejects(q.text("Some ⟦BRCODE1⟧"),/代码标记/);
  assert.equal(await q.text("Some ⟦BRCODE1⟧"),"一些 ⟦BRCODE1⟧");
});
