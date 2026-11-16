#include "../unreal/Cutaway/Source/Cutaway/Ward13Rules.h"
#include <fstream>
#include <iostream>

using namespace Ward13;
int main(int argc,char** argv){
 if(argc>1&&std::string(argv[1])=="--selftest"){
  int checks=0;auto require=[&](bool value){checks++;if(!value){std::cerr<<"Save check failed: "<<checks<<'\n';std::exit(2);}};
  const State initial=MakeState();require(ValidCheckpoint(initial));require(bool(Load(Serialize(initial))));
  for(int i=0;i<10;i++){State s=initial;const double value=i==0?std::numeric_limits<double>::infinity():i==1?std::numeric_limits<double>::quiet_NaN():1e9;switch(i){case 0:s.X=value;break;case 1:s.Time=value;break;case 2:s.Y=value;break;case 3:s.Stamina=-1;break;case 4:s.Stamina=101;break;case 5:s.NoiseLevel=-1;break;case 6:s.NoiseLevel=2;break;case 7:s.VY=50;break;case 8:s.ReturnX=value; s.ReturnZ=std::numeric_limits<double>::infinity();break;default:s.Deaths=-1;}require(!ValidCheckpoint(s));require(!Load(Serialize(s)));}
  for(const auto& id:FlagNames){State s=initial;s.Flags.erase(id);require(!ValidCheckpoint(s));require(!Load(Serialize(s)));}
  for(const auto& a:Items){State s=initial;s.Items[a.Id]=std::nullopt;require(!ValidCheckpoint(s));s=initial;s.Held=a.Id;require(!ValidCheckpoint(s));s=initial;s.Items[a.Id]=Point3{200,200,0};require(!ValidCheckpoint(s));}
  for(const auto& a:Doors){State s=initial;s.Doors.erase(a.Id);require(!ValidCheckpoint(s));s=initial;s.Doors[a.Id].Amount=2;require(!ValidCheckpoint(s));}
  for(const std::string text:{"","{}","ward13 8","\"cutaway-ward13-v1\" 2 0","\"cutaway-ward13-v1\" 1 -9"})require(!Load(text));
  State s=initial;s.Notes={"invented"};require(!ValidCheckpoint(s));s=initial;s.Flags["freed"]=true;require(!ValidCheckpoint(s));s=initial;s.Completed=true;require(!ValidCheckpoint(s));s=initial;s.Checkpoint="discharge";require(!ValidCheckpoint(s));s=initial;s.Hiding="invented";require(!ValidCheckpoint(s));
  std::cout<<checks<<'\n';return 0;
 }
 if(argc>1&&std::string(argv[1])=="--manifest"){std::cout<<ManifestSha256<<'\n';return 0;}
 std::ifstream file;if(argc>1)file.open(argv[1]);std::istream& input=argc>1?static_cast<std::istream&>(file):std::cin;std::string line;int index=0;
 while(std::getline(input,line)){
  if(line.empty())continue;std::istringstream in(line);std::string action;in>>action;State s;if(!ReadState(in,s)){std::cerr<<"Malformed state "<<index<<'\n';return 3;}Result r=Good(s,"inspect");double yaw=0;
  if(action=="step"){Input controls;double dt;in>>controls.MoveX>>controls.MoveZ>>controls.Sprint>>dt;r.Value=Step(s,controls,dt);}
  else if(action=="interact"){std::string id;in>>std::quoted(id)>>yaw;r=Interact(s,id,yaw);}
  else if(action=="circuits"){std::array<bool,3> values;for(auto&& v:values){bool a;in>>a;v=a;}r=SetCircuits(s,values);}
  else if(action=="splice"){int count;in>>count;std::vector<int> values(count);for(int& value:values)in>>value;r=Splice(s,values);}
  else if(action=="drop"){in>>yaw;r=Drop(s,yaw);}
  else if(action=="throw"){in>>yaw;r=ThrowBottle(s,yaw);}
  else if(action=="crouch")r=ToggleCrouch(s);
  else if(action=="light")r=ToggleLight(s);
  else if(action=="jump")r=Jump(s);
  else if(action=="retry")r.Value=Retry(s);
  else if(action=="save"){const auto n=Load(Serialize(s));if(n)r.Value=*n;else r.Ok=false;}
  else if(action!="inspect"){std::cerr<<"Unknown action "<<action<<'\n';return 4;}
  if(!in){std::cerr<<"Malformed action "<<index<<'\n';return 5;}
  const auto& n=r.Value;std::cout<<r.Ok<<' '<<std::quoted(r.Kind)<<' ';WriteState(std::cout,n);
  std::cout<<SeesPlayer(n)<<' '<<HeardNoise(n)<<' '<<AtExit(n)<<' '<<ValidCheckpoint(n)<<' '<<std::quoted(NearbyTarget(n,yaw).Id)<<' '<<std::quoted(Objective(n).Id)<<'\n';index++;
 }
 return 0;
}
