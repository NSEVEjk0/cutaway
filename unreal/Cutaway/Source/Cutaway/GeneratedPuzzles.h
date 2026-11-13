// Generated from web/data/puzzles.json. Run node scripts/generate-native.mjs after editing it.
#pragma once
#include <array>
namespace Cutaway {
enum class Prop : int { None=0, Bridge=1, Lamp=2, Reel=3 };
struct SceneDefinition { const char* Id; const char* Name; const char* Subtitle; int TakeCount; int GoalTake; Prop Required; bool FarEditingMark; std::array<unsigned,4> NativeMasks; };
struct PropDefinition { const char* Name; double X; double Z; double Reach; bool Portable; };
inline constexpr double HalfWidth=4.35;
inline constexpr double HalfLength=7.35;
inline constexpr double GapHalfLength=1.65;
inline constexpr double BridgeHalfWidth=0.82;
inline constexpr double StartX=0;
inline constexpr double StartZ=5.9;
inline constexpr double NearMarkZ=5.35;
inline constexpr double FarMarkZ=-5.15;
inline constexpr double MarkRadius=3.65;
inline constexpr double ExitZ=-6.25;
inline constexpr std::array<SceneDefinition,3> Scenes = {{
  {"the-crossing","The missing bridge","The bridge is in Take A. The open exit is in Take B.",2,1,Prop::None,false,{0,1,0,0}},
  {"keep-the-light","Keep the light","The exit opens after hours. Its sensor needs light.",3,2,Prop::Lamp,true,{0,1,1,0}},
  {"the-final-cut","The final cut","Find the reel in the flood. Finish the film after hours.",3,2,Prop::Reel,true,{0,1,1,2}},
}};
inline constexpr std::array<PropDefinition,4> Props = {{
  {"Nothing yet",0,0,0,false},
  {"Bridge",0,0,4.6,false},
  {"Lamp",-2.65,4.25,2.2,true},
  {"Film reel",2.6,4.25,2.2,true},
}};
}
