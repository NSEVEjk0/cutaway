#include "../unreal/Cutaway/Source/Cutaway/PuzzleRules.h"
#include <iostream>
#include <iomanip>
#include <sstream>
#include <fstream>
#include <stdexcept>

std::string Token(const std::string& s){return s.empty()?"-":s;}
std::string Untoken(const std::string& s){return s=="-"?"":s;}
void Read(std::istream& i,Cutaway::State& s){
 int kept=0;std::string hiding,reason;std::size_t count=0;
 i>>s.Scene>>s.Take>>kept>>s.X>>s.Z>>s.Y>>s.VY>>s.Stamina>>s.Noise>>s.NoiseX>>s.NoiseZ>>s.Time>>s.ReturnX>>s.ReturnZ>>s.LastImpact>>s.LastCutAt;
 i>>s.Cuts>>s.Deaths>>s.Jumps>>s.LandingCount>>s.Completed>>s.Dead>>s.Grounded>>s.Crouched>>s.Flashlight>>s.Sprinting>>s.Exhausted>>s.Story>>hiding>>reason;
 s.Kept=static_cast<Cutaway::Prop>(kept);s.Hiding=Untoken(hiding);s.CaughtReason=Untoken(reason);
 i>>count;for(std::size_t k=0;k<count;k++){std::string id;bool value=false;i>>id>>value;s.Flags[id]=value;}
 i>>count;for(std::size_t k=0;k<count;k++){std::string id;i>>id;s.Notes.push_back(id);}
 auto& h=s.Hunter;std::string seen;
 i>>h.X>>h.Z>>h.Heading>>h.Alert>>h.TargetX>>h.TargetZ>>h.Timer>>h.WakeAt>>h.LastSeenX>>h.LastSeenZ>>h.LostTime>>h.Repath>>h.NoiseCooldown>>h.StunUntil>>h.Stalled>>h.Mode>>seen>>h.RouteIndex>>h.PathIndex;
 h.SeenHide=Untoken(seen);i>>count;for(std::size_t k=0;k<count;k++){Cutaway::Point p;i>>p.X>>p.Z;h.Path.push_back(p);}
}
void Write(const Cutaway::State& s,bool ok){
 std::cout<<std::setprecision(17)<<ok<<' '<<s.Scene<<' '<<s.Take<<' '<<static_cast<int>(s.Kept)<<' '<<s.X<<' '<<s.Z<<' '<<s.Y<<' '<<s.VY<<' '<<s.Stamina<<' '<<s.Noise<<' '<<s.NoiseX<<' '<<s.NoiseZ<<' '<<s.Time<<' '<<s.ReturnX<<' '<<s.ReturnZ<<' '<<s.LastImpact<<' '<<s.LastCutAt<<' ';
 std::cout<<s.Cuts<<' '<<s.Deaths<<' '<<s.Jumps<<' '<<s.LandingCount<<' '<<s.Completed<<' '<<s.Dead<<' '<<s.Grounded<<' '<<s.Crouched<<' '<<s.Flashlight<<' '<<s.Sprinting<<' '<<s.Exhausted<<' '<<s.Story<<' '<<Token(s.Hiding)<<' '<<Token(s.CaughtReason)<<' ';
 std::cout<<s.Flags.size()<<' ';for(const auto& f:s.Flags)std::cout<<f.first<<' '<<f.second<<' ';
 std::cout<<s.Notes.size()<<' ';for(const auto& n:s.Notes)std::cout<<n<<' ';
 const auto& h=s.Hunter;std::cout<<h.X<<' '<<h.Z<<' '<<h.Heading<<' '<<h.Alert<<' '<<h.TargetX<<' '<<h.TargetZ<<' '<<h.Timer<<' '<<h.WakeAt<<' '<<h.LastSeenX<<' '<<h.LastSeenZ<<' '<<h.LostTime<<' '<<h.Repath<<' '<<h.NoiseCooldown<<' '<<h.StunUntil<<' '<<h.Stalled<<' '<<h.Mode<<' '<<Token(h.SeenHide)<<' '<<h.RouteIndex<<' '<<h.PathIndex<<' '<<h.Path.size()<<' ';for(const auto& p:h.Path)std::cout<<p.X<<' '<<p.Z<<' ';
 std::cout<<Cutaway::ExitOpen(s)<<' '<<static_cast<int>(Cutaway::EditingMark(s))<<' '<<Cutaway::CanSeePlayer(s)<<' '<<Cutaway::NextHint(s)<<' '<<Token(Cutaway::NearbyTarget(s).Id)<<' '<<Cutaway::ValidCheckpoint(s)<<'\n';
}
int CheckpointSelfTests(){
 int count=0;
 const auto check=[&](const Cutaway::State& s,bool expected){if(Cutaway::ValidCheckpoint(s)!=expected)throw std::runtime_error("Native checkpoint validation failed");count++;};
 for(int scene=0;scene<3;scene++)check(Cutaway::MakeState(scene),true);
 auto base=Cutaway::MakeState();
 auto s=base;s.Scene=-1;check(s,false);s=base;s.Scene=99;check(s,false);
 s=base;s.Take=2;check(s,false);s=base;s.Kept=static_cast<Cutaway::Prop>(99);check(s,false);
 s=base;s.Kept=Cutaway::Prop::Lamp;check(s,false);
 s=base;s.X=1000;check(s,false);s=base;s.Z=std::numeric_limits<double>::quiet_NaN();check(s,false);
 s=base;s.Stamina=-1;check(s,false);s=base;s.Stamina=101;check(s,false);
 s=base;s.Time=std::numeric_limits<double>::quiet_NaN();check(s,false);
 s=base;s.Time=10000001;check(s,false);s=base;s.Cuts=1000001;check(s,false);
 s=base;s.Flags["unknown"]=true;check(s,false);
 s=base;s.Notes={"unknown"};check(s,false);
 s=base;s.Notes={"projection-poster","projection-poster"};check(s,false);
 s=base;s.X=-3.4;s.Z=-4.2;check(s,false);
 s=base;s.Take=1;s.Z=0;check(s,false);
 s=Cutaway::MakeState(1);s.Crouched=true;s.X=6.6;s.Z=10.4;check(s,true);s.Crouched=false;check(s,false);
 s=Cutaway::MakeState(2);s.X=-6.8;s.Z=9.4;s.Y=.7;check(s,true);s.Y=0;check(s,false);
 s=Cutaway::MakeState(2);s.Kept=Cutaway::Prop::Mara;check(s,false);
 s.Flags["aligned"]=true;check(s,false);s.Flags["reelLoaded"]=true;check(s,true);
 s.Kept=Cutaway::Prop::Reel;check(s,false);s.Kept=Cutaway::Prop::None;check(s,true);
 s=Cutaway::MakeState(2);s.Flags["reelLoaded"]=true;check(s,false);
 return count;
}
int main(int argc,char** argv){
 if(argc>1&&std::string(argv[1])=="--selftest"){std::cout<<CheckpointSelfTests()<<"\n";return 0;}
 std::ifstream file;if(argc>1)file.open(argv[1]);std::istream& input=argc>1?static_cast<std::istream&>(file):std::cin;if(argc>1&&!file)return 3;std::string line;
 while(std::getline(input,line)){
  std::istringstream in(line);std::string command;Cutaway::State s;in>>command;Read(in,s);if(!in)return 4;bool ok=true;
  if(command=="cut"){int take=0;in>>take;auto r=Cutaway::Cut(s,take);ok=r.Ok;s=r.Value;}
  else if(command=="keep"){int id=0;in>>id;auto r=Cutaway::Keep(s,static_cast<Cutaway::Prop>(id));ok=r.Ok;s=r.Value;}
  else if(command=="move"){double x=0,z=0;in>>x>>z;s=Cutaway::Move(s,x,z);}
  else if(command=="step"){Cutaway::Input move;double dt=0;in>>move.MoveX>>move.MoveZ>>move.Sprint>>dt;s=Cutaway::Step(s,move,dt);}
  else if(command=="jump"){auto r=Cutaway::Jump(s);ok=r.Ok;s=r.Value;}
  else if(command=="crouch"){int on=-1;in>>on;auto r=Cutaway::Crouch(s,on);ok=r.Ok;s=r.Value;}
  else if(command=="light"){auto r=Cutaway::ToggleLight(s);ok=r.Ok;s=r.Value;}
  else if(command=="interact"){std::string id;in>>id;auto r=Cutaway::Interact(s,id);ok=r.Ok;s=r.Value;}
  else if(command=="solve"){std::string id;std::size_t count=0;in>>id>>count;std::vector<int> values(count);for(int& v:values)in>>v;auto r=Cutaway::Solve(s,id,values);ok=r.Ok;s=r.Value;}
  else if(command=="retry")s=Cutaway::Retry(s);
  else if(command!="inspect")return 2;
  Write(s,ok);
 }return 0;
}
