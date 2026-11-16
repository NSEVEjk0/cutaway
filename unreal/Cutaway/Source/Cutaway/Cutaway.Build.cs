using UnrealBuildTool;
public class Cutaway : ModuleRules
{
    public Cutaway(ReadOnlyTargetRules Target) : base(Target)
    {
        PCHUsage = PCHUsageMode.UseExplicitOrSharedPCHs;
        CppStandard = CppStandardVersion.Cpp20;
        PublicDependencyModuleNames.AddRange(new string[] {"Core","CoreUObject","Engine","InputCore","Json"});
        PrivateDependencyModuleNames.AddRange(new string[] {"Slate","SlateCore","RHI"});
    }
}
