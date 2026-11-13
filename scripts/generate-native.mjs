import {readFile,writeFile} from "node:fs/promises";
import path from "node:path";
import {fileURLToPath} from "node:url";
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const data=JSON.parse(await readFile(path.join(root,"web/data/puzzles.json"),"utf8"));
const enumName={bridge:"Bridge",lamp:"Lamp",reel:"Reel"};
const w=data.world;
const lines=[
  "// Generated from web/data/puzzles.json. Run node scripts/generate-native.mjs after editing it.",
  "#pragma once",
  "#include <array>",
  "namespace Cutaway {",
  "enum class Prop : int { None=0, Bridge=1, Lamp=2, Reel=3 };",
  "struct SceneDefinition { const char* Id; const char* Name; const char* Subtitle; int TakeCount; int GoalTake; Prop Required; bool FarEditingMark; std::array<unsigned,4> NativeMasks; };",
  "struct PropDefinition { const char* Name; double X; double Z; double Reach; bool Portable; };",
  "inline constexpr double HalfWidth="+w.halfWidth+";",
  "inline constexpr double HalfLength="+w.halfLength+";",
  "inline constexpr double GapHalfLength="+w.gapHalfLength+";",
  "inline constexpr double BridgeHalfWidth="+w.bridgeHalfWidth+";",
  "inline constexpr double StartX="+w.start[0]+";",
  "inline constexpr double StartZ="+w.start[1]+";",
  "inline constexpr double NearMarkZ="+w.nearMark[1]+";",
  "inline constexpr double FarMarkZ="+w.farMark[1]+";",
  "inline constexpr double MarkRadius="+w.markRadius+";",
  "inline constexpr double ExitZ="+w.exitZ+";",
  "inline constexpr std::array<SceneDefinition,3> Scenes = {{"
];
data.scenes.forEach(scene=>{
  const masks=["bridge","lamp","reel"].map(id=>(scene.native[id]||[]).reduce((mask,take)=>mask|(1<<take),0));
  lines.push("  {"+[JSON.stringify(scene.id),JSON.stringify(scene.name),JSON.stringify(scene.subtitle),scene.takeCount,scene.goalTake,
    scene.required?"Prop::"+enumName[scene.required]:"Prop::None",String(scene.farEditingMark),"{0,"+masks.join(",")+"}"].join(",")+"},");
});
lines.push("}};","inline constexpr std::array<PropDefinition,4> Props = {{",'  {"Nothing yet",0,0,0,false},');
["bridge","lamp","reel"].forEach(id=>{
  const p=data.objects[id];lines.push("  {"+[JSON.stringify(p.name),p.position[0],p.position[1],p.reach,String(p.portable)].join(",")+"},");
});
lines.push("}};","}","");
await writeFile(path.join(root,"unreal/Cutaway/Source/Cutaway/GeneratedPuzzles.h"),lines.join("\n"));
console.log("Generated Unreal puzzle constants from the canonical manifest.");
