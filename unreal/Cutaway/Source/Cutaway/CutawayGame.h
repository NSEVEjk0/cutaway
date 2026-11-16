#pragma once
#include "CoreMinimal.h"
#include "GameFramework/GameModeBase.h"
#include "GameFramework/Pawn.h"
#include "GameFramework/HUD.h"
#include "GameFramework/SaveGame.h"
#include "PuzzleRules.h"
#include "InputCoreTypes.h"
#include "CutawayGame.generated.h"

class UCameraComponent;
class USceneComponent;
class UStaticMeshComponent;
class UStaticMesh;
class UMaterialInterface;
class UMaterialInstanceDynamic;
class USoundWaveProcedural;
class UAudioComponent;
class USpotLightComponent;

struct FCutawayUIControl
{
    FName Action;
    FString Label;
    FVector2D Position;
    FVector2D Size;
    bool Enabled=true;
    bool Active=false;
};

UCLASS()
class CUTAWAY_API UCutawaySaveGame : public USaveGame
{
    GENERATED_BODY()
public:
    UPROPERTY() int32 Version=3;
    UPROPERTY() int32 Scene=0;
    UPROPERTY() int32 Take=0;
    UPROPERTY() int32 Kept=0;
    UPROPERTY() int32 Cuts=0;
    UPROPERTY() int32 Deaths=0;
    UPROPERTY() int32 Jumps=0;
    UPROPERTY() bool Finished=false;
    UPROPERTY() bool SoundMuted=false;
    UPROPERTY() bool StoryMode=false;
    UPROPERTY() bool Crouched=false;
    UPROPERTY() bool Flashlight=true;
    UPROPERTY() double X=0;
    UPROPERTY() double Z=0;
    UPROPERTY() double Y=0;
    UPROPERTY() double Time=0;
    UPROPERTY() double Stamina=100;
    UPROPERTY() TArray<FString> Flags;
    UPROPERTY() TArray<FString> Notes;
};

UCLASS()
class CUTAWAY_API ACutawayStage : public AActor
{
    GENERATED_BODY()
public:
    ACutawayStage();
    virtual void Tick(float DeltaSeconds) override;
    void Build(const Cutaway::State& State);
    bool HasMaraActor() const;
    int32 GetPartCount() const { return Parts.Num(); }
private:
    UPROPERTY() UStaticMesh* CubeMesh=nullptr;
    UPROPERTY() UStaticMesh* CylinderMesh=nullptr;
    UPROPERTY() UStaticMesh* SphereMesh=nullptr;
    UPROPERTY() TMap<FString,UMaterialInterface*> BaseMaterials;
    UPROPERTY() TArray<UActorComponent*> Parts;
    UPROPERTY() USceneComponent* HeldRoot=nullptr;
    UPROPERTY() USceneComponent* HunterRoot=nullptr;
    UPROPERTY() UStaticMeshComponent* HunterLeftLeg=nullptr;
    UPROPERTY() UStaticMeshComponent* HunterRightLeg=nullptr;
    UPROPERTY() USceneComponent* MaraRoot=nullptr;
    UPROPERTY() UStaticMeshComponent* MaraLeftLeg=nullptr;
    UPROPERTY() UStaticMeshComponent* MaraRightLeg=nullptr;
    Cutaway::State Current;
    float AnimationTime=0;
    FVector LastPlayerPosition=FVector::ZeroVector;
    UMaterialInstanceDynamic* Material(const FLinearColor& Color,const FString& Surface=TEXT("Plaster"),float Glow=0,float Metalness=0);
    UStaticMeshComponent* Box(const FVector& Position,const FVector& Size,UMaterialInterface* Mat,USceneComponent* Parent=nullptr,bool Shadow=true);
    UStaticMeshComponent* Cylinder(const FVector& Position,const FVector& Size,UMaterialInterface* Mat,USceneComponent* Parent=nullptr);
    USceneComponent* Group(const FVector& Position);
    void Lamp(const FVector& Position,bool Active,USceneComponent* Parent=nullptr);
    void Reel(const FVector& Position,USceneComponent* Parent=nullptr);
    void Text(const FString& Value,const FVector& Position,float Size=22);
    void Mark(const Cutaway::Point& At);
    void PointLight(const FVector& Position,const FLinearColor& Color,float Intensity,float Radius,USceneComponent* Parent=nullptr);
    void BuildHunter();
    void BuildMara(const Cutaway::State& State);
    void BuildObstacle(const Cutaway::ObstacleDefinition& Obstacle,const Cutaway::State& State);
    void BuildLocation(const Cutaway::State& State);
};

UCLASS()
class CUTAWAY_API ACutawayPawn : public APawn
{
    GENERATED_BODY()
public:
    ACutawayPawn();
    virtual void BeginPlay() override;
    virtual void EndPlay(const EEndPlayReason::Type Reason) override;
    virtual void Tick(float DeltaSeconds) override;
    virtual void SetupPlayerInputComponent(UInputComponent* Input) override;
    virtual FRotator GetViewRotation() const override { return FRotator(ViewPitch,ViewYaw,0); }
    const Cutaway::State& GetRules() const { return Rules; }
    bool IsStarted() const { return Started; }
    bool IsOnBreak() const { return Paused; }
    bool IsFinished() const { return Finished; }
    bool IsReading() const { return !DialogText.IsEmpty(); }
    bool HasPuzzle() const { return !ActiveStation.empty(); }
    const FString& GetDialogText() const { return DialogText; }
    const FString& GetDialogTitle() const { return DialogTitle; }
    FString GetPuzzleEntry() const;
    const FString& GetMessage() const { return Message; }
    float GetMessageTime() const { return MessageTime; }
    float GetCutFlash() const { return CutFlash; }
    bool UsesTouchControls() const { return TouchControls; }
    bool IsPlayback() const { return Playback; }
    bool IsJournalOpen() const { return JournalOpen; }
    int32 GetJournalPage() const { return JournalPage; }
    int32 GetPlaybackFrame() const { return FMath::Clamp(static_cast<int32>(PlaybackTime/.9f),0,2); }
    FVector2D GetTouchMovement() const { return TouchMovement; }
    FVector2D GetTouchOrigin() const { return TouchOrigin; }
    bool HasMovementFinger() const { return MovementFinger!=INDEX_NONE; }
    const Cutaway::StationDefinition* GetPuzzleStation() const { return Cutaway::Station(Rules,ActiveStation); }
    const Cutaway::StationDefinition* GetNoteStation() const { return Cutaway::Station(Rules,ActiveNote); }
    const std::vector<int>& GetPuzzleValues() const { return PuzzleValues; }
    TArray<FCutawayUIControl> GetUIControls(float Width,float Height) const;
private:
    UPROPERTY() UCameraComponent* Camera=nullptr;
    UPROPERTY() ACutawayStage* Stage=nullptr;
    UPROPERTY() UAudioComponent* Music=nullptr;
    UPROPERTY() USoundWaveProcedural* MusicWave=nullptr;
    UPROPERTY() USpotLightComponent* Flashlight=nullptr;
    Cutaway::State Rules;
    std::string ActiveStation,ActiveNote;
    std::vector<int> PuzzleValues;
    FString DialogText,DialogTitle,Message,StageKey;
    float ForwardInput=0,RightInput=0,TurnInput=0;
    float ViewYaw=-90,ViewPitch=-4;
    float MessageTime=0,CutFlash=0,FootstepTime=0,HunterStepTime=0,SaveTimer=0;
    double MusicPhase=0;
    bool Started=false,Paused=false,Finished=false,Muted=false,Sprinting=false,Playback=false;
    bool TouchControls=false,TouchRunning=false,CursorOverlay=false,QaEnabled=false;
    bool JournalOpen=false;
    int32 JournalPage=0;
    bool SuppressForward=false,SuppressRight=false,SuppressTurn=false;
    double SuppressMouseUntil=0;
    int32 MovementFinger=INDEX_NONE,LookFinger=INDEX_NONE;
    FVector2D TouchOrigin,TouchLook,TouchMovement;
    TMap<int32,FName> TouchButtons;
    TMap<int32,FVector2D> TouchButtonOrigins;
    float QaTimer=0,PlaybackTime=0;
    void Forward(float Value);
    void Right(float Value);
    void Turn(float Value);
    void TurnKeys(float Value);
    void Look(float Value);
    void Interact();
    void Drop();
    void Jump();
    void Crouch();
    void SprintOn();
    void SprintOff();
    void ToggleFlashlight();
    void Journal();
    void UpdateJournalPage();
    void NextTake();
    void TakeA();
    void TakeB();
    void TakeC();
    void ChangeTake(int Take);
    void Digit(int Value);
    void Digit0(); void Digit4(); void Digit5(); void Digit6(); void Digit7(); void Digit8(); void Digit9();
    void ClearEntry();
    void ResetPuzzle();
    void Click();
    void TouchPressed(ETouchIndex::Type Finger,FVector Location);
    void TouchMoved(ETouchIndex::Type Finger,FVector Location);
    void TouchReleased(ETouchIndex::Type Finger,FVector Location);
    void UIAction(FName Action);
    void ResetControls();
    void UpdateInputMode();
    void OnAppDeactivated();
    void WriteQASnapshot();
    void Pause();
    void Enter();
    void Restart();
    void Retry();
    void Hint();
    void Mute();
    void StoryMode();
    void CloseDialog();
    void Apply(const Cutaway::Result& Result);
    void SyncStage();
    void SyncPose();
    void SetMessage(const FString& Value,float Seconds=4);
    void SaveProgress(bool Final=false);
    void Tone(float Frequency,float Seconds=.3f,float Volume=.25f);
    void StartMusic();
    void FeedMusic();
};

UCLASS()
class CUTAWAY_API ACutawayHUD : public AHUD
{
    GENERATED_BODY()
public:
    virtual void DrawHUD() override;
};

UCLASS()
class CUTAWAY_API ACutawayGameMode : public AGameModeBase
{
    GENERATED_BODY()
public:
    ACutawayGameMode();
};
