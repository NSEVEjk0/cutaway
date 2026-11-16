#include "Ward13Game.h"
#include "GameFramework/PlayerController.h"
#include "Camera/CameraComponent.h"
#include "Components/AudioComponent.h"
#include "Sound/SoundWaveProcedural.h"
#include "Dom/JsonObject.h"
#include "Serialization/JsonSerializer.h"
#include "Serialization/JsonWriter.h"
#include "Misc/EngineVersion.h"
#include "Misc/FileHelper.h"
#include "Misc/Paths.h"
#include "Misc/App.h"
#include "HAL/FileManager.h"
#include "EngineGlobals.h"
#if PLATFORM_WASM
#include <emscripten.h>
#include "RHI.h"
#include "DataDrivenShaderPlatformInfo.h"
#endif

// Observe the real engine scene and input. There are no state setters, console
// commands or puzzle unlocks. An explicitly requested Wasm ?qa=1 exposes copied
// observations to its test page. Shipping builds never write QA files.
void AWard13Pawn::Snapshot(){
#if !UE_BUILD_SHIPPING || PLATFORM_WASM
 if(!QA)return;auto root=MakeShared<FJsonObject>();const auto text=[](const std::string& s){return FString(UTF8_TO_TCHAR(s.c_str()));};
 root->SetStringField(TEXT("schema"),TEXT("cutaway-ward13-unreal-observation-v1"));root->SetStringField(TEXT("rulesSchema"),UTF8_TO_TCHAR(Ward13::Schema));root->SetStringField(TEXT("version"),UTF8_TO_TCHAR(Ward13::BuildVersion));root->SetStringField(TEXT("manifestSha256"),UTF8_TO_TCHAR(Ward13::ManifestSha256));root->SetStringField(TEXT("engineVersion"),FEngineVersion::Current().ToString());root->SetStringField(TEXT("pawnClass"),GetClass()->GetName());root->SetBoolField(TEXT("standaloneGame"),FApp::IsGame());root->SetStringField(TEXT("observedAt"),FDateTime::UtcNow().ToIso8601());root->SetStringField(TEXT("mode"),Mode);
 root->SetNumberField(TEXT("frame"),double(GFrameCounter));root->SetNumberField(TEXT("deltaSeconds"),FApp::GetDeltaTime());
 root->SetBoolField(TEXT("persistentSaveAvailable"),PersistentSave);
 root->SetBoolField(TEXT("muted"),Muted);
 root->SetBoolField(TEXT("musicPlaying"),IsValid(Music)&&Music->IsPlaying());
 root->SetBoolField(TEXT("musicVirtualized"),IsValid(Music)&&Music->IsVirtualized());
 int32 activeEffects=0;for(const auto& effect:Effects)if(effect.IsValid()&&effect->IsPlaying())++activeEffects;
 root->SetNumberField(TEXT("activeEffectVoices"),activeEffects);
 root->SetNumberField(TEXT("musicBufferedBytes"),MusicWave?MusicWave->GetAvailableAudioByteCount():0);
#if PLATFORM_WASM
 root->SetStringField(TEXT("shaderPlatform"),FDataDrivenShaderPlatformInfo::GetName(GMaxRHIShaderPlatform).ToString());
#endif
 root->SetNumberField(TEXT("x"),Rules.X);root->SetNumberField(TEXT("z"),Rules.Z);root->SetNumberField(TEXT("y"),Rules.Y);root->SetNumberField(TEXT("time"),Rules.Time);root->SetNumberField(TEXT("stamina"),Rules.Stamina);root->SetNumberField(TEXT("noise"),Rules.NoiseLevel);root->SetNumberField(TEXT("yaw"),-FMath::DegreesToRadians(ViewYaw)-Ward13::Pi/2);root->SetNumberField(TEXT("nativeYawDegrees"),ViewYaw);root->SetNumberField(TEXT("pitch"),FMath::DegreesToRadians(ViewPitch));root->SetBoolField(TEXT("grounded"),Rules.Grounded);root->SetBoolField(TEXT("crouched"),Rules.Crouched);root->SetBoolField(TEXT("sprinting"),Rules.Sprinting);root->SetBoolField(TEXT("exhausted"),Rules.Exhausted);root->SetBoolField(TEXT("flashlight"),Rules.Flashlight);root->SetBoolField(TEXT("dead"),Rules.Dead);root->SetBoolField(TEXT("completed"),Rules.Completed);root->SetStringField(TEXT("difficulty"),Rules.Story?TEXT("story"):TEXT("standard"));root->SetStringField(TEXT("held"),text(Rules.Held));root->SetStringField(TEXT("hiding"),text(Rules.Hiding));root->SetStringField(TEXT("checkpoint"),text(Rules.Checkpoint));root->SetNumberField(TEXT("deaths"),Rules.Deaths);root->SetNumberField(TEXT("jumps"),Rules.Jumps);root->SetNumberField(TEXT("actions"),Rules.Actions);
 auto flags=MakeShared<FJsonObject>();for(const auto& a:Rules.Flags)flags->SetBoolField(text(a.first),a.second);root->SetObjectField(TEXT("flags"),flags);TArray<TSharedPtr<FJsonValue>> notes;for(const auto& a:Rules.Notes)notes.Add(MakeShared<FJsonValueString>(text(a)));root->SetArrayField(TEXT("notes"),notes);TArray<TSharedPtr<FJsonValue>> circuits;for(const bool a:Rules.Circuits)circuits.Add(MakeShared<FJsonValueBoolean>(a));root->SetArrayField(TEXT("circuits"),circuits);
 auto items=MakeShared<FJsonObject>();for(const auto& a:Rules.Items){if(!a.second){items->SetField(text(a.first),MakeShared<FJsonValueNull>());continue;}auto p=MakeShared<FJsonObject>();p->SetNumberField(TEXT("x"),a.second->X);p->SetNumberField(TEXT("z"),a.second->Z);p->SetNumberField(TEXT("y"),a.second->Y);items->SetObjectField(text(a.first),p);}root->SetObjectField(TEXT("items"),items);
 auto doors=MakeShared<FJsonObject>();for(const auto& a:Rules.Doors){auto p=MakeShared<FJsonObject>();p->SetNumberField(TEXT("amount"),a.second.Amount);p->SetBoolField(TEXT("target"),a.second.Target);doors->SetObjectField(text(a.first),p);}root->SetObjectField(TEXT("doors"),doors);
 const auto actor=[](const Ward13::Actor& a){auto p=MakeShared<FJsonObject>();p->SetNumberField(TEXT("x"),a.X);p->SetNumberField(TEXT("z"),a.Z);p->SetNumberField(TEXT("y"),a.Y);p->SetNumberField(TEXT("heading"),a.Heading);p->SetBoolField(TEXT("hidden"),a.Hidden);p->SetBoolField(TEXT("crouched"),a.Crouched);return p;};auto hunter=actor(Rules.Pursuer);hunter->SetStringField(TEXT("mode"),text(Rules.Pursuer.Mode));hunter->SetNumberField(TEXT("hesitation"),Rules.Pursuer.Hesitation);hunter->SetNumberField(TEXT("alert"),Rules.Pursuer.Alert);hunter->SetNumberField(TEXT("targetX"),Rules.Pursuer.TargetX);hunter->SetNumberField(TEXT("targetZ"),Rules.Pursuer.TargetZ);hunter->SetStringField(TEXT("seenHide"),text(Rules.Pursuer.SeenHide));root->SetObjectField(TEXT("hunter"),hunter);if(Rules.Mara)root->SetObjectField(TEXT("mara"),actor(*Rules.Mara));else root->SetField(TEXT("mara"),MakeShared<FJsonValueNull>());root->SetBoolField(TEXT("maraVisible"),Stage&&Stage->MaraVisible());root->SetNumberField(TEXT("stageComponents"),Stage?Stage->ComponentCount():0);
 const auto goal=Ward13::Objective(Rules);root->SetStringField(TEXT("objective"),text(goal.Id));root->SetStringField(TEXT("objectiveText"),text(goal.Text));const auto target=Ward13::NearbyTarget(Rules,-FMath::DegreesToRadians(ViewYaw)-Ward13::Pi/2);root->SetStringField(TEXT("target"),text(target.Id));root->SetStringField(TEXT("dialogTitle"),DialogTitle);root->SetStringField(TEXT("dialogText"),DialogText);root->SetStringField(TEXT("panelMessage"),PanelMessage);root->SetStringField(TEXT("message"),GetMessage());TArray<TSharedPtr<FJsonValue>> entry;for(const int a:FilmOrder)entry.Add(MakeShared<FJsonValueNumber>(a));root->SetArrayField(TEXT("filmOrder"),entry);
 auto controls=MakeShared<FJsonObject>();controls->SetNumberField(TEXT("forward"),ForwardValue);controls->SetNumberField(TEXT("right"),RightValue);controls->SetNumberField(TEXT("touchX"),TouchMovement.X);controls->SetNumberField(TEXT("touchY"),TouchMovement.Y);controls->SetBoolField(TEXT("sprint"),HeldSprint||TouchRunning);controls->SetNumberField(TEXT("movementFinger"),MovementFinger);controls->SetNumberField(TEXT("lookFinger"),LookFinger);root->SetObjectField(TEXT("input"),controls);root->SetBoolField(TEXT("touchControls"),TouchControls);root->SetNumberField(TEXT("brightness"),Brightness);root->SetBoolField(TEXT("reducedMotion"),Reduced);
 int32 w=0,h=0;if(auto* pc=Cast<APlayerController>(GetController()))pc->GetViewportSize(w,h);root->SetNumberField(TEXT("width"),w);root->SetNumberField(TEXT("height"),h);TArray<TSharedPtr<FJsonValue>> buttons;for(const auto& a:Controls(w,h)){auto p=MakeShared<FJsonObject>();p->SetStringField(TEXT("action"),a.Action.ToString());p->SetStringField(TEXT("label"),a.Label);p->SetNumberField(TEXT("x"),a.At.X);p->SetNumberField(TEXT("y"),a.At.Y);p->SetNumberField(TEXT("w"),a.Size.X);p->SetNumberField(TEXT("h"),a.Size.Y);p->SetBoolField(TEXT("enabled"),a.Enabled);buttons.Add(MakeShared<FJsonValueObject>(p));}root->SetArrayField(TEXT("controls"),buttons);
 if(auto* pc=Cast<APlayerController>(GetController())){
  const auto inView=[&](const FVector& position){FVector2D screen;return pc->ProjectWorldLocationToScreen(position,screen,true)&&screen.X>=0&&screen.Y>=0&&screen.X<w&&screen.Y<h;};
  root->SetBoolField(TEXT("heldToolInFrame"),Stage&&Stage->HandVisible()&&inView(Stage->HandPosition()));
  const FVector camera=Camera->GetComponentLocation();root->SetNumberField(TEXT("cameraFieldOfView"),Camera->FieldOfView);
  const bool companion=Rules.Mara&&Stage&&Stage->MaraVisible()&&inView(FVector(Rules.Mara->X*100,Rules.Mara->Z*100,(Rules.Mara->Y+.9)*100))&&Ward13::Sight(Rules,{camera.X/100,camera.Z/100,camera.Y/100},{Rules.Mara->X,Rules.Mara->Y+.9,Rules.Mara->Z});
  root->SetBoolField(TEXT("maraInFrame"),companion);
 }
 FString json;auto writer=TJsonWriterFactory<>::Create(&json);if(!FJsonSerializer::Serialize(root,writer))return;
#if PLATFORM_WASM
 const FTCHARToUTF8 utf8(*json);
 MAIN_THREAD_EM_ASM({const value=UTF8ToString(Number($0));Object.defineProperty(window,"CutawayWard13QA",{value:Object.freeze({state:()=>JSON.parse(value)}),writable:false,configurable:true});},utf8.Get());
#endif
#if !UE_BUILD_SHIPPING
 const auto folder=FPaths::ProjectSavedDir()/TEXT("Ward13QA");IFileManager::Get().MakeDirectory(*folder,true);const auto temp=folder/TEXT("state.json.tmp"),file=folder/TEXT("state.json");if(FFileHelper::SaveStringToFile(json,*temp,FFileHelper::EEncodingOptions::ForceUTF8WithoutBOM))IFileManager::Get().Move(*file,*temp,true,true);
#endif
#endif
}
