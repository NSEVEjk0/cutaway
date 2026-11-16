import {readFile,writeFile,rename} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const raw=await readFile(path.join(root,'web/data/ward13.json'));
const d=JSON.parse(raw),version=JSON.parse(await readFile(path.join(root,'package.json'))).version;
const q=v=>JSON.stringify(String(v??'')),arr=v=>'{'+v.join(',')+'}',point=v=>arr(v),b=v=>String(Boolean(v));
const rows=(name,type,values,encode)=>`inline const std::vector<${type}> ${name}=${arr(values.map(encode))};`;
const lines=[
 '// Generated from web/data/ward13.json. Keep physical layout and dependencies canonical.',
 '#pragma once','#include <array>','#include <vector>','#include <string>',
 'namespace Ward13 {',
 'struct Point { double X=0,Z=0; };',
 'struct Point3 { double X=0,Z=0,Y=0; };',
 'struct Bounds { double X0,X1,Z0,Z1; };',
 'struct Room { const char* Id; const char* Name; Bounds Area; double Floor,Ceiling; const char* Tone; };',
 'struct Solid { std::string Id; double X,Z,W,D,Bottom,Top; };',
 'struct Door { const char* Id; const char* Name; double X,Z; char Axis; double Width,Bottom,Height; const char* Lock; bool Initial; };',
 'struct Furniture { const char* Id; const char* Kind; double X,Z,W,D,Height,Bottom; };',
 'struct Item { const char* Id; const char* Name; double X,Z,Y; const char* Requires; };',
 'struct Station { const char* Id; const char* Name; const char* Kind; double X,Z,Y; };',
 'struct Note { const char* Id; const char* Title; double X,Z,Y,Rotation; int Clip; const char* Text; };',
 'struct Hide { const char* Id; const char* Name; double X,Z,EntryX,EntryZ,Y,Rotation; };',
 'struct Circuit { const char* Name; int Load; const char* Effect; };',
 'struct Checkpoint { const char* Id; Point At; };',
 'inline constexpr const char* Schema='+q(d.schema)+';',
 'inline constexpr const char* BuildVersion='+q(version)+';',
 'inline constexpr const char* ManifestSha256='+q(createHash('sha256').update(raw).digest('hex'))+';',
 'inline constexpr Bounds WorldBounds='+point(d.bounds)+';',
 'inline constexpr Bounds StairBounds='+point(d.stairs.bounds)+';',
 'inline constexpr double StairRise='+d.stairs.rise+';',
 'inline constexpr int StairSteps='+d.stairs.steps+';',
 'inline constexpr Point Spawn='+point(d.spawn)+';',
 rows('Rooms','Room',d.rooms,a=>arr([q(a.id),q(a.name),point(a.bounds),a.floor,a.ceiling,q(a.tone)])),
 rows('Walls','Solid',d.walls,(a,i)=>arr([q('wall-'+i),a.x,a.z,a.w,a.d,a.bottom,a.top])),
 rows('Doors','Door',d.doors,a=>arr([q(a.id),q(a.name),a.x,a.z,"'"+a.axis+"'",a.width,a.bottom,a.height,q(a.lock),b(a.initial)])),
 rows('FurnitureItems','Furniture',d.furniture,a=>arr([q(a.id),q(a.kind),a.x,a.z,a.w,a.d,a.height,a.bottom])),
 rows('Items','Item',d.items,a=>arr([q(a.id),q(a.name),a.x,a.z,a.y,q(a.requires)])),
 rows('Stations','Station',d.stations,a=>arr([q(a.id),q(a.name),q(a.kind),a.x,a.z,a.y])),
 rows('Notes','Note',d.notes,a=>arr([q(a.id),q(a.title),a.x,a.z,a.y,a.rotation||0,a.clip??-1,q(a.text)])),
 rows('Hides','Hide',d.hides,a=>arr([q(a.id),q(a.name),a.x,a.z,a.entryX,a.entryZ,a.y,a.rotation||0])),
 rows('Circuits','Circuit',d.circuits,a=>arr([q(a.name),a.load,q(a.effect)])),
 rows('Checkpoints','Checkpoint',Object.entries(d.checkpoints),([id,p])=>arr([q(id),point(p)])),
 'inline const std::vector<std::string> FlagNames={"pried","cabinetOpen","fuseInstalled","sterilePowered","alarmMuted","chainCut","freed","filmRestored","bottleBroken"};',
 'inline constexpr Point HunterSpawn='+point(d.hunter.spawn)+';',
 'inline const std::vector<Point> HunterRoute='+arr(d.hunter.route.map(point))+';',
 'inline constexpr double Vision='+d.hunter.vision+',Hearing='+d.hunter.hearing+',PatrolSpeed='+d.hunter.patrolSpeed+',ChaseSpeed='+d.hunter.chaseSpeed+';',
 'inline constexpr std::array<int,3> FilmSolution='+arr(d.filmSolution)+';',
 'inline constexpr double EndingX='+d.ending.x+',EndingZ='+d.ending.z+',EndingRadius='+d.ending.radius+';',
 '}',''
];
const target=path.join(root,'unreal/Cutaway/Source/Cutaway/GeneratedWard13.h'),temporary=target+'.'+process.pid+'.tmp';
await writeFile(temporary,lines.join('\n'));await rename(temporary,target);
console.log('Generated the canonical hospital, physical tools, circuits, rescue and pursuer manifest.');
