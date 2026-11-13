#pragma once
#include "GeneratedPuzzles.h"
#include <algorithm>
#include <cmath>

namespace Cutaway {

struct State {
    int Scene=0;
    int Take=0;
    Prop Kept=Prop::None;
    double X=StartX;
    double Z=StartZ;
    int Cuts=0;
    bool Completed=false;
};

struct Result {
    bool Ok;
    State Value;
    const char* Reason;
};

enum class Mark { None, Near, Far };

inline const SceneDefinition& SceneFor(const State& StateValue) {
    return Scenes[static_cast<std::size_t>(std::clamp(StateValue.Scene,0,2))];
}

inline State MakeState(int Scene=0) {
    State Value;
    Value.Scene=std::clamp(Scene,0,2);
    return Value;
}

inline bool Native(const State& Value,Prop Id,int Take) {
    const int Index=static_cast<int>(Id);
    if(Index<1 || Index>3 || Take<0 || Take>=SceneFor(Value).TakeCount) return false;
    return (SceneFor(Value).NativeMasks[static_cast<std::size_t>(Index)]&(1u<<Take))!=0;
}

inline bool HasObject(const State& Value,Prop Id,int Take,Prop Kept) {
    return Kept==Id || Native(Value,Id,Take);
}

inline bool HasObject(const State& Value,Prop Id) {
    return HasObject(Value,Id,Value.Take,Value.Kept);
}

inline bool OnSet(const State& Value,Prop Id) {
    const int Index=static_cast<int>(Id);
    if(Index<1 || Index>3) return false;
    return HasObject(Value,Id) && !(Value.Kept==Id && Props[static_cast<std::size_t>(Index)].Portable);
}

inline bool InGap(double X,double Z) {
    return std::abs(Z)<GapHalfLength && std::abs(X)<HalfWidth;
}

inline bool Walkable(const State& Value,double X,double Z) {
    if(!std::isfinite(X) || !std::isfinite(Z)) return false;
    if(std::abs(X)>HalfWidth || std::abs(Z)>HalfLength) return false;
    if(InGap(X,Z)) return HasObject(Value,Prop::Bridge) && std::abs(X)<=BridgeHalfWidth;
    return true;
}

inline Mark EditingMark(const State& Value) {
    if(Value.Z>GapHalfLength && std::hypot(Value.X,Value.Z-NearMarkZ)<=MarkRadius) return Mark::Near;
    if(SceneFor(Value).FarEditingMark && Value.Z<-GapHalfLength && std::hypot(Value.X,Value.Z-FarMarkZ)<=MarkRadius) return Mark::Far;
    return Mark::None;
}

inline Result Cut(const State& Value,int Take) {
    if(Value.Completed) return {false,Value,"This scene is already complete."};
    if(Take<0 || Take>=SceneFor(Value).TakeCount) return {false,Value,"That take is not part of this scene."};
    if(Take==Value.Take) return {false,Value,"You are already in this take."};
    if(EditingMark(Value)==Mark::None) {
        return {false,Value,InGap(Value.X,Value.Z)?"Step off the bridge before making a cut.":"Stand at a golden editing mark to change takes."};
    }
    State Next=Value;
    Next.Take=Take;
    Next.Cuts++;
    if(!Walkable(Next,Next.X,Next.Z)) return {false,Value,"That cut would remove the floor beneath you."};
    return {true,Next,""};
}

inline double Distance(const State& Value,Prop Id) {
    const int Index=static_cast<int>(Id);
    if(Index<1 || Index>3) return 1.e20;
    if(Id==Prop::Bridge) {
        const double X=std::clamp(Value.X,-0.85,0.85);
        const double Z=std::clamp(Value.Z,-GapHalfLength,GapHalfLength);
        return std::hypot(Value.X-X,Value.Z-Z);
    }
    const auto& Definition=Props[static_cast<std::size_t>(Index)];
    return std::hypot(Value.X-Definition.X,Value.Z-Definition.Z);
}

inline Result Keep(const State& Value,Prop Id) {
    if(Value.Completed) return {false,Value,"This scene is already complete."};
    const int Index=static_cast<int>(Id);
    if(Index<1 || Index>3 || SceneFor(Value).NativeMasks[static_cast<std::size_t>(Index)]==0) return {false,Value,"That prop is not part of this scene."};
    if(!OnSet(Value,Id) && Value.Kept!=Id) return {false,Value,"That prop is not in this take."};
    if(Value.Kept!=Id && Distance(Value,Id)>Props[static_cast<std::size_t>(Index)].Reach) return {false,Value,"Walk closer to that prop first."};
    State Next=Value;
    Next.Kept=Value.Kept==Id?Prop::None:Id;
    if(!Walkable(Next,Next.X,Next.Z)) return {false,Value,"Step off the bridge before letting it go."};
    return {true,Next,""};
}

inline bool ExitOpen(const State& Value) {
    const auto& Scene=SceneFor(Value);
    return Value.Take==Scene.GoalTake && (Scene.Required==Prop::None || Value.Kept==Scene.Required);
}

inline bool AtExit(const State& Value) {
    return Value.Z<ExitZ && std::abs(Value.X)<1.15 && ExitOpen(Value);
}

inline State Move(const State& Value,double DX,double DZ) {
    if(Value.Completed || !std::isfinite(DX) || !std::isfinite(DZ)) return Value;
    State Next=Value;
    const int Steps=std::max(1,static_cast<int>(std::ceil(std::hypot(DX,DZ)/.12)));
    for(int Index=0;Index<Steps;Index++) {
        if(Walkable(Next,Next.X+DX/Steps,Next.Z)) Next.X+=DX/Steps;
        if(Walkable(Next,Next.X,Next.Z+DZ/Steps)) Next.Z+=DZ/Steps;
    }
    if(AtExit(Next)) Next.Completed=true;
    return Next;
}

inline Prop Nearby(const State& Value) {
    Prop Nearest=Prop::None;
    double Best=1.e20;
    for(int Index=1;Index<=3;Index++) {
        const Prop Id=static_cast<Prop>(Index);
        const double D=Distance(Value,Id);
        if(Id!=Value.Kept && OnSet(Value,Id) && D<=Props[static_cast<std::size_t>(Index)].Reach && D<Best) {
            Best=D;
            Nearest=Id;
        }
    }
    return Nearest;
}
}
