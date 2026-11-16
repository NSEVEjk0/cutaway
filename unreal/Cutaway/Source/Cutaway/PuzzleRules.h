#pragma once
#include "GeneratedPuzzles.h"
#include <algorithm>
#include <cmath>
#include <limits>
#include <map>
#include <string>
#include <vector>

// Portable v3 simulation. Engine rendering and input are separate from these rules.
namespace Cutaway {
inline constexpr double Radius=.22,StandHeight=1.65,CrouchHeight=.94,HunterRadius=.25,HunterHeight=1.85,WalkSpeed=2.55,SprintSpeed=4.65,CreepSpeed=1.25,JumpVelocity=6,Gravity=18,GridCell=.65,Eps=.0001;
struct HunterState {
    double X=0,Z=0,Heading=0,Alert=0,TargetX=0,TargetZ=0,Timer=0,WakeAt=-1,LastSeenX=0,LastSeenZ=0,LostTime=0,Repath=0,NoiseCooldown=0,StunUntil=0,Stalled=0;
    std::string Mode="dormant",SeenHide;
    int RouteIndex=0,PathIndex=0;
    std::vector<Point> Path;
};
struct State {
    int Scene=0,Take=0,Cuts=0,Deaths=0,Jumps=0,LandingCount=0;
    Prop Kept=Prop::None;
    double X=0,Z=0,Y=0,VY=0,Stamina=100,Noise=0,NoiseX=0,NoiseZ=0,Time=0,ReturnX=0,ReturnZ=0,LastImpact=0,LastCutAt=-100;
    bool Completed=false,Dead=false,Grounded=true,Crouched=false,Flashlight=true,Sprinting=false,Exhausted=false,Story=false;
    std::string Hiding,CaughtReason;
    std::map<std::string,bool> Flags;
    std::vector<std::string> Notes;
    HunterState Hunter;
};
struct Result { bool Ok; State Value; std::string Reason,Kind,Message,Content; };
struct Target { std::string Type,Id,Label; double Distance=std::numeric_limits<double>::infinity(); explicit operator bool() const {return !Id.empty();} };
struct Input {double MoveX=0,MoveZ=0;bool Sprint=false;};
enum class Mark {None,Near,Far};
inline const SceneDefinition& SceneFor(const State& s){return Scenes[static_cast<std::size_t>(std::clamp(s.Scene,0,2))];}
inline const WorldDefinition& WorldFor(const State& s){return SceneFor(s).World;}
inline double Height(const State& s){return s.Crouched?CrouchHeight:StandHeight;}
inline bool Alive(const State& s){return !s.Dead&&!s.Completed;}
inline bool Flag(const State& s,const std::string& id){auto i=s.Flags.find(id);return i!=s.Flags.end()&&i->second;}
inline bool Noted(const State& s,const std::string& id){return std::find(s.Notes.begin(),s.Notes.end(),id)!=s.Notes.end();}
inline bool AllFlags(const State& s,const std::vector<const char*>& ids){return std::all_of(ids.begin(),ids.end(),[&](const char* f){return Flag(s,f);});}
inline bool Active(unsigned mask,int take){return (mask&(1u<<take))!=0;}
inline State MakeState(int scene=0,bool story=false){
    State s;s.Scene=std::clamp(scene,0,2);s.Story=story;s.Kept=SceneFor(s).InitialKept;const auto& w=WorldFor(s);const auto& a=SceneFor(s).Hunter;
    s.X=s.NoiseX=s.ReturnX=w.Start.X;s.Z=s.NoiseZ=s.ReturnZ=w.Start.Z;
    s.Hunter.X=s.Hunter.TargetX=s.Hunter.LastSeenX=a.Spawn.X;s.Hunter.Z=s.Hunter.TargetZ=s.Hunter.LastSeenZ=a.Spawn.Z;
    s.Hunter.WakeAt=std::string(a.WakeFlag).empty()?a.GraceTime*(story?1.4:1):-1;return s;
}
inline Prop PropId(const std::string& id){if(id=="bridge")return Prop::Bridge;if(id=="lamp")return Prop::Lamp;if(id=="reel")return Prop::Reel;if(id=="mara")return Prop::Mara;return Prop::None;}
inline const char* PropName(Prop id){if(id==Prop::Bridge)return "bridge";if(id==Prop::Lamp)return "lamp";if(id==Prop::Reel)return "reel";if(id==Prop::Mara)return "mara";return "";}
inline PropDefinition ObjectInfo(const State& s,Prop id){auto p=Props[static_cast<std::size_t>(id)];auto at=SceneFor(s).ObjectPositions[static_cast<std::size_t>(id)];p.X=at.X;p.Z=at.Z;return p;}
inline bool Native(const State& s,Prop id,int take){const int i=static_cast<int>(id);return i>0&&i<5&&take>=0&&take<SceneFor(s).TakeCount&&Active(SceneFor(s).NativeMasks[static_cast<std::size_t>(i)],take)&&AllFlags(s,SceneFor(s).ObjectUnlocks[static_cast<std::size_t>(i)])&&std::none_of(SceneFor(s).ObjectRemovals[static_cast<std::size_t>(i)].begin(),SceneFor(s).ObjectRemovals[static_cast<std::size_t>(i)].end(),[&](const char* flag){return Flag(s,flag);});}
inline bool HasObject(const State& s,Prop id,int take,Prop kept){return id!=Prop::None&&(kept==id||Native(s,id,take));}
inline bool HasObject(const State& s,Prop id){return HasObject(s,id,s.Take,s.Kept);}
inline bool OnSet(const State& s,Prop id){return id!=Prop::None&&HasObject(s,id)&&!(s.Kept==id&&Props[static_cast<std::size_t>(id)].Portable);}
inline bool InGap(const State& s,double x,double z){return std::abs(z)<WorldFor(s).GapHalfLength&&std::abs(x)<WorldFor(s).HalfWidth;}
inline bool Bounds(const State& s,double x,double z,double r=Radius){const auto& w=WorldFor(s);return std::isfinite(x)&&std::isfinite(z)&&std::abs(x)<=w.HalfWidth-r+Eps&&std::abs(z)<=w.HalfLength-r+Eps;}
inline double Base(const State& s,double x,double z,double r=Radius){if(!Bounds(s,x,z,r))return -std::numeric_limits<double>::infinity();const auto& w=WorldFor(s);return std::abs(z)>=w.GapHalfLength||(HasObject(s,Prop::Bridge)&&std::abs(x)<=w.BridgeHalfWidth-r+Eps)?0:-std::numeric_limits<double>::infinity();}
inline bool ExitOpen(const State& s){const auto& a=SceneFor(s);return s.Take==a.GoalTake&&(a.Required==Prop::None||s.Kept==a.Required)&&AllFlags(s,a.ExitFlags);}
inline bool Overlaps(const ObstacleDefinition& o,double x,double z,double r){return std::abs(x-o.X)<o.Width/2+r-Eps&&std::abs(z-o.Z)<o.Depth/2+r-Eps;}
inline bool Blocked(const State& s,double x,double z,double y,double h,double r=Radius){
    if(!Bounds(s,x,z,r))return true;
    for(const auto& o:SceneFor(s).Obstacles)if(Active(o.TakeMask,s.Take)&&Overlaps(o,x,z,r)&&y<o.Height-Eps&&y+h>o.MinY+Eps)return true;
    return !ExitOpen(s)&&std::abs(x)<1.42+r&&z<WorldFor(s).ExitZ-.65&&y<3.3;
}
inline double Support(const State& s,double x,double z,double ceiling=std::numeric_limits<double>::infinity(),double r=Radius){
    double floor=Base(s,x,z,r);
    for(const auto& o:SceneFor(s).Obstacles)if(Active(o.TakeMask,s.Take)&&o.MinY<=Eps&&o.Height<=ceiling+Eps&&Overlaps(o,x,z,r))floor=std::max(floor,o.Height);
    return floor;
}
inline bool Walkable(const State& s,double x,double z){return std::isfinite(Base(s,x,z))&&!Blocked(s,x,z,s.Y,Height(s));}
inline bool CanMove(const State& s,double x,double z){return !Blocked(s,x,z,s.Y,Height(s))&&(!s.Grounded||std::isfinite(Base(s,x,z))||std::isfinite(Support(s,x,z,s.Y+.03)));}
inline void Emit(State& s,double v){s.Noise=std::max(s.Noise,std::clamp(v,0.,1.));s.NoiseX=s.X;s.NoiseZ=s.Z;}
inline Mark EditingMark(const State& s){if(!s.Hiding.empty()||s.Dead||!s.Grounded)return Mark::None;const auto& w=WorldFor(s);if(s.Z>w.GapHalfLength&&std::hypot(s.X-w.NearMark.X,s.Z-w.NearMark.Z)<=w.MarkRadius)return Mark::Near;if(SceneFor(s).FarEditingMark&&s.Z<-w.GapHalfLength&&std::hypot(s.X-w.FarMark.X,s.Z-w.FarMark.Z)<=w.MarkRadius)return Mark::Far;return Mark::None;}
inline Result Fail(const State& s,const std::string& reason){return {false,s,reason,"","",""};}
inline Result Pass(const State& s,const std::string& kind="",const std::string& message="",const std::string& content=""){return {true,s,"",kind,message,content};}
inline Result Cut(const State& s,int take){
    if(!Alive(s))return Fail(s,"This scene is no longer active.");if(!s.Hiding.empty())return Fail(s,"Leave your hiding place before making a cut.");
    if(take<0||take>=SceneFor(s).TakeCount)return Fail(s,"That take is not part of this scene.");if(take==s.Take)return Fail(s,"You are already in this take.");if(!s.Grounded)return Fail(s,"Land before changing the take.");
    if(s.Time-s.LastCutAt<2.5)return Fail(s,"Let the film settle before cutting again.");if(EditingMark(s)==Mark::None)return Fail(s,InGap(s,s.X,s.Z)?"Step off the bridge before cutting.":"Stand near a gold editing mark to change takes.");
    State n=s;n.Take=take;n.Cuts++;n.LastCutAt=s.Time;if(!CanMove(n,n.X,n.Z))return Fail(s,"That cut would remove your footing.");Emit(n,1);
    if(n.Hunter.Mode!="dormant"){n.Hunter.Mode="stunned";n.Hunter.StunUntil=s.Time+2.2;n.Hunter.TargetX=n.X;n.Hunter.TargetZ=n.Z;n.Hunter.Path.clear();n.Hunter.PathIndex=0;n.Hunter.Repath=0;}
    return Pass(n,"","The cut buys a moment, but the Cutter heard it.");
}
inline double Distance(const State& s,Prop id){if(id==Prop::None)return std::numeric_limits<double>::infinity();if(id==Prop::Bridge){const auto& w=WorldFor(s);return std::hypot(s.X-std::clamp(s.X,-w.BridgeHalfWidth,w.BridgeHalfWidth),s.Z-std::clamp(s.Z,-w.GapHalfLength,w.GapHalfLength));}const auto o=ObjectInfo(s,id);return std::hypot(s.X-o.X,s.Z-o.Z);}
inline Result Keep(const State& s,Prop id){
    if(!Alive(s))return Fail(s,"This scene is no longer active.");if(!s.Hiding.empty())return Fail(s,"Leave your hiding place before anchoring a prop.");
    const int i=static_cast<int>(id);if(i<1||i>4||SceneFor(s).NativeMasks[static_cast<std::size_t>(i)]==0)return Fail(s,"That prop is not part of this location.");
    if(!OnSet(s,id)&&s.Kept!=id)return Fail(s,"That prop is not available in this take yet.");if(s.Kept!=id&&Distance(s,id)>ObjectInfo(s,id).Reach)return Fail(s,"Walk closer to the prop first.");
    State n=s;n.Kept=s.Kept==id?Prop::None:id;if(s.Kept==Prop::Mara&&n.Kept!=Prop::Mara&&!Native(s,Prop::Mara,s.Take))return Fail(s,"Mara would disappear in this take. Keep her until you both reach the exit.");if(!CanMove(n,n.X,n.Z)||(InGap(n,n.X,n.Z)&&!std::isfinite(Base(n,n.X,n.Z))))return Fail(s,"Step off the bridge before letting it go.");
    if(s.Scene==0&&s.Z<-WorldFor(s).GapHalfLength&&s.Take==1&&n.Kept!=Prop::Bridge)return Fail(s,"Keep the bridge until you leave this location; the far side has no editing mark.");
    Emit(n,.12);return Pass(n,"prop",n.Kept==Prop::Mara?"Mara kept. Choose A at the gold circle, then leave together.":n.Kept!=Prop::None?std::string(ObjectInfo(s,id).Name)+" anchored. It survives the next cut.":"Anchor cleared.");
}
inline bool AtExit(const State& s){return !s.Dead&&s.Hiding.empty()&&s.Grounded&&s.Y<.25&&s.Z<WorldFor(s).ExitZ&&std::abs(s.X)<1.15&&ExitOpen(s);}
inline State Move(const State& s,double dx,double dz){State n=s;if(!Alive(s)||!s.Hiding.empty()||!std::isfinite(dx)||!std::isfinite(dz))return n;const auto& w=WorldFor(s);const double max=std::max(w.HalfLength,w.HalfWidth)*4,len=std::hypot(dx,dz);if(len>max){dx*=max/len;dz*=max/len;}const int count=std::max(1,static_cast<int>(std::ceil(std::hypot(dx,dz)/.09)));for(int i=0;i<count;i++){if(CanMove(n,n.X+dx/count,n.Z))n.X+=dx/count;if(CanMove(n,n.X,n.Z+dz/count))n.Z+=dz/count;}if(AtExit(n))n.Completed=true;return n;}
inline Result Jump(const State& s){if(!Alive(s)||!s.Hiding.empty())return Fail(s,"You cannot jump from here.");if(!s.Grounded)return Fail(s,"You are already in the air.");State n=s;n.VY=JumpVelocity;n.Grounded=false;n.Jumps++;Emit(n,.72);return Pass(n,"jump");}
inline Result Crouch(const State& s,int on=-1){if(!Alive(s))return Fail(s,"This scene is no longer active.");bool wanted=on<0?!s.Crouched:on!=0;if(!s.Hiding.empty()&&!wanted)return Fail(s,"Leave the cabinet before standing up.");if(!wanted&&Blocked(s,s.X,s.Z,s.Y,StandHeight))return Fail(s,"The ceiling is too low. Stay crouched until you clear the passage.");State n=s;n.Crouched=wanted;n.Sprinting=false;return Pass(n,"crouch");}
inline Result ToggleLight(const State& s){if(!Alive(s))return Fail(s,"This scene is no longer active.");if(!s.Hiding.empty())return Fail(s,"Keep your light off while hiding.");State n=s;n.Flashlight=!s.Flashlight;Emit(n,.04);return Pass(n,"flashlight");}
inline const StationDefinition* Station(const State& s,const std::string& id){for(const auto& a:SceneFor(s).Stations)if(id==a.Id)return &a;return nullptr;}
inline bool StationAvailable(const State& s,const StationDefinition& a){return Active(a.TakeMask,s.Take)&&s.Y+Eps>=a.MinPlayerY&&std::hypot(s.X-a.Position.X,s.Z-a.Position.Z)<=a.Reach;}
inline Target NearbyTarget(const State& s){
    if(!Alive(s))return {};if(!s.Hiding.empty())return {"leave",s.Hiding,"Leave the hiding place",0};Target best;
    for(int i=1;i<=4;i++){Prop p=static_cast<Prop>(i);double dist=Distance(s,p);if(p!=s.Kept&&OnSet(s,p)&&dist<=ObjectInfo(s,p).Reach&&dist<best.Distance)best={"prop",PropName(p),p==Prop::Mara?"Keep Mara":std::string("Anchor ")+ObjectInfo(s,p).Name,dist};}
    for(const auto& a:SceneFor(s).Stations)if(StationAvailable(s,a)){double dist=std::hypot(s.X-a.Position.X,s.Z-a.Position.Z);if(dist<best.Distance)best={"station",a.Id,a.Label,dist};}
    for(const auto& a:SceneFor(s).HidingSpots){double dist=std::hypot(s.X-a.Position.X,s.Z-a.Position.Z);if(dist<=a.Reach&&dist<best.Distance)best={"hide",a.Id,a.Label,dist};}return best;
}
inline Prop Nearby(const State& s){if(!Alive(s)||!s.Hiding.empty())return Prop::None;Prop best=Prop::None;double distance=std::numeric_limits<double>::infinity();for(int i=1;i<=4;i++){Prop id=static_cast<Prop>(i);double d=Distance(s,id);if(id!=s.Kept&&OnSet(s,id)&&d<=ObjectInfo(s,id).Reach&&d<distance){best=id;distance=d;}}return best;}
inline Result Solve(const State& s,const std::string& id,const std::vector<int>& values){
    if(!Alive(s)||!s.Hiding.empty())return Fail(s,"You cannot use the mechanism from here.");const auto* a=Station(s,id);if(!a||a->Kind==StationKind::Note||!StationAvailable(s,*a))return Fail(s,"Use the mechanism from nearby in its active take.");if(!AllFlags(s,a->Requires))return Fail(s,"Restore the preceding mechanism first.");if(!a->Grants.empty()&&AllFlags(s,a->Grants))return Pass(s,"solved","This mechanism is already restored.");for(const char* note:a->RequiredNotes)if(!Noted(s,note))return Fail(s,"Collect all three film fragments before editing the ending.");if(a->RequiredProp!=Prop::None&&s.Kept!=a->RequiredProp)return Fail(s,"Keep the film reel from B before playing the ending.");
    if(values.size()!=a->Solution.size())return Fail(s,"Set all three controls before confirming.");for(int v:values){bool allowed=a->Choices.empty()?v>=0&&v<=9:std::any_of(a->Choices.begin(),a->Choices.end(),[&](const ChoiceDefinition& c){return c.Value==v;});if(!allowed)return Fail(s,"Set all three controls before confirming.");}
    State n=s;if(values!=a->Solution){Emit(n,.85);auto r=Fail(n,std::string(a->WrongText).empty()?"That order did not work. Check the instructions and try again.":a->WrongText);r.Kind="wrong";return r;}
    if(!a->Grants.empty()&&AllFlags(n,a->Grants))return Pass(n,"solved","This mechanism is already restored.");for(const char* f:a->Grants)n.Flags[f]=true;if(a->ConsumesProp!=Prop::None&&n.Kept==a->ConsumesProp)n.Kept=Prop::None;Emit(n,.9);const auto& h=SceneFor(s).Hunter;
    if(std::string(h.WakeFlag).size()&&Flag(n,h.WakeFlag)&&n.Hunter.WakeAt<0)n.Hunter.WakeAt=s.Time+h.GraceTime*(n.Story?1.4:1);if(n.Hunter.Mode!="dormant"){n.Hunter.Mode="stunned";n.Hunter.StunUntil=s.Time+3.2;n.Hunter.Path.clear();n.Hunter.PathIndex=0;n.Hunter.Repath=0;}
    return Pass(n,"solved",std::string(a->SuccessText).empty()?"Mechanism restored. Continue to the exit.":a->SuccessText);
}
inline bool LineOfSight(const State& s,double ax,double az,double bx,double bz,double ay=1.7,double by=-1){
    if(by<0)by=s.Y+Height(s);const std::array<double,3> start{{ax,ay,az}},end{{bx,by,bz}};
    for(const auto& o:SceneFor(s).Obstacles){if(!Active(o.TakeMask,s.Take))continue;const std::array<double,3> lo{{o.X-o.Width/2,o.MinY,o.Z-o.Depth/2}},hi{{o.X+o.Width/2,o.Height,o.Z+o.Depth/2}};double enter=0,leave=1;bool hit=true;
        for(std::size_t i=0;i<3;i++){const double delta=end[i]-start[i];if(std::abs(delta)<1e-9){if(start[i]<lo[i]||start[i]>hi[i]){hit=false;break;}}else{double a=(lo[i]-start[i])/delta,b=(hi[i]-start[i])/delta;if(a>b)std::swap(a,b);enter=std::max(enter,a);leave=std::min(leave,b);if(enter>leave){hit=false;break;}}}if(hit&&leave>.001&&enter<.999)return false;
    }return true;
}
inline bool CanSeePlayer(const State& s){const auto& h=s.Hunter;if(!s.Hiding.empty()||s.Dead||h.Mode=="dormant"||h.Mode=="stunned")return false;const double dx=s.X-h.X,dz=s.Z-h.Z,dist=std::hypot(dx,dz),range=std::max(2.8,SceneFor(s).Hunter.VisionRange*(s.Story?.75:1)*(s.Take==1?.72:s.Take==2?.90:1)+(s.Flashlight?2.6:0)-(s.Crouched?1.5:0));if(dist>range||(dist>1.55&&(-std::sin(h.Heading)*dx-std::cos(h.Heading)*dz)/dist<.2))return false;return LineOfSight(s,h.X,h.Z,s.X,s.Z);}
inline Result Interact(const State& s,const std::string& id){
    if(!Alive(s))return Fail(s,"This scene is no longer active.");if(!s.Hiding.empty()){if(id!=s.Hiding&&id!="leave")return Fail(s,"Leave your hiding place first.");State n=s;n.Hiding.clear();n.X=s.ReturnX;n.Z=s.ReturnZ;return Pass(n,"leave","Stay low. Check the corridor before moving.");}
    Prop p=PropId(id);if(p!=Prop::None)return Keep(s,p);
    for(const auto& spot:SceneFor(s).HidingSpots)if(id==spot.Id){if(!s.Grounded||std::hypot(s.X-spot.Position.X,s.Z-spot.Position.Z)>spot.Reach)return Fail(s,"Walk closer to the hiding place.");const bool seen=CanSeePlayer(s)||s.Hunter.SeenHide==id;State n=s;n.Hiding=id;n.ReturnX=s.X;n.ReturnZ=s.Z;n.X=spot.Position.X;n.Z=spot.Position.Z;n.Crouched=true;n.Flashlight=false;n.Noise=0;n.Sprinting=false;
        if(seen&&n.Hunter.Mode!="dormant"&&n.Hunter.Mode!="stunned"){n.Hunter.SeenHide=id;n.Hunter.Mode="investigate";n.Hunter.TargetX=n.X;n.Hunter.TargetZ=n.Z;n.Hunter.Timer=3.2;n.Hunter.Path.clear();n.Hunter.Repath=0;n.Hunter.Alert=1;}return Pass(n,"hide",seen?"It saw you enter. This hiding place will not keep you safe.":"Hidden. Listen for the Cutter to move away.");}
    const auto* a=Station(s,id);if(!a||!StationAvailable(s,*a))return Fail(s,"Move closer to that station in its active take.");if(!AllFlags(s,a->Requires))return Fail(s,"Another mechanism must be restored first.");if(a->Kind==StationKind::Note&&a->RequiredProp!=Prop::None&&s.Kept!=a->RequiredProp&&!Noted(s,id))return Fail(s,std::string(a->PropHint).empty()?"Bring the required prop to inspect this clue.":a->PropHint);State n=s;if(a->Kind==StationKind::Note){if(!Noted(n,id))n.Notes.push_back(id);return Pass(n,"note","Clue added to your journal.",a->Text);}if(!a->Grants.empty()&&AllFlags(s,a->Grants))return Pass(n,"solved","Already working. "+std::string(a->SuccessText));if(a->Kind==StationKind::Switch)return Solve(s,id,{});return Pass(n,a->Kind==StationKind::Code?"code":"sequence","",a->Text);
}
inline bool HunterWalkable(const State& s,double x,double z){return std::isfinite(Base(s,x,z,HunterRadius))&&!Blocked(s,x,z,0,HunterHeight,HunterRadius);}
struct Graph {double X0,Z0;int NX,NZ;std::vector<unsigned char> Pass;};
inline const Graph& GraphFor(const State& s){
    static std::map<std::string,Graph> cache;const std::string key=std::to_string(s.Scene)+":"+std::to_string(s.Take)+":"+std::to_string(HasObject(s,Prop::Bridge))+":"+std::to_string(ExitOpen(s));auto found=cache.find(key);if(found!=cache.end())return found->second;const auto& w=WorldFor(s);Graph g;g.X0=-w.HalfWidth+HunterRadius;g.Z0=-w.HalfLength+HunterRadius;g.NX=static_cast<int>(std::floor((2*w.HalfWidth-2*HunterRadius)/GridCell))+1;g.NZ=static_cast<int>(std::floor((2*w.HalfLength-2*HunterRadius)/GridCell))+1;g.Pass.resize(static_cast<std::size_t>(g.NX*g.NZ));
    for(int z=0;z<g.NZ;z++)for(int x=0;x<g.NX;x++)if(HunterWalkable(s,g.X0+x*GridCell,g.Z0+z*GridCell))g.Pass[static_cast<std::size_t>(z*g.NX+x)]=1;return cache.emplace(key,std::move(g)).first->second;
}
inline int Nearest(const Graph& g,double x,double z){const int ix=std::clamp(static_cast<int>(std::floor((x-g.X0)/GridCell+.5)),0,g.NX-1),iz=std::clamp(static_cast<int>(std::floor((z-g.Z0)/GridCell+.5)),0,g.NZ-1);int best=-1;double distance=std::numeric_limits<double>::infinity();for(int r=0;r<=7;r++){for(int dz=-r;dz<=r;dz++)for(int dx=-r;dx<=r;dx++){if(r&&std::abs(dx)!=r&&std::abs(dz)!=r)continue;int px=ix+dx,pz=iz+dz;if(px<0||px>=g.NX||pz<0||pz>=g.NZ)continue;int n=pz*g.NX+px;if(!g.Pass[static_cast<std::size_t>(n)])continue;double a=g.X0+px*GridCell-x,b=g.Z0+pz*GridCell-z,d2=a*a+b*b;if(d2<distance-Eps){distance=d2;best=n;}}if(best>=0)return best;}return -1;}
inline std::vector<Point> PathTo(const State& s,double x,double z,double tx,double tz){
    const auto& g=GraphFor(s);int a=Nearest(g,x,z),b=Nearest(g,tx,tz);if(a<0||b<0)return {};std::vector<int> prev(g.Pass.size(),-2),queue(g.Pass.size());prev[static_cast<std::size_t>(a)]=-1;queue[0]=a;std::size_t read=0,write=1;
    const int dirs[4][2]={{0,-1},{-1,0},{1,0},{0,1}};while(read<write&&prev[static_cast<std::size_t>(b)]==-2){int n=queue[read++],ix=n%g.NX,iz=n/g.NX;for(const auto& dir:dirs){int px=ix+dir[0],pz=iz+dir[1];if(px<0||px>=g.NX||pz<0||pz>=g.NZ)continue;int k=pz*g.NX+px;if(g.Pass[static_cast<std::size_t>(k)]&&prev[static_cast<std::size_t>(k)]==-2){prev[static_cast<std::size_t>(k)]=n;queue[write++]=k;}}}
    if(prev[static_cast<std::size_t>(b)]==-2)return {};std::vector<Point> path;int p=b;while(p!=a&&p>=0){path.push_back({g.X0+(p%g.NX)*GridCell,g.Z0+(p/g.NX)*GridCell});p=prev[static_cast<std::size_t>(p)];}std::reverse(path.begin(),path.end());if(path.empty())path.push_back({tx,tz});return path;
}
inline void Mode(HunterState& h,const std::string& value){if(h.Mode!=value){h.Mode=value;h.Path.clear();h.PathIndex=0;h.Repath=0;h.Stalled=0;}}
inline void Capture(State& s,const std::string& reason="caught"){if(!s.Dead){s.Dead=true;s.Deaths++;s.CaughtReason=reason;s.Sprinting=false;}}
inline void HunterTick(State& s,double dt){
    auto& h=s.Hunter;const auto& a=SceneFor(s).Hunter;const double speed=s.Story?.72:1;
    if(std::string(a.WakeFlag).size()&&!Flag(s,a.WakeFlag)){h.Mode="dormant";h.Alert=0;return;}
    if(h.WakeAt<0)h.WakeAt=s.Time+a.GraceTime*(s.Story?1.4:1);if(s.Time<h.WakeAt){h.Mode="dormant";h.Alert=0;return;}
    if(h.Mode=="dormant")Mode(h,"patrol");h.NoiseCooldown=std::max(0.,h.NoiseCooldown-dt);h.Repath-=dt;
    if(h.Mode=="stunned"){if(s.Time<h.StunUntil){h.Alert=std::max(0.,h.Alert-dt*.15);return;}Mode(h,"investigate");h.Timer=7;}
    const bool visible=CanSeePlayer(s);if(visible){Mode(h,"chase");h.LastSeenX=s.X;h.LastSeenZ=s.Z;h.TargetX=s.X;h.TargetZ=s.Z;h.LostTime=0;h.Timer=8;h.SeenHide.clear();h.Alert=std::min(1.,h.Alert+dt*1.6);}else if(h.Mode=="chase"){h.LostTime+=dt;if(h.LostTime>.65){Mode(h,"investigate");h.TargetX=h.LastSeenX;h.TargetZ=h.LastSeenZ;h.Timer=8;}}
    const double hearing=a.HearingRange*(s.Story?.85:1)*s.Noise*1.2*(LineOfSight(s,h.X,h.Z,s.NoiseX,s.NoiseZ,1.7,.6)?1:.65);
    if(!visible&&s.Hiding.empty()&&h.NoiseCooldown<=0&&s.Noise>.1&&std::hypot(h.X-s.NoiseX,h.Z-s.NoiseZ)<=hearing){Mode(h,"investigate");h.TargetX=s.NoiseX;h.TargetZ=s.NoiseZ;h.Timer=8;h.NoiseCooldown=.9;h.Alert=std::max(h.Alert,.55);h.Repath=0;}
    if(h.Mode=="patrol"){const auto& route=a.Route;const Point target=route[static_cast<std::size_t>(h.RouteIndex)%route.size()];h.TargetX=target.X;h.TargetZ=target.Z;if(std::hypot(h.X-h.TargetX,h.Z-h.TargetZ)<.8){h.RouteIndex=(h.RouteIndex+1)%static_cast<int>(route.size());h.TargetX=route[static_cast<std::size_t>(h.RouteIndex)].X;h.TargetZ=route[static_cast<std::size_t>(h.RouteIndex)].Z;h.Repath=0;}h.Alert=std::max(0.,h.Alert-dt*.2);}
    if(h.Mode=="search"){h.Timer-=dt;h.Heading+=dt*.55;h.Alert=std::max(.1,h.Alert-dt*.065);if(h.Timer<=0){if(!h.SeenHide.empty()&&s.Hiding==h.SeenHide){Capture(s);return;}h.SeenHide.clear();Mode(h,"patrol");}return;}
    if(h.Repath<=0||h.PathIndex>=static_cast<int>(h.Path.size())){h.Path=PathTo(s,h.X,h.Z,h.TargetX,h.TargetZ);h.PathIndex=0;h.Repath=h.Mode=="chase"?.6:h.Mode=="patrol"?1.7:.9;}
    const Point* point=h.PathIndex<static_cast<int>(h.Path.size())?&h.Path[static_cast<std::size_t>(h.PathIndex)]:nullptr;if(point&&std::hypot(h.X-point->X,h.Z-point->Z)<.16){h.PathIndex++;point=h.PathIndex<static_cast<int>(h.Path.size())?&h.Path[static_cast<std::size_t>(h.PathIndex)]:nullptr;}const double ox=h.X,oz=h.Z;
    if(!std::isfinite(Base(s,h.X,h.Z,HunterRadius))&&std::abs(h.Z)<WorldFor(s).GapHalfLength){const double goal=(h.Z<0?-1:1)*(WorldFor(s).GapHalfLength+.35),dz=std::clamp(goal-h.Z,-a.PatrolSpeed*dt,a.PatrolSpeed*dt);h.Z+=dz;h.Heading=dz<0?0:3.141592653589793;h.Repath=0;}
    else if(point){double dx=point->X-h.X,dz=point->Z-h.Z,len=std::hypot(dx,dz),v=(h.Mode=="chase"?a.ChaseSpeed:a.PatrolSpeed)*speed,amount=std::min(len,v*dt);if(len>Eps){h.Heading=std::atan2(-dx,-dz);const double mx=dx/len*amount,mz=dz/len*amount;if(HunterWalkable(s,h.X+mx,h.Z))h.X+=mx;if(HunterWalkable(s,h.X,h.Z+mz))h.Z+=mz;}}
    h.Stalled=std::hypot(h.X-ox,h.Z-oz)<.002?h.Stalled+dt:0;
    if(h.Mode=="patrol"&&h.Stalled>1.5){h.RouteIndex=(h.RouteIndex+1)%static_cast<int>(a.Route.size());h.Repath=0;h.Stalled=0;}
    if(s.Hiding.empty()&&std::hypot(h.X-s.X,h.Z-s.Z)<.68&&LineOfSight(s,h.X,h.Z,s.X,s.Z)){Capture(s);h.Alert=1;return;}
    if(h.Mode=="investigate"&&(std::hypot(h.X-h.TargetX,h.Z-h.TargetZ)<.8||h.Stalled>1)){Mode(h,"search");h.Timer=h.SeenHide.empty()?7:3.2;}
}
inline void MoveTick(State& s,const Input& input,double dt){
    const double ox=s.X,oz=s.Z;double mx=std::isfinite(input.MoveX)?input.MoveX:0,mz=std::isfinite(input.MoveZ)?input.MoveZ:0,len=std::hypot(mx,mz);if(len>1){mx/=len;mz/=len;}const bool moving=len>.025&&s.Hiding.empty();if(input.Sprint&&moving&&s.Crouched&&!Blocked(s,s.X,s.Z,s.Y,StandHeight))s.Crouched=false;if(s.Stamina<=1)s.Exhausted=true;if(s.Stamina>=22)s.Exhausted=false;s.Sprinting=input.Sprint&&moving&&!s.Crouched&&!s.Exhausted&&s.Stamina>1;
    const double speed=s.Crouched?CreepSpeed:s.Sprinting?SprintSpeed:WalkSpeed;s.Stamina=s.Sprinting?std::max(0.,s.Stamina-(s.Story?8:13)*dt):std::min(100.,s.Stamina+(moving?10:16)*dt);
    if(s.Hiding.empty()){
        if(!s.Grounded){const double oy=s.Y,ov=s.VY;s.VY-=Gravity*dt;double ny=s.Y+s.VY*dt;if(s.VY>0&&Blocked(s,s.X,s.Z,ny,Height(s))){s.VY=0;ny=s.Y;}const double f=Support(s,s.X,s.Z,oy+.02);if(s.VY<=0&&std::isfinite(f)&&ny<=f&&oy>=f-Eps){s.Y=f;s.VY=0;s.Grounded=true;s.LandingCount++;s.LastImpact=std::abs(ov);Emit(s,std::min(.85,.25+s.LastImpact*.07));}else s.Y=ny;}
        if(CanMove(s,s.X+mx*speed*dt,s.Z))s.X+=mx*speed*dt;if(CanMove(s,s.X,s.Z+mz*speed*dt))s.Z+=mz*speed*dt;const double f=Support(s,s.X,s.Z,s.Y+.02);if(s.Grounded&&(!std::isfinite(f)||f<s.Y-.05)){s.Grounded=false;s.VY=0;}if(std::hypot(s.X-ox,s.Z-oz)>Eps)Emit(s,s.Crouched?.065:s.Sprinting?.82:.28);
    }if(s.Y<-1.1)Capture(s,"fall");
}
inline State Step(const State& s,const Input& input={},double dt=0){State n=s;if(!Alive(s)||!std::isfinite(dt)||dt<=0)return n;const double elapsed=std::min(dt,.12);const int count=std::max(1,static_cast<int>(std::ceil(elapsed/.04)));const double slice=elapsed/count;for(int i=0;i<count&&Alive(n);i++){n.Time+=slice;n.Noise*=std::exp(-slice*4.5);MoveTick(n,input,slice);if(!n.Dead)HunterTick(n,slice);if(AtExit(n))n.Completed=true;}return n;}
inline State Retry(const State& s){State n=MakeState(s.Scene,s.Story);n.Flags=s.Flags;n.Notes=s.Notes;n.Kept=s.Kept;n.Cuts=s.Cuts;n.Deaths=s.Deaths;n.Jumps=s.Jumps;const auto& a=SceneFor(s).Hunter;n.Hunter.WakeAt=std::string(a.WakeFlag).size()&&!Flag(n,a.WakeFlag)?-1:12*(n.Story?1.4:1);return n;}
inline int NextHint(const State& s){if(s.Scene==0)return !Flag(s,"power")?(Noted(s,"projection-poster")?1:0):s.Kept!=Prop::Bridge||s.Take!=1?2:3;if(s.Scene==1)return !Flag(s,"drained")?(Noted(s,"valve-note")?1:0):s.Kept!=Prop::Lamp||s.Z>0?2:3;if(Flag(s,"aligned"))return 4;if(!Noted(s,"carrier-note"))return 0;if(!Noted(s,"interval-note")||s.Kept!=Prop::Reel)return 1;return s.Z>0||s.Take!=2?2:3;}
inline std::string ObjectiveText(const State& s){
    if(s.Dead)return s.CaughtReason=="fall"?"The pit swallowed that take. Retry from the checkpoint.":"The Cutter found you. Retry; your solved mechanisms are safe.";if(!s.Hiding.empty())return s.Hunter.SeenHide==s.Hiding?"It saw you enter. Leave before it searches this cabinet.":"Hidden. Listen and wait for the hunt to pass.";
    if(s.Scene==0){if(!Flag(s,"power"))return s.Take!=0?"Choose A at the gold circle to reach the exit power panel.":Noted(s,"projection-poster")?"Power the projector and door release within the 6-unit limit.":"Restore the exit power. Read the wiring diagram on the left.";if(s.Kept!=Prop::Bridge)return s.Take!=0?"Switch back to A and keep its bridge before returning to Blackout.":"Keep the bridge beside the gap. It will stay when the room changes.";if(s.Take!=1)return "Stand on the gold circle and choose B: Blackout.";return "Cross your kept bridge and walk through the green EXIT.";}
    if(s.Scene==1){if(!Flag(s,"drained"))return Noted(s,"valve-note")?"Stop the incoming water, drain the cabinet, then open its latch.":"Crouch through the right service passage for the plumbing instructions.";if(s.Kept!=Prop::Lamp)return "Keep the released lantern on the left in A.";if(s.Z>0)return "Carry the lantern across the bridge in A. Keep it, not the bridge.";if(s.Take!=2)return "At the gold circle across the gap, choose C: Night ward.";return "Carry the lantern to the night exit's battery connector.";}
    if(Flag(s,"aligned")&&Flag(s,"reelLoaded")){if(s.Kept!=Prop::Mara)return "Mara is beside the restored projector in C. Keep her through the final cut.";if(s.Take!=0)return "Keep Mara and choose A at the gold circle. The exit home is there.";return "The missing seconds are restored. Take Mara through the green EXIT.";}
    if(!Noted(s,"carrier-note"))return s.Kept!=Prop::Lamp?"Keep B's backup lantern to power A's inspection lightbox.":"Use your lantern on A's lightbox. Jump onto the left platform.";if(!Noted(s,"interval-note")&&!Flag(s,"aligned"))return "Collect the next film fragment on the right in B.";if(s.Kept!=Prop::Reel)return "Keep the film reel on the right in B.";if(s.Z>0)return "Switch to A and carry the reel across its bridge.";if(s.Take!=2)return "Choose C at the far gold circle to find the last fragment.";if(!Flag(s,"aligned"))return Noted(s,"echo-note")?"Use the editing desk. Arrange the escape scene from beginning to end.":"Collect the last film fragment on the far left.";return "Load the restored reel, then keep Mara through the last cut.";
}
inline bool ValidCheckpoint(const State& s){
    if(s.Scene<0||s.Scene>=3||s.Take<0||s.Take>=SceneFor(s).TakeCount||static_cast<int>(s.Kept)<0||static_cast<int>(s.Kept)>4)return false;
    if(!Bounds(s,s.X,s.Z)||!Bounds(s,s.ReturnX,s.ReturnZ)||!std::isfinite(s.Y)||s.Y<-1.5||s.Y>5||!std::isfinite(s.VY)||std::abs(s.VY)>40||!std::isfinite(s.Stamina)||s.Stamina<0||s.Stamina>100||!std::isfinite(s.Time)||s.Time<0||s.Time>10000000)return false;
    if(s.Cuts<0||s.Cuts>1000000||s.Deaths<0||s.Deaths>1000000||s.Jumps<0||s.Jumps>1000000)return false;if(s.Kept!=Prop::None){const auto i=static_cast<std::size_t>(s.Kept);if(SceneFor(s).NativeMasks[i]==0||!AllFlags(s,SceneFor(s).ObjectUnlocks[i])||std::any_of(SceneFor(s).ObjectRemovals[i].begin(),SceneFor(s).ObjectRemovals[i].end(),[&](const char* flag){return Flag(s,flag);}))return false;}if(s.Scene==2&&Flag(s,"aligned")!=Flag(s,"reelLoaded"))return false;
    for(const auto& pair:s.Flags){bool known=false;for(const auto& a:SceneFor(s).Stations)for(const char* f:a.Grants)if(pair.first==f)known=true;if(!known)return false;}
    for(std::size_t i=0;i<s.Notes.size();i++){const auto* a=Station(s,s.Notes[i]);if(!a||a->Kind!=StationKind::Note||std::find(s.Notes.begin(),s.Notes.begin()+static_cast<std::ptrdiff_t>(i),s.Notes[i])!=s.Notes.begin()+static_cast<std::ptrdiff_t>(i))return false;}
    if(Blocked(s,s.X,s.Z,s.Y,Height(s)))return false;if(s.Grounded){double f=Support(s,s.X,s.Z,s.Y+.03);if(!std::isfinite(f)||std::abs(f-s.Y)>.05)return false;}return true;
}
}
