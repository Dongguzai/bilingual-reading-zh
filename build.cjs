"use strict";
// Assemble a single readable CommonJS entrypoint with no npm runtime dependencies.
const fs = require("node:fs");
const path = require("node:path");
const destination = process.argv[2];
if (!destination) throw Error("Provide the destination directory");
fs.mkdirSync(destination,{recursive:true});
const components = ["engine","codex-provider","reader","queue","plugin"];
const definitions = components.map(name => {
  const code = fs.readFileSync(path.join(__dirname,name+".js"),"utf8");
  return JSON.stringify("./"+name)+": function(module, exports, require) {\n"+code+"\n}";
}).join(",\n\n");
const boot = `const loaded = new Map();
function load(id) {
  if (!Object.hasOwn(components, id)) return require(id);
  if (loaded.has(id)) return loaded.get(id).exports;
  const item = {exports:{}};
  loaded.set(id,item);
  components[id](item,item.exports,load);
  return item.exports;
}
module.exports = load("./plugin");
`;
const license = fs.readFileSync(path.join(__dirname,"LICENSE"),"utf8").trimEnd();
fs.writeFileSync(path.join(destination,"main.js"),"/*!\n"+license+"\n*/\n"+'"use strict";\nconst components = {\n'+definitions+'\n};\n'+boot);
for (const asset of ["manifest.json","styles.css","README.md","LICENSE"])
  fs.copyFileSync(path.join(__dirname,asset),path.join(destination,asset));
