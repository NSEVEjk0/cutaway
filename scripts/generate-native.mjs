import {readFile,writeFile,rename} from "node:fs/promises";
import path from "node:path";
import {fileURLToPath} from "node:url";
import {createHash} from "node:crypto";

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const manifest=await readFile(path.join(root,"web/data/puzzles.json"));
const data=JSON.parse(manifest.toString("utf8"));
const version=JSON.parse(await readFile(path.join(root,"package.json"),"utf8")).version;
if(data.scenes.length!==3)throw new Error("Cutaway's native project expects exactly three authored locations.");
const enumName={bridge:"Bridge",lamp:"Lamp",reel:"Reel",mara:"Mara"};
const propIds=Object.keys(enumName);
const q=value=>JSON.stringify(String(value??""));
const n=value=>Number.isFinite(Number(value))?Number(value):0;
const list=values=>"{"+(values||[]).map(q).join(",")+"}";
const point=value=>"{"+n(value?.[0])+","+n(value?.[1])+"}";
const takeMask=(takes,count=3)=>(takes??Array.from({length:count},(_,i)=>i)).reduce((mask,take)=>mask|(1<<take),0);
const world=w=>"{"+[
  n(w.halfWidth),n(w.halfLength),n(w.gapHalfLength),n(w.bridgeHalfWidth),point(w.start),point(w.nearMark),point(w.farMark),n(w.markRadius),n(w.exitZ)
].join(",")+"}";
const flags=new Set();
const noteIds=[];
const lines=[
  "// Generated from web/data/puzzles.json. Run npm run generate:native after editing it.",
  "#pragma once", "#include <array>", "#include <vector>", "namespace Cutaway {",
  "enum class Prop : int { None=0, Bridge=1, Lamp=2, Reel=3, Mara=4 };",
  "enum class StationKind { Note, Code, Sequence, Switch };",
  "struct Point { double X=0; double Z=0; };",
  "struct WorldDefinition { double HalfWidth; double HalfLength; double GapHalfLength; double BridgeHalfWidth; Point Start; Point NearMark; Point FarMark; double MarkRadius; double ExitZ; };",
  "struct PropDefinition { const char* Name; double X; double Z; double Reach; bool Portable; };",
  "struct ObstacleDefinition { const char* Id; double X; double Z; double Width; double Depth; double MinY; double Height; const char* Kind; unsigned TakeMask; };",
  "struct ChoiceDefinition { int Value; const char* Label; };",
  "struct StationDefinition { const char* Id; StationKind Kind; const char* Label; Point Position; double Y; double MinPlayerY; double Reach; unsigned TakeMask; const char* Text; std::vector<ChoiceDefinition> Choices; std::vector<int> Solution; std::vector<const char*> Grants; std::vector<const char*> Requires; const char* UI; std::vector<const char*> SlotLabels; std::vector<const char*> RequiredNotes; Prop RequiredProp; const char* WrongText; const char* SuccessText; Prop ConsumesProp; const char* PropHint; };",
  "struct HideDefinition { const char* Id; const char* Label; Point Position; double Reach; };",
  "struct HunterDefinition { Point Spawn; std::vector<Point> Route; const char* WakeFlag; double GraceTime; double PatrolSpeed; double ChaseSpeed; double VisionRange; double HearingRange; };",
  "struct SceneDefinition { const char* Id; const char* Name; const char* Subtitle; int TakeCount; int GoalTake; Prop Required; bool FarEditingMark; std::array<unsigned,5> NativeMasks; const char* Location; const char* Intro; WorldDefinition World; std::vector<const char*> TakeNames; std::array<Point,5> ObjectPositions; std::array<std::vector<const char*>,5> ObjectUnlocks; std::array<std::vector<const char*>,5> ObjectRemovals; std::vector<const char*> ExitFlags; std::vector<ObstacleDefinition> Obstacles; std::vector<StationDefinition> Stations; std::vector<HideDefinition> HidingSpots; HunterDefinition Hunter; std::vector<const char*> Hints; Prop InitialKept; };",
  "inline constexpr int SchemaVersion=3;",
  "inline constexpr const char* BuildVersion="+q(version)+";",
  "inline constexpr const char* ManifestSha256="+q(createHash("sha256").update(manifest).digest("hex"))+";",
  "inline constexpr WorldDefinition DefaultWorld="+world(data.world)+";",
  "inline constexpr double HalfWidth=DefaultWorld.HalfWidth, HalfLength=DefaultWorld.HalfLength, GapHalfLength=DefaultWorld.GapHalfLength, BridgeHalfWidth=DefaultWorld.BridgeHalfWidth;",
  "inline constexpr double StartX=DefaultWorld.Start.X, StartZ=DefaultWorld.Start.Z, NearMarkZ=DefaultWorld.NearMark.Z, FarMarkZ=DefaultWorld.FarMark.Z, MarkRadius=DefaultWorld.MarkRadius, ExitZ=DefaultWorld.ExitZ;",
  "inline const std::array<SceneDefinition,3> Scenes = {{"
];

for(const scene of data.scenes) {
  const w=scene.world||data.world;
  const masks=propIds.map(id=>takeMask(scene.native[id]||[]));
  const positions=[[0,0],...propIds.map(id=>scene.objectPositions?.[id]||data.objects[id].position)];
  const unlocks=[[],...propIds.map(id=>scene.objectUnlocks?.[id]||[])];
  const removals=[[],...propIds.map(id=>scene.objectRemovals?.[id]||[])];
  const obstacles=(scene.obstacles||[]).map(o=>"{"+[q(o.id),n(o.x),n(o.z),n(o.w),n(o.d),n(o.minY),n(o.height),q(o.kind),takeMask(o.takes,scene.takeCount)].join(",")+"}");
  const stations=(scene.stations||[]).map(st=>{
    (st.grants||[]).forEach(flag=>flags.add(flag));(st.requires||[]).forEach(flag=>flags.add(flag));
    if(st.kind==="note")noteIds.push(st.id);
    const kind="StationKind::"+st.kind[0].toUpperCase()+st.kind.slice(1);
    const choices=st.choices||(st.kind==="code"?Array.from({length:10},(_,i)=>({value:i,label:String(i)})):[]);
    const values=Array.isArray(st.solution)?st.solution:st.solution===undefined?[]:String(st.solution).split("").map(Number);
    return "{"+[q(st.id),kind,q(st.label),point(st.position),n(st.y??1.15),n(st.minPlayerY),n(st.reach??1.8),takeMask(st.takes,scene.takeCount),q(st.text),"{"+choices.map(c=>"{"+n(c.value)+","+q(c.label)+"}").join(",")+"}","{"+values.map(n).join(",")+"}",list(st.grants),list(st.requires),q(st.ui),list(st.slotLabels),list(st.requiredNotes),st.requiredProp?"Prop::"+enumName[st.requiredProp]:"Prop::None",q(st.wrongText),q(st.successText),st.consumesProp?"Prop::"+enumName[st.consumesProp]:"Prop::None",q(st.propHint)].join(",")+"}";
  });
  (scene.exitFlags||[]).forEach(flag=>flags.add(flag));
  const h=scene.hunter||{};
  if(h.wakeFlag)flags.add(h.wakeFlag);
  const hunter="{"+[point(h.spawn||[3,-4]),"{"+(h.route||[[3,-4],[-3,-4]]).map(point).join(",")+"}",q(h.wakeFlag),n(h.graceTime??12),n(h.patrolSpeed??.65),n(h.chaseSpeed??1.6),n(h.visionRange??8),n(h.hearingRange??8)].join(",")+"}";
  const hides=(scene.hidingSpots||[]).map(hide=>"{"+[q(hide.id),q(hide.label),point(hide.position),n(hide.reach??1.7)].join(",")+"}");
  lines.push("  {"+[
    q(scene.id),q(scene.name),q(scene.subtitle),scene.takeCount,scene.goalTake,scene.required?"Prop::"+enumName[scene.required]:"Prop::None",String(Boolean(scene.farEditingMark)),"{0,"+masks.join(",")+"}",q(scene.location||"cinema"),q(scene.intro),world(w),list(scene.takeNames||data.takes.map(t=>t.name)),"{{"+positions.map(point).join(",")+"}}","{{"+unlocks.map(list).join(",")+"}}","{{"+removals.map(list).join(",")+"}}",list(scene.exitFlags),"{"+obstacles.join(",")+"}","{"+stations.join(",")+"}","{"+hides.join(",")+"}",hunter,list(scene.hints),scene.initialKept?"Prop::"+enumName[scene.initialKept]:"Prop::None"
  ].join(",")+"},");
}
lines.push("}};","inline constexpr std::array<PropDefinition,5> Props = {{",'  {"Nothing anchored",0,0,0,false},');
for(const id of propIds) {
  const prop=data.objects[id];
  lines.push("  {"+[q(prop.name),n(prop.position[0]),n(prop.position[1]),n(prop.reach),String(Boolean(prop.portable))].join(",")+"},");
}
lines.push("}};","inline const std::vector<const char*> FlagNames="+list([...flags])+";","inline const std::vector<const char*> NoteNames="+list(noteIds)+";","}","");
const target=path.join(root,"unreal/Cutaway/Source/Cutaway/GeneratedPuzzles.h");
const temporary=target+"."+process.pid+".tmp";
await writeFile(temporary,lines.join("\n"));
await rename(temporary,target);
console.log("Generated three native location manifests, stations, obstacles, hiding spots, and hunter definitions.");
await import("./generate-ward13.mjs");
