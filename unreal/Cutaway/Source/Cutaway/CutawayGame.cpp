#include "CutawayGame.h"
#include "Camera/CameraComponent.h"
#include "Components/SceneComponent.h"
#include "Components/StaticMeshComponent.h"
#include "Components/PointLightComponent.h"
#include "Components/SpotLightComponent.h"
#include "Components/DirectionalLightComponent.h"
#include "Components/ExponentialHeightFogComponent.h"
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
#include "Misc/CommandLine.h"
#include "Misc/Parse.h"
#include "Misc/CoreDelegates.h"

namespace {
FLinearColor Color(uint32 hex){return FLinearColor::FromSRGBColor(FColor((hex>>16)&255,(hex>>8)&255,hex&255));}
// Game coordinates are metres: x across, z along the room, y height. Unreal uses centimetres and Z up.
FVector Position(double x,double z,double y){return FVector(x*100,z*100,y*100);}
FString String(const std::string& value){return FString(UTF8_TO_TCHAR(value.c_str()));}
}

ACutawayGameMode::ACutawayGameMode(){DefaultPawnClass=ACutawayPawn::StaticClass();HUDClass=ACutawayHUD::StaticClass();}
ACutawayStage::ACutawayStage(){
 PrimaryActorTick.bCanEverTick=true;RootComponent=CreateDefaultSubobject<USceneComponent>(TEXT("SetRoot"));
 static ConstructorHelpers::FObjectFinder<UStaticMesh> cube(TEXT("/Engine/BasicShapes/Cube.Cube"));
 static ConstructorHelpers::FObjectFinder<UStaticMesh> cylinder(TEXT("/Engine/BasicShapes/Cylinder.Cylinder"));
 static ConstructorHelpers::FObjectFinder<UStaticMesh> sphere(TEXT("/Engine/BasicShapes/Sphere.Sphere"));CubeMesh=cube.Object;CylinderMesh=cylinder.Object;SphereMesh=sphere.Object;
}
UMaterialInstanceDynamic* ACutawayStage::Material(const FLinearColor& tint,const FString& surface,float glow,float metalness){
 UMaterialInterface* base=BaseMaterials.FindRef(surface);if(!base)base=BaseMaterials.FindRef(TEXT("Plaster"));if(!base)return nullptr;
 auto* mat=UMaterialInstanceDynamic::Create(base,this);mat->SetVectorParameterValue(TEXT("Tint"),tint);mat->SetVectorParameterValue(TEXT("Glow"),tint*glow);mat->SetScalarParameterValue(TEXT("Roughness"),surface==TEXT("Metal")?.75f:1.f);mat->SetScalarParameterValue(TEXT("Metalness"),metalness);return mat;
}
UStaticMeshComponent* ACutawayStage::Box(const FVector& at,const FVector& size,UMaterialInterface* mat,USceneComponent* parent,bool shadow){
 auto* mesh=NewObject<UStaticMeshComponent>(this);mesh->SetMobility(EComponentMobility::Movable);mesh->SetupAttachment(parent?parent:GetRootComponent());mesh->SetStaticMesh(CubeMesh);mesh->SetRelativeLocation(at);mesh->SetRelativeScale3D(size/100);mesh->SetCollisionEnabled(ECollisionEnabled::NoCollision);mesh->SetCastShadow(shadow);if(mat)mesh->SetMaterial(0,mat);mesh->RegisterComponent();Parts.Add(mesh);return mesh;
}
UStaticMeshComponent* ACutawayStage::Cylinder(const FVector& at,const FVector& size,UMaterialInterface* mat,USceneComponent* parent){auto* mesh=Box(at,size,mat,parent);mesh->SetStaticMesh(CylinderMesh);return mesh;}
USceneComponent* ACutawayStage::Group(const FVector& at){auto* group=NewObject<USceneComponent>(this);group->SetupAttachment(RootComponent);group->SetRelativeLocation(at);group->RegisterComponent();Parts.Add(group);return group;}
void ACutawayStage::PointLight(const FVector& at,const FLinearColor& tint,float intensity,float radius,USceneComponent* parent){auto* light=NewObject<UPointLightComponent>(this);light->SetMobility(EComponentMobility::Movable);light->SetupAttachment(parent?parent:GetRootComponent());light->SetRelativeLocation(at);light->SetLightColor(tint);light->SetIntensity(intensity);light->SetAttenuationRadius(radius);light->SetCastShadows(false);light->RegisterComponent();Parts.Add(light);}
void ACutawayStage::Text(const FString& value,const FVector& at,float size){auto* text=NewObject<UTextRenderComponent>(this);text->SetupAttachment(RootComponent);text->SetRelativeLocation(at);text->SetRelativeRotation(FRotator(0,90,0));text->SetText(FText::FromString(value));text->SetHorizontalAlignment(EHTA_Center);text->SetWorldSize(size);text->SetTextRenderColor(FColor(231,218,191));text->RegisterComponent();Parts.Add(text);}
void ACutawayStage::Lamp(const FVector& at,bool active,USceneComponent* parent){
 auto* brass=Material(Color(0xb28d54),TEXT("Metal"),0,.7f);auto* dark=Material(Color(0x26363b),TEXT("Metal"));
 Cylinder(at+Position(0,0,.07),Position(.48,.48,.14),dark,parent);
 Cylinder(at+Position(0,0,.35),Position(.38,.38,.47),Material(Color(0xffdda0),TEXT("Plaster"),active?1.2f:.04f),parent);
 for(double x:{-.17,.17})for(double z:{-.17,.17})Cylinder(at+Position(x,z,.35),Position(.04,.04,.52),brass,parent);
 Cylinder(at+Position(0,0,.61),Position(.48,.48,.08),dark,parent);
 for(double x:{-.12,.12})Box(at+Position(x,0,.73),Position(.032,.035,.19),brass,parent);
 Box(at+Position(0,0,.82),Position(.27,.035,.032),brass,parent);
 Box(at+Position(0,.19,.09),Position(.17,.08,.08),brass,parent);
 if(active)PointLight(at+Position(0,0,.35),Color(0xffd59b),1800,750,parent);
}
void ACutawayStage::Reel(const FVector& at,USceneComponent* parent){
 auto* metal=Material(Color(0xd3cab4),TEXT("Metal"),0,.8f);auto* dark=Material(Color(0x1d2e33),TEXT("Metal"));auto* body=Cylinder(at,Position(.62,.62,.075),metal,parent);body->SetRelativeRotation(FRotator(0,0,90));for(int i=0;i<5;i++){double angle=i*PI*2/5;auto* hole=Cylinder(at+Position(FMath::Sin(angle)*.18,.045,FMath::Cos(angle)*.18),Position(.12,.12,.02),dark,parent);hole->SetRelativeRotation(FRotator(0,0,90));}
}
void ACutawayStage::Mark(const Cutaway::Point& at){auto* gold=Material(Color(0xc7ab70),TEXT("Metal"),.45f,.5f);Cylinder(Position(at.X,at.Z,.032),Position(1.44,1.44,.018),gold);Cylinder(Position(at.X,at.Z,.048),Position(1.3,1.3,.015),Material(Color(0x24292a),TEXT("Concrete")));for(int i=0;i<4;i++){double a=PI*.25+i*PI*.5;Box(Position(at.X+FMath::Sin(a)*.8,at.Z+FMath::Cos(a)*.8,.04),Position(.05,.1,.02),gold);}Text(TEXT("CUT"),Position(at.X,at.Z-.45,.065),16);}
void ACutawayStage::BuildObstacle(const Cutaway::ObstacleDefinition& o,const Cutaway::State& s){
 if(!Cutaway::Active(o.TakeMask,s.Take))return;const FString kind=UTF8_TO_TCHAR(o.Kind);const bool soft=kind==TEXT("seat")||kind==TEXT("bed");const FString surface=soft?TEXT("Velvet"):kind==TEXT("crate")||kind==TEXT("platform")?TEXT("Wood"):kind==TEXT("wall")?(s.Scene==1?TEXT("Tile"):TEXT("Plaster")):TEXT("Metal");const uint32 tint=soft?(s.Scene==0?0x672c37:0x536669):surface==TEXT("Wood")?0x65553b:surface==TEXT("Metal")?0x596164:s.Scene==1?0x92a3a0:0x716c65;
 Box(Position(o.X,o.Z,(o.MinY+o.Height)/2),Position(o.Width,o.Depth,o.Height-o.MinY),Material(Color(tint),surface));
 if(kind==TEXT("seat")){for(int i=0;i<3;i++){double x=o.X-o.Width*.33+i*o.Width*.33;Box(Position(x,o.Z+.34,o.Height-.3),Position(o.Width*.28,.3,.5),Material(Color(0x872f3f),TEXT("Velvet")));}}
 if(kind==TEXT("bed")){Box(Position(o.X,o.Z,o.Height-.04),Position(o.Width*.84,o.Depth*.83,.09),Material(Color(0xb4b7a8),TEXT("Velvet")));Box(Position(o.X-o.Width*.3,o.Z,o.Height+.03),Position(.45,o.Depth*.7,.07),Material(Color(0xd0cab7),TEXT("Velvet")));}
 if(kind==TEXT("crate")||kind==TEXT("platform")){for(double z:{o.Z-o.Depth*.35,o.Z+o.Depth*.35})Box(Position(o.X,z,o.Height-.02),Position(o.Width,.075,.035),Material(Color(0x373e3d),TEXT("Metal")));}
 if(kind==TEXT("duct")){Text(TEXT("LOW SERVICE PASSAGE / CROUCH"),Position(o.X,o.Z+.73,1.52),16);}
}
void ACutawayStage::BuildLocation(const Cutaway::State& s){
 const auto& w=Cutaway::WorldFor(s);auto* metal=Material(Color(0x3e484c),TEXT("Metal"),0,.4f);auto* trim=Material(Color(0xb09261),TEXT("Metal"));
 if(s.Scene==0){
  // Proscenium, upper galleries and curtains remain beyond the playable collision envelope.
  for(double x:{-w.HalfWidth-.32,w.HalfWidth+.32}){Box(Position(x,0,2.65),Position(.45,w.HalfLength*2,5.3),Material(Color(0x582c39),TEXT("Velvet")));Box(Position(x*.94,-2,3.75),Position(.35,18,.2),trim);}
  Box(Position(0,-w.HalfLength-.2,2.8),Position(w.HalfWidth*2,.3,5.6),Material(Color(0x421d28),TEXT("Velvet")));Box(Position(0,-w.HalfLength-.04,3.8),Position(9,.06,2.25),Material(Color(0xc1b699),TEXT("Plaster"),.12f));
  Box(Position(0,w.HalfLength+.18,3.5),Position(3,.45,1.3),metal);Cylinder(Position(0,w.HalfLength-.08,3.3),Position(.32,.32,.45),metal)->SetRelativeRotation(FRotator(90,0,0));
  Text(TEXT("THE LAST SHOWING"),Position(0,-w.HalfLength+.25,4.65),38);
 }else if(s.Scene==1){
  for(double x:{-w.HalfWidth+.04,w.HalfWidth-.04})for(double z:{-11.,-5.,4.,10.}){Box(Position(x,z,1.25),Position(.06,2.1,.9),Material(Color(0x647d76),TEXT("Tile")));Cylinder(Position(x,z,2.95),Position(.1,.1,5.8),metal)->SetRelativeRotation(FRotator(90,0,0));}
  Box(Position(0,0,-1.1),Position(w.HalfWidth*2,w.GapHalfLength*2,.03),Material(Color(0x163d42),TEXT("Water"),.04f));
  Text(TEXT("WARD 03 / DRAIN RECOVERY"),Position(0,w.HalfLength-.3,3.4),27);
  for(double z:{-10.,7.}){Box(Position(0,z,4.35),Position(w.HalfWidth*2,.15,.17),metal);PointLight(Position(0,z,3.75),Color(s.Take==2?0x8caed1:0xa6d6c8),s.Take==2?800:1300,1250);}
 }else{
  for(double x:{-w.HalfWidth-.25,w.HalfWidth+.25})for(double z:{-14.,-7.,0.,7.,14.}){Box(Position(x,z,3),Position(.3,.3,6),metal);auto* cross=Box(Position(x,z,4),Position(.17,6,.17),metal);cross->SetRelativeRotation(FRotator(0,0,35));}
  for(double z:{-15.,-7.,7.,15.})Box(Position(0,z,5.4),Position(w.HalfWidth*2,.2,.25),metal);
  for(int i=0;i<7;i++){double x=-8.4+i*2.8;Cylinder(Position(x,-w.HalfLength-4,6),Position(.2,.2,12),metal);Box(Position(x,-w.HalfLength-4,10.2),Position(2.2,.15,.12),metal);}
  Text(TEXT("DEAD AIR / THE MISSING SECONDS"),Position(0,w.HalfLength-.3,3.4),28);
  for(double z:{-13.,11.})PointLight(Position(0,z,3.9),Color(s.Take==2?0xaa98db:0xc67f64),1100,1500);
 }
}
void ACutawayStage::BuildHunter(){
 HunterRoot=Group(FVector::ZeroVector);auto* coat=Material(Color(0x19252a),TEXT("Velvet"));auto* skin=Material(Color(0xc1b599),TEXT("Mask"));auto* dark=Material(Color(0x080e12),TEXT("Metal"));
 Box(Position(0,0,1.03),Position(.57,.32,.82),coat,HunterRoot);Box(Position(0,0,.7),Position(.66,.36,.38),coat,HunterRoot);Box(Position(0,-.015,1.64),Position(.31,.23,.43),skin,HunterRoot);Box(Position(-.08,-.14,1.69),Position(.064,.028,.07),dark,HunterRoot);Box(Position(.08,-.14,1.69),Position(.064,.028,.07),dark,HunterRoot);Box(Position(0,-.141,1.5),Position(.055,.024,.12),dark,HunterRoot);
 HunterLeftLeg=Box(Position(-.17,0,.29),Position(.18,.2,.58),coat,HunterRoot);HunterRightLeg=Box(Position(.17,0,.29),Position(.18,.2,.58),coat,HunterRoot);Box(Position(-.4,0,1),Position(.14,.16,.7),coat,HunterRoot);Box(Position(.4,0,1),Position(.14,.16,.7),coat,HunterRoot);Box(Position(.4,-.02,.6),Position(.13,.16,.2),skin,HunterRoot);
}
void ACutawayStage::BuildMara(const Cutaway::State& s){
 if(!Cutaway::OnSet(s,Cutaway::Prop::Mara)&&s.Kept!=Cutaway::Prop::Mara)return;
 const auto p=Cutaway::ObjectInfo(s,Cutaway::Prop::Mara);MaraRoot=Group(Position(s.Kept==Cutaway::Prop::Mara?s.X:p.X,s.Kept==Cutaway::Prop::Mara?s.Z:p.Z,0));
 auto* coat=Material(Color(0xb17b47),TEXT("Velvet"));auto* shirt=Material(Color(0x587e79),TEXT("Velvet"));
 auto* skin=Material(Color(0xbd9274),TEXT("Plaster"));auto* hair=Material(Color(0x352f2a),TEXT("Velvet"));auto* boots=Material(Color(0x3a4542),TEXT("Metal"));
 auto Sphere=[&](const FVector& at,const FVector& size,UMaterialInterface* mat){auto* part=Box(at,size,mat,MaraRoot);part->SetStaticMesh(SphereMesh);return part;};
 Sphere(Position(0,0,1.1),Position(.47,.30,.58),shirt);Box(Position(0,.025,.86),Position(.49,.31,.55),coat,MaraRoot);
 Sphere(Position(0,0,1.52),Position(.34,.32,.43),hair);Sphere(Position(0,-.055,1.50),Position(.29,.26,.35),skin);
 for(double x:{-.055,.055})Sphere(Position(x,-.177,1.53),Position(.025,.016,.022),hair);
 Box(Position(0,-.17,1.39),Position(.055,.01,.008),coat,MaraRoot);Box(Position(0,-.01,1.35),Position(.33,.31,.10),Material(Color(0xdac099),TEXT("Velvet")),MaraRoot);
 for(double x:{-.29,.29}){Cylinder(Position(x,0,1.05),Position(.13,.13,.51),coat,MaraRoot);Sphere(Position(x,-.02,.76),Position(.12,.10,.16),skin);}
 MaraLeftLeg=Cylinder(Position(-.12,0,.36),Position(.15,.15,.62),shirt,MaraRoot);MaraRightLeg=Cylinder(Position(.12,0,.36),Position(.15,.15,.62),shirt,MaraRoot);
 for(double x:{-.12,.12})Box(Position(x,-.045,.065),Position(.15,.24,.13),boots,MaraRoot);
 PointLight(Position(.15,-.45,1.5),Color(0xffd7a3),120,260,MaraRoot);
 if(s.Kept!=Cutaway::Prop::Mara)Text(TEXT("MARA / KEEP ME THROUGH THE LAST CUT"),Position(p.X,p.Z,2.1),13);
}
bool ACutawayStage::HasMaraActor() const{return IsValid(MaraRoot)&&MaraRoot->IsVisible();}
void ACutawayStage::Build(const Cutaway::State& s){
 for(auto* p:Parts)if(IsValid(p))p->DestroyComponent();Parts.Empty();HeldRoot=HunterRoot=MaraRoot=nullptr;HunterLeftLeg=HunterRightLeg=MaraLeftLeg=MaraRightLeg=nullptr;Current=s;
 for(const TCHAR* surface:{TEXT("Wood"),TEXT("Plaster"),TEXT("Velvet"),TEXT("Tile"),TEXT("Concrete"),TEXT("Metal"),TEXT("Mask"),TEXT("Water")}){FString key=surface,path=FString::Printf(TEXT("/Game/Materials/M_Cutaway%s.M_Cutaway%s"),surface,surface);auto* base=LoadObject<UMaterialInterface>(nullptr,*path);if(!base)base=LoadObject<UMaterialInterface>(nullptr,TEXT("/Engine/BasicShapes/BasicShapeMaterial.BasicShapeMaterial"));BaseMaterials.Add(key,base);}
 const auto& a=Cutaway::SceneFor(s);const auto& w=a.World;const bool dark=s.Take==1;
 auto* floor=Material(Color(s.Scene==0?0x706047:s.Scene==1?0x6d8983:0x5c6264),s.Scene==0?TEXT("Wood"):s.Scene==1?TEXT("Tile"):TEXT("Metal"));auto* wall=Material(Color(s.Scene==0?0x766659:s.Scene==1?0x9baaa3:0x47535a),s.Scene==1?TEXT("Tile"):TEXT("Concrete"));
 for(int side:{-1,1})Box(Position(0,side*(w.HalfLength+w.GapHalfLength)/2,-.14),Position(w.HalfWidth*2,w.HalfLength-w.GapHalfLength,.28),floor);
 Box(Position(-w.HalfWidth-.13,0,2.55),Position(.26,w.HalfLength*2,5.1),wall);Box(Position(w.HalfWidth+.13,0,2.55),Position(.26,w.HalfLength*2,5.1),wall);Box(Position(0,w.HalfLength+.13,2.55),Position(w.HalfWidth*2,.26,5.1),wall);
 const double sideWidth=w.HalfWidth-1.42;for(int side:{-1,1})Box(Position(side*(1.42+sideWidth/2),-w.HalfLength-.12,2.55),Position(sideWidth,.24,5.1),wall);
 if(!Cutaway::ExitOpen(s))Box(Position(0,w.ExitZ-.76,1.65),Position(2.84,.22,3.3),Material(Color(0x3b4549),TEXT("Metal")));
 Text(Cutaway::ExitOpen(s)?TEXT("EXIT / OPEN"):TEXT("EXIT / LOCKED"),Position(0,w.ExitZ-.59,3.45),24);PointLight(Position(0,w.ExitZ-.4,2.5),Color(Cutaway::ExitOpen(s)?0x92cdb9:0xbc615c),Cutaway::ExitOpen(s)?2200:500,900);
 if(Cutaway::HasObject(s,Cutaway::Prop::Bridge)){
  auto* wood=Material(Color(s.Kept==Cutaway::Prop::Bridge?0xc1a57b:0x706447),TEXT("Wood"));for(int i=0;i<16;i++)Box(Position(0,-w.GapHalfLength+(i+.5)*w.GapHalfLength/8,-.025),Position(w.BridgeHalfWidth*2,w.GapHalfLength/8-.018,.09),wood);
  for(double x:{-w.BridgeHalfWidth+.05,w.BridgeHalfWidth-.05})Box(Position(x,0,-.16),Position(.14,w.GapHalfLength*2,.19),Material(Color(0x293538),TEXT("Metal")));
 }
 for(const auto& o:a.Obstacles)BuildObstacle(o,s);BuildLocation(s);Mark(w.NearMark);if(a.FarEditingMark)Mark(w.FarMark);
 for(int i=2;i<=3;i++){auto id=static_cast<Cutaway::Prop>(i);if(Cutaway::OnSet(s,id)){auto p=Cutaway::ObjectInfo(s,id);Box(Position(p.X,p.Z,.33),Position(.75,.75,.66),Material(Color(0x343c3f),TEXT("Metal")));if(id==Cutaway::Prop::Lamp)Lamp(Position(p.X,p.Z,.67),true);else Reel(Position(p.X,p.Z,1.08));}}
 if(s.Scene==2){
  Box(Position(2.8,-13.15,1.04),Position(.58,.74,.52),Material(Color(0x405353),TEXT("Metal")));
  auto* lens=Cylinder(Position(2.8,-13.58,1.04),Position(.25,.25,.28),Material(Color(0xc1b699),TEXT("Metal")));lens->SetRelativeRotation(FRotator(90,0,0));
  if(Cutaway::Flag(s,"reelLoaded"))Reel(Position(2.57,-13.3,1.53));
  Text(Cutaway::Flag(s,"reelLoaded")?TEXT("THE REEL STAYS HERE / KEEP MARA"):TEXT("RESTORE THE MISSING ESCAPE"),Position(2.8,-12.75,.82),12);
 }
 for(const auto& station:a.Stations)if(Cutaway::Active(station.TakeMask,s.Take)){
  const bool note=station.Kind==Cutaway::StationKind::Note;Box(Position(station.Position.X,station.Position.Z,station.Y),Position(note?.64:.92,.08,note?.8:.66),Material(Color(note?0xc8bb95:0x476767),note?TEXT("Plaster"):TEXT("Metal"),note?.015f:.09f));
  Text(UTF8_TO_TCHAR(station.Label),Position(station.Position.X,station.Position.Z+.13,station.Y+.55),13);if(!note)for(int i=0;i<3;i++)Cylinder(Position(station.Position.X-.25+i*.25,station.Position.Z+.09,station.Y),Position(.17,.17,.055),Material(Color(0xd1b476),TEXT("Metal")))->SetRelativeRotation(FRotator(90,0,0));
 }
 for(const auto& hide:a.HidingSpots){auto* cabinet=Material(Color(s.Scene==0?0x544533:0x405b58),s.Scene==0?TEXT("Wood"):TEXT("Metal"));Box(Position(hide.Position.X,hide.Position.Z,1.07),Position(.85,.6,2.14),cabinet);Text(TEXT("HIDE / E"),Position(hide.Position.X,hide.Position.Z+.35,1.62),14);}
 auto* sky=NewObject<UDirectionalLightComponent>(this);sky->SetupAttachment(RootComponent);sky->SetRelativeRotation(FRotator(-70,-30,0));sky->SetLightColor(Color(s.Scene==0?0xf0cba0:s.Scene==1?0xa9d4cf:0xa9b8d5));sky->SetIntensity(dark?.28f:s.Take==2?.5f:.9f);sky->SetCastShadows(true);sky->RegisterComponent();Parts.Add(sky);
 auto* fog=NewObject<UExponentialHeightFogComponent>(this);fog->SetupAttachment(RootComponent);fog->SetFogDensity(s.Scene==2?.035f:.016f);fog->SetFogInscatteringColor(Color(s.Scene==0?0x11131b:s.Scene==1?0x10292b:0x1a202d));fog->RegisterComponent();Parts.Add(fog);
 if(s.Scene==0)for(double z:{-6.,6.})PointLight(Position(0,z,4.1),Color(dark?0x8199bd:0xe6be80),dark?550:1700,1500);
 BuildHunter();BuildMara(s);if(s.Kept==Cutaway::Prop::Lamp||s.Kept==Cutaway::Prop::Reel){HeldRoot=Group(FVector::ZeroVector);HeldRoot->SetRelativeScale3D(FVector(.55));if(s.Kept==Cutaway::Prop::Lamp)Lamp(FVector::ZeroVector,true,HeldRoot);else Reel(FVector::ZeroVector,HeldRoot);}
}
void ACutawayStage::Tick(float dt){
 Super::Tick(dt);AnimationTime+=dt;auto* pawn=Cast<ACutawayPawn>(UGameplayStatics::GetPlayerPawn(this,0));if(!pawn)return;Current=pawn->GetRules();const auto& h=Current.Hunter;
 const bool playing=pawn->IsStarted()&&!pawn->IsOnBreak()&&!pawn->IsReading()&&!pawn->IsFinished()&&Cutaway::Alive(Current);
 if(HunterRoot){HunterRoot->SetVisibility(h.Mode!="dormant"&&!pawn->IsFinished(),true);HunterRoot->SetWorldLocation(Position(h.X,h.Z,0));HunterRoot->SetWorldRotation(FRotator(0,-FMath::RadiansToDegrees(h.Heading),0));const float swing=!playing||h.Mode=="stunned"||h.Mode=="search"?0:FMath::Sin(AnimationTime*(h.Mode=="chase"?11:6))*18;if(HunterLeftLeg)HunterLeftLeg->SetRelativeRotation(FRotator(swing,0,0));if(HunterRightLeg)HunterRightLeg->SetRelativeRotation(FRotator(-swing,0,0));}
 if(MaraRoot){
  if(pawn->IsFinished()){MaraRoot->SetWorldLocation(Position(1.13,Cutaway::WorldFor(Current).ExitZ-.32,0));MaraRoot->SetWorldRotation(FRotator(0,180,0));}
  else if(Current.Kept==Cutaway::Prop::Mara){
   const FRotator facing(0,pawn->GetViewRotation().Yaw,0);const FVector forward=FRotationMatrix(facing).GetUnitAxis(EAxis::X),right=FRotationMatrix(facing).GetUnitAxis(EAxis::Y);
   double x=Current.X-forward.X*.65+right.X*.48,z=Current.Z-forward.Y*.65+right.Y*.48;if(!Cutaway::Walkable(Current,x,z)){x=Current.X;z=Current.Z;}
   const FVector target=Position(x,z,0),next=FMath::VInterpTo(MaraRoot->GetComponentLocation(),target,dt,9);MaraRoot->SetWorldLocation(Cutaway::Walkable(Current,next.X/100,next.Y/100)?next:target);MaraRoot->SetWorldRotation(FRotator(0,facing.Yaw+90,0));
  }else MaraRoot->SetWorldRotation(FRotator(0,(pawn->GetActorLocation()-MaraRoot->GetComponentLocation()).Rotation().Yaw+90,0));
  const bool moving=(pawn->GetActorLocation()-LastPlayerPosition).SizeSquared()>.01f;
  const float swing=playing&&Current.Kept==Cutaway::Prop::Mara&&moving?FMath::Sin(AnimationTime*8)*12:0;
  if(MaraLeftLeg)MaraLeftLeg->SetRelativeRotation(FRotator(swing,0,0));if(MaraRightLeg)MaraRightLeg->SetRelativeRotation(FRotator(-swing,0,0));
 }
 LastPlayerPosition=pawn->GetActorLocation();
 if(HeldRoot){const FRotator facing=pawn->GetViewRotation();const FVector forward=FRotationMatrix(facing).GetUnitAxis(EAxis::X),right=FRotationMatrix(facing).GetUnitAxis(EAxis::Y);HeldRoot->SetWorldLocation(pawn->GetActorLocation()+FVector(0,0,Cutaway::Height(Current)*100-45)+forward*55-right*30);HeldRoot->SetWorldRotation(FRotator(0,facing.Yaw+90,0));HeldRoot->SetVisibility(Current.Hiding.empty(),true);}
}

ACutawayPawn::ACutawayPawn(){PrimaryActorTick.bCanEverTick=true;RootComponent=CreateDefaultSubobject<USceneComponent>(TEXT("PlayerRoot"));Camera=CreateDefaultSubobject<UCameraComponent>(TEXT("FirstPersonCamera"));Camera->SetupAttachment(RootComponent);Camera->SetRelativeLocation(FVector(0,0,165));Camera->SetFieldOfView(72);Flashlight=CreateDefaultSubobject<USpotLightComponent>(TEXT("PlayerFlashlight"));Flashlight->SetupAttachment(Camera);Flashlight->SetIntensity(6500);Flashlight->SetAttenuationRadius(1250);Flashlight->SetInnerConeAngle(15);Flashlight->SetOuterConeAngle(29);Flashlight->SetLightColor(Color(0xe8d8b6));Flashlight->SetCastShadows(true);}
void ACutawayPawn::BeginPlay(){
 Super::BeginPlay();Rules=Cutaway::MakeState();
#if PLATFORM_ANDROID || PLATFORM_IOS
 TouchControls=true;
#else
 TouchControls=FParse::Param(FCommandLine::Get(),TEXT("CutawayTouch"));
#endif
#if !UE_BUILD_SHIPPING
 QaEnabled=FParse::Param(FCommandLine::Get(),TEXT("CutawayQA"));
#endif
 FCoreDelegates::ApplicationWillDeactivateDelegate.AddUObject(this,&ACutawayPawn::OnAppDeactivated);
 FCoreDelegates::ApplicationWillEnterBackgroundDelegate.AddUObject(this,&ACutawayPawn::OnAppDeactivated);
 if(auto* saved=Cast<UCutawaySaveGame>(UGameplayStatics::LoadGameFromSlot(TEXT("CutawayProgress"),0))){
  Muted=saved->SoundMuted;
  Rules.Story=saved->StoryMode;
  if(saved->Version==3&&saved->Scene>=0&&saved->Scene<3){Cutaway::State s=Cutaway::MakeState(saved->Scene,saved->StoryMode);s.Take=saved->Take;s.Kept=static_cast<Cutaway::Prop>(saved->Kept);s.Cuts=saved->Cuts;s.Deaths=saved->Deaths;s.Jumps=saved->Jumps;s.X=saved->X;s.Z=saved->Z;s.Y=saved->Y;s.Time=saved->Time;s.Stamina=saved->Stamina;s.Crouched=saved->Crouched;s.Flashlight=saved->Flashlight;
   for(const FString& f:saved->Flags)s.Flags[TCHAR_TO_UTF8(*f)]=true;for(const FString& note:saved->Notes)s.Notes.push_back(TCHAR_TO_UTF8(*note));
   if(Cutaway::ValidCheckpoint(s)){s.Hunter.WakeAt=std::string(Cutaway::SceneFor(s).Hunter.WakeFlag).size()&&!Cutaway::Flag(s,Cutaway::SceneFor(s).Hunter.WakeFlag)?-1:s.Time+12*(s.Story?1.4:1);if(saved->Finished&&s.Scene==2&&Cutaway::AtExit(s)){s.Completed=true;Started=Finished=true;}Rules=s;}
  }
 }
 Stage=GetWorld()->SpawnActor<ACutawayStage>();SyncStage();SyncPose();if(auto* player=Cast<APlayerController>(GetController())){player->bEnableTouchEvents=true;player->SetInputMode(FInputModeGameOnly());player->bShowMouseCursor=false;}
 UpdateInputMode();WriteQASnapshot();
}
void ACutawayPawn::SetupPlayerInputComponent(UInputComponent* input){
 Super::SetupPlayerInputComponent(input);input->BindAxis(TEXT("MoveForward"),this,&ACutawayPawn::Forward);input->BindAxis(TEXT("MoveRight"),this,&ACutawayPawn::Right);input->BindAxis(TEXT("Turn"),this,&ACutawayPawn::Turn);input->BindAxis(TEXT("TurnKeys"),this,&ACutawayPawn::TurnKeys);input->BindAxis(TEXT("LookUp"),this,&ACutawayPawn::Look);
 input->BindAction(TEXT("Interact"),IE_Pressed,this,&ACutawayPawn::Interact);input->BindAction(TEXT("Drop"),IE_Pressed,this,&ACutawayPawn::Drop);input->BindAction(TEXT("Jump"),IE_Pressed,this,&ACutawayPawn::Jump);input->BindAction(TEXT("Crouch"),IE_Pressed,this,&ACutawayPawn::Crouch);input->BindAction(TEXT("Sprint"),IE_Pressed,this,&ACutawayPawn::SprintOn);input->BindAction(TEXT("Sprint"),IE_Released,this,&ACutawayPawn::SprintOff);input->BindAction(TEXT("Flashlight"),IE_Pressed,this,&ACutawayPawn::ToggleFlashlight);input->BindAction(TEXT("Journal"),IE_Pressed,this,&ACutawayPawn::Journal);
 input->BindAction(TEXT("Cut"),IE_Pressed,this,&ACutawayPawn::NextTake);input->BindAction(TEXT("TakeA"),IE_Pressed,this,&ACutawayPawn::TakeA);input->BindAction(TEXT("TakeB"),IE_Pressed,this,&ACutawayPawn::TakeB);input->BindAction(TEXT("TakeC"),IE_Pressed,this,&ACutawayPawn::TakeC);input->BindAction(TEXT("Pause"),IE_Pressed,this,&ACutawayPawn::Pause);input->BindAction(TEXT("Enter"),IE_Pressed,this,&ACutawayPawn::Enter);input->BindAction(TEXT("Restart"),IE_Pressed,this,&ACutawayPawn::Restart);input->BindAction(TEXT("Hint"),IE_Pressed,this,&ACutawayPawn::Hint);input->BindAction(TEXT("Mute"),IE_Pressed,this,&ACutawayPawn::Mute);input->BindAction(TEXT("StoryMode"),IE_Pressed,this,&ACutawayPawn::StoryMode);
 input->BindAction(TEXT("Digit0"),IE_Pressed,this,&ACutawayPawn::Digit0);input->BindAction(TEXT("Digit4"),IE_Pressed,this,&ACutawayPawn::Digit4);input->BindAction(TEXT("Digit5"),IE_Pressed,this,&ACutawayPawn::Digit5);input->BindAction(TEXT("Digit6"),IE_Pressed,this,&ACutawayPawn::Digit6);input->BindAction(TEXT("Digit7"),IE_Pressed,this,&ACutawayPawn::Digit7);input->BindAction(TEXT("Digit8"),IE_Pressed,this,&ACutawayPawn::Digit8);input->BindAction(TEXT("Digit9"),IE_Pressed,this,&ACutawayPawn::Digit9);input->BindAction(TEXT("ClearEntry"),IE_Pressed,this,&ACutawayPawn::ClearEntry);
 input->BindAction(TEXT("Click"),IE_Pressed,this,&ACutawayPawn::Click);
 input->BindTouch(IE_Pressed,this,&ACutawayPawn::TouchPressed);input->BindTouch(IE_Repeat,this,&ACutawayPawn::TouchMoved);input->BindTouch(IE_Released,this,&ACutawayPawn::TouchReleased);
}
void ACutawayPawn::Forward(float v){if(FMath::Abs(v)<.01f)SuppressForward=false;ForwardInput=SuppressForward?0:v;}
void ACutawayPawn::Right(float v){if(FMath::Abs(v)<.01f)SuppressRight=false;RightInput=SuppressRight?0:v;}
void ACutawayPawn::Turn(float v){if(Started&&!Paused&&!Finished&&!IsReading()&&Cutaway::Alive(Rules))ViewYaw+=v*1.6f;}
void ACutawayPawn::TurnKeys(float v){if(FMath::Abs(v)<.01f)SuppressTurn=false;TurnInput=SuppressTurn?0:v;}
void ACutawayPawn::Look(float v){if(Started&&!Paused&&!Finished&&!IsReading()&&Cutaway::Alive(Rules))ViewPitch=FMath::Clamp(ViewPitch+v*1.4f,-65.f,60.f);}
void ACutawayPawn::SetMessage(const FString& value,float seconds){Message=value;MessageTime=seconds;}
void ACutawayPawn::SyncPose(){SetActorLocation(Position(Rules.X,Rules.Z,Rules.Y));Camera->SetRelativeLocation(FVector(0,0,Cutaway::Height(Rules)*100));Camera->SetRelativeRotation(FRotator(ViewPitch,ViewYaw,0));Flashlight->SetVisibility(Rules.Flashlight&&Rules.Hiding.empty()&&!Rules.Dead);}
void ACutawayPawn::SyncStage(){FString key=FString::Printf(TEXT("%d:%d:%d"),Rules.Scene,Rules.Take,static_cast<int>(Rules.Kept));for(const auto& f:Rules.Flags)key+=String(f.first)+FString(f.second?TEXT("1"):TEXT("0"));if(Stage&&key!=StageKey){StageKey=key;Stage->Build(Rules);}}
void ACutawayPawn::Apply(const Cutaway::Result& r){Rules=r.Value;SyncStage();SyncPose();if(!r.Ok){SetMessage(String(r.Reason));Tone(174,.15f,.1f);}else if(!r.Message.empty())SetMessage(String(r.Message));SaveProgress(Finished);}
void ACutawayPawn::CloseDialog(){DialogText.Empty();DialogTitle.Empty();ActiveStation.clear();ActiveNote.clear();PuzzleValues.clear();Playback=JournalOpen=false;PlaybackTime=0;ResetControls();UpdateInputMode();}
void ACutawayPawn::Interact(){
 if(IsReading()){if(!HasPuzzle())CloseDialog();return;}if(!Started||Paused||Finished||!Cutaway::Alive(Rules))return;const auto target=Cutaway::NearbyTarget(Rules);if(!target){SetMessage(TEXT("Move closer to a clue, mechanism, prop, or cabinet."));return;}auto r=Cutaway::Interact(Rules,target.Id);Apply(r);if(r.Ok&&(r.Kind=="note"||r.Kind=="code"||r.Kind=="sequence")){DialogTitle=String(target.Label);DialogText=String(r.Content);if(r.Kind=="note")ActiveNote=target.Id;else{ActiveStation=target.Id;ResetPuzzle();}ResetControls();UpdateInputMode();}else if(r.Ok)Tone(523,.25f,.12f);
}
void ACutawayPawn::Drop(){if(Started&&!Paused&&!IsReading()&&Rules.Kept!=Cutaway::Prop::None)Apply(Cutaway::Keep(Rules,Rules.Kept));}
void ACutawayPawn::Jump(){if(Started&&!Paused&&!IsReading())Apply(Cutaway::Jump(Rules));}
void ACutawayPawn::Crouch(){if(Started&&!Paused&&!IsReading()){Sprinting=TouchRunning=false;Apply(Cutaway::Crouch(Rules));}}
void ACutawayPawn::SprintOn(){if(!Started||Paused||Finished||IsReading()||!Cutaway::Alive(Rules))return;if(Rules.Crouched){const auto r=Cutaway::Crouch(Rules,0);Apply(r);if(!r.Ok)return;}Sprinting=true;}
void ACutawayPawn::SprintOff(){Sprinting=false;}
void ACutawayPawn::ToggleFlashlight(){if(Started&&!Paused&&!IsReading())Apply(Cutaway::ToggleLight(Rules));}
void ACutawayPawn::Journal(){if(IsReading()){CloseDialog();return;}if(!Started||Finished||Rules.Dead)return;JournalOpen=true;JournalPage=0;UpdateJournalPage();ResetControls();UpdateInputMode();}
void ACutawayPawn::UpdateJournalPage(){
 DialogTitle=TEXT("EDITOR'S JOURNAL");ActiveNote.clear();
 DialogText=String(Cutaway::ObjectiveText(Rules))+TEXT("\n\n");
 if(Rules.Notes.empty()){DialogText+=TEXT("Read a poster or service note to record it. Your collected clues stay through cuts and checkpoint retries.");return;}
 JournalPage=FMath::Clamp(JournalPage,0,static_cast<int32>(Rules.Notes.size())-1);ActiveNote=Rules.Notes[static_cast<std::size_t>(JournalPage)];
 DialogTitle+=FString::Printf(TEXT(" / CLUE %d OF %d"),JournalPage+1,static_cast<int32>(Rules.Notes.size()));
 if(const auto* note=GetNoteStation())DialogText+=String(note->Text);
}
void ACutawayPawn::ChangeTake(int take){if(!Started||Paused||Finished||IsReading())return;auto r=Cutaway::Cut(Rules,take);Apply(r);if(r.Ok){CutFlash=.32f;Tone(130,.055f,.32f);}}
void ACutawayPawn::NextTake(){ChangeTake((Rules.Take+1)%Cutaway::SceneFor(Rules).TakeCount);}
void ACutawayPawn::TakeA(){if(HasPuzzle())Digit(1);else ChangeTake(0);}
void ACutawayPawn::TakeB(){if(HasPuzzle())Digit(2);else ChangeTake(1);}
void ACutawayPawn::TakeC(){if(HasPuzzle())Digit(3);else ChangeTake(2);}
void ACutawayPawn::Digit(int v){const auto* station=Cutaway::Station(Rules,ActiveStation);if(!station)return;if(std::string(station->UI)=="power"){if(PuzzleValues.size()!=3)PuzzleValues={1,0,0};if(v>=1&&v<=3)PuzzleValues[v-1]=1-PuzzleValues[v-1];return;}if(PuzzleValues.size()>=station->Solution.size()||std::find(PuzzleValues.begin(),PuzzleValues.end(),v)!=PuzzleValues.end())return;if(!station->Choices.empty()&&!std::any_of(station->Choices.begin(),station->Choices.end(),[&](const Cutaway::ChoiceDefinition& c){return c.Value==v;}))return;
 if(std::string(station->UI)=="film"){const std::string note=v==2?"carrier-note":v==1?"interval-note":"echo-note";if(std::find(Rules.Notes.begin(),Rules.Notes.end(),note)==Rules.Notes.end()){SetMessage(TEXT("Find this film fragment before adding it to the ending."));return;}}
 PuzzleValues.push_back(v);}
void ACutawayPawn::Digit0(){Digit(0);}void ACutawayPawn::Digit4(){Digit(4);}void ACutawayPawn::Digit5(){Digit(5);}void ACutawayPawn::Digit6(){Digit(6);}void ACutawayPawn::Digit7(){Digit(7);}void ACutawayPawn::Digit8(){Digit(8);}void ACutawayPawn::Digit9(){Digit(9);}
void ACutawayPawn::ClearEntry(){const auto* station=Cutaway::Station(Rules,ActiveStation);if(station&&std::string(station->UI)=="power")PuzzleValues={1,0,0};else if(!PuzzleValues.empty())PuzzleValues.pop_back();}
FString ACutawayPawn::GetPuzzleEntry() const{FString value;const auto* station=Cutaway::Station(Rules,ActiveStation);if(!station)return value;const bool power=std::string(station->UI)=="power";for(std::size_t i=0;i<station->Solution.size();i++){value+=i<station->SlotLabels.size()?String(station->SlotLabels[i])+TEXT(": "):TEXT("");FString chosen=TEXT("--");if(i<PuzzleValues.size()){if(power)chosen=PuzzleValues[i]?TEXT("ON"):TEXT("OFF");else for(const auto& c:station->Choices)if(c.Value==PuzzleValues[i])chosen=String(c.Label);}value+=chosen+TEXT("\n");}if(power){const int used=PuzzleValues.size()==3?PuzzleValues[0]*3+PuzzleValues[1]*4+PuzzleValues[2]*2:0;value+=FString::Printf(TEXT("Supply: %d / 6 units"),used);}return value;}
void ACutawayPawn::Pause(){if(IsReading()){CloseDialog();return;}if(Started&&!Finished&&!Rules.Completed&&!Rules.Dead){Paused=!Paused;ResetControls();UpdateInputMode();}}
void ACutawayPawn::Enter(){
 if(HasPuzzle()){const bool film=std::string(GetPuzzleStation()->UI)=="film";auto r=Cutaway::Solve(Rules,ActiveStation,PuzzleValues);Apply(r);if(r.Ok){CloseDialog();Tone(523,.5f,.2f);if(film){Playback=true;PlaybackTime=0;DialogTitle=TEXT("THE MISSING SECONDS");DialogText=TEXT("The key. The unlocked door. Mara reaching the other side.\n\nThe restored reel stays in the projector. Mara is back in C. Keep her beside it, choose A at the gold circle, and reach the exit together.");UpdateInputMode();}}return;}if(IsReading()){CloseDialog();return;}if(Paused){Paused=false;ResetControls();UpdateInputMode();return;}if(Rules.Dead){Retry();return;}
 if(Started&&!Finished&&!Rules.Completed)return;if(Finished){Rules=Cutaway::MakeState(0,Rules.Story);Finished=false;}else if(Rules.Completed)Rules=Cutaway::MakeState(Rules.Scene+1,Rules.Story);Started=true;Paused=false;ResetControls();ViewYaw=-90;ViewPitch=-4;SyncStage();SyncPose();StartMusic();SaveProgress();UpdateInputMode();SetMessage(UTF8_TO_TCHAR(Cutaway::SceneFor(Rules).Intro),12);
}
void ACutawayPawn::Retry(){Rules=Cutaway::Retry(Rules);Finished=Paused=false;CloseDialog();ViewYaw=-90;ViewPitch=-4;SyncStage();SyncPose();SaveProgress();SetMessage(TEXT("Checkpoint restored. Solved mechanisms and journal clues are safe."));}
void ACutawayPawn::Restart(){if(!Started)return;Rules=Cutaway::MakeState(Rules.Scene,Rules.Story);Finished=Paused=false;CloseDialog();ViewYaw=-90;ViewPitch=-4;SyncStage();SyncPose();SaveProgress();}
void ACutawayPawn::Hint(){if(!Started||Finished)return;const auto& hints=Cutaway::SceneFor(Rules).Hints;const int index=Cutaway::NextHint(Rules);if(index>=0&&index<static_cast<int>(hints.size()))SetMessage(UTF8_TO_TCHAR(hints[static_cast<std::size_t>(index)]),12);}
void ACutawayPawn::StoryMode(){Rules.Story=!Rules.Story;SaveProgress(Finished);SetMessage(Rules.Story?TEXT("Story mode: slower pursuit, more time, lower stamina drain."):TEXT("Standard mode: full pursuit pressure."),5);}
void ACutawayPawn::SaveProgress(bool final){
 Cutaway::State checkpoint=Rules;if(checkpoint.Dead)checkpoint=Cutaway::Retry(checkpoint);if(!checkpoint.Grounded||!checkpoint.Hiding.empty()||!Cutaway::ValidCheckpoint(checkpoint))return;
 if(checkpoint.Completed&&!final)checkpoint=Cutaway::MakeState(FMath::Min(checkpoint.Scene+1,2),checkpoint.Story);
 auto* saved=Cast<UCutawaySaveGame>(UGameplayStatics::CreateSaveGameObject(UCutawaySaveGame::StaticClass()));if(!saved)return;saved->Version=3;saved->Scene=checkpoint.Scene;saved->Take=checkpoint.Take;saved->Kept=static_cast<int>(checkpoint.Kept);saved->Cuts=checkpoint.Cuts;saved->Deaths=checkpoint.Deaths;saved->Jumps=checkpoint.Jumps;saved->Finished=final;saved->StoryMode=checkpoint.Story;saved->SoundMuted=Muted;saved->Crouched=checkpoint.Crouched;saved->Flashlight=checkpoint.Flashlight;saved->X=checkpoint.X;saved->Z=checkpoint.Z;saved->Y=checkpoint.Y;saved->Time=checkpoint.Time;saved->Stamina=checkpoint.Stamina;for(const auto& f:checkpoint.Flags)if(f.second)saved->Flags.Add(String(f.first));for(const auto& n:checkpoint.Notes)saved->Notes.Add(String(n));UGameplayStatics::SaveGameToSlot(saved,TEXT("CutawayProgress"),0);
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

void ACutawayPawn::Tick(float dt){
 Super::Tick(dt);MessageTime=FMath::Max(0.f,MessageTime-dt);CutFlash=FMath::Max(0.f,CutFlash-dt);if(Started)FeedMusic();if(Playback)PlaybackTime+=dt;UpdateInputMode();QaTimer+=dt;if(QaEnabled&&QaTimer>=.1f){QaTimer=0;WriteQASnapshot();}if(!Started||Paused||Finished||IsReading()||!Cutaway::Alive(Rules))return;
 ViewYaw+=TurnInput*dt*80;const FRotator heading(0,ViewYaw,0);const float forward=FMath::Clamp(ForwardInput+TouchMovement.Y,-1.f,1.f),right=FMath::Clamp(RightInput+TouchMovement.X,-1.f,1.f);FVector motion=FRotationMatrix(heading).GetUnitAxis(EAxis::X)*forward+FRotationMatrix(heading).GetUnitAxis(EAxis::Y)*right;if(motion.SizeSquared()>1)motion.Normalize();const double oldX=Rules.X,oldZ=Rules.Z;const bool wasDead=Rules.Dead;Rules=Cutaway::Step(Rules,{motion.X,motion.Y,Sprinting||TouchRunning},dt);SyncPose();SyncStage();
 if(std::hypot(Rules.X-oldX,Rules.Z-oldZ)>.0001&&Rules.Grounded){FootstepTime+=dt;if(FootstepTime>(Rules.Crouched?.65f:Rules.Sprinting?.27f:.45f)){FootstepTime=0;Tone(Rules.Scene==0?95:Rules.Scene==1?75:145,.06f,Rules.Crouched?.018f:.07f);}}
 const double distance=std::hypot(Rules.Hunter.X-Rules.X,Rules.Hunter.Z-Rules.Z);if(Rules.Hunter.Mode!="dormant"&&distance<10){HunterStepTime+=dt;if(HunterStepTime>(Rules.Hunter.Mode=="chase"?.32f:.65f)){HunterStepTime=0;Tone(48,.09f,FMath::Clamp(1-distance/10.,0.,1.)*.25f);}}
 SaveTimer+=dt;if(SaveTimer>6){SaveTimer=0;SaveProgress();}if(!wasDead&&Rules.Dead){ResetControls();SaveProgress();UpdateInputMode();Tone(52,.8f,.4f);}if(Rules.Completed){ResetControls();Finished=Rules.Scene==2;SaveProgress(Finished);UpdateInputMode();Tone(Finished?659:523,1.4f,.4f);if(Finished)SetMessage(TEXT("Mara: Don't cut yet."),20);}
}
