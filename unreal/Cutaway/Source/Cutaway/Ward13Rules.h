#pragma once
#include "GeneratedWard13.h"
#include <algorithm>
#include <cmath>
#include <limits>
#include <map>
#include <optional>
#include <set>
#include <sstream>
#include <iomanip>

// The runtime and portable verifier use the same physical rules. Coordinates
// are metres, with X across the hospital, Z along it and Y above the floor.
namespace Ward13 {
inline constexpr double Eps=1e-5,Pi=3.14159265358979323846;
inline constexpr double Radius=.22,HunterRadius=.27,Stand=1.66,CreepHeight=.92;
inline constexpr double Walk=2.55,Run=4.65,Creep=1.22,StepHeight=.22,JumpSpeed=5.2,Gravity=16,GridSize=.36;
inline double Clamp(double v,double a,double b){return std::max(a,std::min(b,v));}
inline bool Finite(double v){return std::isfinite(v);}
inline bool Inside(const Bounds& b,double x,double z,double pad=0){return x>=b.X0+pad-Eps&&x<=b.X1-pad+Eps&&z>=b.Z0+pad-Eps&&z<=b.Z1-pad+Eps;}
inline double FloorAt(double x,double z){
 if(!Finite(x)||!Finite(z)||!Inside(WorldBounds,x,z))return -std::numeric_limits<double>::infinity();
 if(Inside(StairBounds,x,z))return -Clamp(std::ceil((z-StairBounds.Z0)/(6.0/StairSteps)-Eps),0,StairSteps)*StairRise/StairSteps;
 for(const auto& r:Rooms)if(Inside(r.Area,x,z))return r.Floor;
 return -std::numeric_limits<double>::infinity();
}
struct DoorState {bool Target=false;double Amount=0;};
struct Noise {double X=0,Z=0,Y=0,Level=0,At=-10;};
struct Actor {double X=0,Z=0,Y=0,Heading=0,Repath=0;bool Hidden=false,Crouched=false;std::vector<Point> Path;int PathIndex=0;};
struct Hunter : Actor {
 std::string Mode="patrol",SeenHide;
 int Route=0;double TargetX=0,TargetZ=0,LastX=0,LastZ=0,Lost=0,Search=0,Alert=0,Suspicion=0,HeardAt=-10,Stalled=0,Hesitation=0;
};
struct State {
 double X=0,Z=0,Y=0,VY=0,Stamina=100,Time=0,StepClock=0,NoiseLevel=0,ReturnX=0,ReturnZ=0;
 bool Grounded=true,Crouched=false,Flashlight=true,Sprinting=false,Exhausted=false,RunReleased=true,Dead=false,Completed=false,Story=false;
 int Landings=0,Jumps=0,Actions=0,Deaths=0;
 std::string Held,Hiding,CaughtReason,Checkpoint="recovery";
 std::map<std::string,bool> Flags;
 std::array<bool,3> Circuits={false,false,false};
 std::vector<std::string> Notes;
 std::map<std::string,std::optional<Point3>> Items;
 std::map<std::string,DoorState> Doors;
 Noise Sound;Hunter Pursuer;std::optional<Actor> Mara;
};
template<class T> inline const T* Find(const std::vector<T>& list,const std::string& id){for(const auto& a:list)if(a.Id==id)return &a;return nullptr;}
inline bool Flag(const State& s,const std::string& id){const auto a=s.Flags.find(id);return a!=s.Flags.end()&&a->second;}
inline bool HasNote(const State& s,const std::string& id){return std::find(s.Notes.begin(),s.Notes.end(),id)!=s.Notes.end();}
inline bool Live(const State& s){return !s.Dead&&!s.Completed;}
inline double Body(const State& s){return s.Crouched?CreepHeight:Stand;}
inline bool Circle(const Solid& o,double x,double z,double radius){const double dx=x-Clamp(x,o.X-o.W/2,o.X+o.W/2),dz=z-Clamp(z,o.Z-o.D/2,o.Z+o.D/2);return dx*dx+dz*dz<(radius-Eps)*(radius-Eps);}
inline Solid DoorBox(const State& s,const Door& a){const auto it=s.Doors.find(a.Id);const double amount=it==s.Doors.end()?0:it->second.Amount,shift=amount*(a.Width+.13);return {a.Id,a.X+(a.Axis=='x'?shift:0),a.Z+(a.Axis=='z'?shift:0),a.Axis=='x'?a.Width:.13,a.Axis=='z'?a.Width:.13,a.Bottom,a.Bottom+a.Height};}
inline std::vector<Solid> Solids(const State& s,bool nav=false){
 auto out=Walls;
 for(const auto& a:Rooms)if(std::string(a.Tone)!="outside")out.push_back({std::string("ceiling-")+a.Id,(a.Area.X0+a.Area.X1)/2,(a.Area.Z0+a.Area.Z1)/2,a.Area.X1-a.Area.X0,a.Area.Z1-a.Area.Z0,a.Ceiling,a.Ceiling+.12});
 for(const auto& a:FurnitureItems)out.push_back({a.Id,a.X,a.Z,a.W,a.D,a.Bottom,a.Bottom+a.Height});
 for(const auto& a:Hides)out.push_back({a.Id,a.X,a.Z,1.25,1.2,a.Y,a.Y+2.2});
 for(const auto& a:Doors)if(!nav||*a.Lock)out.push_back(DoorBox(s,a));
 return out;
}
inline bool Blocked(const State& s,double x,double z,double y,double h=Stand,double r=Radius,bool nav=false){
 if(!Inside(WorldBounds,x,z,r)||!Finite(FloorAt(x,z)))return true;
 for(const auto& o:Solids(s,nav))if(y<o.Top-Eps&&y+h>o.Bottom+Eps&&Circle(o,x,z,r))return true;
 return false;
}
inline double SupportAt(const State& s,double x,double z,double ceiling=std::numeric_limits<double>::infinity(),double r=Radius){
 (void)s;double y=FloorAt(x,z);if(!Finite(y))return y;
 for(const auto& a:FurnitureItems){const Solid o={a.Id,a.X,a.Z,a.W,a.D,a.Bottom,a.Bottom+a.Height};if(o.Top<=ceiling+Eps&&Circle(o,x,z,r))y=std::max(y,o.Top);}return y;
}
inline std::optional<double> RayBox(const std::array<double,3>& a,const std::array<double,3>& b,const Solid& o){
 double entry=0,leave=1;const std::array<double,3> lo={o.X-o.W/2,o.Bottom,o.Z-o.D/2},hi={o.X+o.W/2,o.Top,o.Z+o.D/2};
 for(int i=0;i<3;i++){const double v=b[i]-a[i];if(std::abs(v)<Eps){if(a[i]<lo[i]||a[i]>hi[i])return std::nullopt;}else{double u=(lo[i]-a[i])/v,w=(hi[i]-a[i])/v;if(u>w)std::swap(u,w);entry=std::max(entry,u);leave=std::min(leave,w);if(entry>leave)return std::nullopt;}}
 return leave>.002&&entry<.995?std::optional<double>(entry):std::nullopt;
}
inline bool Sight(const State& s,const std::array<double,3>& a,const std::array<double,3>& b,const std::string& ignore=""){
 for(const auto& o:Solids(s))if(o.Id!=ignore&&RayBox(a,b,o))return false;
 for(int i=1;i<20;i++){const double t=i/20.0,x=a[0]+(b[0]-a[0])*t,z=a[2]+(b[2]-a[2])*t,y=a[1]+(b[1]-a[1])*t;if(FloorAt(x,z)>y+.04)return false;}return true;
}
inline Hunter InitialHunter(){Hunter h;h.X=HunterSpawn.X;h.Z=HunterSpawn.Z;h.Y=FloorAt(h.X,h.Z);h.Heading=Pi/2;h.TargetX=h.LastX=h.X;h.TargetZ=h.LastZ=h.Z;return h;}
inline State MakeState(bool story=false){State s;s.X=s.ReturnX=Spawn.X;s.Z=s.ReturnZ=Spawn.Z;s.Y=FloorAt(s.X,s.Z);s.Story=story;for(const auto& f:FlagNames)s.Flags[f]=false;for(const auto& a:Items)s.Items[a.Id]=Point3{a.X,a.Z,a.Y};for(const auto& a:Doors)s.Doors[a.Id]={a.Initial,a.Initial?1.0:0.0};s.Sound={s.X,s.Z,s.Y,0,-10};s.Pursuer=InitialHunter();return s;}
inline double SoundRange(const State& s){
 const auto& h=s.Pursuer;const auto& n=s.Sound;const std::array<double,3> a={h.X,h.Y+1.4,h.Z},b={n.X,n.Y+.6,n.Z};int crossings=0;
 for(const auto& w:Walls)if(RayBox(a,b,w))crossings++;for(const auto& w:Doors)if(RayBox(a,b,DoorBox(s,w)))crossings++;
 return Hearing*n.Level*(s.Story?.8:1)*std::max(.16,std::pow(.64,crossings))*(std::abs(h.Y-n.Y)>1.1?.48:1);
}
inline bool HeardNoise(const State& s){return s.Time-s.Sound.At<.7&&s.Sound.Level>.1&&std::hypot(s.Pursuer.X-s.Sound.X,s.Pursuer.Z-s.Sound.Z)<=SoundRange(s);}
inline bool SeesPlayer(const State& s){
 const auto& h=s.Pursuer;if(!s.Hiding.empty()||s.Dead)return false;const double dx=s.X-h.X,dz=s.Z-h.Z,distance=std::hypot(dx,dz),range=Vision*(s.Story?.78:1)+(s.Flashlight?1.3:0)-(s.Crouched?1.8:0);
 if(distance>range||(distance>1.25&&(-std::sin(h.Heading)*dx-std::cos(h.Heading)*dz)/std::max(distance,Eps)<.52))return false;
 return Sight(s,{h.X,h.Y+1.68,h.Z},{s.X,s.Y+(s.Crouched?.72:1.36),s.Z});
}
inline void Emit(State& s,double level,double x,double z,double y){s.NoiseLevel=std::max(s.NoiseLevel,level);s.Sound={x,z,y,level,s.Time};}
inline void Emit(State& s,double level){Emit(s,level,s.X,s.Z,s.Y);}
inline bool Reachable(const State& s,double x,double z,double y,const std::string& id="",double reach=1.8){return std::hypot(s.X-x,s.Z-z)<=reach&&std::abs(y-(s.Y+1.1))<2.05&&Sight(s,{s.X,s.Y+(s.Crouched?.82:1.55),s.Z},{x,y,z},id);}
inline bool ItemVisible(const State& s,const std::string& id){const auto* a=Find(Items,id);const auto p=s.Items.find(id);return a&&p!=s.Items.end()&&p->second&&(!*a->Requires||Flag(s,a->Requires));}
struct Target {std::string Id,Type,Name;double X=0,Z=0,Y=0,Distance=0;explicit operator bool()const{return !Id.empty();}};
inline std::vector<Target> Targets(const State& s,double yaw=0){
 if(!Live(s))return {};if(!s.Hiding.empty())return {{s.Hiding,"leave","Leave hiding",s.X,s.Z,s.Y+1,0}};std::vector<Target> list,out;
 for(const auto& a:Items)if(ItemVisible(s,a.Id)){const auto& p=*s.Items.at(a.Id);list.push_back({a.Id,"item",std::string(s.Held.empty()?"Pick up ":"Swap for ")+a.Name,p.X,p.Z,p.Y});}
 for(const auto& a:Notes)list.push_back({a.Id,"note",std::string(HasNote(s,a.Id)?"Reread ":"Read ")+a.Title,a.X,a.Z,a.Y});
 for(const auto& a:Stations){if(std::string(a.Id)=="cabinet"&&Flag(s,"cabinetOpen"))continue;const bool mara=std::string(a.Id)=="mara"&&s.Mara;list.push_back({a.Id,"station",mara?"Speak to Mara":a.Name,mara?s.Mara->X:a.X,mara?s.Mara->Z:a.Z,mara?s.Mara->Y+1.3:a.Y});}
 for(const auto& a:Doors)list.push_back({a.Id,"door",*a.Lock&&!Flag(s,a.Lock)?a.Name:std::string(s.Doors.at(a.Id).Target?"Close ":"Open ")+a.Name,a.X,a.Z,a.Bottom+1.1});
 for(const auto& a:Hides)list.push_back({a.Id,"hide",a.Name,a.EntryX,a.EntryZ,a.Y+1.1});
 for(auto& a:list){if(!Reachable(s,a.X,a.Z,a.Y,a.Id,a.Type=="hide"?1.2:1.8))continue;a.Distance=std::hypot(s.X-a.X,s.Z-a.Z);const double facing=(-std::sin(yaw)*(a.X-s.X)-std::cos(yaw)*(a.Z-s.Z))/std::max(a.Distance,Eps);if(s.Mara&&a.Id=="mara"?facing>.75:a.Distance<.65||facing>.38)out.push_back(a);}
 std::stable_sort(out.begin(),out.end(),[&](const Target& a,const Target& b){const int priority=s.Mara?int(a.Id=="mara")-int(b.Id=="mara"):0;return priority?priority<0:a.Distance<b.Distance;});return out;
}
inline Target NearbyTarget(const State& s,double yaw=0){const auto a=Targets(s,yaw);return a.empty()?Target{}:a[0];}
struct Result {bool Ok=false;State Value;std::string Kind,Message,Reason,NoteId;std::optional<Point> Landing;};
inline Result Good(const State& s,const std::string& kind,const std::string& message=""){return {true,s,kind,message,"","",std::nullopt};}
inline Result Denied(const State& s,const std::string& reason,const std::string& kind="denied"){return {false,s,kind,"",reason,"",std::nullopt};}
inline bool PlaceItem(State& s,const std::string& id,double yaw=0){
 const std::array<Point,5> candidates={Point{-std::sin(yaw)*.48,-std::cos(yaw)*.48},Point{0,0},Point{.4,0},Point{-.4,0},Point{0,.4}};
 for(const auto& p:candidates){const double x=s.X+p.X,z=s.Z+p.Z,y=SupportAt(s,x,z,s.Y+.23)+.12;if(Finite(y)&&!Blocked(s,x,z,y,.12,.055)){s.Items[id]=Point3{x,z,y};return true;}}return false;
}
inline Result Drop(const State& s,double yaw=0){
 if(!Live(s)||!s.Hiding.empty())return Denied(s,"Leave hiding before dropping a tool.");if(s.Held.empty())return Denied(s,"Your hands are already empty.");if(!s.Grounded)return Denied(s,"Land before putting a tool down.");State n=s;if(!PlaceItem(n,n.Held,yaw))return Denied(s,"Move away from the wall before setting the tool down.");n.Held.clear();Emit(n,.18);n.Actions++;return Good(n,"drop","Tool placed on the floor. You can pick it up again.");
}
inline void OpenLock(State& s,const std::string& id,const std::string& flag){s.Flags[flag]=true;s.Doors[id].Target=true;}
inline Result Interact(const State& s,const std::string& id,double yaw=0){
 if(!Live(s))return Denied(s,"This take has ended.");
 if(!s.Hiding.empty()){if(id!=s.Hiding&&id!="leave")return Denied(s,"Leave the locker first.");State n=s;n.Hiding.clear();n.X=n.ReturnX;n.Z=n.ReturnZ;n.Y=SupportAt(n,n.X,n.Z,n.Y+.23);if(n.Mara)n.Mara->Hidden=false;return Good(n,"leave","Listen before you step into the corridor.");}
 if(const auto* a=Find(Items,id)){if(!ItemVisible(s,id))return Denied(s,"Get closer to the visible tool.");const auto& p=*s.Items.at(id);if(!Reachable(s,p.X,p.Z,p.Y))return Denied(s,"Get closer to the visible tool.");State n=s;if(!n.Held.empty()&&!PlaceItem(n,n.Held,yaw))return Denied(s,"Move into clear space before swapping tools.");n.Held=id;n.Items[id]=std::nullopt;n.Actions++;Emit(n,.13);return Good(n,"pickup",std::string(a->Name)+" in hand."+(s.Held.empty()?"":" Your previous tool is on the floor."));}
 if(const auto* a=Find(Notes,id)){if(!Reachable(s,a->X,a->Z,a->Y,id))return Denied(s,"Read the sheet from this side of the wall.");State n=s;if(!HasNote(n,id))n.Notes.push_back(id);auto r=Good(n,"note","Clue saved in your journal.");r.NoteId=id;return r;}
 if(const auto* a=Find(Hides,id)){
  if(!Reachable(s,a->EntryX,a->EntryZ,a->Y+1.1,"",1.2))return Denied(s,"Stand in front of the locker.");if(s.Mara&&std::hypot(s.X-s.Mara->X,s.Z-s.Mara->Z)>2.3)return Denied(s,"Wait for Mara before you hide together.");State n=s;const bool seen=SeesPlayer(s)||s.Pursuer.SeenHide==id;n.Hiding=id;n.ReturnX=s.X;n.ReturnZ=s.Z;n.X=a->X;n.Z=a->Z;n.Y=a->Y;n.Crouched=true;n.Flashlight=false;n.Sprinting=false;n.NoiseLevel=0;if(n.Mara)n.Mara->Hidden=true;
  if(seen){n.Pursuer.SeenHide=id;n.Pursuer.Mode="investigate";n.Pursuer.TargetX=a->EntryX;n.Pursuer.TargetZ=a->EntryZ;n.Pursuer.Repath=0;n.Pursuer.Path.clear();n.Pursuer.Alert=1;}return Good(n,"hide",seen?"He saw you enter. Leave and break his sight!":"Hidden. Mara stays quiet with you. Listen for footsteps.");
 }
 if(const auto* a=Find(Doors,id)){
  if(!Reachable(s,a->X,a->Z,a->Bottom+1.1,a->Id,1.85))return Denied(s,"Reach the door from a clear side.");State n=s;
  if(*a->Lock&&!Flag(s,a->Lock)){
   if(id=="recovery-door"){if(s.Held!="bar")return Denied(s,"The latch is jammed. Use the pry bar beside the bed.");OpenLock(n,id,"pried");n.Checkpoint="triage";Emit(n,.88);n.Actions++;return Good(n,"pry","Latch freed. Keep the bar for the cabinet upstairs.");}
   if(id=="sterile-door")return Denied(s,"Install the fuse and feed the 4 A sterilization circuit.");
   if(id=="ward-door"){if(s.Held!="cutters")return Denied(s,"The chain needs bolt cutters from sterilization.");if(!Flag(s,"alarmMuted")){Emit(n,.62);return Denied(n,"The ward alarm is armed. Silence its circuit before cutting the chain.","wrong");}OpenLock(n,id,"chainCut");Emit(n,.95);n.Actions++;return Good(n,"cut-chain","Chain cut. Enter Observation 13 and help Mara beside the bed.");}
   return Denied(s,"Restore the missing safety film in records to unlock discharge.");
  }
  if(*a->Lock)return Good(n,"door","The release is already open.");n.Doors[id].Target=!n.Doors[id].Target;Emit(n,.35,a->X,a->Z,a->Bottom);n.Actions++;return Good(n,"door",n.Doors[id].Target?"Door opening.":"Door closing.");
 }
 const auto* a=Find(Stations,id);if(!a)return Denied(s,"Move closer; walls and closed doors block interactions.");const bool mara=id=="mara"&&s.Mara;const double x=mara?s.Mara->X:a->X,z=mara?s.Mara->Z:a->Z,y=mara?s.Mara->Y+1.3:a->Y;if(!Reachable(s,x,z,y,id))return Denied(s,"Move closer; walls and closed doors block interactions.");State n=s;
 if(id=="cabinet"){if(Flag(s,"cabinetOpen"))return Good(n,"solved","The cabinet is open.");if(s.Held!="bar")return Denied(s,"Use the same pry bar on the seized cabinet.");n.Flags["cabinetOpen"]=true;Emit(n,.76);n.Actions++;return Good(n,"pry","Cabinet pried open. Take the ceramic fuse.");}
  if(id=="power"){
   if(!Flag(s,"fuseInstalled")){
    if(s.Held!="fuse")return Denied(s,"The panel needs the ceramic fuse from medical stores.");
    n.Flags["fuseInstalled"]=true;n.Held.clear();n.Items["fuse"]=std::nullopt;Emit(n,.38);n.Actions++;
    n.Pursuer.Hesitation=2.4;
    return Good(n,"power","Fuse installed. The backup relay clicks; the Orderly pauses to listen. Check the 6 A supply, then move into sterilization.");
   }
   return Good(n,"power","Fuse is already seated. Check the 6 A supply before applying the switches.");
  }
 if(id=="splice")return Good(n,"film",Flag(s,"filmRestored")?"The missing minute is restored.":"Arrange the three surviving emergency shots.");
 if(id=="mara"){
  if(!Flag(s,"chainCut"))return Denied(s,"Cut the observation door chain first.");
  if(!Flag(s,"freed")){n.Flags["freed"]=true;n.Checkpoint="rescue";Actor companion;companion.X=x;companion.Z=z;n.Mara=companion;if(!HasNote(n,"release"))n.Notes.push_back("release");n.Actions++;n.Pursuer.Hesitation=2.4;Emit(n,Flag(s,"alarmMuted")?.48:1,x,z,0);return Good(n,"rescue","Mara is with you. Her RELEASE shot is in your journal. Restore the missing film, then leave together.");}
  auto r=Good(n,"note","Mara is following you.");r.NoteId="mara";return r;
 }
 return Denied(s,"There is nothing to operate here.");
}
inline int CircuitLoad(const std::array<bool,3>& values){int load=0;for(int i=0;i<3;i++)if(values[i])load+=Circuits[i].Load;return load;}
inline Result SetCircuits(const State& s,const std::array<bool,3>& values){
 const auto* a=Find(Stations,"power");if(!Live(s)||!s.Hiding.empty()||!Flag(s,"fuseInstalled")||!Reachable(s,a->X,a->Z,a->Y,a->Id))return Denied(s,"Operate the fused panel from nearby.");State n=s;const int load=CircuitLoad(values);n.Actions++;
 if(load>6){n.Circuits={false,false,false};n.Flags["sterilePowered"]=false;n.Flags["alarmMuted"]=false;n.Doors["sterile-door"].Target=false;Emit(n,1,a->X,a->Z,0);return Denied(n,"OVERLOAD: "+std::to_string(load)+" A exceeds 6 A. Breaker tripped; backup alarm armed.","overload");}
 n.Circuits=values;n.Flags["sterilePowered"]=values[0];n.Flags["alarmMuted"]=!values[1];n.Doors["sterile-door"].Target=values[0];if(values[0])n.Checkpoint=Flag(s,"freed")?"rescue":"circuits";Emit(n,.62,a->X,a->Z,0);return Good(n,"power-set",std::to_string(load)+" / 6 A. "+(values[0]?"Sterilization is open. ":"Sterilization is unpowered. ")+(values[1]?"Ward alarm ARMED.":"Ward alarm silent."));
}
inline Result Splice(const State& s,const std::vector<int>& order){
 const auto* a=Find(Stations,"splice");if(!Live(s)||!s.Hiding.empty()||!Reachable(s,a->X,a->Z,a->Y,a->Id))return Denied(s,"Use the splicer from nearby.");if(Flag(s,"filmRestored"))return Good(s,"solved","The emergency film is already playing.");if(!Flag(s,"freed"))return Denied(s,"Find Mara. She has the RELEASE shot.");for(const auto& note:Notes)if(note.Clip>=0&&!HasNote(s,note.Id))return Denied(s,"Collect the surviving shots from sterilization, Mara and records.");
 if(order.size()!=3||std::set<int>(order.begin(),order.end()).size()!=3||std::any_of(order.begin(),order.end(),[](int v){return v<0||v>2;}))return Denied(s,"Choose each of the three shots once.");State n=s;n.Actions++;if(!std::equal(order.begin(),order.end(),FilmSolution.begin())){Emit(n,.8,a->X,a->Z,0);return Denied(n,"The safety sequence runs out of order. Silence, release, then evacuate.","wrong");}n.Flags["filmRestored"]=true;n.Doors["exit-door"].Target=true;n.Checkpoint="discharge";n.Pursuer.Hesitation=3.2;Emit(n,.94,a->X,a->Z,0);return Good(n,"restored","The restored announcement interrupts his routine. He pauses to listen. Bring Mara through discharge to the ambulance.");
}
inline Result ToggleCrouch(const State& s){if(!Live(s)||!s.Hiding.empty())return Denied(s,"Leave hiding before changing stance.");if(s.Crouched&&Blocked(s,s.X,s.Z,s.Y,Stand))return Denied(s,"Low ceiling. Stay crouched.");State n=s;n.Crouched=!s.Crouched;n.Sprinting=false;return Good(n,"crouch",n.Crouched?"Crouching: quieter footsteps.":"Standing.");}
inline Result ToggleLight(const State& s){if(!Live(s)||!s.Hiding.empty())return Denied(s,"Keep the light off while hiding.");State n=s;n.Flashlight=!n.Flashlight;return Good(n,"light",n.Flashlight?"Flashlight on. Its beam makes you easier to spot.":"Flashlight off.");}
inline Result Jump(const State& s){if(!Live(s)||!s.Hiding.empty()||!s.Grounded)return Denied(s,"You need clear ground to jump.");State n=s;n.Grounded=false;n.VY=JumpSpeed;n.Jumps++;Emit(n,.68);return Good(n,"jump");}
inline Result ThrowBottle(const State& s,double yaw=0){
 if(!Live(s)||!s.Hiding.empty()||s.Held!="bottle")return Denied(s,"Hold the glass bottle to throw a distraction.");State n=s;double x=s.X,z=s.Z;
 for(double distance=.4;distance<=6;distance+=.15){const double tx=s.X-std::sin(yaw)*distance,tz=s.Z-std::cos(yaw)*distance;if(!Finite(FloorAt(tx,tz))||!Sight(s,{s.X,s.Y+1.4,s.Z},{tx,s.Y+1.0,tz}))break;x=tx;z=tz;}
 n.Held.clear();n.Items["bottle"]=std::nullopt;n.Flags["bottleBroken"]=true;Emit(n,1,x,z,FloorAt(x,z));n.Actions++;auto r=Good(n,"throw","Glass breaks where it lands. Move quietly while he investigates.");r.Landing=Point{x,z};return r;
}
struct Navigation {double Cell=GridSize,X0=0,Z0=0;int NX=0,NZ=0;std::vector<unsigned char> Pass;std::vector<float> Floors;};
inline const Navigation& Graph(const State& s,double r,double h){
 static std::map<std::string,Navigation> cache;static std::vector<std::string> order;
 std::ostringstream code;code<<r<<":"<<h;for(const auto& a:Doors)if(*a.Lock)code<<":"<<std::floor(s.Doors.at(a.Id).Amount*4+.5);const std::string key=code.str();const auto exists=cache.find(key);if(exists!=cache.end())return exists->second;
 Navigation g;g.X0=WorldBounds.X0+r;g.Z0=WorldBounds.Z0+r;g.NX=static_cast<int>(std::floor((WorldBounds.X1-WorldBounds.X0-2*r)/g.Cell))+1;g.NZ=static_cast<int>(std::floor((WorldBounds.Z1-WorldBounds.Z0-2*r)/g.Cell))+1;g.Pass.resize(g.NX*g.NZ);g.Floors.resize(g.NX*g.NZ);
 for(int iz=0;iz<g.NZ;iz++)for(int ix=0;ix<g.NX;ix++){const double x=g.X0+ix*g.Cell,z=g.Z0+iz*g.Cell,y=FloorAt(x,z);const int k=iz*g.NX+ix;g.Floors[k]=static_cast<float>(y);if(Finite(y)&&!Blocked(s,x,z,y,h,r,true))g.Pass[k]=1;}
 cache.emplace(key,std::move(g));order.push_back(key);if(cache.size()>14){cache.erase(order.front());order.erase(order.begin());}return cache.at(key);
}
inline int Nearest(const Navigation& g,double x,double z){
 const int ix=static_cast<int>(Clamp(std::floor((x-g.X0)/g.Cell+.5),0,g.NX-1)),iz=static_cast<int>(Clamp(std::floor((z-g.Z0)/g.Cell+.5),0,g.NZ-1));
 for(int ring=0;ring<12;ring++){int found=-1;double best=std::numeric_limits<double>::infinity();for(int dz=-ring;dz<=ring;dz++)for(int dx=-ring;dx<=ring;dx++){if(ring&&std::abs(dx)!=ring&&std::abs(dz)!=ring)continue;const int a=ix+dx,b=iz+dz;if(a<0||b<0||a>=g.NX||b>=g.NZ)continue;const int k=b*g.NX+a;const double v=std::pow(g.X0+a*g.Cell-x,2)+std::pow(g.Z0+b*g.Cell-z,2);if(g.Pass[k]&&v<best){found=k;best=v;}}if(found>=0)return found;}return -1;
}
inline std::vector<Point> PathTo(const State& s,double x,double z,double tx,double tz,double r=HunterRadius,double h=1.85){
 const auto& g=Graph(s,r,h);const int a=Nearest(g,x,z),b=Nearest(g,tx,tz);if(a<0||b<0)return {};std::vector<int> prev(g.Pass.size(),-2),q(g.Pass.size());prev[a]=-1;q[0]=a;int read=0,write=1;
 while(read<write&&prev[b]==-2){const int k=q[read++],ix=k%g.NX,iz=k/g.NX;for(const auto& delta:std::array<std::array<int,2>,4>{{{0,-1},{-1,0},{1,0},{0,1}}}){const int px=ix+delta[0],pz=iz+delta[1];if(px<0||pz<0||px>=g.NX||pz>=g.NZ)continue;const int t=pz*g.NX+px;if(g.Pass[t]&&prev[t]==-2&&std::abs(g.Floors[t]-g.Floors[k])<=StepHeight+.015){prev[t]=k;q[write++]=t;}}}
 if(prev[b]==-2)return {};std::vector<Point> path;for(int p=b;p!=a&&p>=0;p=prev[p])path.push_back({g.X0+(p%g.NX)*g.Cell,g.Z0+(p/g.NX)*g.Cell});std::reverse(path.begin(),path.end());if(path.empty())path.push_back({tx,tz});return path;
}
inline double ActorMove(State& s,Actor& a,double tx,double tz,double amount,double r,double h){
 const double dx=tx-a.X,dz=tz-a.Z,length=std::hypot(dx,dz);if(length<Eps)return 0;const double v=std::min(length,amount),ox=a.X,oz=a.Z;
 for(const auto& delta:std::array<Point,2>{Point{dx/length*v,0},Point{0,dz/length*v}}){const double x=a.X+delta.X,z=a.Z+delta.Z,y=FloorAt(x,z);if(Finite(y)&&std::abs(y-a.Y)<=StepHeight+.015&&!Blocked(s,x,z,y,h,r)){a.X=x;a.Z=z;a.Y=y;}}
 const double moved=std::hypot(a.X-ox,a.Z-oz);if(moved>Eps)a.Heading=std::atan2(-(a.X-ox),-(a.Z-oz));return moved;
}
inline void SetHunterMode(Hunter& h,const std::string& mode){if(h.Mode!=mode){h.Mode=mode;h.Path.clear();h.PathIndex=0;h.Repath=0;h.Stalled=0;}}
inline void Capture(State& s,const std::string& reason){if(s.Dead)return;s.Dead=true;s.Deaths++;s.CaughtReason=reason;s.Sprinting=false;}
inline void HunterTick(State& s,double dt){
 auto& h=s.Pursuer;if(h.Hesitation>0){h.Hesitation=std::max(0.0,h.Hesitation-dt);h.Heading+=dt*.16;if(h.Hesitation==0){h.Repath=0;h.Path.clear();}return;}const bool visible=SeesPlayer(s);h.Repath-=dt;
 if(visible){h.Suspicion=std::min(1.0,h.Suspicion+dt*2.2);h.Alert=h.Suspicion;h.LastX=s.X;h.LastZ=s.Z;h.Lost=0;if(h.Suspicion>=.55||h.Mode=="chase"){SetHunterMode(h,"chase");h.TargetX=s.X;h.TargetZ=s.Z;h.SeenHide.clear();}}
 else{h.Suspicion=std::max(0.0,h.Suspicion-dt*.5);if(h.Mode=="chase"){h.Lost+=dt;if(h.Lost>.7){SetHunterMode(h,"investigate");h.TargetX=h.LastX;h.TargetZ=h.LastZ;}}}
 if(!visible&&s.Sound.At>h.HeardAt&&HeardNoise(s)){h.HeardAt=s.Sound.At;SetHunterMode(h,"investigate");h.TargetX=s.Sound.X;h.TargetZ=s.Sound.Z;h.Alert=std::max(.55,h.Alert);}
 if(h.Mode=="patrol"){auto p=HunterRoute[h.Route%HunterRoute.size()];if(std::hypot(h.X-p.X,h.Z-p.Z)<.55){h.Route=(h.Route+1)%HunterRoute.size();p=HunterRoute[h.Route];h.Repath=0;}h.TargetX=p.X;h.TargetZ=p.Z;h.Alert=std::max(0.0,h.Alert-dt*.2);}
 if(h.Mode=="search"){h.Search-=dt;h.Heading+=dt*.68;h.Alert=std::max(.1,h.Alert-dt*.09);if(h.Search<=0){if(!s.Hiding.empty()&&h.SeenHide==s.Hiding){Capture(s,"He saw which locker you entered.");return;}h.SeenHide.clear();SetHunterMode(h,"patrol");}return;}
 for(const auto& a:Doors)if(!*a.Lock&&!s.Doors[a.Id].Target&&std::hypot(h.X-a.X,h.Z-a.Z)<1.05)s.Doors[a.Id].Target=true;
 if(h.Repath<=0||h.PathIndex>=static_cast<int>(h.Path.size())){h.Path=PathTo(s,h.X,h.Z,h.TargetX,h.TargetZ);h.PathIndex=0;h.Repath=h.Mode=="chase"?.45:1.05;}
 if(h.PathIndex<static_cast<int>(h.Path.size())&&std::hypot(h.X-h.Path[h.PathIndex].X,h.Z-h.Path[h.PathIndex].Z)<.09)h.PathIndex++;
 const double speed=(h.Mode=="chase"?ChaseSpeed:PatrolSpeed)*(s.Story?.64:1);const double moved=h.PathIndex<static_cast<int>(h.Path.size())?ActorMove(s,h,h.Path[h.PathIndex].X,h.Path[h.PathIndex].Z,speed*dt,HunterRadius,1.85):0;h.Stalled=moved<.0005?h.Stalled+dt:0;
 if(s.Hiding.empty()&&std::hypot(h.X-s.X,h.Z-s.Z)<.66&&std::abs(h.Y-s.Y)<.65&&Sight(s,{h.X,h.Y+1.4,h.Z},{s.X,s.Y+1.2,s.Z})){Capture(s,"The Orderly reached you.");h.Alert=1;return;}
 if(h.Mode=="investigate"&&(std::hypot(h.X-h.TargetX,h.Z-h.TargetZ)<.65||h.Stalled>2.5)){SetHunterMode(h,"search");h.Search=h.SeenHide.empty()?5.8:1.65;}
 if(h.Mode=="patrol"&&h.Stalled>2.5){h.Route=(h.Route+1)%HunterRoute.size();h.Stalled=0;h.Repath=0;}
}
inline void MaraTick(State& s,double dt){
 if(!s.Mara||s.Mara->Hidden||!s.Hiding.empty())return;auto& a=*s.Mara;const bool crouched=s.Crouched||(a.Crouched&&Blocked(s,a.X,a.Z,a.Y,Stand,Radius));if(a.Crouched!=crouched){a.Crouched=crouched;a.Repath=0;}const double height=a.Crouched?CreepHeight:Stand,distance=std::hypot(a.X-s.X,a.Z-s.Z);a.Repath-=dt;if(distance<1.25){a.Path.clear();return;}
 if(a.Repath<=0||a.Path.empty()){a.Path=PathTo(s,a.X,a.Z,s.X,s.Z,Radius,height);a.PathIndex=0;a.Repath=.65;}
 if(a.PathIndex<static_cast<int>(a.Path.size())&&std::hypot(a.X-a.Path[a.PathIndex].X,a.Z-a.Path[a.PathIndex].Z)<.09)a.PathIndex++;
 if(a.PathIndex<static_cast<int>(a.Path.size()))ActorMove(s,a,a.Path[a.PathIndex].X,a.Path[a.PathIndex].Z,(s.Sprinting?3.85:2.9)*dt,Radius,height);
}
inline void UpdateDoors(State& s,double dt){
 for(const auto& a:Doors){auto& v=s.Doors[a.Id];if(*a.Lock)v.Target=Flag(s,a.Lock);const double next=Clamp(v.Amount+(v.Target?1:-1)*dt*2.8,0,1);if(next==v.Amount)continue;
  if(next<v.Amount){State probe=s;probe.Doors[a.Id].Amount=next;const auto o=DoorBox(probe,a);const auto overlaps=[&](double x,double z,double y){return y<o.Top&&y+1.7>o.Bottom&&Circle(o,x,z,.3);};if((s.Hiding.empty()&&overlaps(s.X,s.Z,s.Y))||overlaps(s.Pursuer.X,s.Pursuer.Z,s.Pursuer.Y)||(s.Mara&&!s.Mara->Hidden&&overlaps(s.Mara->X,s.Mara->Z,s.Mara->Y)))continue;}v.Amount=next;
 }
}
inline double PlayerMove(State& s,double mx,double mz,double speed,double dt){
 const double distance=std::hypot(mx,mz)*speed*dt,ox=s.X,oz=s.Z;const int count=std::max(1,static_cast<int>(std::ceil(distance/.075)));
 for(int i=0;i<count;i++)for(const auto& delta:std::array<Point,2>{Point{mx*speed*dt/count,0},Point{0,mz*speed*dt/count}}){const double x=s.X+delta.X,z=s.Z+delta.Z,ground=SupportAt(s,x,z,s.Y+StepHeight),y=s.Grounded&&ground>s.Y?ground:s.Y;if(Finite(ground)&&ground>s.Y+StepHeight)continue;if(!Blocked(s,x,z,y,Body(s))){s.X=x;s.Z=z;if(s.Grounded&&ground>=s.Y-.22)s.Y=ground;}}return std::hypot(s.X-ox,s.Z-oz);
}
struct Input {double MoveX=0,MoveZ=0;bool Sprint=false;};
inline void MovementTick(State& s,const Input& input,double dt){
 double mx=Finite(input.MoveX)?input.MoveX:0,mz=Finite(input.MoveZ)?input.MoveZ:0;const double length=std::hypot(mx,mz);if(length>1){mx/=length;mz/=length;}const bool requested=input.Sprint&&length>.025&&s.Hiding.empty();if(!input.Sprint)s.RunReleased=true;if(s.Exhausted&&s.Stamina>=100-Eps&&s.RunReleased)s.Exhausted=false;
 if(requested&&s.Crouched&&!Blocked(s,s.X,s.Z,s.Y,Stand))s.Crouched=false;const bool running=requested&&!s.Crouched&&!s.Exhausted&&s.Stamina>Eps;const double speed=s.Crouched?Creep:running?Run:Walk;double moved=0;
 if(s.Hiding.empty()){
  if(!s.Grounded){const double old=s.Y,vy=s.VY;s.VY-=Gravity*dt;double ny=s.Y+s.VY*dt;if(s.VY>0&&Blocked(s,s.X,s.Z,ny,Body(s))){s.VY=0;ny=old;}const double ground=SupportAt(s,s.X,s.Z,old+.04);if(s.VY<=0&&Finite(ground)&&ny<=ground&&old>=ground-Eps){s.Y=ground;s.VY=0;s.Grounded=true;s.Landings++;Emit(s,Clamp(.24+std::abs(vy)*.055,.24,.82));}else s.Y=ny;}
  moved=PlayerMove(s,mx,mz,speed,dt);const double ground=SupportAt(s,s.X,s.Z,s.Y+.02);if(s.Grounded&&(!Finite(ground)||ground<s.Y-.22)){s.Grounded=false;s.VY=0;}
 }
  s.Sprinting=running&&moved>Walk*dt+Eps;if(s.Sprinting){const double fraction=Clamp(moved/(Run*dt),0,1);s.Stamina=std::max(0.0,s.Stamina-(s.Story?9:13)*dt*fraction);if(s.Stamina<=Eps){s.Stamina=0;s.Exhausted=true;s.RunReleased=false;s.Sprinting=false;}}else s.Stamina=std::min(100.0,s.Stamina+(moved>.0005?11:17)*dt);
 if(moved>.0005&&s.Grounded){s.StepClock+=moved;if(s.StepClock>(s.Crouched?.85:s.Sprinting?1.1:1.05)){s.StepClock=0;Emit(s,s.Crouched?.065:s.Sprinting?.86:.27);}}if(s.Y<-3.4)Capture(s,"You fell below the recovery stairs.");
}
inline bool AtExit(const State& s){return Live(s)&&Flag(s,"filmRestored")&&Flag(s,"freed")&&s.Mara&&s.Hiding.empty()&&s.Grounded&&std::abs(s.Y)<.2&&s.Z<EndingZ&&std::abs(s.X-EndingX)<EndingRadius&&std::hypot(s.Mara->X-s.X,s.Mara->Z-s.Z)<=2.2;}
inline State Step(const State& s,const Input& input={},double dt=0){
 State n=s;if(!Live(s)||!Finite(dt)||dt<=0)return n;const double elapsed=std::min(dt,.12);const int count=static_cast<int>(std::ceil(elapsed/.025));const double slice=elapsed/count;
 for(int i=0;i<count&&Live(n);i++){n.Time+=slice;n.NoiseLevel*=std::exp(-slice*4.2);UpdateDoors(n,slice);MovementTick(n,input,slice);if(!n.Dead){HunterTick(n,slice);MaraTick(n,slice);if(AtExit(n))n.Completed=true;}}return n;
}
inline std::string RoomAt(const State& s){if(s.Y<-.15)return s.Z<11?"stairs":"recovery";for(const auto& r:Rooms)if(std::string(r.Id)!="recovery"&&std::string(r.Id)!="triage"&&Inside(r.Area,s.X,s.Z))return r.Id;return s.Z>=4?"triage":"hall";}
struct Goal {std::string Id,Text;Point At;};
inline Point ItemAt(const State& s,const std::string& id,Point fallback){const auto p=s.Items.find(id);return p!=s.Items.end()&&p->second?Point{p->second->X,p->second->Z}:fallback;}
inline Goal Objective(const State& s){
 if(!Flag(s,"pried"))return s.Held=="bar"?Goal{"recovery-door","Pry open the recovery door. Keep the bar.",{-3,11}}:Goal{"bar","Find the pry bar. Mara is upstairs in Observation 13.",ItemAt(s,"bar",{-6.3,13.05})};
 if(!Flag(s,"cabinetOpen"))return s.Held=="bar"?Goal{"cabinet","Use the same pry bar on the seized medical stores cabinet.",{7.1,9.08}}:Goal{"bar","Retrieve the pry bar for the seized medical stores cabinet.",ItemAt(s,"bar",{-6.3,13.05})};
 if(!Flag(s,"fuseInstalled"))return s.Held=="fuse"?Goal{"power","Install the ceramic fuse in the emergency circuit panel.",{-.88,3.72}}:Goal{"fuse","Take the fuse from the opened cabinet.",ItemAt(s,"fuse",{7.1,9.1})};
 if(!Flag(s,"freed")){if(Flag(s,"chainCut"))return {"mara","Enter Observation 13 and help Mara beside the bed.",{5.8,-7.45}};if(!Flag(s,"sterilePowered")||!Flag(s,"alarmMuted"))return {"power","Power sterilization (4 A). Silence the ward alarm. Limit: 6 A.",{-.88,3.72}};if(s.Held!="cutters")return {"cutters","Get the bolt cutters from the sterilization bench.",ItemAt(s,"cutters",{-7,2.1})};return {"ward-door","Cut the observation chain and help Mara.",{1.6,-6.45}};}
 if(!Flag(s,"filmRestored")){for(const auto& a:Notes)if(a.Clip>=0&&!HasNote(s,a.Id))return {a.Id,"Find the surviving "+std::string(a.Clip==0?"SILENCE":a.Clip==1?"RELEASE":"EVACUATE")+" shot. Mara follows you.",{a.X,a.Z}};return {"splice","Restore the missing safety film in records.",{5.8,1.84}};}
  if(s.X>1.6&&s.Z>-3)return {"patient-transfer","Crouch back through patient transfer to Observation 13. Mara can follow.",{3.8,-4.1}};
  return {"exit-door",s.Mara&&std::hypot(s.Mara->X-s.X,s.Mara->Z-s.Z)>2.2?"Wait for Mara, then leave through emergency discharge.":"Bring Mara through emergency discharge to the ambulance.",{0,-16.7}};
}
inline State Retry(const State& s){
 State n=s;const auto* cp=Find(Checkpoints,s.Checkpoint);const Point p=cp?cp->At:Spawn;n.X=p.X;n.Z=p.Z;n.Y=FloorAt(n.X,n.Z);n.VY=0;n.Grounded=true;n.Dead=n.Completed=false;n.Hiding.clear();n.ReturnX=n.X;n.ReturnZ=n.Z;n.Crouched=false;n.Flashlight=true;n.Stamina=100;n.Exhausted=false;n.RunReleased=true;n.Sprinting=false;n.NoiseLevel=0;n.Sound={n.X,n.Z,n.Y,0,n.Time-10};n.Pursuer=InitialHunter();for(const auto& a:Doors){auto& v=n.Doors[a.Id];if(*a.Lock)v.Target=Flag(n,a.Lock);v.Amount=v.Target?1:0;}
 if(Flag(n,"freed")){double x=n.X+.8;const double z=n.Z;if(Blocked(n,x,z,n.Y,Stand))x=n.X-.8;Actor a;a.X=x;a.Z=z;a.Y=FloorAt(x,z);n.Mara=a;}return n;
}
inline bool ValidCheckpoint(const State& s){
 for(const double v:{s.X,s.Z,s.Y,s.VY,s.Time,s.Stamina,s.NoiseLevel,s.ReturnX,s.ReturnZ,s.StepClock})if(!Finite(v))return false;
 if(s.Stamina<0||s.Stamina>100||s.NoiseLevel<0||s.NoiseLevel>1||s.Time<0||s.Time>1e7||s.Y<-3.4||s.Y>3.5||std::abs(s.VY)>40||!Find(Checkpoints,s.Checkpoint))return false;
 for(const int v:{s.Landings,s.Jumps,s.Actions,s.Deaths})if(v<0||v>1000000)return false;
 if(s.Flags.size()!=FlagNames.size())return false;for(const auto& k:FlagNames)if(!s.Flags.count(k))return false;
 if(CircuitLoad(s.Circuits)>6)return false;
 if(Flag(s,"sterilePowered")!=(Flag(s,"fuseInstalled")&&s.Circuits[0])||Flag(s,"alarmMuted")!=(Flag(s,"fuseInstalled")&&!s.Circuits[1]))if(!(Flag(s,"fuseInstalled")&&!s.Circuits[0]&&!s.Circuits[1]&&!s.Circuits[2]&&!Flag(s,"sterilePowered")&&!Flag(s,"alarmMuted")))return false;
 if((Flag(s,"cabinetOpen")&&!Flag(s,"pried"))||(Flag(s,"fuseInstalled")&&!Flag(s,"cabinetOpen"))||(Flag(s,"chainCut")&&!Flag(s,"fuseInstalled"))||(Flag(s,"freed")&&!Flag(s,"chainCut"))||(Flag(s,"filmRestored")&&!Flag(s,"freed"))||(s.Completed&&!Flag(s,"filmRestored")))return false;
 if((s.Checkpoint=="triage"&&!Flag(s,"pried"))||(s.Checkpoint=="circuits"&&!Flag(s,"fuseInstalled"))||(s.Checkpoint=="rescue"&&!Flag(s,"freed"))||(s.Checkpoint=="discharge"&&!Flag(s,"filmRestored")))return false;
 if(s.Notes.size()>Notes.size()||std::set<std::string>(s.Notes.begin(),s.Notes.end()).size()!=s.Notes.size())return false;for(const auto& id:s.Notes)if(!Find(Notes,id))return false;
 if(Flag(s,"filmRestored"))for(const auto& a:Notes)if(a.Clip>=0&&!HasNote(s,a.Id))return false;
 if((!s.Held.empty()&&!Find(Items,s.Held))||s.Items.size()!=Items.size())return false;
 for(const auto& a:Items){const auto it=s.Items.find(a.Id);if(it==s.Items.end())return false;const auto& p=it->second;if(!p){if(s.Held!=a.Id&&!(std::string(a.Id)=="fuse"&&Flag(s,"fuseInstalled"))&&!(std::string(a.Id)=="bottle"&&Flag(s,"bottleBroken")))return false;}else if(s.Held==a.Id||!Finite(p->X)||!Finite(p->Z)||!Finite(p->Y)||!Finite(FloorAt(p->X,p->Z))||p->Y<FloorAt(p->X,p->Z)||p->Y>FloorAt(p->X,p->Z)+2.6||Blocked(s,p->X,p->Z,p->Y,.06,.04))return false;}
 if((Flag(s,"fuseInstalled")&&(s.Held=="fuse"||s.Items.at("fuse")))||(Flag(s,"bottleBroken")&&(s.Held=="bottle"||s.Items.at("bottle")))||(s.Held=="fuse"&&!Flag(s,"cabinetOpen")))return false;
 if(s.Doors.size()!=Doors.size())return false;for(const auto& a:Doors){const auto it=s.Doors.find(a.Id);if(it==s.Doors.end()||!Finite(it->second.Amount)||it->second.Amount<0||it->second.Amount>1||(*a.Lock&&it->second.Target!=Flag(s,a.Lock)))return false;}
 if(!s.Hiding.empty()&&!Find(Hides,s.Hiding))return false;if(!Finite(FloorAt(s.X,s.Z))||(s.Hiding.empty()&&Blocked(s,s.X,s.Z,s.Y,Body(s))))return false;
 for(const double v:{s.Sound.X,s.Sound.Z,s.Sound.Y,s.Sound.Level,s.Sound.At})if(!Finite(v))return false;if(s.Sound.Level<0||s.Sound.Level>1)return false;
 if(Flag(s,"freed")){if(!s.Mara)return false;const auto& a=*s.Mara;if(!Finite(a.X)||!Finite(a.Z)||!Finite(a.Y)||!Finite(a.Heading)||!Finite(FloorAt(a.X,a.Z)))return false;}else if(s.Mara)return false;
 return true;
}
// Bounded, versioned save representation. It is deliberately separate from the
// read-only QA JSON. Neither the save reader nor the renderer owns game rules.
inline void WriteActor(std::ostream& out,const Actor& a){out<<a.X<<' '<<a.Z<<' '<<a.Y<<' '<<a.Heading<<' '<<a.Repath<<' '<<a.Hidden<<' '<<a.Crouched<<' '<<a.PathIndex<<' '<<a.Path.size()<<' ';for(const auto& p:a.Path)out<<p.X<<' '<<p.Z<<' ';}
inline bool ReadActor(std::istream& in,Actor& a){int n=0;in>>a.X>>a.Z>>a.Y>>a.Heading>>a.Repath>>a.Hidden>>a.Crouched>>a.PathIndex>>n;if(!in||n<0||n>15000)return false;a.Path.resize(n);for(auto& p:a.Path)in>>p.X>>p.Z;return bool(in);}
inline void WriteState(std::ostream& out,const State& s,bool transient=true){
 out<<std::setprecision(17)<<s.X<<' '<<s.Z<<' '<<s.Y<<' '<<s.VY<<' '<<s.Stamina<<' '<<s.Time<<' '<<s.StepClock<<' '<<s.NoiseLevel<<' '<<s.ReturnX<<' '<<s.ReturnZ<<' ';
 out<<s.Grounded<<' '<<s.Crouched<<' '<<s.Flashlight<<' '<<s.Sprinting<<' '<<s.Exhausted<<' '<<s.RunReleased<<' '<<s.Dead<<' '<<s.Completed<<' '<<s.Story<<' ';
 out<<s.Landings<<' '<<s.Jumps<<' '<<s.Actions<<' '<<s.Deaths<<' '<<std::quoted(s.Held)<<' '<<std::quoted(s.Hiding)<<' '<<std::quoted(s.CaughtReason)<<' '<<std::quoted(s.Checkpoint)<<' ';
 out<<s.Flags.size()<<' ';for(const auto& f:s.Flags)out<<std::quoted(f.first)<<' '<<f.second<<' ';for(const bool v:s.Circuits)out<<v<<' ';
 out<<s.Notes.size()<<' ';for(const auto& id:s.Notes)out<<std::quoted(id)<<' ';out<<s.Items.size()<<' ';for(const auto& a:s.Items){out<<std::quoted(a.first)<<' '<<bool(a.second)<<' ';if(a.second)out<<a.second->X<<' '<<a.second->Z<<' '<<a.second->Y<<' ';}
 out<<s.Doors.size()<<' ';for(const auto& a:s.Doors)out<<std::quoted(a.first)<<' '<<a.second.Target<<' '<<a.second.Amount<<' ';out<<s.Sound.X<<' '<<s.Sound.Z<<' '<<s.Sound.Y<<' '<<s.Sound.Level<<' '<<s.Sound.At<<' ';
 const auto& h=s.Pursuer;WriteActor(out,h);out<<std::quoted(h.Mode)<<' '<<std::quoted(h.SeenHide)<<' '<<h.Route<<' '<<h.TargetX<<' '<<h.TargetZ<<' '<<h.LastX<<' '<<h.LastZ<<' '<<h.Lost<<' '<<h.Search<<' '<<h.Alert<<' '<<h.Suspicion<<' '<<h.HeardAt<<' '<<h.Stalled<<' ';if(transient)out<<h.Hesitation<<' ';
 out<<bool(s.Mara)<<' ';if(s.Mara)WriteActor(out,*s.Mara);
}
inline bool ReadState(std::istream& in,State& s,bool transient=true){
 in>>s.X>>s.Z>>s.Y>>s.VY>>s.Stamina>>s.Time>>s.StepClock>>s.NoiseLevel>>s.ReturnX>>s.ReturnZ;
 in>>s.Grounded>>s.Crouched>>s.Flashlight>>s.Sprinting>>s.Exhausted>>s.RunReleased>>s.Dead>>s.Completed>>s.Story;
 in>>s.Landings>>s.Jumps>>s.Actions>>s.Deaths>>std::quoted(s.Held)>>std::quoted(s.Hiding)>>std::quoted(s.CaughtReason)>>std::quoted(s.Checkpoint);
 int n=0;in>>n;if(!in||n<0||n>25)return false;s.Flags.clear();for(int i=0;i<n;i++){std::string id;bool v=false;in>>std::quoted(id)>>v;if(!s.Flags.emplace(id,v).second)return false;}for(auto&& v:s.Circuits){bool b=false;in>>b;v=b;}
 in>>n;if(!in||n<0||n>50)return false;s.Notes.resize(n);for(auto& id:s.Notes)in>>std::quoted(id);
 in>>n;if(!in||n<0||n>25)return false;s.Items.clear();for(int i=0;i<n;i++){std::string id;bool present=false;in>>std::quoted(id)>>present;std::optional<Point3> p;if(present){Point3 v;in>>v.X>>v.Z>>v.Y;p=v;}if(!s.Items.emplace(id,p).second)return false;}
 in>>n;if(!in||n<0||n>25)return false;s.Doors.clear();for(int i=0;i<n;i++){std::string id;DoorState v;in>>std::quoted(id)>>v.Target>>v.Amount;if(!s.Doors.emplace(id,v).second)return false;}
 in>>s.Sound.X>>s.Sound.Z>>s.Sound.Y>>s.Sound.Level>>s.Sound.At;if(!ReadActor(in,s.Pursuer))return false;auto& h=s.Pursuer;in>>std::quoted(h.Mode)>>std::quoted(h.SeenHide)>>h.Route>>h.TargetX>>h.TargetZ>>h.LastX>>h.LastZ>>h.Lost>>h.Search>>h.Alert>>h.Suspicion>>h.HeardAt>>h.Stalled;if(transient)in>>h.Hesitation;
 bool mara=false;in>>mara;s.Mara.reset();if(mara){Actor a;if(!ReadActor(in,a))return false;s.Mara=a;}return bool(in);
}
inline std::string Serialize(const State& s){State n=s;n.Pursuer=InitialHunter();if(n.Mara){n.Mara->Path.clear();n.Mara->PathIndex=0;n.Mara->Repath=0;}std::ostringstream out;out<<std::quoted(Schema)<<" 1 ";WriteState(out,n,false);return out.str();}
inline std::optional<State> Load(const std::string& raw){
 if(raw.size()>100000)return std::nullopt;std::istringstream in(raw);std::string schema;int version=0;in>>std::quoted(schema)>>version;if(schema!=Schema||version!=1)return std::nullopt;State s;if(!ReadState(in,s,false))return std::nullopt;in>>std::ws;if(!in.eof()||!ValidCheckpoint(s))return std::nullopt;s.Pursuer=InitialHunter();return s.Dead||!s.Hiding.empty()||!s.Grounded?Retry(s):s;
}
}
