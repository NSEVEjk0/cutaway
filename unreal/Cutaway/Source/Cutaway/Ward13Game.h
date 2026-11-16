#pragma once
#include "CoreMinimal.h"
#include "GameFramework/GameModeBase.h"
#include "GameFramework/Pawn.h"
#include "GameFramework/HUD.h"
#include "GameFramework/SaveGame.h"
#include "InputCoreTypes.h"
#include "Ward13Rules.h"
#include "Ward13Game.generated.h"

class UCameraComponent;
class UStaticMesh;
class UStaticMeshComponent;
class UInstancedStaticMeshComponent;
class UMaterialInterface;
class UMaterialInstanceDynamic;
class UPointLightComponent;
class USpotLightComponent;
class UTextRenderComponent;
class UAudioComponent;
class USoundWaveProcedural;
class UFont;

struct FWard13Control {
 FName Action;FString Label;FVector2D At,Size;bool Enabled=true,Active=false;
 bool Contains(FVector2D P)const{return P.X>=At.X&&P.Y>=At.Y&&P.X<At.X+Size.X&&P.Y<At.Y+Size.Y;}
};
UCLASS()
class CUTAWAY_API UWard13SaveGame : public USaveGame {
 GENERATED_BODY()
public:
 UPROPERTY() int32 Version=1;
 UPROPERTY() FString Data;
 UPROPERTY() bool Muted=false;
 UPROPERTY() bool Story=false;
 UPROPERTY() bool ReducedMotion=false;
 UPROPERTY() float Brightness=1;
};

UCLASS()
class CUTAWAY_API AWard13Stage : public AActor {
 GENERATED_BODY()
public:
 AWard13Stage();
 void Build(bool Mobile,USceneComponent* View);
 void Render(const Ward13::State& State,const FString& Mode,float Delta,bool Reduced);
 bool MaraVisible()const;
 bool HandVisible()const;
 FVector HandPosition()const;
 int32 ComponentCount()const{return Parts.Num();}
private:
 UPROPERTY() UStaticMesh* Cube=nullptr;
 UPROPERTY() UStaticMesh* Cylinder=nullptr;
 UPROPERTY() UStaticMesh* Sphere=nullptr;
 UPROPERTY() TArray<UActorComponent*> Parts;
 UPROPERTY() TMap<FString,UMaterialInterface*> Bases;
 UPROPERTY() TMap<FString,UMaterialInstanceDynamic*> Materials;
 UPROPERTY() TMap<FString,UInstancedStaticMeshComponent*> Batches;
 UPROPERTY() TMap<FString,USceneComponent*> DoorRoots;
 UPROPERTY() TMap<FString,USceneComponent*> ToolRoots;
 UPROPERTY() USceneComponent* HandRoot=nullptr;
 UPROPERTY() USceneComponent* HandTool=nullptr;
 UPROPERTY() USceneComponent* HunterRoot=nullptr;
 UPROPERTY() USceneComponent* MaraRoot=nullptr;
 UPROPERTY() USceneComponent* CabinetLeaf=nullptr;
 UPROPERTY() USceneComponent* InstalledFuse=nullptr;
 UPROPERTY() USceneComponent* ChainRoot=nullptr;
 UPROPERTY() UTextRenderComponent* SplicerText=nullptr;
 UPROPERTY() UStaticMeshComponent* AlarmLens=nullptr;
 UPROPERTY() TArray<UStaticMeshComponent*> Indicators;
 UPROPERTY() TArray<UPointLightComponent*> MainLights;
 UPROPERTY() TArray<USceneComponent*> HunterLegs;
 UPROPERTY() TArray<USceneComponent*> HunterArms;
 UPROPERTY() TArray<USceneComponent*> MaraLegs;
 UPROPERTY() TArray<USceneComponent*> MaraArms;
 UPROPERTY() USceneComponent* MaraBody=nullptr;
 FString HeldId;
 float Elapsed=0,HunterGait=0,MaraGait=0;
 FVector2D LastHunter,LastMara;
 bool Touch=false,RestoredText=false;
 UMaterialInstanceDynamic* Mat(uint32 Color,const FString& Surface=TEXT("Plaster"),float Glow=0,float Metalness=0,FVector2D Repeat=FVector2D(1,1));
 USceneComponent* Group(FVector At,USceneComponent* Parent=nullptr);
 UStaticMeshComponent* Shape(UStaticMesh* Mesh,FVector At,FVector Size,UMaterialInterface* Material,USceneComponent* Parent=nullptr,FRotator Rotation=FRotator::ZeroRotator,bool Shadow=true);
 UStaticMeshComponent* Box(FVector At,FVector Size,UMaterialInterface* Material,USceneComponent* Parent=nullptr,FRotator Rotation=FRotator::ZeroRotator,bool Shadow=true);
 UStaticMeshComponent* Round(FVector At,FVector Size,UMaterialInterface* Material,USceneComponent* Parent=nullptr,FRotator Rotation=FRotator::ZeroRotator);
 UStaticMeshComponent* Ball(FVector At,FVector Size,UMaterialInterface* Material,USceneComponent* Parent=nullptr);
 UTextRenderComponent* Label(FString Text,FVector At,float Size=18,float Yaw=90,USceneComponent* Parent=nullptr,uint32 Color=0xdce1c9);
 UPointLightComponent* Light(FVector At,uint32 Color,float Intensity,float Radius,bool Shadow=false);
 void Floor(const Ward13::Bounds& Bounds,double Y,const FString& Tone);
 void Fixture(const Ward13::Furniture& Furniture);
 USceneComponent* Tool(const FString& Id,USceneComponent* Parent);
 void Character(bool IsMara);
 void Door(const Ward13::Door& Door);
 void Locker(const Ward13::Hide& Hide);
 void Ambulance();
};

UCLASS()
class CUTAWAY_API AWard13Pawn : public APawn {
 GENERATED_BODY()
public:
 AWard13Pawn();
 virtual void BeginPlay()override;
 virtual void EndPlay(const EEndPlayReason::Type Reason)override;
 virtual void Tick(float DeltaSeconds)override;
 virtual void SetupPlayerInputComponent(UInputComponent* Input)override;
 virtual FRotator GetViewRotation()const override{return FRotator(ViewPitch,ViewYaw,0);}
 const Ward13::State& State()const{return Rules;}
 const FString& GetMode()const{return Mode;}
 const FString& GetDialogTitle()const{return DialogTitle;}
 const FString& GetDialogText()const{return DialogText;}
 const FString& GetPanelMessage()const{return PanelMessage;}
 FString GetMessage()const{return MessageTime>0?Message:TEXT("");}
 bool IsTouch()const{return TouchControls;}
 bool SoundMuted()const{return Muted;}
 bool HasSave()const{return SavedState.has_value()&&!SavedState->Completed;}
 float GetBrightness()const{return Brightness;}
 bool ReducedMotion()const{return Reduced;}
 const std::array<bool,3>& CircuitValues()const{return PowerValues;}
 const std::vector<int>& FilmValues()const{return FilmOrder;}
 int32 PlaybackFrame()const{return FMath::Clamp(int32(PlaybackTime),0,2);}
 int32 JournalIndex()const{return JournalPage;}
 FVector2D TouchMove()const{return TouchMovement;}
 bool RunEnabled()const{return TouchRunning;}
 TArray<FWard13Control> Controls(float Width,float Height)const;
private:
 UPROPERTY() UCameraComponent* Camera=nullptr;
 UPROPERTY() USpotLightComponent* Flashlight=nullptr;
 UPROPERTY() AWard13Stage* Stage=nullptr;
 UPROPERTY() UAudioComponent* Music=nullptr;
 UPROPERTY() USoundWaveProcedural* MusicWave=nullptr;
 TArray<TWeakObjectPtr<UAudioComponent>> Effects;
 Ward13::State Rules;
 std::optional<Ward13::State> SavedState;
 std::array<bool,3> PowerValues={false,false,false};
 std::vector<int> FilmOrder;
 FString Mode=TEXT("menu"),ReturnMode=TEXT("play"),DialogTitle,DialogText,PanelMessage,Message;
 FString WebInputMode;
 float ForwardValue=0,RightValue=0,KeyTurn=0,ViewYaw=-90,ViewPitch=-5,EyeHeight=166,MessageTime=0,SaveTimer=0,QATimer=0,PlaybackTime=0;
 double MusicPhase=0,FootDistance=0,HunterDistance=0;
 double MouseAfter=0;
 bool SuppressForward=false,SuppressRight=false,SuppressTurn=false;
 bool MouseBaselineX=true,MouseBaselineY=true;
 bool Started=false,Muted=false,Reduced=false,TouchControls=false,TouchRunning=false,HeldSprint=false,QA=false,CursorVisible=false;
 bool SaveInitialized=false,PersistentSave=true;
 float Brightness=1;
 int32 MovementFinger=INDEX_NONE,LookFinger=INDEX_NONE,JournalPage=0;
 FVector2D TouchOrigin,TouchLook,TouchMovement;
 TMap<int32,FName> ReleaseButtons;
 TMap<int32,FVector2D> ReleaseOrigins;
 void MoveForward(float Value);void MoveRight(float Value);void Turn(float Value);void Look(float Value);void TurnKeys(float Value);
 void Use();void Drop();void Throw();void Jump();void Crouch();void Light();void SprintOn();void SprintOff();
 void Enter();void Pause();void RestartChapter();void Hint();void Journal();void Mute();void Story();void Click();
 void One();void Two();void Three();void Undo();void Choice(int32 Index);
 void TouchPressed(ETouchIndex::Type Finger,FVector Position);void TouchMoved(ETouchIndex::Type Finger,FVector Position);void TouchReleased(ETouchIndex::Type Finger,FVector Position);
 void Action(FName Name);void ResetControls();void InputMode();void SetMode(const FString& Value);void OnDeactivate();
 void InstallWebInput();
 void Start(bool Fresh=false);void Retry();void Title();void Close();
 void Dialog(const FString& Kind,const FString& Title,const FString& Text);
 void ShowJournal();void Save();void Pose(float Delta);void Apply(const Ward13::Result& Result);
 void Tell(const FString& Text,float Seconds=5);
 void Tone(float Frequency,float Duration=.2f,float Volume=.1f,float Pan=0);
 void StartMusic();void FeedMusic();void Snapshot();
};

UCLASS()
class CUTAWAY_API AWard13HUD : public AHUD {
 GENERATED_BODY()
public:
 AWard13HUD();
 virtual void DrawHUD()override;
private:
 UPROPERTY() UFont* InterfaceFont=nullptr;
};
UCLASS()
class CUTAWAY_API AWard13GameMode : public AGameModeBase {
 GENERATED_BODY()
public:
 AWard13GameMode();
};
