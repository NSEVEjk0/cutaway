#include "Ward13Game.h"
#include "Camera/CameraComponent.h"
#include "Components/SceneComponent.h"
#include "Components/SpotLightComponent.h"
#include "Components/AudioComponent.h"
#include "Components/InputComponent.h"
#include "GameFramework/PlayerController.h"
#include "Kismet/GameplayStatics.h"
#include "Sound/SoundWaveProcedural.h"
#include "Misc/CommandLine.h"
#include "Misc/Parse.h"
#include "Misc/CoreDelegates.h"
#include "HAL/PlatformTime.h"
#include "Engine/World.h"
#include "Dom/JsonObject.h"
#include "Serialization/JsonSerializer.h"
#include "Serialization/JsonWriter.h"
#if PLATFORM_WASM
#include <emscripten.h>
#endif

namespace {
FString Text(const std::string& s){return UTF8_TO_TCHAR(s.c_str());}
FVector At(double x,double z,double y){return FVector(x*100,z*100,y*100);}
const TCHAR* SaveSlot=TEXT("CutawayWard13Progress");
const TCHAR* FilmName(int v){return v==0?TEXT("SILENCE"):v==1?TEXT("RELEASE"):TEXT("EVACUATE");}

UWard13SaveGame* LoadWardSave(){
#if PLATFORM_WASM
 // The preview mounts /UnrealGame/Saved while the project saves below
 // /Cutaway/Saved. Keep this game's bounded, validated checkpoint in browser
 // storage so it also survives reloads when the platform's file mount differs.
 constexpr int32 MaxWebSaveBytes=131072;
 const int32 length=MAIN_THREAD_EM_ASM_INT({
  try{
   const value=localStorage.getItem('cutaway-ward13-unreal-save-v1');
   if(!value||value.length>$0)return 0;
   const count=new TextEncoder().encode(value).length+1;
   return count<=$0?count:0;
  }catch{return 0;}
 },MaxWebSaveBytes);
 if(length>0){
  TArray<char> bytes;bytes.SetNumZeroed(length);
  const bool copied=MAIN_THREAD_EM_ASM_INT({
   try{
    const value=localStorage.getItem('cutaway-ward13-unreal-save-v1');
    if(!value)return 0;
    const bytes=new TextEncoder().encode(value);
    const at=Number($0);const count=Number($1);
    if(bytes.length+1>count)return 0;
    HEAPU8.set(bytes,at);HEAPU8[at+bytes.length]=0;return 1;
   }catch{return 0;}
  },bytes.GetData(),length)!=0;
  TSharedPtr<FJsonObject> value;
  if(copied&&FJsonSerializer::Deserialize(TJsonReaderFactory<>::Create(FString(UTF8_TO_TCHAR(bytes.GetData()))),value)&&value){
   FString schema,data;bool muted=false,story=false,reduced=false;double brightness=1;
   if(value->TryGetStringField(TEXT("schema"),schema)&&schema==TEXT("cutaway-ward13-unreal-save-v1")
      &&value->TryGetStringField(TEXT("data"),data)&&data.Len()<=100000
      &&value->TryGetBoolField(TEXT("muted"),muted)&&value->TryGetBoolField(TEXT("story"),story)
      &&value->TryGetBoolField(TEXT("reducedMotion"),reduced)&&value->TryGetNumberField(TEXT("brightness"),brightness)
      &&FMath::IsFinite(brightness)&&brightness>=.8&&brightness<=1.6
      &&Ward13::Load(TCHAR_TO_UTF8(*data))){
    auto* save=NewObject<UWard13SaveGame>();save->Data=data;save->Muted=muted;save->Story=story;
    save->ReducedMotion=reduced;save->Brightness=float(brightness);return save;
   }
  }
 }
#endif
 return Cast<UWard13SaveGame>(UGameplayStatics::LoadGameFromSlot(SaveSlot,0));
}

bool StoreWardSave(UWard13SaveGame* save){
#if PLATFORM_WASM
 auto value=MakeShared<FJsonObject>();value->SetStringField(TEXT("schema"),TEXT("cutaway-ward13-unreal-save-v1"));
 value->SetStringField(TEXT("data"),save->Data);value->SetBoolField(TEXT("muted"),save->Muted);
 value->SetBoolField(TEXT("story"),save->Story);value->SetBoolField(TEXT("reducedMotion"),save->ReducedMotion);
 value->SetNumberField(TEXT("brightness"),save->Brightness);
 FString json;if(!FJsonSerializer::Serialize(value,TJsonWriterFactory<>::Create(&json)))return false;
 const FTCHARToUTF8 bytes(*json);if(bytes.Length()>=131072)return false;
 return MAIN_THREAD_EM_ASM_INT({
  try{localStorage.setItem('cutaway-ward13-unreal-save-v1',UTF8ToString(Number($0)));return 1;}
  catch{return 0;}
 },bytes.Get())!=0;
#else
 return UGameplayStatics::SaveGameToSlot(save,SaveSlot,0);
#endif
}
}
AWard13GameMode::AWard13GameMode(){DefaultPawnClass=AWard13Pawn::StaticClass();HUDClass=AWard13HUD::StaticClass();}
AWard13Pawn::AWard13Pawn(){
 PrimaryActorTick.bCanEverTick=true;RootComponent=CreateDefaultSubobject<USceneComponent>(TEXT("PlayerRoot"));Camera=CreateDefaultSubobject<UCameraComponent>(TEXT("View"));Camera->SetupAttachment(RootComponent);Camera->SetFieldOfView(90);Camera->SetRelativeLocation(FVector(0,0,166));Camera->PostProcessBlendWeight=1;Camera->PostProcessSettings.bOverride_VignetteIntensity=true;Camera->PostProcessSettings.VignetteIntensity=.25f;Camera->PostProcessSettings.bOverride_MotionBlurAmount=true;Camera->PostProcessSettings.MotionBlurAmount=0;Camera->PostProcessSettings.bOverride_BloomIntensity=true;Camera->PostProcessSettings.BloomIntensity=.22f;
 Flashlight=CreateDefaultSubobject<USpotLightComponent>(TEXT("Flashlight"));Flashlight->SetupAttachment(Camera);Flashlight->SetRelativeLocation(FVector(12,12,-12));Flashlight->SetIntensity(3600);Flashlight->SetAttenuationRadius(1600);Flashlight->SetInnerConeAngle(20);Flashlight->SetOuterConeAngle(34);Flashlight->SetLightColor(FLinearColor(1,.9,.73));Flashlight->SetCastShadows(true);Rules=Ward13::MakeState();
}
void AWard13Pawn::BeginPlay(){
 Super::BeginPlay();QA=FParse::Param(FCommandLine::Get(),TEXT("CutawayQA"));TouchControls=PLATFORM_ANDROID||PLATFORM_IOS||FParse::Param(FCommandLine::Get(),TEXT("CutawayTouch"));
#if PLATFORM_WASM
 TouchControls=TouchControls||MAIN_THREAD_EM_ASM_INT({return typeof window!=="undefined"&&window.matchMedia("(pointer: coarse)").matches?1:0;})!=0;
 QA=QA||MAIN_THREAD_EM_ASM_INT({return new URLSearchParams(window.location.search).get("qa")==="1"?1:0;})!=0;
  InstallWebInput();
#endif
 Flashlight->SetCastShadows(!TouchControls);
 if(auto* save=LoadWardSave()){if(save->Version==1){SavedState=Ward13::Load(TCHAR_TO_UTF8(*save->Data));if(SavedState&&!SavedState->Completed)Rules=*SavedState;Muted=save->Muted;Rules.Story=save->Story;Reduced=save->ReducedMotion;Brightness=FMath::Clamp(save->Brightness,.8f,1.6f);}}
 SaveInitialized=true;
 Stage=GetWorld()->SpawnActor<AWard13Stage>();Stage->Build(TouchControls,Camera);FCoreDelegates::ApplicationWillDeactivateDelegate.AddUObject(this,&AWard13Pawn::OnDeactivate);FCoreDelegates::ApplicationWillEnterBackgroundDelegate.AddUObject(this,&AWard13Pawn::OnDeactivate);Pose(0);Stage->Render(Rules,Mode,0,Reduced);InputMode();Snapshot();
}
void AWard13Pawn::EndPlay(const EEndPlayReason::Type reason){Save();if(IsValid(Music)){Music->Stop();Music->DestroyComponent();}for(const auto& effect:Effects)if(auto* audio=effect.Get())audio->Stop();Effects.Empty();FCoreDelegates::ApplicationWillDeactivateDelegate.RemoveAll(this);FCoreDelegates::ApplicationWillEnterBackgroundDelegate.RemoveAll(this);Super::EndPlay(reason);}
void AWard13Pawn::SetupPlayerInputComponent(UInputComponent* input){
 Super::SetupPlayerInputComponent(input);input->BindAxis(TEXT("MoveForward"),this,&AWard13Pawn::MoveForward);input->BindAxis(TEXT("MoveRight"),this,&AWard13Pawn::MoveRight);input->BindAxis(TEXT("Turn"),this,&AWard13Pawn::Turn);input->BindAxis(TEXT("LookUp"),this,&AWard13Pawn::Look);input->BindAxis(TEXT("TurnKeys"),this,&AWard13Pawn::TurnKeys);
 input->BindAction(TEXT("Interact"),IE_Pressed,this,&AWard13Pawn::Use);input->BindAction(TEXT("Drop"),IE_Pressed,this,&AWard13Pawn::Drop);input->BindAction(TEXT("Cut"),IE_Pressed,this,&AWard13Pawn::Throw);input->BindAction(TEXT("Jump"),IE_Pressed,this,&AWard13Pawn::Jump);input->BindAction(TEXT("Crouch"),IE_Pressed,this,&AWard13Pawn::Crouch);input->BindAction(TEXT("Flashlight"),IE_Pressed,this,&AWard13Pawn::Light);input->BindAction(TEXT("Sprint"),IE_Pressed,this,&AWard13Pawn::SprintOn);input->BindAction(TEXT("Sprint"),IE_Released,this,&AWard13Pawn::SprintOff);input->BindAction(TEXT("Enter"),IE_Pressed,this,&AWard13Pawn::Enter);input->BindAction(TEXT("Pause"),IE_Pressed,this,&AWard13Pawn::Pause);input->BindAction(TEXT("Restart"),IE_Pressed,this,&AWard13Pawn::RestartChapter);input->BindAction(TEXT("Hint"),IE_Pressed,this,&AWard13Pawn::Hint);input->BindAction(TEXT("Journal"),IE_Pressed,this,&AWard13Pawn::Journal);input->BindAction(TEXT("Mute"),IE_Pressed,this,&AWard13Pawn::Mute);input->BindAction(TEXT("StoryMode"),IE_Pressed,this,&AWard13Pawn::Story);input->BindAction(TEXT("Click"),IE_Pressed,this,&AWard13Pawn::Click);input->BindAction(TEXT("TakeA"),IE_Pressed,this,&AWard13Pawn::One);input->BindAction(TEXT("TakeB"),IE_Pressed,this,&AWard13Pawn::Two);input->BindAction(TEXT("TakeC"),IE_Pressed,this,&AWard13Pawn::Three);input->BindAction(TEXT("ClearEntry"),IE_Pressed,this,&AWard13Pawn::Undo);input->BindTouch(IE_Pressed,this,&AWard13Pawn::TouchPressed);input->BindTouch(IE_Repeat,this,&AWard13Pawn::TouchMoved);input->BindTouch(IE_Released,this,&AWard13Pawn::TouchReleased);
}
void AWard13Pawn::MoveForward(float v){if(SuppressForward){if(FMath::Abs(v)<.001f)SuppressForward=false;ForwardValue=0;return;}ForwardValue=Mode==TEXT("play")?v:0;}
void AWard13Pawn::MoveRight(float v){if(SuppressRight){if(FMath::Abs(v)<.001f)SuppressRight=false;RightValue=0;return;}RightValue=Mode==TEXT("play")?v:0;}
void AWard13Pawn::TurnKeys(float v){if(SuppressTurn){if(FMath::Abs(v)<.001f)SuppressTurn=false;KeyTurn=0;return;}KeyTurn=Mode==TEXT("play")?v:0;}
void AWard13Pawn::Turn(float v){
 if(Mode!=TEXT("play")||FPlatformTime::Seconds()<=MouseAfter||!FMath::IsFinite(v)||FMath::Abs(v)<.001f)return;
#if PLATFORM_WASM
 // Pointer capture can report the cursor's initial reposition as a large delta.
 if(MouseBaselineX){MouseBaselineX=false;int32 w=0,h=0;if(auto* pc=Cast<APlayerController>(GetController()))pc->GetViewportSize(w,h);if(w>0&&FMath::Abs(v)>w*.35f)return;}
#endif
 ViewYaw+=v*.18f;
}
void AWard13Pawn::Look(float v){
 if(Mode!=TEXT("play")||FPlatformTime::Seconds()<=MouseAfter||!FMath::IsFinite(v)||FMath::Abs(v)<.001f)return;
#if PLATFORM_WASM
 if(MouseBaselineY){MouseBaselineY=false;int32 w=0,h=0;if(auto* pc=Cast<APlayerController>(GetController()))pc->GetViewportSize(w,h);if(h>0&&FMath::Abs(v)>h*.35f)return;}
#endif
 ViewPitch=FMath::Clamp(ViewPitch+v*.15f,-67.f,60.f);
}
void AWard13Pawn::ResetControls(){
 if(auto* pc=Cast<APlayerController>(GetController())){SuppressForward=pc->IsInputKeyDown(EKeys::W)||pc->IsInputKeyDown(EKeys::S)||pc->IsInputKeyDown(EKeys::Up)||pc->IsInputKeyDown(EKeys::Down);SuppressRight=pc->IsInputKeyDown(EKeys::A)||pc->IsInputKeyDown(EKeys::D);SuppressTurn=pc->IsInputKeyDown(EKeys::Left)||pc->IsInputKeyDown(EKeys::Right);}ForwardValue=RightValue=KeyTurn=0;HeldSprint=TouchRunning=false;MovementFinger=LookFinger=INDEX_NONE;TouchMovement=FVector2D::ZeroVector;ReleaseButtons.Empty();ReleaseOrigins.Empty();MouseBaselineX=MouseBaselineY=true;MouseAfter=FPlatformTime::Seconds()+.15;
}
void AWard13Pawn::SetMode(const FString& value){Mode=value;if(value!=TEXT("play"))ResetControls();InputMode();}
void AWard13Pawn::InputMode(){
 if(auto* pc=Cast<APlayerController>(GetController())){
  const bool cursor=Mode!=TEXT("play")||TouchControls;
#if PLATFORM_WASM
  if(WebInputMode!=Mode){
   WebInputMode=Mode;
   MAIN_THREAD_EM_ASM({
    const input=window.__cutawayWard13Pointer;
    if(input){input.pending.length=0;input.accept=!!$0;}
    // SetInputMode releases capture through Unreal, which marks its own lock loss.
   },cursor?1:0);
  }
#endif
  if(CursorVisible==cursor&&pc->bShowMouseCursor==cursor)return;
  CursorVisible=cursor;pc->bShowMouseCursor=cursor;
  if(cursor){FInputModeGameAndUI mode;mode.SetHideCursorDuringCapture(false);mode.SetLockMouseToViewportBehavior(EMouseLockMode::DoNotLock);pc->SetInputMode(mode);}
  else{FInputModeGameOnly mode;mode.SetConsumeCaptureMouseDown(false);pc->SetInputMode(mode);}
 }
}
void AWard13Pawn::OnDeactivate(){ResetControls();Save();if(Mode==TEXT("play"))Pause();}
void AWard13Pawn::Tell(const FString& text,float seconds){Message=text;MessageTime=seconds;}
void AWard13Pawn::Save(){
 // Startup and world teardown can request a save before this pawn restores
 // its checkpoint. Never replace an existing save with uninitialized rules.
 if(!SaveInitialized)return;
 auto* save=Cast<UWard13SaveGame>(UGameplayStatics::CreateSaveGameObject(UWard13SaveGame::StaticClass()));if(!save)return;save->Data=Text(Ward13::Serialize(Rules));save->Muted=Muted;save->Story=Rules.Story;save->ReducedMotion=Reduced;save->Brightness=Brightness;
 const bool wasAvailable=PersistentSave;PersistentSave=StoreWardSave(save);SavedState=Ward13::Load(Ward13::Serialize(Rules));
 if(wasAvailable&&!PersistentSave)Tell(TEXT("This device couldn't save progress. Keep the game open; checkpoints still work in this session."),8);
}
void AWard13Pawn::Start(bool fresh){
 const bool story=Rules.Story;Rules=!fresh&&SavedState&&!SavedState->Completed?Ward13::Retry(*SavedState):Ward13::MakeState(story);Rules.Story=story;Started=true;ViewYaw=-90;ViewPitch=-5;EyeHeight=166;FilmOrder.clear();PanelMessage.Empty();DialogText.Empty();ResetControls();SetMode(TEXT("play"));StartMusic();Save();
 Tell(!PersistentSave?TEXT("This device couldn't save progress. Keep the game open; checkpoints still work in this session."):Ward13::Flag(Rules,"pried")?TEXT("Checkpoint restored. Your tools, clues and repairs are saved."):TEXT("Mara is in Observation 13. Find the pry bar beside your bed."),6);
}
void AWard13Pawn::Retry(){Rules=Ward13::Retry(Rules);ViewYaw=-90;ViewPitch=-5;ResetControls();SetMode(TEXT("play"));Save();Tell(TEXT("Checkpoint restored. Listen before moving."));}
void AWard13Pawn::RestartChapter(){Start(true);}
void AWard13Pawn::Title(){Save();SetMode(TEXT("menu"));Started=false;DialogText.Empty();}
void AWard13Pawn::Dialog(const FString& kind,const FString& title,const FString& text){if(Mode==TEXT("play")||Mode==TEXT("menu")||Mode==TEXT("pause"))ReturnMode=Mode;DialogTitle=title;DialogText=text;PanelMessage.Empty();SetMode(kind);}
void AWard13Pawn::Close(){const FString target=ReturnMode;DialogText.Empty();PanelMessage.Empty();FilmOrder.clear();SetMode(target);}
void AWard13Pawn::Apply(const Ward13::Result& result){Rules=result.Value;Tell(Text(result.Ok?result.Message:result.Reason));if(!result.Ok)Tone(82,.12f,.10f);else if(result.Kind=="pry"||result.Kind=="door"||result.Kind=="cut-chain"||result.Kind=="throw")Tone(125,.15f,.14f);else if(result.Kind=="rescue"||result.Kind=="restored")Tone(330,.35f,.16f);else Tone(210,.07f,.04f);Save();}
void AWard13Pawn::Use(){
 if(Mode!=TEXT("play"))return;const double yaw=-FMath::DegreesToRadians(ViewYaw)-Ward13::Pi/2;const auto target=Ward13::NearbyTarget(Rules,yaw);if(!target)return;const auto result=Ward13::Interact(Rules,target.Id,yaw);Apply(result);if(!result.Ok)return;
 if(result.Kind=="note"){const auto* note=Ward13::Find(Ward13::Notes,result.NoteId);Dialog(TEXT("note"),note?UTF8_TO_TCHAR(note->Title):TEXT("Mara"),note?UTF8_TO_TCHAR(note->Text):Ward13::Flag(Rules,"filmRestored")?TEXT("The ambulance court is through discharge. Please wait if I fall behind."):TEXT("Find SILENCE in sterilization and EVACUATE in records. I kept RELEASE. Put us back in the ending."));}
 else if(result.Kind=="power"){PowerValues=Rules.Circuits;Dialog(TEXT("power"),TEXT("Emergency circuits."),TEXT("Power sterilization. Silence the ward alarm before rescue. Main lights are optional. Keep the supply within 6 A."));}
 else if(result.Kind=="film"){if(Ward13::Flag(Rules,"filmRestored")){Tell(TEXT("The complete film is playing. Bring Mara through discharge."));return;}FilmOrder.clear();Dialog(TEXT("film"),TEXT("Restore the missing minute."),TEXT("Put the surviving emergency actions back in order. Collect SILENCE, help Mara for RELEASE, and find EVACUATE in film records."));}
 else if(result.Kind=="rescue")Dialog(TEXT("rescue"),TEXT("You found me."),TEXT("Mara: I kept the RELEASE frame. The others are in sterilization and film records. Put the missing minute back, and we can leave together.\n\nThere is a low patient-transfer opening to film records beside the bed. Crouch through it. I can follow you. We don't have to go back through his door."));
}
void AWard13Pawn::Drop(){if(Mode==TEXT("play"))Apply(Ward13::Drop(Rules,-FMath::DegreesToRadians(ViewYaw)-Ward13::Pi/2));}
void AWard13Pawn::Throw(){if(Mode==TEXT("play"))Apply(Ward13::ThrowBottle(Rules,-FMath::DegreesToRadians(ViewYaw)-Ward13::Pi/2));}
void AWard13Pawn::Jump(){if(Mode==TEXT("play"))Apply(Ward13::Jump(Rules));}
void AWard13Pawn::Crouch(){if(Mode==TEXT("play"))Apply(Ward13::ToggleCrouch(Rules));}
void AWard13Pawn::Light(){if(Mode==TEXT("play"))Apply(Ward13::ToggleLight(Rules));}
void AWard13Pawn::SprintOn(){if(Mode==TEXT("play"))HeldSprint=true;}
void AWard13Pawn::SprintOff(){HeldSprint=false;}
void AWard13Pawn::Pause(){if(Mode==TEXT("play")){Save();DialogTitle=TEXT("Between takes.");DialogText=PersistentSave?TEXT("Your earned tools, clues and repairs are saved. The Orderly waits while this screen is open."):TEXT("Checkpoints still work in this session, but this device couldn't save progress. Keep the game open. The Orderly waits while this screen is open.");SetMode(TEXT("pause"));}else if(Mode==TEXT("pause"))SetMode(TEXT("play"));else if(Mode==TEXT("capture"))Retry();else if(Mode!=TEXT("menu")&&Mode!=TEXT("end"))Close();}
void AWard13Pawn::Choice(int32 i){if(Mode==TEXT("power"))PowerValues[i]=!PowerValues[i];else if(Mode==TEXT("film")){const char* id=i==0?"mute":i==1?"release":"evacuate";if(Ward13::HasNote(Rules,id)&&FilmOrder.size()<3&&std::find(FilmOrder.begin(),FilmOrder.end(),i)==FilmOrder.end())FilmOrder.push_back(i);}}
void AWard13Pawn::One(){Choice(0);}void AWard13Pawn::Two(){Choice(1);}void AWard13Pawn::Three(){Choice(2);}
void AWard13Pawn::Undo(){if(Mode==TEXT("film")&&!FilmOrder.empty())FilmOrder.pop_back();else if(Mode==TEXT("power"))PowerValues={false,false,false};}
void AWard13Pawn::Enter(){
 if(Mode==TEXT("menu"))Start();else if(Mode==TEXT("end"))Start(true);else if(Mode==TEXT("capture"))Retry();else if(Mode==TEXT("pause"))SetMode(TEXT("play"));else if(Mode==TEXT("power")){const auto result=Ward13::SetCircuits(Rules,PowerValues);Apply(result);PanelMessage=Text(result.Ok?result.Message:result.Reason);if(!result.Ok)PowerValues=Rules.Circuits;}
 else if(Mode==TEXT("film")){const auto result=Ward13::Splice(Rules,FilmOrder);Apply(result);if(result.Ok){PlaybackTime=0;Dialog(TEXT("playback"),TEXT("The missing minute."),TEXT("The alarm falls silent. The patient releases. Discharge opens. Nobody is left out of the ending.\n\nMara: Take patient transfer back to Observation 13. From there, turn toward discharge. Listen before entering the corridor."));}else{PanelMessage=Text(result.Reason);FilmOrder.clear();}}
 else if(Mode!=TEXT("play"))Close();
}
void AWard13Pawn::Hint(){if(Mode!=TEXT("play"))return;const auto goal=Ward13::Objective(Rules);FString hint=Text(goal.Text);if(goal.Id=="power")hint=TEXT("Sterilization ON (4 A), ward alarm OFF. Lights can be OFF (4 A total) or ON (6 A total). Apply the switches.");else if(goal.Id=="cabinet")hint=TEXT("Go upstairs and open the medical stores door on the right. Use your pry bar on the tall seized cabinet at the back.");else if(goal.Id=="splice")hint=TEXT("Use the splicer: SILENCE, RELEASE, EVACUATE. Your journal keeps every retained shot.");else if(goal.Id=="cutters")hint=TEXT("Get the red-handled cutters from the sterilization bench. Read the SILENCE sheet on the far wall. The low service passage leads toward linen.");Tell(hint,9);}
void AWard13Pawn::ShowJournal(){if(Rules.Notes.empty()){DialogTitle=TEXT("Your collected records.");DialogText=TEXT("Mara left a letter beside the recovery door. Other sheets and retained shots are mounted around the hospital.");}else{JournalPage=FMath::Clamp(JournalPage,0,int32(Rules.Notes.size())-1);const auto* note=Ward13::Find(Ward13::Notes,Rules.Notes[JournalPage]);DialogTitle=UTF8_TO_TCHAR(note->Title);DialogText=UTF8_TO_TCHAR(note->Text);}}
void AWard13Pawn::Journal(){if(Mode!=TEXT("play"))return;Dialog(TEXT("journal"),TEXT("Your collected records."),TEXT(""));JournalPage=0;ShowJournal();}
void AWard13Pawn::Mute(){Muted=!Muted;if(Muted){for(const auto& effect:Effects)if(auto* audio=effect.Get())audio->Stop();Effects.Empty();}if(Started||MusicWave)StartMusic();Save();}
void AWard13Pawn::Story(){if(Mode==TEXT("menu")){Rules.Story=!Rules.Story;Save();}}
void AWard13Pawn::Pose(float dt){
 Camera->PostProcessSettings.bOverride_AutoExposureBias=true;Camera->PostProcessSettings.AutoExposureBias=FMath::Log2(Brightness);
 if(Mode==TEXT("menu")){Camera->SetWorldLocation(At(-.65,-.4,1.65));Camera->SetWorldRotation((At(1.3,-11.8,1.4)-Camera->GetComponentLocation()).Rotation());Flashlight->SetVisibility(false);return;}
 if(Mode==TEXT("end")){Camera->SetWorldLocation(At(2.7,-17.1,1.8));Camera->SetWorldRotation((At(Rules.Mara?Rules.Mara->X+.8:.8,Rules.Mara?Rules.Mara->Z+1:-14,1.15)-Camera->GetComponentLocation()).Rotation());Flashlight->SetVisibility(false);return;}
 SetActorLocation(At(Rules.X,Rules.Z,Rules.Y));EyeHeight=FMath::FInterpTo(EyeHeight,Rules.Crouched?92.f:166.f,dt,14);Camera->SetRelativeLocation(FVector(0,0,EyeHeight));Camera->SetRelativeRotation(FRotator(ViewPitch,ViewYaw,0));Flashlight->SetVisibility(Rules.Flashlight&&Rules.Hiding.empty());
}
void AWard13Pawn::Tone(float frequency,float duration,float volume,float pan){
 if(Muted)return;auto* wave=NewObject<USoundWaveProcedural>(this);wave->NumChannels=2;wave->SetSampleRate(22050);wave->Duration=duration;const int32 count=FMath::CeilToInt(duration*22050);TArray<uint8> bytes;bytes.SetNumUninitialized(count*4);
 for(int32 i=0;i<count;i++){const double t=i/22050.,envelope=FMath::Min(t/.012,1.)*FMath::Exp(-t*5/duration),v=(FMath::Sin(t*frequency*2*PI)+FMath::Sin(t*frequency*1.51*2*PI)*.13)*envelope*10000;const int16 left=int16(v*FMath::Sqrt((1-pan)*.5)),right=int16(v*FMath::Sqrt((1+pan)*.5));FMemory::Memcpy(bytes.GetData()+i*4,&left,2);FMemory::Memcpy(bytes.GetData()+i*4+2,&right,2);}wave->QueueAudio(bytes.GetData(),bytes.Num());
 Effects.RemoveAll([](const TWeakObjectPtr<UAudioComponent>& effect){return !effect.IsValid()||!effect->IsPlaying();});
 if(auto* audio=UGameplayStatics::SpawnSound2D(this,wave,volume)){
  // A procedural wave pads an empty queue with silence; Duration alone does
  // not release its mixer voice. Bound every one-shot so old footsteps cannot
  // occupy all voices and evict the ambience during a complete playthrough.
  audio->StopDelayed(duration+.08f);Effects.Add(audio);
 }
}
void AWard13Pawn::StartMusic(){
 if(!MusicWave){MusicWave=NewObject<USoundWaveProcedural>(this);MusicWave->NumChannels=1;MusicWave->SetSampleRate(22050);MusicWave->Duration=INDEFINITELY_LOOPING_DURATION;MusicWave->VirtualizationMode=EVirtualizationMode::PlayWhenSilent;}
 // Keep one owned component alive through title screens and mute. A procedural
 // voice may finish after an underrun; an existing pointer is not proof of play.
 if(!IsValid(Music))Music=UGameplayStatics::CreateSound2D(this,MusicWave,Muted?0:.12f,1.f,0.f,nullptr,false,false);
 if(!Music)return;
 Music->SetVolumeMultiplier(Muted?0:.12f);
 if(!Music->IsPlaying()){MusicWave->ResetAudio();FeedMusic();Music->Play();}
}
void AWard13Pawn::FeedMusic(){
 if(!MusicWave||MusicWave->GetAvailableAudioByteCount()>22050*4)return;TArray<uint8> bytes;bytes.SetNumUninitialized(22050*2);const double threat=Rules.Pursuer.Mode=="chase"?1:.25;
 for(int32 i=0;i<22050;i++){const double t=MusicPhase+i/22050.,v=FMath::Sin(t*65.406*2*PI)*.5+FMath::Sin(t*98*2*PI)*.11+FMath::Sin(t*130.813*2*PI)*.05+FMath::Sin(t*58*2*PI)*.06*threat;const int16 sample=int16(v*5000);FMemory::Memcpy(bytes.GetData()+i*2,&sample,2);}MusicPhase+=1;MusicWave->QueueAudio(bytes.GetData(),bytes.Num());
}
void AWard13Pawn::Tick(float dt){
 Super::Tick(dt);
#if PLATFORM_WASM
 const bool browserDeactivated=MAIN_THREAD_EM_ASM_INT({
  const input=window.__cutawayWard13Pointer;
  if(!input)return 0;
  const deactivated=input.deactivated||document.hidden||!document.hasFocus();
  input.deactivated=false;return deactivated?1:0;
 })!=0;
 if(browserDeactivated&&Mode==TEXT("play"))OnDeactivate();
 if(CursorVisible)Click();
#endif
 MessageTime=FMath::Max(0.f,MessageTime-dt);if(MusicWave)FeedMusic();if(Mode==TEXT("playback"))PlaybackTime+=dt;
 if(Mode==TEXT("play")){
  ViewYaw+=KeyTurn*dt*86;const double angle=FMath::DegreesToRadians(ViewYaw),forward=ForwardValue+TouchMovement.Y,right=RightValue+TouchMovement.X;const auto before=Rules;Rules=Ward13::Step(Rules,{FMath::Cos(angle)*forward-FMath::Sin(angle)*right,FMath::Sin(angle)*forward+FMath::Cos(angle)*right,HeldSprint||TouchRunning},dt);
  if(!before.Exhausted&&Rules.Exhausted){TouchRunning=false;Tell(TEXT("Out of breath. Recover fully and release RUN before sprinting again."));}
  const double traveled=std::hypot(Rules.X-before.X,Rules.Z-before.Z);if(traveled>.001&&Rules.Grounded&&Rules.Hiding.empty()){FootDistance+=traveled;if(FootDistance>(Rules.Crouched?.85:Rules.Sprinting?1.1:1.05)){Tone(Rules.Crouched?85:110,.08f,Rules.Crouched?.015f:.06f);FootDistance=0;}}if(Rules.Landings>before.Landings)Tone(65,.12f,.09f);
  const auto& h=Rules.Pursuer;const double distance=std::hypot(h.X-Rules.X,h.Z-Rules.Z),yaw=-angle-Ward13::Pi/2,pan=distance?Ward13::Clamp(((h.X-Rules.X)*std::cos(yaw)-(h.Z-Rules.Z)*std::sin(yaw))/distance,-1,1):0;HunterDistance+=std::hypot(h.X-before.Pursuer.X,h.Z-before.Pursuer.Z);if(HunterDistance>.63&&distance<18){const double cover=Ward13::Sight(Rules,{h.X,h.Y+1.4,h.Z},{Rules.X,Rules.Y+1.4,Rules.Z})?1:.32;Tone(48,.1f,FMath::Max(.025,1-distance/18)*cover*.25,pan);HunterDistance=0;}
  if(h.Mode=="chase"&&before.Pursuer.Mode!="chase")Tell(TEXT("He sees you. Turn a corner before hiding!"),4);
  SaveTimer+=dt;if(SaveTimer>6){SaveTimer=0;Save();}if(Rules.Dead){SetMode(TEXT("capture"));Save();Tone(52,.65f,.35f);}else if(Rules.Completed){SetMode(TEXT("end"));Save();Tone(659,1.1f,.25f);}
 }
 Pose(dt);if(Stage)Stage->Render(Rules,Mode,dt,Reduced);InputMode();QATimer+=dt;if(QA&&QATimer>.1f){QATimer=0;Snapshot();}
}
