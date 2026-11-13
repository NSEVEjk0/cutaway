import {build} from "esbuild";
import {readFile,writeFile,mkdir,rm,cp} from "node:fs/promises";
import {createHash} from "node:crypto";
import path from "node:path";
import {fileURLToPath} from "node:url";

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
await import("./generate-native.mjs");
const dist=path.join(root,"dist");
await rm(dist,{recursive:true,force:true});
await mkdir(path.join(dist,"assets"),{recursive:true});
const result=await build({
  entryPoints:[path.join(root,"web/src/game.mjs")],
  bundle:true,minify:true,target:"es2022",format:"esm",
  write:false,legalComments:"eof",metafile:true
});
const code=result.outputFiles[0].contents;
const hash=createHash("sha256").update(code).digest("hex").slice(0,12);
await writeFile(path.join(dist,"assets","game-"+hash+".js"),code);
let html=await readFile(path.join(root,"web/index.html"),"utf8");
html=html.replace("./src/game.mjs","./assets/game-"+hash+".js");
await writeFile(path.join(dist,"index.html"),html);
await cp(path.join(root,"web/style.css"),path.join(dist,"style.css"));
await cp(path.join(root,"web/assets"),path.join(dist,"assets"),{recursive:true});
await cp(path.join(root,"web/data"),path.join(dist,"data"),{recursive:true});
for(const name of ["build-notes.html","vercel.json"]) {
  try {await cp(path.join(root,"web",name),path.join(dist,name));} catch(error) {if(error.code!=="ENOENT")throw error;}
}
await mkdir(path.join(root,"unreal/Cutaway/Content/Puzzles"),{recursive:true});
await cp(path.join(root,"web/data/puzzles.json"),path.join(root,"unreal/Cutaway/Content/Puzzles/puzzles.json"));
const packageJSON=JSON.parse(await readFile(path.join(root,"package.json"),"utf8"));
const manifest={
  schema:"cutaway-build-v1",version:packageJSON.version,
  game:{"file":"assets/game-"+hash+".js","sha256":createHash("sha256").update(code).digest("hex"),"bytes":code.length},
  puzzles:{"sha256":createHash("sha256").update(await readFile(path.join(root,"web/data/puzzles.json"))).digest("hex")},
  engine:"Three.js browser prototype",unrealPackageCompiled:false,
  dependencies:{three:packageJSON.dependencies.three,esbuild:packageJSON.devDependencies.esbuild}
};
await writeFile(path.join(dist,"build.json"),JSON.stringify(manifest,null,2)+"\n");
console.log("Built "+manifest.game.file+" ("+Math.round(code.length/1024)+" KiB).");
console.log("The same puzzle manifest is copied to the Unreal project.");
