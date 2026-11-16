#include "CutawayGame.h"
#include "GameFramework/PlayerController.h"
#include "Dom/JsonObject.h"
#include "Serialization/JsonSerializer.h"
#include "Serialization/JsonWriter.h"
#include "Misc/EngineVersion.h"
#include "Misc/FileHelper.h"
#include "Misc/Paths.h"
#include "HAL/FileManager.h"

// Observes the real runtime. No commands, state setters, unlocks or network endpoints.
// Shipping builds never write these snapshots, even if a QA flag is supplied.
void ACutawayPawn::WriteQASnapshot()
{
#if !UE_BUILD_SHIPPING
    if(!QaEnabled)return;
    auto Root=MakeShared<FJsonObject>();
    const auto Text=[](const std::string& Value){return FString(UTF8_TO_TCHAR(Value.c_str()));};
    Root->SetStringField(TEXT("schema"),TEXT("cutaway-unreal-observation-v1"));
    Root->SetStringField(TEXT("version"),UTF8_TO_TCHAR(Cutaway::BuildVersion));
    Root->SetStringField(TEXT("puzzlesSha256"),UTF8_TO_TCHAR(Cutaway::ManifestSha256));
    Root->SetStringField(TEXT("engineVersion"),FEngineVersion::Current().ToString());
    Root->SetStringField(TEXT("observedAt"),FDateTime::UtcNow().ToIso8601());
    Root->SetStringField(TEXT("mode"),Finished?TEXT("ending"):Rules.Dead?TEXT("capture"):IsReading()?TEXT("dialog"):Paused?TEXT("pause"):Rules.Completed?TEXT("complete"):Started?TEXT("play"):TEXT("menu"));
    Root->SetNumberField(TEXT("scene"),Rules.Scene);Root->SetNumberField(TEXT("take"),Rules.Take);
    Root->SetStringField(TEXT("kept"),Rules.Kept==Cutaway::Prop::Bridge?TEXT("bridge"):Rules.Kept==Cutaway::Prop::Lamp?TEXT("lamp"):Rules.Kept==Cutaway::Prop::Reel?TEXT("reel"):Rules.Kept==Cutaway::Prop::Mara?TEXT("mara"):TEXT("none"));
    Root->SetNumberField(TEXT("x"),Rules.X);Root->SetNumberField(TEXT("z"),Rules.Z);Root->SetNumberField(TEXT("y"),Rules.Y);
    Root->SetNumberField(TEXT("time"),Rules.Time);Root->SetNumberField(TEXT("stamina"),Rules.Stamina);
    Root->SetNumberField(TEXT("yaw"),ViewYaw);Root->SetNumberField(TEXT("pitch"),ViewPitch);
    Root->SetBoolField(TEXT("grounded"),Rules.Grounded);Root->SetBoolField(TEXT("crouched"),Rules.Crouched);
    Root->SetBoolField(TEXT("sprinting"),Rules.Sprinting);Root->SetBoolField(TEXT("flashlight"),Rules.Flashlight);
    Root->SetBoolField(TEXT("completed"),Rules.Completed);Root->SetBoolField(TEXT("dead"),Rules.Dead);
    Root->SetBoolField(TEXT("story"),Rules.Story);Root->SetBoolField(TEXT("soundMuted"),Muted);
    Root->SetStringField(TEXT("hiding"),Text(Rules.Hiding));
    Root->SetNumberField(TEXT("cuts"),Rules.Cuts);Root->SetNumberField(TEXT("deaths"),Rules.Deaths);
    Root->SetNumberField(TEXT("jumps"),Rules.Jumps);Root->SetNumberField(TEXT("cutFlash"),CutFlash);
    Root->SetStringField(TEXT("objective"),Text(Cutaway::ObjectiveText(Rules)));
    Root->SetStringField(TEXT("message"),MessageTime>0?Message:TEXT(""));
    Root->SetStringField(TEXT("dialogTitle"),DialogTitle);Root->SetStringField(TEXT("dialogText"),DialogText);
    Root->SetStringField(TEXT("activeStation"),Text(ActiveStation));Root->SetStringField(TEXT("activeNote"),Text(ActiveNote));
    Root->SetBoolField(TEXT("playback"),Playback);Root->SetNumberField(TEXT("playbackFrame"),GetPlaybackFrame());
    Root->SetBoolField(TEXT("maraAvailable"),Cutaway::OnSet(Rules,Cutaway::Prop::Mara));
    Root->SetBoolField(TEXT("maraVisible"),Stage&&Stage->HasMaraActor());
    Root->SetBoolField(TEXT("maraFollowing"),Stage&&Stage->HasMaraActor()&&Rules.Kept==Cutaway::Prop::Mara);
    Root->SetNumberField(TEXT("stageComponents"),Stage?Stage->GetPartCount():0);
    Root->SetStringField(TEXT("hunterMode"),Text(Rules.Hunter.Mode));
    const auto Mark=Cutaway::EditingMark(Rules);
    Root->SetStringField(TEXT("editingMark"),Mark==Cutaway::Mark::Near?TEXT("near"):Mark==Cutaway::Mark::Far?TEXT("far"):TEXT("none"));
    const auto Target=Cutaway::NearbyTarget(Rules);Root->SetStringField(TEXT("target"),Text(Target.Id));
    auto Flags=MakeShared<FJsonObject>();for(const auto& Flag:Rules.Flags)Flags->SetBoolField(Text(Flag.first),Flag.second);
    Root->SetObjectField(TEXT("flags"),Flags);
    TArray<TSharedPtr<FJsonValue>> Notes;for(const auto& Note:Rules.Notes)Notes.Add(MakeShared<FJsonValueString>(Text(Note)));
    Root->SetArrayField(TEXT("notes"),Notes);
    TArray<TSharedPtr<FJsonValue>> Entry;for(const auto Value:PuzzleValues)Entry.Add(MakeShared<FJsonValueNumber>(Value));
    Root->SetArrayField(TEXT("puzzleValues"),Entry);
    Root->SetBoolField(TEXT("touchControls"),TouchControls);Root->SetNumberField(TEXT("movementFinger"),MovementFinger);
    Root->SetNumberField(TEXT("lookFinger"),LookFinger);Root->SetNumberField(TEXT("touchX"),TouchMovement.X);
    Root->SetNumberField(TEXT("touchY"),TouchMovement.Y);Root->SetBoolField(TEXT("touchRunning"),TouchRunning);
    int32 Width=0,Height=0;if(auto* Player=Cast<APlayerController>(GetController()))Player->GetViewportSize(Width,Height);
    Root->SetNumberField(TEXT("width"),Width);Root->SetNumberField(TEXT("height"),Height);
    TArray<TSharedPtr<FJsonValue>> Controls;
    if(Width>0&&Height>0)for(const auto& Control:GetUIControls(Width,Height))
    {
        auto Item=MakeShared<FJsonObject>();Item->SetStringField(TEXT("action"),Control.Action.ToString());
        Item->SetStringField(TEXT("label"),Control.Label);Item->SetBoolField(TEXT("enabled"),Control.Enabled);
        Item->SetBoolField(TEXT("active"),Control.Active);Item->SetNumberField(TEXT("x"),Control.Position.X);
        Item->SetNumberField(TEXT("y"),Control.Position.Y);Item->SetNumberField(TEXT("w"),Control.Size.X);
        Item->SetNumberField(TEXT("h"),Control.Size.Y);Controls.Add(MakeShared<FJsonValueObject>(Item));
    }
    Root->SetArrayField(TEXT("controls"),Controls);
    FString Json;auto Writer=TJsonWriterFactory<>::Create(&Json);
    if(!FJsonSerializer::Serialize(Root,Writer))return;
    const FString Folder=FPaths::ProjectSavedDir()/TEXT("CutawayQA");
    IFileManager::Get().MakeDirectory(*Folder,true);
    const FString Temporary=Folder/TEXT("state.json.tmp"),Destination=Folder/TEXT("state.json");
    if(FFileHelper::SaveStringToFile(Json,*Temporary,FFileHelper::EEncodingOptions::ForceUTF8WithoutBOM))
        IFileManager::Get().Move(*Destination,*Temporary,true,true);
#endif
}
