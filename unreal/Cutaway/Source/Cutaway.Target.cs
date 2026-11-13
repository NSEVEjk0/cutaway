using UnrealBuildTool;
using System.Collections.Generic;
public class CutawayTarget : TargetRules
{
    public CutawayTarget(TargetInfo Target) : base(Target)
    {
        Type = TargetType.Game;
        DefaultBuildSettings = BuildSettingsVersion.Latest;
        IncludeOrderVersion = EngineIncludeOrderVersion.Latest;
        ExtraModuleNames.Add("Cutaway");
    }
}
