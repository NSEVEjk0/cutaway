#pragma once
#include "CoreMinimal.h"
#include "GameFramework/GameModeBase.h"
#include "GameFramework/Pawn.h"
#include "GameFramework/HUD.h"
#include "GameFramework/SaveGame.h"
#include "PuzzleRules.h"
#include "CutawayGame.generated.h"

class UCameraComponent;
class USceneComponent;
class UStaticMeshComponent;
class UStaticMesh;
class UMaterialInterface;
class UMaterialInstanceDynamic;
class USoundWaveProcedural;
class UAudioComponent;
class UPointLightComponent;

UCLASS()
class CUTAWAY_API UCutawaySaveGame : public USaveGame
{
    GENERATED_BODY()
public:
    UPROPERTY() int32 Scene=0;
    UPROPERTY() bool Finished=false;
    UPROPERTY() bool SoundMuted=false;
    UPROPERTY() int32 Version=1;
};

UCLASS()
class CUTAWAY_API ACutawayStage : public AActor
{
    GENERATED_BODY()
public:
    ACutawayStage();
    virtual void Tick(float DeltaSeconds) override;
    void Build(const Cutaway::State& State);
private:
    UPROPERTY() UStaticMesh* CubeMesh=nullptr;
    UPROPERTY() UStaticMesh* CylinderMesh=nullptr;
    UPROPERTY() UMaterialInterface* PlainMaterial=nullptr;
    UPROPERTY() UMaterialInterface* WoodMaterial=nullptr;
    UPROPERTY() TArray<UActorComponent*> Parts;
    UPROPERTY() USceneComponent* HeldRoot=nullptr;
    UPROPERTY() UStaticMeshComponent* Door=nullptr;
    Cutaway::State Current;
    UMaterialInstanceDynamic* Material(const FLinearColor& Color, bool Wood=false, float Glow=0);
    UStaticMeshComponent* Box(const FVector& Position,const FVector& Size,UMaterialInterface* Mat,USceneComponent* Parent=nullptr);
    UStaticMeshComponent* Cylinder(const FVector& Position,const FVector& Size,UMaterialInterface* Mat,USceneComponent* Parent=nullptr);
    USceneComponent* Group(const FVector& Position);
    void Lamp(const FVector& Position,bool Active,USceneComponent* Parent=nullptr);
    void Reel(const FVector& Position,USceneComponent* Parent=nullptr);
    void Text(const FString& Value,const FVector& Position,float Size=22);
    void Mark(double Z);
    void PointLight(const FVector& Position,const FLinearColor& Color,float Intensity,float Radius,USceneComponent* Parent=nullptr);
};

UCLASS()
class CUTAWAY_API ACutawayPawn : public APawn
{
    GENERATED_BODY()
public:
    ACutawayPawn();
    virtual void BeginPlay() override;
    virtual void Tick(float DeltaSeconds) override;
    virtual void SetupPlayerInputComponent(UInputComponent* Input) override;
    virtual FRotator GetViewRotation() const override { return FRotator(ViewPitch,ViewYaw,0); }
    const Cutaway::State& GetRules() const { return Rules; }
    bool IsStarted() const { return Started; }
    bool IsOnBreak() const { return Paused; }
    bool IsFinished() const { return Finished; }
    const FString& GetMessage() const { return Message; }
    float GetMessageTime() const { return MessageTime; }
    float GetCutFlash() const { return CutFlash; }
private:
    UPROPERTY() UCameraComponent* Camera=nullptr;
    UPROPERTY() ACutawayStage* Stage=nullptr;
    UPROPERTY() UAudioComponent* Music=nullptr;
    UPROPERTY() USoundWaveProcedural* MusicWave=nullptr;
    Cutaway::State Rules;
    float ForwardInput=0,RightInput=0,TurnInput=0;
    float ViewYaw=-90,ViewPitch=-4;
    float MessageTime=0,CutFlash=0;
    double MusicPhase=0;
    bool Started=false,Paused=false,Finished=false,Muted=false;
    FString Message;
    void Forward(float Value);
    void Right(float Value);
    void Turn(float Value);
    void TurnKeys(float Value);
    void Look(float Value);
    void Keep();
    void Drop();
    void NextTake();
    void TakeA();
    void TakeB();
    void TakeC();
    void ChangeTake(int Take);
    void Pause();
    void Enter();
    void Restart();
    void Hint();
    void Mute();
    void Apply(const Cutaway::Result& Result);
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
