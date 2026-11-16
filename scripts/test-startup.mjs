import assert from "node:assert/strict";
import {createServer} from "node:http";
import {readFile,writeFile,mkdir,stat} from "node:fs/promises";
import {createHash} from "node:crypto";
import path from "node:path";
import {fileURLToPath} from "node:url";
import {chromium} from "playwright";

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const dist=path.join(root,"dist"),reports=path.join(root,"reports");
const live=process.argv.includes("--live");
const previous=process.argv.find(value=>value.startsWith("--previous="))?.slice(11);
const checks=[];
const types={".html":"text/html",".css":"text/css",".js":"text/javascript",".json":"application/json",".webmanifest":"application/manifest+json",".svg":"image/svg+xml",".jpg":"image/jpeg",".png":"image/png"};
let servedRoot=dist,server,browser,baseURL=process.env.CUTAWAY_LIVE_URL||"https://cutaway-lab.vercel.app";
const reportName=live?"live-startup-verification.json":"startup-verification.json";
await mkdir(reports,{recursive:true});
const passed=(name,details={})=>{checks.push({name,...details});console.log("PASS "+name);};
const observation=page=>page.evaluate(()=>window.__cutaway?.snapshot());
async function ready(page,url=baseURL+"/?qa=1") {
  await page.goto(url,{waitUntil:"domcontentloaded",timeout:45000});
  await page.waitForFunction(()=>document.body.dataset.ready==="true"&&window.__cutaway?.snapshot().frames>2,null,{timeout:30000});
  assert.equal(await page.locator("#play-button").isEnabled(),true);
}
async function play(page,touch=false) {
  if(touch)await page.locator("#play-button").tap();else await page.locator("#play-button").click();
  await page.waitForFunction(()=>window.__cutaway?.snapshot().mode==="play");
  assert.ok((await observation(page)).graphics.triangles>1000);
}
async function context(options={}) {
  return browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,serviceWorkers:"block",...options});
}
async function earnedProgress(page) {
  await play(page,true);
  for(const [key,axis,value] of [["KeyW","z",14.05],["KeyA","x",-6.3]]){
    await page.keyboard.down(key);
    try{
      await page.waitForFunction(({axis,value})=>window.__cutaway.snapshot()[axis]<=value,{axis,value},{timeout:15000});
    }finally{await page.keyboard.up(key);}
  }
  await page.waitForFunction(()=>window.__cutaway.snapshot().target?.id==="bar");
  await page.locator("#interact-button").tap();
  await page.waitForFunction(()=>window.__cutaway.snapshot().held==="bar");
  assert.equal((await observation(page)).held,"bar");
}
async function retry(page,button="retry-loading") {
  await Promise.all([page.waitForURL(url=>url.searchParams.has("reload")),page.locator("#"+button).click()]);
  await page.waitForFunction(()=>document.body.dataset.ready==="true"&&window.__cutaway?.snapshot().frames>2,null,{timeout:30000});
}

try {
  if(!live){
    server=createServer(async(req,res)=>{
      try{
        const pathname=new URL(req.url,"http://localhost").pathname;
        let file=path.resolve(servedRoot,"."+decodeURIComponent(pathname));
        if(file!==servedRoot&&!file.startsWith(servedRoot+path.sep)){res.writeHead(403);res.end();return;}
        if((await stat(file)).isDirectory())file=path.join(file,"index.html");
        res.writeHead(200,{"Content-Type":types[path.extname(file)]||"application/octet-stream","Cache-Control":"no-store"});
        res.end(await readFile(file));
      }catch{res.writeHead(404);res.end("Not found");}
    });
    await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
    baseURL="http://127.0.0.1:"+server.address().port;
  }
  // Deliberately use the browser's default graphics selection, without forced
  // SwiftShader or flags that bypass its GPU compatibility checks.
  browser=await chromium.launch({headless:true,...(process.env.CUTAWAY_GPU==="1"?{executablePath:"/usr/bin/google-chrome"}:{}),args:["--no-sandbox","--disable-dev-shm-usage"]});
  const build=await (await fetch(baseURL+"/build.json")).json();
  const desktop=await context({viewport:{width:1440,height:900},isMobile:false,hasTouch:false});
  let page=await desktop.newPage();const normalErrors=[];
  page.on("pageerror",error=>normalErrors.push(error.message));
  await ready(page);await play(page);assert.deepEqual(normalErrors,[]);
  passed("default desktop browser opens and enters a rendered game");await desktop.close();

  const phone=await context();page=await phone.newPage();await ready(page);await earnedProgress(page);
  passed("portrait phone tap enters the game and collects a real carried tool");
  await page.evaluate(async()=>{
    await (await caches.open("cutaway-stale-startup-test")).put("/obsolete-game",new Response("stale"));
    await (await caches.open("unrelated-startup-test")).put("/other-app",new Response("keep"));
  });
  let failDownload=true;
  await page.route("**/assets/game-*.js",route=>failDownload?route.abort("failed"):route.continue());
  await page.reload({waitUntil:"domcontentloaded"});
  await page.locator("#load-error").waitFor({state:"visible"});
  assert.equal(await page.locator("body").getAttribute("data-startup"),"download");
  assert.equal(await page.locator("#play-button").isDisabled(),true);
  passed("failed game download shows actionable recovery instead of indefinite preparation");
  failDownload=false;await retry(page);
  await page.evaluate(()=>document.addEventListener("pointerup",event=>{
    if(!event.target.closest("#play-button"))return;
    // A busy phone can deliver its compatibility click well after the menu
    // changes. Exercise the real gesture across a delayed transition.
    const until=performance.now()+1100;while(performance.now()<until){}
  },{once:true}));
  await play(page,true);
  assert.equal((await observation(page)).held,"bar");
  assert.equal((await observation(page)).items.bar,null,"the Continue tap must not activate Drop after closing the menu");
  const cacheNames=await page.evaluate(()=>caches.keys());
  assert.ok(!cacheNames.includes("cutaway-stale-startup-test"));assert.ok(cacheNames.includes("unrelated-startup-test"));
  passed("retry clears stale game cache, preserves unrelated cache and resumes without dropping the held tool");
  await phone.close();

  const compatibility=await context();
  await compatibility.addInitScript(()=>{
    for(const type of ["pointerdown","pointerup","pointercancel"]){
      document.addEventListener(type,event=>{
        if(event.pointerType==="touch"&&event.target.closest("button"))event.stopImmediatePropagation();
      },true);
    }
  });
  page=await compatibility.newPage();await ready(page);await earnedProgress(page);
  passed("touch compatibility clicks work when button pointer events are unavailable");
  await compatibility.close();

  const readback=await context();
  await readback.addInitScript(()=>{
    CanvasRenderingContext2D.prototype.getImageData=function(){throw new DOMException("Canvas readback is blocked","SecurityError");};
  });
  page=await readback.newPage();await ready(page);await play(page,true);
  assert.equal((await observation(page)).graphics.canvasReadbackBlocked,true);
  passed("blocked canvas readback preserves a playable textured 3D view");await readback.close();

  const noGraphics=await context();
  await noGraphics.addInitScript(()=>{
    const original=HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext=function(type,...args){return /^(webgl2?|experimental-webgl)$/.test(type)?null:original.call(this,type,...args);};
  });
  page=await noGraphics.newPage();await page.goto(baseURL+"/?qa=1",{waitUntil:"domcontentloaded"});
  await page.locator("#load-error").waitFor({state:"visible"});
  assert.equal(await page.locator("#play-button").isDisabled(),true);
  assert.equal(await page.locator("#reduced-graphics").isVisible(),true);
  await page.keyboard.press("Tab");assert.equal(await page.evaluate(()=>Boolean(document.activeElement.closest("#load-error"))),true);
  await page.setViewportSize({width:844,height:390});
  const box=await page.locator("#retry-loading").boundingBox();assert.ok(box&&box.y>=0&&box.y+box.height<=390);
  passed("unavailable WebGL shows reachable recovery controls in portrait and landscape");await noGraphics.close();

  const low=await context();page=await low.newPage();await ready(page,baseURL+"/?qa=1&quality=low");await earnedProgress(page);
  let state=await observation(page);assert.equal(state.graphics.quality,"low");assert.equal(state.graphics.shadows,false);assert.ok(state.graphics.pixelRatio<=.8);
  passed("reduced graphics runs the actual game with smaller render targets and no shadow maps");
  await page.evaluate(()=>document.getElementById("world").getContext("webgl2").getExtension("WEBGL_lose_context").loseContext());
  await page.locator("#load-error").waitFor({state:"visible"});
  assert.match(await page.locator("#load-error-message").innerText(),/interrupted/);
  state=await observation(page);assert.equal(state.mode,"dialog");
  const pausedTime=state.time;await page.waitForTimeout(200);assert.equal((await observation(page)).time,pausedTime);
  await retry(page,"reduced-graphics");await play(page,true);
  assert.equal((await observation(page)).held,"bar");
  passed("lost graphics pauses safely and reduced-graphics retry preserves the carried tool");await low.close();

  const firstFrame=await context();
  await firstFrame.addInitScript(()=>{
    for(const method of ["drawArrays","drawElements","drawArraysInstanced","drawElementsInstanced"]){
      WebGL2RenderingContext.prototype[method]=function(){throw new Error("Injected first-frame graphics failure");};
    }
  });
  page=await firstFrame.newPage();await page.goto(baseURL+"/?qa=1",{waitUntil:"domcontentloaded"});
  await page.locator("#load-error").waitFor({state:"visible"});
  assert.equal(await page.locator("#play-button").isDisabled(),true);assert.equal((await observation(page)).frames,0);
  passed("first-frame rendering failure never enables Start");await firstFrame.close();

  const noStorage=await context();
  await noStorage.addInitScript(()=>{
    Storage.prototype.getItem=Storage.prototype.setItem=function(){throw new DOMException("Storage is blocked","SecurityError");};
  });
  page=await noStorage.newPage();await ready(page);await play(page,true);
  passed("blocked local storage does not prevent opening and playing");await noStorage.close();

  const noScript=await context({javaScriptEnabled:false});page=await noScript.newPage();await page.goto(baseURL+"/",{waitUntil:"domcontentloaded"});
  assert.equal(await page.locator(".no-script-error").isVisible(),true);
  assert.match(await page.locator(".no-script-error").innerText(),/JavaScript/);
  passed("script-disabled browsers show a visible explanation");await noScript.close();

  const slow=await context();page=await slow.newPage();let release;
  const download=new Promise(resolve=>{release=resolve;});
  await page.route("**/assets/game-*.js",async route=>{await download;await route.continue();});
  await page.goto(baseURL+"/?qa=1",{waitUntil:"commit"});
  await page.locator("#load-error").waitFor({state:"visible",timeout:25000});
  assert.equal(await page.locator("body").getAttribute("data-startup"),"slow");
  await page.locator("#keep-waiting").click();release();
  await page.waitForFunction(()=>document.body.dataset.ready==="true",null,{timeout:30000});await play(page,true);
  assert.equal(await page.locator("#load-error").isVisible(),false);
  passed("slow download offers waiting and recovers automatically when the game arrives");await slow.close();

  if(previous&&!live){
    servedRoot=path.resolve(previous);
    const oldBuild=JSON.parse(await readFile(path.join(servedRoot,"build.json"),"utf8"));
    const upgrade=await context({serviceWorkers:"allow"});page=await upgrade.newPage();await ready(page);
    if(oldBuild.edition==="ward13-hospital-rescue")await earnedProgress(page);
    else{
      await play(page,true);await page.locator("#interact-button").tap();
      await page.getByRole("button",{name:"Keep the clue",exact:true}).tap();
      assert.ok((await observation(page)).notes.includes("cinema-safety"));
    }
    await page.locator("#pause-button").tap();
    await page.waitForFunction(()=>window.__cutaway.snapshot().mode==="dialog");
    const progressKey=oldBuild.edition==="ward13-hospital-rescue"?"cutaway-ward13-progress":"cutaway-progress";
    const oldProgress=await page.evaluate(key=>localStorage.getItem(key),progressKey);
    await page.evaluate(async()=>{await navigator.serviceWorker.ready;if(!navigator.serviceWorker.controller)await new Promise(resolve=>navigator.serviceWorker.addEventListener("controllerchange",resolve,{once:true}));});
    servedRoot=dist;
    await page.evaluate(async()=>{
      const registration=await navigator.serviceWorker.getRegistration();
      const changed=new Promise(resolve=>navigator.serviceWorker.addEventListener("controllerchange",resolve,{once:true}));
      await registration.update();await changed;
    });
    await page.reload({waitUntil:"domcontentloaded"});await page.waitForFunction(()=>document.body.dataset.ready==="true");
    assert.ok(await page.locator("#game-module").getAttribute("src").then(src=>src.endsWith(build.game.file)));
    assert.equal(await page.evaluate(key=>localStorage.getItem(key),progressKey),oldProgress);
    if(oldBuild.edition==="ward13-hospital-rescue"){await play(page,true);assert.equal((await observation(page)).held,"bar");}
    else await earnedProgress(page);
    await upgrade.setOffline(true);await page.reload({waitUntil:"load"});await page.waitForFunction(()=>document.body.dataset.ready==="true");await play(page,true);
    assert.equal((await observation(page)).held,"bar");
    passed("installed previous release upgrades without losing progress and the new release opens offline",{previousGameSha256:oldBuild.game.sha256});
    await upgrade.close();
  }
  const fingerprints={};
  for(const name of ["web/src/startup.js","web/chapter.html","web/chapter.css","web/vercel.json","scripts/test-startup.mjs"]){fingerprints[name]=createHash("sha256").update(await readFile(path.join(root,name))).digest("hex");}
  await writeFile(path.join(reports,reportName),JSON.stringify({schema:"cutaway-startup-verification-v1",passed:true,verifiedAt:new Date().toISOString(),baseURL,gameSha256:build.game.sha256,startupSha256:build.startup.sha256,puzzlesSha256:build.puzzles.sha256,scope:"Default desktop Chromium and emulated Android touch; controlled startup/cache/graphics/privacy failures. Not physical Android or Brave device testing.",checks,fingerprints},null,2)+"\n");
  console.log("Startup checks passed: "+checks.length);
}catch(error){
  await writeFile(path.join(reports,reportName),JSON.stringify({passed:false,verifiedAt:new Date().toISOString(),baseURL,checks,error:error.stack},null,2)+"\n");
  throw error;
}finally{
  await browser?.close();if(server)await new Promise(resolve=>server.close(resolve));
}
