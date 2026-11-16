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
  entryPoints:[path.join(root,"web/src/chapter/game.mjs")],
  bundle:true,minify:true,target:"es2020",format:"esm",
  write:false,legalComments:"eof",metafile:true
});
const code=result.outputFiles[0].contents;
const hash=createHash("sha256").update(code).digest("hex").slice(0,12);
await writeFile(path.join(dist,"assets","game-"+hash+".js"),code);
const startup=(await readFile(path.join(root,"web/src/startup.js"),"utf8")).replace(/cinema/g,"ward").replace(/Cinema/g,"Ward");
let html=await readFile(path.join(root,"web/chapter.html"),"utf8");
html=html.replace('<script src="./src/startup.js"></script>',"<script>"+startup.replace(/<\/script/gi,"<\\/script")+"</script>");
html=html.replace("./src/chapter/game.mjs","./assets/game-"+hash+".js").replace("./chapter.css","./style.css");
await writeFile(path.join(dist,"index.html"),html);
await cp(path.join(root,"web/chapter.css"),path.join(dist,"style.css"));
await cp(path.join(root,"web/assets"),path.join(dist,"assets"),{recursive:true});
await cp(path.join(root,"web/data"),path.join(dist,"data"),{recursive:true});
for(const name of ["build-notes.html","vercel.json","manifest.webmanifest"]) {
  try {await cp(path.join(root,"web",name),path.join(dist,name));} catch(error) {if(error.code!=="ENOENT")throw error;}
}
await mkdir(path.join(root,"unreal/Cutaway/Content/Puzzles"),{recursive:true});
await cp(path.join(root,"web/data/puzzles.json"),path.join(root,"unreal/Cutaway/Content/Puzzles/puzzles.json"));
await cp(path.join(root,"web/data/ward13.json"),path.join(root,"unreal/Cutaway/Content/Puzzles/ward13.json"));
const packageJSON=JSON.parse(await readFile(path.join(root,"package.json"),"utf8"));
const manifest={
  schema:"cutaway-build-v1",version:packageJSON.version,
  game:{"file":"assets/game-"+hash+".js","sha256":createHash("sha256").update(code).digest("hex"),"bytes":code.length},
  startup:{"sha256":createHash("sha256").update(startup).digest("hex"),"bytes":Buffer.byteLength(startup)},
  edition:"ward13-hospital-rescue",
  puzzles:{"file":"data/ward13.json","sha256":createHash("sha256").update(await readFile(path.join(root,"web/data/ward13.json"))).digest("hex")},
  legacyPuzzles:{"sha256":createHash("sha256").update(await readFile(path.join(root,"web/data/puzzles.json"))).digest("hex")},
  engine:"Three.js browser prototype",unrealPackageCompiled:false,
  dependencies:{three:packageJSON.dependencies.three,esbuild:packageJSON.devDependencies.esbuild}
};
await writeFile(path.join(dist,"build.json"),JSON.stringify(manifest,null,2)+"\n");
// Cache the lightweight chapter only. The larger Unreal edition owns its own worker and cache.
const {readdir}=await import("node:fs/promises");
const assets=await readdir(path.join(dist,"assets"));
const offlineFiles=["./","./index.html","./style.css","./manifest.webmanifest","./build-notes.html","./build.json","./data/puzzles.json","./data/ward13.json",...assets.map(file=>"./assets/"+file)];
const offlineHash=createHash("sha256").update(code).update(await readFile(path.join(dist,"style.css"))).update(html).digest("hex").slice(0,16);
const serviceWorker=`const CACHE="cutaway-v2-${offlineHash}";\nconst FILES=${JSON.stringify(offlineFiles)};\nself.addEventListener("install",event=>{event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(FILES)).then(()=>self.skipWaiting()));});\nself.addEventListener("activate",event=>{event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(key=>key.startsWith("cutaway-")&&key!==CACHE).map(key=>caches.delete(key)))).then(()=>self.clients.claim()));});\nself.addEventListener("fetch",event=>{const url=new URL(event.request.url);if(event.request.method!=="GET"||url.origin!==self.location.origin||url.pathname.includes("/downloads/")||url.pathname.startsWith("/unreal/")||!url.href.startsWith(self.registration.scope))return;event.respondWith(fetch(event.request).then(response=>{if(response.ok){const copy=response.clone();event.waitUntil(caches.open(CACHE).then(cache=>cache.put(event.request,copy)));}return response;}).catch(async()=>{const hit=await caches.match(event.request,{ignoreSearch:true});return hit||(event.request.mode==="navigate"?caches.match(new URL("./index.html",self.registration.scope).href):Response.error());}));});\n`;
await writeFile(path.join(dist,"sw.js"),serviceWorker);
console.log("Built "+manifest.game.file+" ("+Math.round(code.length/1024)+" KiB).");
console.log("The same puzzle manifest is copied to the Unreal project.");
