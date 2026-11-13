#include "CutawayGame.h"
#include "Camera/CameraComponent.h"
#include "Components/SceneComponent.h"
#include "Components/StaticMeshComponent.h"
#include "Components/PointLightComponent.h"
#include "Components/DirectionalLightComponent.h"
#include "Components/TextRenderComponent.h"
#include "Components/AudioComponent.h"
#include "Components/InputComponent.h"
#include "Engine/Canvas.h"
#include "Engine/Engine.h"
#include "Engine/StaticMesh.h"
#include "Engine/World.h"
#include "GameFramework/PlayerController.h"
#include "Kismet/GameplayStatics.h"
#include "Materials/MaterialInterface.h"
#include "Materials/MaterialInstanceDynamic.h"
#include "Sound/SoundWaveProcedural.h"
#include "UObject/ConstructorHelpers.h"

namespace
{
FLinearColor Color(uint32 Hex)
{
    return FLinearColor::FromSRGBColor(FColor((Hex>>16)&255,(Hex>>8)&255,Hex&255));
}
FVector Position(double X,double Y,double Z)
{
    return FVector(X*100,Y*100,Z*100);
}
const TCHAR* TakeNames[]={TEXT("THE WORKSHOP"),TEXT("THE FLOOD"),TEXT("AFTER HOURS")};
const uint32 Accent[]={0xe3b56c,0x87c9cd,0xb7a1d3};
}

ACutawayGameMode::ACutawayGameMode()
{
    DefaultPawnClass=ACutawayPawn::StaticClass();
    HUDClass=ACutawayHUD::StaticClass();
}

ACutawayStage::ACutawayStage()
{
    PrimaryActorTick.bCanEverTick=true;
    RootComponent=CreateDefaultSubobject<USceneComponent>(TEXT("SetRoot"));
    static ConstructorHelpers::FObjectFinder<UStaticMesh> Cube(TEXT("/Engine/BasicShapes/Cube.Cube"));
    static ConstructorHelpers::FObjectFinder<UStaticMesh> CylinderAsset(TEXT("/Engine/BasicShapes/Cylinder.Cylinder"));
    CubeMesh=Cube.Object;
    CylinderMesh=CylinderAsset.Object;
}

UMaterialInstanceDynamic* ACutawayStage::Material(const FLinearColor& Tint,bool Wood,float Glow)
{
    UMaterialInterface* Base=Wood?WoodMaterial:PlainMaterial;
    if(!Base) return nullptr;
    auto* Mat=UMaterialInstanceDynamic::Create(Base,this);
    Mat->SetVectorParameterValue(TEXT("Tint"),Tint);
    Mat->SetVectorParameterValue(TEXT("Glow"),Tint*Glow);
    Mat->SetScalarParameterValue(TEXT("Roughness"),Wood?.86f:.67f);
    return Mat;
}

UStaticMeshComponent* ACutawayStage::Box(const FVector& At,const FVector& Size,UMaterialInterface* Mat,USceneComponent* Parent)
{
    auto* Mesh=NewObject<UStaticMeshComponent>(this);
    Mesh->SetMobility(EComponentMobility::Movable);
    Mesh->SetupAttachment(Parent?Parent:RootComponent);
    Mesh->SetStaticMesh(CubeMesh);
    Mesh->SetRelativeLocation(At);
    Mesh->SetRelativeScale3D(Size/100);
    if(Mat) Mesh->SetMaterial(0,Mat);
    Mesh->SetCollisionEnabled(ECollisionEnabled::NoCollision);
    Mesh->RegisterComponent();
    Parts.Add(Mesh);
    return Mesh;
}

UStaticMeshComponent* ACutawayStage::Cylinder(const FVector& At,const FVector& Size,UMaterialInterface* Mat,USceneComponent* Parent)
{
    auto* Mesh=Box(At,Size,Mat,Parent);
    Mesh->SetStaticMesh(CylinderMesh);
    return Mesh;
}

USceneComponent* ACutawayStage::Group(const FVector& At)
{
    auto* Group=NewObject<USceneComponent>(this);
    Group->SetupAttachment(RootComponent);
    Group->SetRelativeLocation(At);
    Group->RegisterComponent();
    Parts.Add(Group);
    return Group;
}

void ACutawayStage::PointLight(const FVector& At,const FLinearColor& Tint,float Intensity,float Radius,USceneComponent* Parent)
{
    auto* Light=NewObject<UPointLightComponent>(this);
    Light->SetMobility(EComponentMobility::Movable);
    Light->SetupAttachment(Parent?Parent:RootComponent);
    Light->SetRelativeLocation(At);
    Light->SetLightColor(Tint);
    Light->SetIntensity(Intensity);
    Light->SetAttenuationRadius(Radius);
    Light->SetCastShadows(false);
    Light->RegisterComponent();
    Parts.Add(Light);
}

void ACutawayStage::Text(const FString& Value,const FVector& At,float Size)
{
    auto* TextPart=NewObject<UTextRenderComponent>(this);
    TextPart->SetupAttachment(RootComponent);
    TextPart->SetRelativeLocation(At);
    TextPart->SetRelativeRotation(FRotator(0,90,0));
    TextPart->SetText(FText::FromString(Value));
    TextPart->SetHorizontalAlignment(EHTA_Center);
    TextPart->SetWorldSize(Size);
    TextPart->SetTextRenderColor(FColor(231,218,191));
    TextPart->RegisterComponent();
    Parts.Add(TextPart);
}

void ACutawayStage::Lamp(const FVector& At,bool Active,USceneComponent* Parent)
{
    auto* Brass=Material(Color(0xb28d54));
    auto* Dark=Material(Color(0x26363b));
    auto* Shade=Material(Color(0xd4c7a6));
    Cylinder(At+Position(0,0,.04),Position(.44,.44,.08),Dark,Parent);
    Cylinder(At+Position(0,0,.4),Position(.075,.075,.74),Brass,Parent);
    Cylinder(At+Position(0,0,.82),Position(.62,.62,.34),Shade,Parent);
    Cylinder(At+Position(0,0,.79),Position(.20,.20,.08),Material(Color(0xffdda0),false,Active?3:0),Parent);
    if(Active) PointLight(At+Position(0,0,.73),Color(0xffd59b),2100,820,Parent);
}

void ACutawayStage::Reel(const FVector& At,USceneComponent* Parent)
{
    auto* Silver=Material(Color(0xd3cab4));
    auto* Dark=Material(Color(0x1d2e33));
    auto* Body=Cylinder(At,Position(.62,.62,.075),Silver,Parent);
    Body->SetRelativeRotation(FRotator(0,0,90));
    for(int Index=0;Index<5;Index++)
    {
        const double Angle=Index*PI*2/5;
        auto* Hole=Cylinder(At+Position(FMath::Sin(Angle)*.18,.045,FMath::Cos(Angle)*.18),Position(.12,.12,.02),Dark,Parent);
        Hole->SetRelativeRotation(FRotator(0,0,90));
    }
}

void ACutawayStage::Mark(double Z)
{
    auto* Gold=Material(Color(0xc7ab70),false,.3f);
    auto* Floor=Material(Color(0x6d6755),true);
    Cylinder(Position(0,Z,.035),Position(1.44,1.44,.018),Gold);
    Cylinder(Position(0,Z,.050),Position(1.34,1.34,.018),Floor);
    for(int Index=0;Index<4;Index++)
    {
        const double Angle=PI*.25+Index*PI*.5;
        Box(Position(FMath::Sin(Angle)*.8,Z+FMath::Cos(Angle)*.8,.035),Position(.05,.10,.01),Gold);
    }
}

void ACutawayStage::Build(const Cutaway::State& State)
{
    for(auto* Part:Parts) if(IsValid(Part)) Part->DestroyComponent();
    Parts.Empty();
    HeldRoot=nullptr;
    Door=nullptr;
    Current=State;
    PlainMaterial=LoadObject<UMaterialInterface>(nullptr,TEXT("/Game/Materials/M_Cutaway.M_Cutaway"));
    WoodMaterial=LoadObject<UMaterialInterface>(nullptr,TEXT("/Game/Materials/M_CutawayWood.M_CutawayWood"));
    if(!PlainMaterial) PlainMaterial=LoadObject<UMaterialInterface>(nullptr,TEXT("/Engine/BasicShapes/BasicShapeMaterial.BasicShapeMaterial"));
    if(!WoodMaterial) WoodMaterial=PlainMaterial;
    const uint32 WallColors[]={0xa79d87,0x687f80,0x706b86};
    const uint32 WoodColors[]={0x958060,0x6d7970,0x675d70};
    auto* Wall=Material(Color(WallColors[State.Take]));
    auto* Wood=Material(Color(WoodColors[State.Take]),true);
    auto* Dark=Material(Color(0x293a40));
    auto* Trim=Material(Color(0xc1a16b));
    for(int Side=-1;Side<=1;Side+=2)
    {
        Box(Position(0,Side*4.7,-.18),Position(9.4,6.05,.35),Dark);
        for(int Row=0;Row<6;Row++) for(int Col=0;Col<4;Col++)
            Box(Position(-3.5+Col*2.32,Side*(2.18+Row*.99),.01),Position(2.285,.95,.055),Wood);
        Box(Position(0,Side*1.80,.05),Position(8.8,.10,.018),Trim);
    }
    Box(Position(-4.72,0,2.5),Position(.24,16,5),Wall);
    Box(Position(4.72,0,2.5),Position(.24,16,5),Wall);
    Box(Position(0,7.9,2.5),Position(9.4,.20,5),Wall);
    Box(Position(-3,-7.85,2.5),Position(3.4,.2,5),Wall);
    Box(Position(3,-7.85,2.5),Position(3.4,.2,5),Wall);
    Box(Position(0,-7.85,4.4),Position(2.65,.2,1.25),Wall);
    for(double X:{-4.55,4.55})
    {
        Box(Position(X,0,.12),Position(.06,15.8,.24),Dark);
        Box(Position(X,0,3.65),Position(.06,15.8,.10),Dark);
        for(double Y:{-6.5,-3.5,3.5,6.5}) Box(Position(X,Y,1.9),Position(.06,.10,3.6),Dark);
    }
    for(double Y:{-5.2,2.5,6.6})
    {
        Box(Position(0,Y,4.9),Position(9.6,.17,.14),Dark);
        for(double X:{-2.8,2.8})
        {
            Cylinder(Position(X,Y,4.54),Position(.48,.48,.16),Dark);
            Cylinder(Position(X,Y,4.44),Position(.35,.35,.015),Material(Color(Accent[State.Take]),false,1.8f));
        }
    }
    for(double X:{-3.85,3.75})
    {
        Box(Position(X,5.7,.40),Position(.94,.82,.80),Wood);
        Box(Position(X,5.7,.70),Position(1.02,.88,.06),Dark);
        Box(Position(X,5.7,.12),Position(1.02,.88,.06),Dark);
    }
    Box(Position(-3.2,-5.5,.53),Position(.70,.58,.08),Wood);
    Box(Position(-3.2,-5.23,1.02),Position(.70,.06,.34),Wood);
    for(double X:{-3.48,-2.92}) for(double Y:{-5.75,-5.25})
        Box(Position(X,Y,.29),Position(.05,.05,.60),Dark);
    for(double X:{3.42,3.48,3.54})
        Cylinder(Position(X,-4.8,.65),Position(.045,.045,1.3),Dark);
    Box(Position(3.48,-4.8,1.42),Position(.52,.69,.33),Dark);
    auto* Lens=Cylinder(Position(3.48,-5.2,1.42),Position(.28,.28,.25),Dark);
    Lens->SetRelativeRotation(FRotator(0,0,90));
    const uint32 WaterColors[]={0x28424a,0x2b7f8c,0x303e58};
    Box(Position(0,0,State.Take==1?-.45:-.75),Position(9.4,3.5,.04),Material(Color(WaterColors[State.Take]),false,.16f));
    if(Cutaway::HasObject(State,Cutaway::Prop::Bridge))
    {
        auto* BridgeWood=State.Kept==Cutaway::Prop::Bridge?Material(Color(0xc4ab7f),true):Wood;
        for(int Board=0;Board<12;Board++)
            Box(Position(0,-1.7+Board*.305,.055),Position(1.95,.265,.11),BridgeWood);
        for(double X:{-1.03,1.03})
        {
            Box(Position(X,0,.63),Position(.05,3.9,.06),Trim);
            for(double Y:{-1.85,-.65,.65,1.85}) Box(Position(X,Y,.31),Position(.06,.06,.68),Trim);
        }
    }
    Mark(Cutaway::NearMarkZ);
    if(Cutaway::SceneFor(State).FarEditingMark) Mark(Cutaway::FarMarkZ);
    if(Cutaway::OnSet(State,Cutaway::Prop::Lamp))
    {
        Box(Position(-2.65,4.25,.4),Position(.7,.66,.8),Wood);
        Lamp(Position(-2.65,4.25,.8),true);
    }
    if(Cutaway::OnSet(State,Cutaway::Prop::Reel))
    {
        Box(Position(2.6,4.25,.45),Position(.7,.7,.9),Wood);
        Reel(Position(2.6,4.25,1.20));
        Text(TEXT("FINAL REEL"),Position(2.6,4.68,1.60),14);
    }
    const bool Open=Cutaway::ExitOpen(State);
    for(double X:{-1.27,1.27}) Box(Position(X,-7.73,1.63),Position(.16,.30,3.35),Trim);
    Box(Position(0,-7.73,3.31),Position(2.70,.30,.16),Trim);
    Box(Position(0,-8.0,1.60),Position(2.38,.05,3.15),Material(Color(0xf8dd9d),false,Open?4:.15f));
    Door=Box(Position(Open?2.44:0,-7.79,1.61),Position(2.38,.06,3.16),Dark);
    Text(State.Scene==2?TEXT("THE FINAL CUT"):TEXT("EXIT"),Position(0,-7.64,3.92),28);
    Text(State.Scene==0?TEXT("TAKE B"):State.Scene==1?TEXT("LIGHT SENSOR"):TEXT("REEL REQUIRED"),Position(0,-7.64,3.48),14);
    Text(FString::Printf(TEXT("TAKE %c"),TEXT('A')+State.Take),Position(-3.1,-7.64,2.8),34);
    Text(TakeNames[State.Take],Position(-3.1,-7.64,2.3),16);
    PointLight(Position(0,-6.65,1.75),Color(0xffdfa5),Open?3600:350,720);
    PointLight(Position(2.3,2.8,4.4),Color(Accent[State.Take]),6200,1650);
    PointLight(Position(-3.5,-4.5,3.6),Color(State.Take==2?0x9396db:0xa8cfce),3400,1250);
    auto* Directional=NewObject<UDirectionalLightComponent>(this);
    Directional->SetMobility(EComponentMobility::Movable);
    Directional->SetupAttachment(RootComponent);
    Directional->SetRelativeRotation(FRotator(-45,-55,0));
    Directional->SetLightColor(Color(State.Take==2?0xaaaade:0xf4d4a2));
    Directional->SetIntensity(State.Take==2?.85f:1.6f);
    Directional->SetCastShadows(true);
    Directional->RegisterComponent();Parts.Add(Directional);
    if(State.Kept==Cutaway::Prop::Lamp || State.Kept==Cutaway::Prop::Reel)
    {
        HeldRoot=Group(FVector::ZeroVector);
        HeldRoot->SetRelativeScale3D(FVector(.55));
        if(State.Kept==Cutaway::Prop::Lamp) Lamp(FVector::ZeroVector,true,HeldRoot);
        else Reel(FVector::ZeroVector,HeldRoot);
    }
}

void ACutawayStage::Tick(float DeltaSeconds)
{
    Super::Tick(DeltaSeconds);
    if(HeldRoot)
    {
        if(auto* Pawn=Cast<ACutawayPawn>(UGameplayStatics::GetPlayerPawn(this,0)))
        {
            const FRotator Facing=Pawn->GetViewRotation();
            const FVector Forward=FRotationMatrix(Facing).GetUnitAxis(EAxis::X);
            const FVector Right=FRotationMatrix(Facing).GetUnitAxis(EAxis::Y);
            HeldRoot->SetWorldLocation(Pawn->GetActorLocation()+FVector(0,0,105)+Forward*55-Right*30);
            HeldRoot->SetWorldRotation(FRotator(0,Facing.Yaw+90,0));
        }
    }
}

ACutawayPawn::ACutawayPawn()
{
    PrimaryActorTick.bCanEverTick=true;
    RootComponent=CreateDefaultSubobject<USceneComponent>(TEXT("PlayerRoot"));
    Camera=CreateDefaultSubobject<UCameraComponent>(TEXT("FirstPersonCamera"));
    Camera->SetupAttachment(RootComponent);
    Camera->SetRelativeLocation(FVector(0,0,165));
    Camera->SetFieldOfView(68);
}

void ACutawayPawn::BeginPlay()
{
    Super::BeginPlay();
    Rules=Cutaway::MakeState();
    if(auto* Saved=Cast<UCutawaySaveGame>(UGameplayStatics::LoadGameFromSlot(TEXT("CutawayProgress"),0)))
    {
        if(Saved->Version==1 && Saved->Scene>=0 && Saved->Scene<3)
        {
            Rules=Cutaway::MakeState(Saved->Scene);
            Muted=Saved->SoundMuted;
            if(Saved->Finished)
            {
                Rules=Cutaway::MakeState(2);
                Rules.Take=Cutaway::SceneFor(Rules).GoalTake;
                Rules.Kept=Cutaway::SceneFor(Rules).Required;
                Rules.Z=Cutaway::ExitZ-.1;
                Rules.Completed=true;
                Started=Finished=true;
            }
        }
    }
    Stage=GetWorld()->SpawnActor<ACutawayStage>();
    if(Stage) Stage->Build(Rules);
    SetActorLocation(Position(Rules.X,Rules.Z,0));
    Camera->SetRelativeRotation(FRotator(ViewPitch,ViewYaw,0));
    if(auto* Player=Cast<APlayerController>(GetController()))
    {
        Player->SetInputMode(FInputModeGameOnly());
        Player->bShowMouseCursor=false;
    }
}

void ACutawayPawn::SetupPlayerInputComponent(UInputComponent* Input)
{
    Super::SetupPlayerInputComponent(Input);
    Input->BindAxis(TEXT("MoveForward"),this,&ACutawayPawn::Forward);
    Input->BindAxis(TEXT("MoveRight"),this,&ACutawayPawn::Right);
    Input->BindAxis(TEXT("Turn"),this,&ACutawayPawn::Turn);
    Input->BindAxis(TEXT("TurnKeys"),this,&ACutawayPawn::TurnKeys);
    Input->BindAxis(TEXT("LookUp"),this,&ACutawayPawn::Look);
    Input->BindAction(TEXT("Keep"),IE_Pressed,this,&ACutawayPawn::Keep);
    Input->BindAction(TEXT("Drop"),IE_Pressed,this,&ACutawayPawn::Drop);
    Input->BindAction(TEXT("Cut"),IE_Pressed,this,&ACutawayPawn::NextTake);
    Input->BindAction(TEXT("TakeA"),IE_Pressed,this,&ACutawayPawn::TakeA);
    Input->BindAction(TEXT("TakeB"),IE_Pressed,this,&ACutawayPawn::TakeB);
    Input->BindAction(TEXT("TakeC"),IE_Pressed,this,&ACutawayPawn::TakeC);
    Input->BindAction(TEXT("Pause"),IE_Pressed,this,&ACutawayPawn::Pause);
    Input->BindAction(TEXT("Enter"),IE_Pressed,this,&ACutawayPawn::Enter);
    Input->BindAction(TEXT("Restart"),IE_Pressed,this,&ACutawayPawn::Restart);
    Input->BindAction(TEXT("Hint"),IE_Pressed,this,&ACutawayPawn::Hint);
    Input->BindAction(TEXT("Mute"),IE_Pressed,this,&ACutawayPawn::Mute);
}

void ACutawayPawn::Forward(float Value) { ForwardInput=Value; }
void ACutawayPawn::Right(float Value) { RightInput=Value; }
void ACutawayPawn::Turn(float Value) { if(Started&&!Paused&&!Finished) ViewYaw+=Value*1.6f; }
void ACutawayPawn::TurnKeys(float Value) { TurnInput=Value; }
void ACutawayPawn::Look(float Value) { if(Started&&!Paused&&!Finished) ViewPitch=FMath::Clamp(ViewPitch+Value*1.4f,-65.f,60.f); }

void ACutawayPawn::SetMessage(const FString& Value,float Seconds)
{
    Message=Value;MessageTime=Seconds;
}

void ACutawayPawn::Apply(const Cutaway::Result& Result)
{
    if(!Result.Ok) {SetMessage(UTF8_TO_TCHAR(Result.Reason));Tone(174,.15f,.10f);return;}
    Rules=Result.Value;
    if(Stage) Stage->Build(Rules);
}

void ACutawayPawn::Keep()
{
    if(!Started||Paused||Finished||Rules.Completed) return;
    const auto Prop=Cutaway::Nearby(Rules);
    if(Prop==Cutaway::Prop::None) {SetMessage(TEXT("Walk closer to a prop to keep it."));return;}
    const auto Result=Cutaway::Keep(Rules,Prop);
    Apply(Result);
    if(Result.Ok)
    {
        SetMessage(FString(UTF8_TO_TCHAR(Cutaway::Props[static_cast<int>(Prop)].Name))+TEXT(" kept. It survives the next cut."));
        Tone(523,.4f,.25f);
    }
}

void ACutawayPawn::ChangeTake(int Take)
{
    if(!Started||Paused||Finished||Rules.Completed) return;
    const auto Result=Cutaway::Cut(Rules,Take);
    Apply(Result);
    if(Result.Ok) {CutFlash=.32f;Tone(130,.055f,.32f);MessageTime=0;}
}

void ACutawayPawn::Drop()
{
    if(!Started||Paused||Finished||Rules.Completed||Rules.Kept==Cutaway::Prop::None) return;
    const auto Result=Cutaway::Keep(Rules,Rules.Kept);
    Apply(Result);
    if(Result.Ok) SetMessage(TEXT("Let go. You can keep a different prop now."));
}

void ACutawayPawn::NextTake() { ChangeTake((Rules.Take+1)%Cutaway::SceneFor(Rules).TakeCount); }
void ACutawayPawn::TakeA() { ChangeTake(0); }
void ACutawayPawn::TakeB() { ChangeTake(1); }
void ACutawayPawn::TakeC() { ChangeTake(2); }
void ACutawayPawn::Pause() { if(Started&&!Finished&&!Rules.Completed) Paused=!Paused; }

void ACutawayPawn::Enter()
{
    if(Paused) {Paused=false;return;}
    if(Started&&!Finished&&!Rules.Completed) return;
    if(Finished)
    {
        Finished=false;Paused=false;Rules=Cutaway::MakeState();
        if(Stage) Stage->Build(Rules);
        SaveProgress(false);
    }
    else if(Rules.Completed)
    {
        Rules=Cutaway::MakeState(Rules.Scene+1);
        if(Stage) Stage->Build(Rules);
    }
    Started=true;
    ViewYaw=-90;ViewPitch=-4;ForwardInput=RightInput=0;
    SetActorLocation(Position(Rules.X,Rules.Z,0));
    Camera->SetRelativeRotation(FRotator(ViewPitch,ViewYaw,0));
    StartMusic();
}

void ACutawayPawn::Restart()
{
    if(!Started) return;
    Rules=Cutaway::MakeState(Rules.Scene);Finished=false;Paused=false;
    SaveProgress(false);
    ViewYaw=-90;ViewPitch=-4;ForwardInput=RightInput=0;
    if(Stage) Stage->Build(Rules);
    SetActorLocation(Position(Rules.X,Rules.Z,0));
    SetMessage(TEXT("A fresh take. Find what needs to survive."));
}

void ACutawayPawn::Hint()
{
    if(!Started||Paused||Finished) return;
    if(Rules.Scene==0)
        SetMessage(Rules.Kept==Cutaway::Prop::Bridge?TEXT("At the near editing mark, choose Take B. Cross the bridge to the exit."):TEXT("Keep the bridge with E, then cut to Take B at the golden editing mark."),8);
    else if(Rules.Scene==1)
        SetMessage(Rules.Kept==Cutaway::Prop::Lamp?TEXT("Carry the lamp across Take A's bridge. At the far mark, choose Take C."):TEXT("Keep the lamp. Take A already has the bridge you need."),8);
    else
        SetMessage(Rules.Kept==Cutaway::Prop::Reel?TEXT("Take A has a bridge. Carry the reel across, then choose Take C at the far mark."):TEXT("Take B has the reel. Keep it, then return to Take A for its bridge."),8);
}

void ACutawayPawn::SaveProgress(bool Final)
{
    auto* Saved=Cast<UCutawaySaveGame>(UGameplayStatics::CreateSaveGameObject(UCutawaySaveGame::StaticClass()));
    if(Saved)
    {
        Saved->Scene=Final?2:Rules.Completed?FMath::Min(Rules.Scene+1,2):Rules.Scene;
        Saved->Finished=Final;
        Saved->SoundMuted=Muted;
        UGameplayStatics::SaveGameToSlot(Saved,TEXT("CutawayProgress"),0);
    }
}

void ACutawayPawn::Tone(float Frequency,float Seconds,float Volume)
{
    if(Muted) return;
    auto* Wave=NewObject<USoundWaveProcedural>(this);
    Wave->NumChannels=1;Wave->SetSampleRate(22050);Wave->Duration=Seconds;
    const int32 Count=FMath::CeilToInt(Seconds*22050);
    TArray<uint8> Bytes;Bytes.SetNumUninitialized(Count*2);
    for(int32 Index=0;Index<Count;Index++)
    {
        const double Time=Index/22050.;
        const double Envelope=FMath::Min(Time/.015,1.)*FMath::Exp(-Time*5/Seconds);
        const int16 Sample=static_cast<int16>(FMath::Sin(Time*Frequency*2*PI)*Envelope*9000);
        FMemory::Memcpy(Bytes.GetData()+Index*2,&Sample,2);
    }
    Wave->QueueAudio(Bytes.GetData(),Bytes.Num());
    UGameplayStatics::SpawnSound2D(this,Wave,Volume);
}

void ACutawayPawn::StartMusic()
{
    if(Music) return;
    MusicWave=NewObject<USoundWaveProcedural>(this);
    MusicWave->NumChannels=1;MusicWave->SetSampleRate(22050);
    MusicWave->Duration=INDEFINITELY_LOOPING_DURATION;
    FeedMusic();
    Music=UGameplayStatics::SpawnSound2D(this,MusicWave,Muted?0:.12f);
}

void ACutawayPawn::FeedMusic()
{
    if(!MusicWave || MusicWave->GetAvailableAudioByteCount()>22050*4) return;
    TArray<uint8> Bytes;Bytes.SetNumUninitialized(22050*2);
    const double Ratio=Rules.Take==0?1:Rules.Take==1?1.122462:1.189207;
    for(int32 Index=0;Index<22050;Index++)
    {
        const double Time=MusicPhase+Index/22050.;
        const double Signal=FMath::Sin(Time*65.406*Ratio*2*PI)*.5+FMath::Sin(Time*98*Ratio*2*PI)*.10+FMath::Sin(Time*130.813*Ratio*2*PI)*.06;
        const int16 Sample=static_cast<int16>(Signal*5000);
        FMemory::Memcpy(Bytes.GetData()+Index*2,&Sample,2);
    }
    MusicPhase+=1;
    MusicWave->QueueAudio(Bytes.GetData(),Bytes.Num());
}

void ACutawayPawn::Mute()
{
    Muted=!Muted;
    if(Music) Music->SetVolumeMultiplier(Muted?0:.12f);
    SaveProgress(Finished);
    SetMessage(Muted?TEXT("Sound off."):TEXT("Sound on."),2);
}

void ACutawayPawn::Tick(float DeltaSeconds)
{
    Super::Tick(DeltaSeconds);
    MessageTime=FMath::Max(0.f,MessageTime-DeltaSeconds);
    CutFlash=FMath::Max(0.f,CutFlash-DeltaSeconds);
    if(Started) FeedMusic();
    if(!Started||Paused||Finished||Rules.Completed) return;
    ViewYaw+=TurnInput*DeltaSeconds*80;
    const FRotator Heading(0,ViewYaw,0);
    FVector Motion=FRotationMatrix(Heading).GetUnitAxis(EAxis::X)*ForwardInput+FRotationMatrix(Heading).GetUnitAxis(EAxis::Y)*RightInput;
    if(Motion.SizeSquared()>1) Motion.Normalize();
    Rules=Cutaway::Move(Rules,Motion.X*3*FMath::Min(DeltaSeconds,.12f),Motion.Y*3*FMath::Min(DeltaSeconds,.12f));
    SetActorLocation(Position(Rules.X,Rules.Z,0));
    Camera->SetRelativeRotation(FRotator(ViewPitch,ViewYaw,0));
    if(Rules.Completed)
    {
        ForwardInput=RightInput=0;
        Finished=Rules.Scene==2;
        SaveProgress(Finished);
        Tone(Finished?659:523,1.4f,.4f);
    }
}

void ACutawayHUD::DrawHUD()
{
    Super::DrawHUD();
    if(!Canvas) return;
    auto* Pawn=Cast<ACutawayPawn>(GetOwningPawn());
    if(!Pawn) return;
    const auto& Rules=Pawn->GetRules();
    const float Scale=Canvas->ClipX/1440.f;
    UFont* Font=GEngine?GEngine->GetMediumFont():nullptr;
    const FLinearColor Cream=Color(0xf1e7d2),Gold=Color(Accent[Rules.Take]);
    const auto Label=[&](const FString& Value,float X,float Y,float Size,const FLinearColor& Tint)
    {
        DrawText(Value,Tint,X*Scale,Y*Scale,Font,Size*Scale,false);
    };
    Label(TEXT("cutaway."),28,20,1.65f,Cream);
    if(!Pawn->IsStarted()||Pawn->IsOnBreak()||Rules.Completed)
    {
        DrawRect(FLinearColor(0.035f,.055f,.07f,.82f),0,0,Canvas->ClipX,Canvas->ClipY);
        const float Y=Canvas->ClipY/Scale*.22f;
        Label(Pawn->IsFinished()?TEXT("That's a wrap."):Rules.Completed?TEXT("Scene complete."):Pawn->IsOnBreak()?TEXT("Between takes."):TEXT("One room. Another take."),120,Y,3.2f,Cream);
        Label(Pawn->IsFinished()?TEXT("You finished all three scenes."):Rules.Completed?TEXT("The next scene needs a different kind of cut."):TEXT("Keep one prop. Change the room at a golden floor mark. Find the exit."),120,Y+75,1.0f,Cream);
        Label(Pawn->IsFinished()?TEXT("ENTER: one more take"):Rules.Completed?TEXT("ENTER: next scene"):Pawn->IsOnBreak()?TEXT("ENTER / ESC: resume     R: restart scene"):TEXT("ENTER: play Cutaway"),120,Y+150,1.25f,Gold);
        Label(TEXT("WASD: move    MOUSE / ARROWS: look    E: keep    SPACE: cut    1/2/3: choose take"),120,Y+230,.7f,Cream);
        Label(TEXT("H: hint    ESC: pause    R: restart    Q: let go    M: mute"),120,Y+260,.7f,Cream);
        return;
    }
    DrawRect(FLinearColor(0.035f,.055f,.07f,.73f),24*Scale,78*Scale,345*Scale,132*Scale);
    Label(FString::Printf(TEXT("SCENE 0%d / 03   -   TAKE %c"),Rules.Scene+1,TEXT('A')+Rules.Take),43,94,.65f,Gold);
    Label(UTF8_TO_TCHAR(Cutaway::SceneFor(Rules).Name),43,126,1.25f,Cream);
    Label(UTF8_TO_TCHAR(Cutaway::SceneFor(Rules).Subtitle),43,170,.6f,Cream);
    const float Bottom=Canvas->ClipY/Scale-130;
    DrawRect(FLinearColor(.04f,.06f,.07f,.8f),24*Scale,Bottom*Scale,280*Scale,94*Scale);
    Label(TEXT("SURVIVES THE CUT"),42,Bottom+15,.58f,Gold);
    Label(UTF8_TO_TCHAR(Cutaway::Props[static_cast<int>(Rules.Kept)].Name),42,Bottom+42,1.25f,Cream);
    Label(Cutaway::EditingMark(Rules)==Cutaway::Mark::None?TEXT("Find a golden editing mark"):TEXT("At an editing mark - SPACE to cut"),525,Bottom+48,.72f,Gold);
    Label(TEXT("H: a little hint     ESC: pause"),1020,Bottom+52,.6f,Cream);
    DrawRect(Cream,Canvas->ClipX/2-1,Canvas->ClipY/2-1,3,3);
    const auto Nearby=Cutaway::Nearby(Rules);
    if(Nearby!=Cutaway::Prop::None)
        Label(FString(TEXT("E  -  Keep "))+UTF8_TO_TCHAR(Cutaway::Props[static_cast<int>(Nearby)].Name),600,Canvas->ClipY/Scale*.60f,.95f,Gold);
    if(Pawn->GetMessageTime()>0)
        Label(Pawn->GetMessage(),380,Canvas->ClipY/Scale*.32f,.8f,Cream);
    if(Pawn->GetCutFlash()>0)
    {
        DrawRect(FLinearColor(.015f,.025f,.035f,.90f),0,0,Canvas->ClipX,Canvas->ClipY);
        Label(FString::Printf(TEXT("TAKE %c"),TEXT('A')+Rules.Take),600,Canvas->ClipY/Scale*.45f,2.6f,Gold);
    }
}
