import {readFile,writeFile,mkdir} from "node:fs/promises";
import {spawnSync} from "node:child_process";
import path from "node:path";
import {fileURLToPath} from "node:url";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {makeState,cut,keep,move,exitOpen,editingMark} from "../web/src/rules.mjs";
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const data=JSON.parse(await readFile(path.join(root,"web/data/puzzles.json"),"utf8"));
await mkdir(path.join(root,"reports"),{recursive:true});
let compiled=spawnSync("clang++",["-std=c++20","-Wall","-Wextra","-Werror","-O2","tests/native-rules.cpp","-o","reports/native-rules"],{cwd:root,encoding:"utf8",timeout:120000});
assert.equal(compiled.status,0,compiled.stderr);
const ids=[null,"bridge","lamp","reel"];
const cases=[];
for(let scene=0;scene<3;scene++)for(let take=0;take<data.scenes[scene].takeCount;take++)for(let held=0;held<4;held++)for(const [x,z]of [[0,5.9],[0,-5],[0,0],[-2.65,4.25],[2.6,4.25],[1.2,0]]) {
  const state={...makeState(data,scene),take,kept:ids[held],x,z};
  for(const action of ["inspect","cut","keep","move"]) {
    const argumentsList=action==="cut"?[0,1,2,3]:action==="keep"?[1,2,3]:action==="move"?[[0,-3],[0,3],[2,0]]:[0];
    for(const argument of argumentsList) {
      let result=action==="cut"?cut(data,state,argument):action==="keep"?keep(data,state,ids[argument]):null;
      let expected=result?.ok?result.state:action==="move"?move(data,state,...argument):state;
      cases.push({line:[action,scene,take,held,x,z,state.cuts,0,...(Array.isArray(argument)?argument:[argument])].join(" "),ok:result?result.ok:true,expected});
    }
  }
}
const inputFile=path.join(root,"reports/native-input.txt");
await writeFile(inputFile,cases.map(x=>x.line).join("\n")+"\n");
const run=spawnSync(path.join(root,"reports/native-rules"),[inputFile],{encoding:"utf8",maxBuffer:4*1024*1024,timeout:60000});
assert.equal(run.status,0,run.stderr);
const actual=run.stdout.trim().split("\n").map(line=>JSON.parse(line));
assert.equal(actual.length,cases.length);
actual.forEach((value,index)=>{
  const {expected,ok,line}=cases[index];
  assert.equal(value.ok,ok,line);
  for(const field of ["scene","take","cuts","completed"])assert.equal(value[field],expected[field],line+" "+field);
  assert.equal(value.kept,ids.indexOf(expected.kept),line+" kept");
  for(const field of ["x","z"])assert.ok(Math.abs(value[field]-expected[field])<1e-9,line+" "+field);
  assert.equal(value.exitOpen,exitOpen(data,expected),line+" exit");
  assert.equal(value.mark,[null,"near","far"].indexOf(editingMark(data,expected)),line+" editing mark");
});
const fingerprints={};
for(const file of ["web/src/rules.mjs","web/data/puzzles.json","unreal/Cutaway/Source/Cutaway/PuzzleRules.h","unreal/Cutaway/Source/Cutaway/GeneratedPuzzles.h"])
  fingerprints[file]=createHash("sha256").update(await readFile(path.join(root,file))).digest("hex");
await writeFile(path.join(root,"reports/native-verification.json"),JSON.stringify({schema:"cutaway-native-rules-verification-v1",passed:true,cases:cases.length,verifiedAt:new Date().toISOString(),fingerprints,scope:"Standalone C++ puzzle rules matched to browser rules. This is not an Unreal Engine compilation."},null,2)+"\n");
console.log(cases.length+" native/browser rule checks passed. Unreal compilation remains unverified.");
