// Generated from web/data/ward13.json. Keep physical layout and dependencies canonical.
#pragma once
#include <array>
#include <vector>
#include <string>
namespace Ward13 {
struct Point { double X=0,Z=0; };
struct Point3 { double X=0,Z=0,Y=0; };
struct Bounds { double X0,X1,Z0,Z1; };
struct Room { const char* Id; const char* Name; Bounds Area; double Floor,Ceiling; const char* Tone; };
struct Solid { std::string Id; double X,Z,W,D,Bottom,Top; };
struct Door { const char* Id; const char* Name; double X,Z; char Axis; double Width,Bottom,Height; const char* Lock; bool Initial; };
struct Furniture { const char* Id; const char* Kind; double X,Z,W,D,Height,Bottom; };
struct Item { const char* Id; const char* Name; double X,Z,Y; const char* Requires; };
struct Station { const char* Id; const char* Name; const char* Kind; double X,Z,Y; };
struct Note { const char* Id; const char* Title; double X,Z,Y,Rotation; int Clip; const char* Text; };
struct Hide { const char* Id; const char* Name; double X,Z,EntryX,EntryZ,Y,Rotation; };
struct Circuit { const char* Name; int Load; const char* Effect; };
struct Checkpoint { const char* Id; Point At; };
inline constexpr const char* Schema="cutaway-ward13-v1";
inline constexpr const char* BuildVersion="0.5.0";
inline constexpr const char* ManifestSha256="15329769d00c5013ccfb96a99ea18725f0ed499bc7d9d60350bb6b50b638a36f";
inline constexpr Bounds WorldBounds={-11.2,11.2,-18,17.5};
inline constexpr Bounds StairBounds={-4.4,-1.6,5,11};
inline constexpr double StairRise=2.4;
inline constexpr int StairSteps=15;
inline constexpr Point Spawn={-4.9,15};
inline const std::vector<Room> Rooms={{"recovery","Recovery B1",{-8,1,11,17.5},-2.4,0.45,"basement"},{"triage","Triage",{-8,9,4,11},0,3.05,"hospital"},{"hall","West / East wings",{-1.6,1.6,-10,4},0,3.05,"hospital"},{"supply","Medical stores",{3,9,4,11},0,3.05,"hospital"},{"sterile","Sterilization",{-11,-1.6,-3,4},0,3.05,"utility"},{"records","Film records",{1.6,11,-3,4},0,3.05,"records"},{"linen","Linen room",{-11,-1.6,-10,-3},0,3.05,"hospital"},{"ward","Observation 13",{1.6,11,-10,-3},0,3.05,"ward"},{"discharge","Emergency discharge",{-8,8,-15,-10},0,3.2,"hospital"},{"court","Ambulance court",{-8,8,-18,-15},0,20,"outside"}};
inline const std::vector<Solid> Walls={{"wall-0",-8,14.25,0.24,6.5,-2.4,0.45},{"wall-1",1,14.25,0.24,6.5,-2.4,0.45},{"wall-2",-3.5,17.5,9,0.24,-2.4,0.45},{"wall-3",-6.2,11,3.6,0.24,-2.4,3.05},{"wall-4",-0.3,11,2.6,0.24,-2.4,3.05},{"wall-5",-3,11,2.8,0.24,-0.15,3.05},{"wall-6",-4.4,8,0.2,6,-2.4,3.05},{"wall-7",-1.6,8,0.2,6,-2.4,3.05},{"wall-8",-8,7.5,0.24,7,0,3.05},{"wall-9",9,7.5,0.24,7,0,3.05},{"wall-10",5,11,8,0.24,0,3.05},{"wall-11",-4.8,4,6.4,0.24,0,3.05},{"wall-12",5.3,4,7.4,0.24,0,3.05},{"wall-13",3,5.1,0.2,2.2,0,3.05},{"wall-14",3,9.65,0.2,2.7,0,3.05},{"wall-15",3,7.25,0.2,2.1,2.25,3.05},{"wall-16",-11,-3,0.24,14,0,3.05},{"wall-17",11,-3,0.24,14,0,3.05},{"wall-18",-6.3,4,9.4,0.24,0,3.05},{"wall-19",6.3,4,9.4,0.24,0,3.05},{"wall-20",-6.3,-10,9.4,0.24,0,3.05},{"wall-21",6.3,-10,9.4,0.24,0,3.05},{"wall-22",1.6,-8.65,0.2,2.7,0,3.05},{"wall-23",1.6,-2.9,0.2,5.4,0,3.05},{"wall-24",1.6,2.9,0.2,2.2,0,3.05},{"wall-25",1.6,0.8,0.2,2,2.3,3.05},{"wall-26",1.6,-6.45,0.2,1.7,2.3,3.05},{"wall-27",-1.6,-8.65,0.2,2.7,0,3.05},{"wall-28",-1.6,-2.8,0.2,5.6,0,3.05},{"wall-29",-1.6,3,0.2,2,0,3.05},{"wall-30",-1.6,1,0.2,2,2.3,3.05},{"wall-31",-1.6,-6.45,0.2,1.7,2.3,3.05},{"wall-32",2.37,-3,1.54,0.2,0,3.05},{"wall-33",7.73,-3,6.54,0.2,0,3.05},{"wall-34",3.8,-3,1.32,0.2,1.06,3.05},{"wall-35",-9.33,-3,3.34,0.2,0,3.05},{"wall-36",-3.97,-3,4.74,0.2,0,3.05},{"wall-37",-7,-3,1.32,0.2,1.06,3.05},{"wall-38",-8,-12.5,0.24,5,0,3.2},{"wall-39",8,-12.5,0.24,5,0,3.2},{"wall-40",-4.65,-15,6.7,0.24,0,3.2},{"wall-41",4.65,-15,6.7,0.24,0,3.2},{"wall-42",0,-15,2.6,0.24,2.5,3.2},{"wall-43",-8,-16.5,0.2,3,0,2.1},{"wall-44",8,-16.5,0.2,3,0,2.1},{"wall-45",0,-18,16,0.2,0,2.1}};
inline const std::vector<Door> Doors={{"recovery-door","Jammed recovery door",-3,11,'x',2.45,-2.4,2.25,"pried",false},{"supply-door","Medical stores door",3,7.25,'z',2.05,0,2.25,"",false},{"sterile-door","Sterilization shutter",-1.6,1,'z',1.8,0,2.3,"sterilePowered",false},{"records-door","Film records door",1.6,0.8,'z',1.8,0,2.3,"",true},{"linen-door","Linen room door",-1.6,-6.45,'z',1.6,0,2.3,"",true},{"ward-door","Chained observation door",1.6,-6.45,'z',1.6,0,2.3,"chainCut",false},{"exit-door","Emergency discharge gate",0,-15,'x',2.5,0,2.5,"filmRestored",false}};
inline const std::vector<Furniture> FurnitureItems={{"recovery-bed","bed",-6.4,16.1,1.1,2.1,0.72,-2.4},{"bar-crate","crate",-6.3,13.2,0.9,0.65,0.76,-2.4},{"triage-bed","bed",-6.4,7.2,1.12,2.15,0.76,0},{"triage-bench","chairs",0.7,9.6,1.9,0.65,0.85,0},{"supply-cabinet","cabinet",7.1,9.6,1.7,0.72,2.05,0},{"supply-shelves","shelves",8.4,5.7,0.65,2.1,2.2,0},{"sterile-bench","workbench",-7,2.65,3.8,0.9,0.92,0},{"autoclave","autoclave",-9.8,0.2,1.3,1.4,1.6,0},{"records-desk","editing",5.8,2.35,3.4,0.85,0.94,0},{"records-shelves","records",9.8,0,0.75,3.3,2.4,0},{"linen-trolley","trolley",-4.4,-8.4,1.1,1.3,1.35,0},{"linen-shelves","shelves",-10.3,-4.8,0.7,2.2,2.3,0},{"mara-bed","bed",6.8,-7.7,1.2,2.3,0.76,0},{"ward-monitor","monitor",8.4,-8.3,0.6,0.6,1.35,0},{"discharge-chairs","chairs",-5.8,-12.3,3.2,0.7,0.9,0}};
inline const std::vector<Item> Items={{"bar","Pry bar",-6.3,13.05,-1.59,""},{"fuse","Ceramic fuse",7.1,9.1,1.23,"cabinetOpen"},{"cutters","Bolt cutters",-7,2.1,1.02,""},{"bottle","Glass bottle",0.5,9.2,0.98,""}};
inline const std::vector<Station> Stations={{"cabinet","Seized supply cabinet","pry",7.1,9.08,1.2},{"power","Emergency circuits","power",-0.88,3.72,1.38},{"splice","Restore the missing minute","film",5.8,1.84,1.2},{"mara","Help Mara","rescue",5.8,-7.45,1.3}};
inline const std::vector<Note> Notes={{"arrival","Mara's message",-5.4,11.17,-1.08,0,-1,"You came. He put me in Observation 13. The recovery door is jammed: there is a pry bar by your bed. Keep it — medical stores has a seized cabinet too. Follow the blue line upstairs. — Mara"},{"circuit","Emergency supply: 6 A",0.88,3.72,1.4,0,-1,"STERILIZATION draws 4 A. WARD ALARM draws 3 A. MAIN LIGHTS draw 2 A. Fit the spare fuse from medical stores. Power sterilization, silence the alarm, and stay within 6 A. Lighting is optional. The discharge gate uses a separate emergency film controller."},{"mute","Retained shot 1 / MUTE",-10.82,1.9,1.45,1.57079632679,0,"EMERGENCY REHEARSAL: first SILENCE the ward alarm. A loud release locks the patient in again. The Orderly repeats the same round, as if somebody keeps replaying him. The bolt cutters are on the sterilization bench."},{"release","Retained shot 2 / RELEASE",5.1,-3.18,1.4,3.14159265359,1,"Only after the alarm is silent: RELEASE the patient. Mara found this film showing a way out. The Director removed its final minute and called the disappearance an edit. The discarded frames are still in the hospital."},{"evacuate","Retained shot 3 / EVACUATE",7.6,-2.82,1.45,0,2,"After SILENCE, then RELEASE: EVACUATE through emergency discharge. Put those three surviving shots back in order on the splicer. Playing the complete safety film resets the discharge lock. This time, leave nobody out of the ending."}};
inline const std::vector<Hide> Hides={{"supply-hide","Hide in the supply locker",5,10.32,5,9.35,0,3.14159265359},{"linen-hide","Hide in the linen locker",-8.8,-8.9,-8.8,-7.87,0,0},{"records-hide","Hide behind the film cabinet",9,-1.9,9,-0.92,0,0}};
inline const std::vector<Circuit> Circuits={{"Sterilization",4,"Opens the tool room shutter"},{"Ward alarm",3,"Arms the captive-room alarm"},{"Main lights",2,"Lights the central corridor"}};
inline const std::vector<Checkpoint> Checkpoints={{"recovery",{-4.9,15}},{"triage",{-3,4.5}},{"circuits",{0,3.1}},{"rescue",{3.3,0.1}},{"discharge",{0,-11.7}}};
inline const std::vector<std::string> FlagNames={"pried","cabinetOpen","fuseInstalled","sterilePowered","alarmMuted","chainCut","freed","filmRestored","bottleBroken"};
inline constexpr Point HunterSpawn={-5.2,-7.3};
inline const std::vector<Point> HunterRoute={{-6,-5.5},{-0.2,-6.45},{0,-12},{0.1,-1.4},{0.1,3.6},{-0.2,-6.45}};
inline constexpr double Vision=9,Hearing=14,PatrolSpeed=1.05,ChaseSpeed=3.25;
inline constexpr std::array<int,3> FilmSolution={0,1,2};
inline constexpr double EndingX=0,EndingZ=-16.65,EndingRadius=2.4;
}
