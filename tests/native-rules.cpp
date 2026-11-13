#include "../unreal/Cutaway/Source/Cutaway/PuzzleRules.h"
#include <iostream>
#include <iomanip>
#include <sstream>
#include <string>
#include <fstream>

int main(int ArgCount,char** Args) {
    std::ifstream File;
    if(ArgCount>1) File.open(Args[1]);
    std::istream& Stream=ArgCount>1?static_cast<std::istream&>(File):std::cin;
    if(ArgCount>1&&!File) return 3;
    std::string Line;
    while(std::getline(Stream,Line)) {
        std::istringstream Input(Line);
        std::string Command;
        Cutaway::State State;
        int Kept=0;
        Input>>Command>>State.Scene>>State.Take>>Kept>>State.X>>State.Z>>State.Cuts>>State.Completed;
        State.Kept=static_cast<Cutaway::Prop>(Kept);
        bool Ok=true;
        if(Command=="cut") {int Take=0;Input>>Take;auto Result=Cutaway::Cut(State,Take);Ok=Result.Ok;State=Result.Value;}
        else if(Command=="keep") {int Id=0;Input>>Id;auto Result=Cutaway::Keep(State,static_cast<Cutaway::Prop>(Id));Ok=Result.Ok;State=Result.Value;}
        else if(Command=="move") {double DX=0,DZ=0;Input>>DX>>DZ;State=Cutaway::Move(State,DX,DZ);}
        else if(Command!="inspect") return 2;
        std::cout<<std::setprecision(17)<<"{\"ok\":"<<(Ok?"true":"false")
          <<",\"scene\":"<<State.Scene<<",\"take\":"<<State.Take<<",\"kept\":"<<static_cast<int>(State.Kept)
          <<",\"x\":"<<State.X<<",\"z\":"<<State.Z<<",\"cuts\":"<<State.Cuts
          <<",\"completed\":"<<(State.Completed?"true":"false")
          <<",\"exitOpen\":"<<(Cutaway::ExitOpen(State)?"true":"false")
          <<",\"mark\":"<<static_cast<int>(Cutaway::EditingMark(State))<<"}\n";
    }
    return 0;
}
