#include "Ward13Game.h"
#include "Engine/Canvas.h"
#include "Engine/Engine.h"
#include "Engine/Font.h"
#include "CanvasItem.h"
#include "Fonts/FontMeasure.h"
#include "Framework/Application/SlateApplication.h"
#include "UObject/ConstructorHelpers.h"

namespace {
FLinearColor Ink(uint32 rgb,float alpha=1){auto color=FLinearColor::FromSRGBColor(FColor((rgb>>16)&255,(rgb>>8)&255,rgb&255));color.A=alpha;return color;}
FString Text(const std::string& s){return UTF8_TO_TCHAR(s.c_str());}
const TCHAR* Shot(int i){return i==0?TEXT("SILENCE"):i==1?TEXT("RELEASE"):TEXT("EVACUATE");}
}
AWard13HUD::AWard13HUD(){
 static ConstructorHelpers::FObjectFinder<UFont> font(TEXT("/Engine/EngineFonts/Roboto.Roboto"));
 InterfaceFont=font.Object;
}
void AWard13HUD::DrawHUD(){
 Super::DrawHUD();if(!Canvas)return;auto* pawn=Cast<AWard13Pawn>(GetOwningPawn());if(!pawn)return;const auto& s=pawn->State();const FString mode=pawn->GetMode();const float w=Canvas->ClipX,h=Canvas->ClipY,scale=FMath::Clamp(FMath::Min(w,h)/720.f,.7f,1.5f),pad=24*scale;const bool touch=pawn->IsTouch(),portrait=w<h;
 const float textScale=touch?1.30f:1.45f;const auto cream=Ink(0xe7e8d5),gold=Ink(0xdbbd83),muted=Ink(0xa4b8a8),mint=Ink(0xa9cbb4),line=Ink(0xc9d4b5,.25f),dark=Ink(0x102521,.94f);
 auto* font=InterfaceFont?InterfaceFont:GEngine->GetLargeFont();
 const auto fontInfo=[&](float size){return FSlateFontInfo(font,FMath::Max(8.f,size*textScale*12.f));};
 const auto fontMeasure=FSlateApplication::Get().GetRenderer()->GetFontMeasureService();
 const auto measure=[&](const FString& text,float size,float& width,float& height){const auto extent=fontMeasure->Measure(text,fontInfo(size));width=extent.X;height=extent.Y;};
 const auto label=[&](const FString& text,float x,float y,float size,FLinearColor color,float max=0){if(max>0){float tw,th;measure(text,size,tw,th);if(tw>max)size*=max/tw;}FCanvasTextItem item(FVector2D(x,y),FText::FromString(text),fontInfo(size),color);item.EnableShadow(FLinearColor(0,0,0,.55f),FVector2D(0,1));Canvas->DrawItem(item);};
 const auto border=[&](float x,float y,float width,float height,FLinearColor color){DrawLine(x,y,x+width,y,color,scale);DrawLine(x+width,y,x+width,y+height,color,scale);DrawLine(x+width,y+height,x,y+height,color,scale);DrawLine(x,y+height,x,y,color,scale);};
 const auto wrap=[&](const FString& text,float x,float y,float width,float size,float available=0){TArray<FString> paragraphs,rows;text.ParseIntoArrayLines(paragraphs,false);for(const auto& paragraph:paragraphs){FString rest=paragraph;if(rest.IsEmpty())rows.Add(TEXT(""));while(!rest.IsEmpty()){float tw,th;measure(rest,size,tw,th);int n=rest.Len();if(tw>width){n=FMath::Max(1,FMath::FloorToInt(rest.Len()*width/tw));while(n>1){measure(rest.Left(n),size,tw,th);if(tw<=width)break;n--;}int at=n;while(at>n/2&&rest[at]!=TEXT(' '))at--;if(at>n/2)n=at;}rows.Add(rest.Left(n));rest=rest.Mid(n).TrimStart();}}float tw,th;measure(TEXT("Ag"),size,tw,th);float lh=FMath::Max(16*scale,th+4*scale);if(available>0&&rows.Num()*lh>available){size*=FMath::Clamp(available/(rows.Num()*lh),.70f,1.f);lh*=FMath::Clamp(available/(rows.Num()*lh),.75f,1.f);}for(const auto& row:rows){label(row,x,y,size,cream,width);y+=lh;}return y;};
 const auto ring=[&](float x,float y,float radius,FLinearColor color){for(int i=0;i<36;i++){const float a=i*2*PI/36,b=(i+1)*2*PI/36;DrawLine(x+FMath::Cos(a)*radius,y+FMath::Sin(a)*radius,x+FMath::Cos(b)*radius,y+FMath::Sin(b)*radius,color,1.5f*scale);}};
 if(mode==TEXT("menu")){
  DrawRect(Ink(0x071e17,.68f),0,0,w*.56f,h);label(TEXT("cutaway."),pad,24*scale,1.6f*scale,cream);label(TEXT("WARD 13"),pad,61*scale,.55f*scale,muted);const float x=w*.073f,y=h*.23f,title=h<540?2.3f*scale:4.3f*scale,spacing=h<540?39*scale:76*scale;
  label(TEXT("AN ORIGINAL HOSPITAL HORROR"),x,y,.65f*scale,gold);
  const bool compact=!portrait&&h<540;
  if(compact)label(TEXT("One missing minute."),x,y+24*scale,title,cream,FMath::Min(480*scale,w*.62f));
  else{label(TEXT("One"),x,y+30*scale,title,cream);label(TEXT("missing"),x,y+30*scale+spacing,title,cream);label(TEXT("minute."),x,y+30*scale+2*spacing,title,gold);}
  wrap(TEXT("Mara is alive in Observation 13.\nThe hospital's escape film has no ending.\nFind her. Restore it. Leave together."),x,compact?y+82*scale:y+55*scale+3*spacing,FMath::Min(440*scale,w-x*2),.83f*scale,h*.18f);
  if(!portrait){const float rx=w*.73f;DrawLine(rx,h*.31f,rx,h*.70f,line,scale);label(TEXT("ST. ORISON / PATIENT RECORD"),rx+24*scale,h*.32f,.52f*scale,muted,w*.22f);label(TEXT("13"),rx+24*scale,h*.38f,6.2f*scale,cream,w*.17f);label(TEXT("NAME       MARA"),rx+24*scale,h*.61f,.62f*scale,muted);label(TEXT("STATUS     LEFT IN THE CUT"),rx+24*scale,h*.65f,.55f*scale,muted,w*.22f);}
  label(TEXT("CHAPTER ONE / THE DIRECTOR'S CUT"),pad,h-24*scale,.5f*scale,muted,w*.8f);
 }else if(mode==TEXT("end")){
  DrawRect(Ink(0x0b2419,.16f),0,0,w,h);DrawRect(Ink(0x0b2419,.70f),0,0,portrait?w:w*.56f,h);const float x=w*.08f,span=portrait?w*.84f:w*.46f;label(TEXT("THE MISSING MINUTE / RESTORED"),x,h*.28f,.75f*scale,gold,span);label(TEXT("Nobody left"),x,h*.35f,3.5f*scale,cream,span);label(TEXT("in the cut."),x,h*.35f+70*scale,3.5f*scale,gold,span);wrap(TEXT("Mara reaches the ambulance with you.\nThis ending belongs to both of you."),x,h*.58f,span,.9f*scale);
  const int seconds=FMath::RoundToInt(s.Time);label(FString::Printf(TEXT("%d:%02d / TIME     %d / RETRIES     %d / RECORDS"),seconds/60,seconds%60,s.Deaths,int32(s.Notes.size())),x,h*.69f,.64f*scale,muted,span);
 }else{
  label(TEXT("cutaway.  /  WARD 13"),pad,22*scale,1.1f*scale,cream);const auto room=Ward13::RoomAt(s);const auto* name=Ward13::Find(Ward13::Rooms,room);label(room=="stairs"?TEXT("WEST STAIR"):name?UTF8_TO_TCHAR(name->Name):TEXT("TRIAGE"),pad,78*scale,.62f*scale,muted);const auto goal=Ward13::Objective(s);const float span=portrait?w-pad*2:410*scale;const float next=wrap(Text(goal.Text),pad,104*scale,span,.88f*scale);
  const double dx=goal.At.X-s.X,dz=goal.At.Z-s.Z;label(FString::Printf(TEXT("%d m / NEXT USEFUL STEP"),int32(FMath::RoundToInt(std::hypot(dx,dz)))),pad+26*scale,next+5*scale,.58f*scale,gold,span-26*scale);
  const float cx=pad+9*scale,cy=next+12*scale;const double bearing=std::atan2(dx,-dz)-FMath::DegreesToRadians(pawn->GetViewRotation().Yaw)-Ward13::Pi/2;const float vx=FMath::Sin(bearing),vy=-FMath::Cos(bearing);DrawLine(cx-vx*6*scale,cy-vy*6*scale,cx+vx*7*scale,cy+vy*7*scale,gold,2*scale);DrawLine(cx+vx*7*scale,cy+vy*7*scale,cx-vy*4*scale,cy+vx*4*scale,gold,2*scale);DrawLine(cx+vx*7*scale,cy+vy*7*scale,cx+vy*4*scale,cy-vx*4*scale,gold,2*scale);
  const std::array<bool,5> progress={Ward13::Flag(s,"pried"),Ward13::Flag(s,"fuseInstalled"),Ward13::Flag(s,"freed"),Ward13::Flag(s,"filmRestored"),s.Completed};for(int i=0;i<5;i++)DrawRect(progress[i]?gold:line,pad+i*25*scale,next+38*scale,20*scale,2*scale);
  const float ax=portrait?pad:w-250*scale,ay=portrait?h-280*scale:80*scale;const bool observed=!s.Hiding.empty()&&s.Pursuer.SeenHide==s.Hiding;const FString threat=observed?TEXT("He saw you enter. Leave hiding!"):!s.Hiding.empty()?TEXT("Hidden. Listen before leaving."):s.Pursuer.Hesitation>0?TEXT("He pauses to listen. Keep moving."):s.Pursuer.Mode=="chase"?TEXT("He sees you. Break his sight."):s.Pursuer.Mode=="search"?TEXT("He is searching the corridor."):s.Pursuer.Mode=="investigate"?TEXT("He heard something."):TEXT("Listen for the Orderly's footsteps.");label(threat,ax,ay,.69f*scale,s.Pursuer.Mode=="chase"||observed?Ink(0xf0ac81):cream,portrait?w-pad*2:230*scale);
  label(FString::Printf(TEXT("STAMINA          %d%%"),int32(FMath::RoundToInt(s.Stamina))),ax,ay+37*scale,.56f*scale,cream,108*scale);DrawRect(line,ax,ay+62*scale,106*scale,3*scale);DrawRect(mint,ax,ay+62*scale,106*scale*s.Stamina/100,3*scale);const TCHAR* stance=s.Exhausted?(s.Stamina>=99.9?TEXT("RELEASE RUN"):TEXT("RECOVERING")):s.Crouched?TEXT("CROUCHING"):s.Sprinting?TEXT("RUNNING"):TEXT("WALKING");label(stance,ax,ay+73*scale,.50f*scale,muted,110*scale);label(TEXT("SOUND"),ax+125*scale,ay+37*scale,.56f*scale,cream);DrawRect(line,ax+125*scale,ay+62*scale,92*scale,3*scale);DrawRect(gold,ax+125*scale,ay+62*scale,92*scale*FMath::Min(1.,s.NoiseLevel),3*scale);label(s.NoiseLevel>.6?TEXT("LOUD"):s.NoiseLevel>.22?TEXT("AUDIBLE"):TEXT("QUIET"),ax+125*scale,ay+73*scale,.5f*scale,muted);
  const auto* held=Ward13::Find(Ward13::Items,s.Held);label(TEXT("ONE TOOL IN HAND"),pad,h-(touch?202:75)*scale,.52f*scale,muted);label(held?UTF8_TO_TCHAR(held->Name):TEXT("Empty hands"),pad,h-(touch?178:53)*scale,.83f*scale,gold);
  if(s.Mara){const double distance=std::hypot(s.Mara->X-s.X,s.Mara->Z-s.Z);label(!s.Hiding.empty()?TEXT("Mara is hidden too"):distance>2.2?FString::Printf(TEXT("Wait for Mara / %d m"),int32(FMath::RoundToInt(distance))):TEXT("Mara is with you"),portrait?pad+160*scale:pad+230*scale,h-(touch?178:53)*scale,.65f*scale,mint,portrait?w-pad*2-160*scale:w*.5f);}
  if(mode==TEXT("play")){const auto target=Ward13::NearbyTarget(s,-FMath::DegreesToRadians(pawn->GetViewRotation().Yaw)-Ward13::Pi/2);label(TEXT("+"),w*.5f-4*scale,h*.5f-8*scale,.8f*scale,target?gold:muted);if(target&&!touch){const float pw=FMath::Min(440*scale,w*.75f);DrawRect(dark,w*.5f-pw/2,h*.61f,pw,44*scale);border(w*.5f-pw/2,h*.61f,pw,44*scale,line);label(TEXT("E / ")+Text(target.Name),w*.5f-pw/2+16*scale,h*.61f+11*scale,.82f*scale,cream,pw-32*scale);}if(!touch)label(TEXT("WASD MOVE   MOUSE LOOK   SHIFT RUN   C CROUCH   SPACE JUMP   F LIGHT   J JOURNAL   H HINT   ESC PAUSE"),pad,h-24*scale,.48f*scale,muted,w-pad*2);}
 }
 if(mode!=TEXT("menu")&&mode!=TEXT("play")&&mode!=TEXT("end")){
  DrawRect(Ink(0x081c17,.88f),0,0,w,h);const float left=w*.08f,span=w*.84f;label(mode==TEXT("capture")?TEXT("THE ORDERLY / FOUND YOU"):mode==TEXT("power")?TEXT("CERAMIC FUSE / INSTALLED"):mode==TEXT("film")?TEXT("CONTINUITY SPLICER"):TEXT("ST. ORISON / RETAINED RECORD"),left,h*.12f,.63f*scale,gold,span);
  label(mode==TEXT("capture")?TEXT("A take can be tried again."):pawn->GetDialogTitle(),left,h*.19f,2.0f*scale,cream,span);const FString body=mode==TEXT("capture")?Text(s.CaughtReason)+TEXT("\n\nYour tools, clues and repairs stay saved. Break his sight before hiding. He remembers a locker he saw you enter."):pawn->GetDialogText();wrap(body,left,h*.28f,span,.9f*scale,mode==TEXT("help")?h*.43f:mode==TEXT("power")||mode==TEXT("film")?h*.11f:h*.34f);
  if(mode==TEXT("power")){const int load=Ward13::CircuitLoad(pawn->CircuitValues());label(FString::Printf(TEXT("EMERGENCY SUPPLY / %d OF 6 A"),load),left,h*.50f,1.15f*scale,load>6?Ink(0xf0ac81):gold,span);label(load>6?TEXT("Overload will trip the breaker."):pawn->CircuitValues()[1]?TEXT("Ward alarm ARMED in this selection."):pawn->CircuitValues()[0]?TEXT("Tool room powered / ward alarm silent."):TEXT("Sterilization is unpowered."),left,h*.55f,.65f*scale,muted,span);}
  if(mode==TEXT("film")){const float gap=10*scale,fw=(span-gap*2)/3,fy=h*.49f,fh=65*scale;for(int i=0;i<3;i++){DrawRect(Ink(0x142d25),left+i*(fw+gap),fy,fw,fh);border(left+i*(fw+gap),fy,fw,fh,line);label(FString::Printf(TEXT("SHOT 0%d"),i+1),left+i*(fw+gap)+8*scale,fy+8*scale,.5f*scale,muted,fw-16*scale);const auto& order=pawn->FilmValues();label(i<int32(order.size())?Shot(order[i]):TEXT("---"),left+i*(fw+gap)+8*scale,fy+30*scale,.78f*scale,gold,fw-16*scale);}}
  if(mode==TEXT("playback")){const float fw=FMath::Min(440*scale,w*.70f),fx=w*.5f-fw/2,fy=h*.48f;DrawRect(Ink(0x101e1a),fx,fy,fw,120*scale);border(fx,fy,fw,120*scale,line);label(Shot(pawn->PlaybackFrame()),fx+24*scale,fy+40*scale,2.3f*scale,gold,fw-48*scale);}
  if(mode==TEXT("journal"))label(FString::Printf(TEXT("RECORD %d OF %d"),s.Notes.empty()?0:pawn->JournalIndex()+1,int32(s.Notes.size())),left,h*.72f,.6f*scale,muted);
  if(!pawn->GetPanelMessage().IsEmpty())wrap(pawn->GetPanelMessage(),left,h*.39f,span,.73f*scale,h*.09f);
 }
 for(const auto& control:pawn->Controls(w,h)){const float x=control.At.X,y=control.At.Y;const bool primary=control.Action==TEXT("Enter")||control.Action==TEXT("New");DrawRect(primary?gold:control.Active?Ink(0x344c38):dark,x,y,control.Size.X,control.Size.Y);border(x,y,control.Size.X,control.Size.Y,control.Active?gold:line);float tw,th;const float size=.73f*scale;measure(control.Label,size,tw,th);label(control.Label,x+10*scale,y+(control.Size.Y-th)/2,size,primary?Ink(0x23332a):control.Enabled?cream:Ink(0x667c69),control.Size.X-20*scale);}
 if(mode==TEXT("play")&&touch){const float x=82*scale,y=h-82*scale,r=54*scale;ring(x,y,r,line);ring(x,y,r*.64f,line);const auto move=pawn->TouchMove();ring(x+move.X*r*.8f,y-move.Y*r*.8f,18*scale,gold);label(TEXT("MOVE"),x-18*scale,y+r*.60f,.45f*scale,muted);}
 if(mode==TEXT("play")&&!pawn->GetMessage().IsEmpty()){const float width=FMath::Min(w*.86f,680*scale),x=w*.5f-width/2,y=portrait?190*scale:54*scale;DrawRect(dark,x,y,width,55*scale);border(x,y,width,55*scale,line);wrap(pawn->GetMessage(),x+14*scale,y+10*scale,width-28*scale,.68f*scale,40*scale);}
}
