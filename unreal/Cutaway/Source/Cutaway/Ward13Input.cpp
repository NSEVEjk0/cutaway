#include "Ward13Game.h"
#include "GameFramework/PlayerController.h"
#if PLATFORM_WASM
#include <emscripten.h>
#endif

namespace {
const TCHAR* Shot(int i){return i==0?TEXT("SILENCE"):i==1?TEXT("RELEASE"):TEXT("EVACUATE");}
double StickAxis(double value){const double amount=FMath::Abs(value);return amount<=.04?0:FMath::Sign(value)*(amount-.04)/.96;}
FVector2D StickInput(FVector2D value){if(value.Size()>1)value.Normalize();return FVector2D(StickAxis(value.X),StickAxis(value.Y));}
}
TArray<FWard13Control> AWard13Pawn::Controls(float w,float h)const{
 TArray<FWard13Control> out;const float scale=FMath::Clamp(FMath::Min(w,h)/720.f,.7f,1.5f),pad=24*scale,gap=10*scale,bh=TouchControls?FMath::Clamp(FMath::Min(w,h)*.10f,52.f,94.f):52*scale;
 const auto add=[&](const TCHAR* id,const FString& label,float x,float y,float width,bool enabled=true,bool active=false){out.Add({FName(id),label,FVector2D(x,y),FVector2D(width,bh),enabled,active});};
 if(Mode==TEXT("menu")){
  const bool compact=w>=h&&h<540;
  const float columns=compact?3.f:2.f,left=w*.073f;
  const float width=FMath::Min(224*scale,(w-left*2-gap*(columns-1))/columns);
  const float rows=HasSave()&&!compact?2.f:1.f,bottom=pad+(compact?8*scale:0);
  const float y=FMath::Min(h*.80f,h-bottom-rows*bh-(rows-1)*gap);
  add(TEXT("Enter"),HasSave()?TEXT("Continue Ward 13"):TEXT("Enter Ward 13"),left,y,width);
  add(TEXT("Help"),TEXT("How to survive"),left+width+gap,y,width);
  add(TEXT("Survival"),TEXT("SURVIVAL"),left,y-bh-gap,width,true,!Rules.Story);
  add(TEXT("Story"),TEXT("STORY"),left+width+gap,y-bh-gap,width,true,Rules.Story);
  if(HasSave())add(TEXT("New"),TEXT("Start a new chapter"),compact?left+2*(width+gap):left,compact?y:y+bh+gap,width);
  add(TEXT("Mute"),Muted?TEXT("Sound / off"):TEXT("Sound / on"),w-pad-width,pad,width);return out;
 }
 if(Mode==TEXT("end")){add(TEXT("New"),TEXT("Play again"),w*.36f,h*.80f,w*.28f);return out;}
 if(Mode==TEXT("capture")||Mode==TEXT("pause")){const float left=w*.08f,width=(w*.84f-gap*2)/3,y=h-bh-pad;add(TEXT("Enter"),Mode==TEXT("capture")?TEXT("Retry checkpoint"):TEXT("Back to the ward"),left,y,width);add(TEXT("New"),TEXT("Restart chapter"),left+width+gap,y,width);add(TEXT("Title"),TEXT("Return to title"),left+(width+gap)*2,y,width);if(Mode==TEXT("pause")){add(TEXT("Brightness"),FString::Printf(TEXT("Brightness / %.2f"),Brightness),left,y-bh-gap,width);add(TEXT("Motion"),Reduced?TEXT("Reduced motion / on"):TEXT("Reduced motion / off"),left+width+gap,y-bh-gap,width);add(TEXT("Mute"),Muted?TEXT("Sound / off"):TEXT("Sound / on"),left+(width+gap)*2,y-bh-gap,width);add(TEXT("Help"),TEXT("Controls and survival"),left,y-2*(bh+gap),width*2+gap);}return out;}
 if(Mode!=TEXT("play")){
  const float left=w*.08f,width=(w*.84f-gap*2)/3,y=h-bh-pad;
  if(Mode==TEXT("power")||Mode==TEXT("film")){const bool power=Mode==TEXT("power");for(int i=0;i<3;i++){const FString label=power?FString::Printf(TEXT("%s / %d A / %s"),UTF8_TO_TCHAR(Ward13::Circuits[i].Name),Ward13::Circuits[i].Load,PowerValues[i]?TEXT("ON"):TEXT("OFF")):Shot(i);const bool chosen=std::find(FilmOrder.begin(),FilmOrder.end(),i)!=FilmOrder.end(),known=Ward13::HasNote(Rules,i==0?"mute":i==1?"release":"evacuate");add(i==0?TEXT("Choice1"):i==1?TEXT("Choice2"):TEXT("Choice3"),label,w<h?left:left+i*(width+gap),w<h?y-4*(bh+gap)+i*(bh+gap):y-(h<540?1:2)*(bh+gap),w<h?w*.84f:width,power||(!chosen&&known),power?PowerValues[i]:chosen);}add(TEXT("Enter"),power?TEXT("Apply switches"):TEXT("Play restored minute"),left,y,width,power||FilmOrder.size()==3);add(TEXT("Undo"),power?TEXT("Reset switches"):TEXT("Undo last shot"),left+width+gap,y,width);add(TEXT("Close"),TEXT("Back to the ward"),left+(width+gap)*2,y,width);}
  else if(Mode==TEXT("journal")){add(TEXT("Previous"),TEXT("Previous record"),left,y,width,JournalPage>0);add(TEXT("Close"),TEXT("Back to the ward"),left+width+gap,y,width);add(TEXT("Next"),TEXT("Next record"),left+(width+gap)*2,y,width,JournalPage+1<int32(Rules.Notes.size()));}
  else add(TEXT("Close"),Mode==TEXT("playback")?TEXT("Head for discharge"):Mode==TEXT("rescue")?TEXT("Stay with me"):TEXT("Back"),w*.28f,y,w*.44f);return out;
 }
 if(!TouchControls)return out;const float bw=bh,rx=w-pad-2*bw-gap,ry=h-pad-2*bh-gap;
 add(TEXT("Run"),Rules.Exhausted?TEXT("REST"):TouchRunning?TEXT("RUN ON"):TEXT("RUN"),rx,ry,bw,true,TouchRunning);add(TEXT("Jump"),TEXT("JUMP"),rx+bw+gap,ry,bw);add(TEXT("Crouch"),Rules.Crouched?TEXT("STAND"):TEXT("CROUCH"),rx,ry+bh+gap,bw,true,Rules.Crouched);add(TEXT("Light"),TEXT("LIGHT"),rx+bw+gap,ry+bh+gap,bw,true,Rules.Flashlight);
 const auto target=Ward13::NearbyTarget(Rules,-FMath::DegreesToRadians(ViewYaw)-Ward13::Pi/2);if(target)add(TEXT("Interact"),UTF8_TO_TCHAR(target.Name.c_str()),rx,ry-bh-gap,2*bw+gap);add(TEXT("Pause"),TEXT("PAUSE"),w-pad-3*bw-2*gap,pad,bw);add(TEXT("Journal"),TEXT("RECORDS"),w-pad-2*bw-gap,pad,bw);add(TEXT("Hint"),TEXT("HINT"),w-pad-bw,pad,bw);if(!Rules.Held.empty())add(TEXT("Drop"),TEXT("DROP"),pad,h-pad-3*bh-2*gap,bw);if(Rules.Held=="bottle")add(TEXT("Throw"),TEXT("THROW"),pad+bw+gap,h-pad-3*bh-2*gap,bw);return out;
}
void AWard13Pawn::Action(FName name){
 if(name==TEXT("Enter"))Enter();else if(name==TEXT("New"))Start(true);else if(name==TEXT("Title"))Title();else if(name==TEXT("Close"))Close();else if(name==TEXT("Pause"))Pause();else if(name==TEXT("Interact"))Use();else if(name==TEXT("Drop"))Drop();else if(name==TEXT("Throw"))Throw();else if(name==TEXT("Jump"))Jump();else if(name==TEXT("Crouch"))Crouch();else if(name==TEXT("Light"))Light();else if(name==TEXT("Run")){if(Rules.Exhausted){TouchRunning=false;Tell(TEXT("Recover fully before running again."),3);}else TouchRunning=!TouchRunning;}else if(name==TEXT("Journal"))Journal();else if(name==TEXT("Hint"))Hint();else if(name==TEXT("Mute"))Mute();else if(name==TEXT("Story")||name==TEXT("Survival")){Rules.Story=name==TEXT("Story");Save();}else if(name==TEXT("Choice1"))Choice(0);else if(name==TEXT("Choice2"))Choice(1);else if(name==TEXT("Choice3"))Choice(2);else if(name==TEXT("Undo"))Undo();else if(name==TEXT("Previous")){JournalPage=FMath::Max(0,JournalPage-1);ShowJournal();}else if(name==TEXT("Next")){JournalPage=FMath::Min(int32(Rules.Notes.size())-1,JournalPage+1);ShowJournal();}else if(name==TEXT("Brightness")){Brightness=Brightness>=1.5f?.8f:Brightness+.15f;Save();}else if(name==TEXT("Motion")){Reduced=!Reduced;Save();}
 else if(name==TEXT("Help"))Dialog(TEXT("help"),TEXT("How to survive."),TEXT("Rescue Mara. Restore the missing minute. Follow the blue line upstairs and read the mounted records. The objective points to your next useful step.\n\nOne tool in hand: pry the jammed door and seized cabinet, install the fuse, then use the cutters on the observation chain. Picking up another tool leaves the old one on the floor.\n\nThe Orderly patrols from the moment you enter. Running and loud tools draw him to sound. Break his sight before hiding; he remembers a locker he saw you enter. Low service openings give another route.\n\nStamina drains only while you run. Walk or wait to recover completely, then release RUN before sprinting again. Reading, panels and pause stop danger.\n\nDesktop: WASD move, mouse look, E interact, Shift run, C crouch, Space jump, F light, X drop, Q throw bottle, J journal, H hint, Esc pause.\n\nPhone: left stick moves, drag the room with another finger to look. Tap the separate actions. Mara follows you; wait for her at the ambulance."));
}
void AWard13Pawn::InstallWebInput(){
#if PLATFORM_WASM
 MAIN_THREAD_EM_ASM({
  const canvas=document.getElementById('canvas');
  if(!canvas)return;
  const previous=window.__cutawayWard13Pointer;
  if(previous){
   previous.canvas.removeEventListener('pointerdown',previous.handler,true);
   if(previous.visibility)document.removeEventListener('visibilitychange',previous.visibility);
   if(previous.blur)window.removeEventListener('blur',previous.blur);
   if(previous.pagehide)window.removeEventListener('pagehide',previous.pagehide);
  }
  const input=({canvas,pending:[],read:null,accept:false,sequence:0,deactivated:document.hidden});
  // Browser focus events do not reliably reach the preview's application
  // delegates, especially with touch input. Queue them for the game thread;
  // the next tick uses the existing pause, input-reset and checkpoint path.
  input.visibility=()=>{if(document.hidden)input.deactivated=true;};
  input.blur=()=>{input.deactivated=true;};
  input.pagehide=()=>{input.deactivated=true;};
  input.handler=event=>{
   // Touch is handled by the engine's independent finger bindings. Accept only
   // the real mouse pointer, so compatibility mouse events cannot double-tap.
   if(!input.accept||event.pointerType!=='mouse'||event.button!==0)return;
   const r=canvas.getBoundingClientRect();
   if(r.width<=0||r.height<=0)return;
   input.pending.push({sequence:++input.sequence,
    x:(event.clientX-r.left)*canvas.width/r.width,
    y:(event.clientY-r.top)*canvas.height/r.height});
   if(input.pending.length>32)input.pending.shift();
  };
  window.__cutawayWard13Pointer=input;
  canvas.addEventListener('pointerdown',input.handler,true);
  document.addEventListener('visibilitychange',input.visibility);
  window.addEventListener('blur',input.blur);
  window.addEventListener('pagehide',input.pagehide);
 });
#endif
}
void AWard13Pawn::Click(){
 auto* pc=Cast<APlayerController>(GetController());if(!pc||!CursorVisible)return;float x=0,y=0;
#if PLATFORM_WASM
 // The preview's viewport mouse position can stay unchanged after capture is
 // released. Consume each actual canvas pointer event once, in render pixels.
 const int32 sequence=MAIN_THREAD_EM_ASM_INT({
  const input=window.__cutawayWard13Pointer;
  if(!input||!input.pending.length)return 0;
  input.read=input.pending.shift();return input.read.sequence;
 });
 if(!sequence)return;
 x=MAIN_THREAD_EM_ASM_DOUBLE({return window.__cutawayWard13Pointer.read.x;});
 y=MAIN_THREAD_EM_ASM_DOUBLE({return window.__cutawayWard13Pointer.read.y;});
#else
 if(!pc->GetMousePosition(x,y))return;
#endif
 int32 w,h;pc->GetViewportSize(w,h);for(const auto& control:Controls(w,h))if(control.Enabled&&control.Contains(FVector2D(x,y))){Action(control.Action);return;}
}
void AWard13Pawn::TouchPressed(ETouchIndex::Type finger,FVector position){
 const int32 id=int32(finger);auto* pc=Cast<APlayerController>(GetController());if(!pc)return;int32 w,h;pc->GetViewportSize(w,h);const FVector2D point(position.X,position.Y);for(const auto& control:Controls(w,h))if(control.Enabled&&control.Contains(point)){if(Mode==TEXT("play"))Action(control.Action);else{ReleaseButtons.Add(id,control.Action);ReleaseOrigins.Add(id,point);}return;}
 if(Mode!=TEXT("play"))return;const float scale=FMath::Clamp(FMath::Min(w,h)/720.f,.7f,1.5f);if(point.X<w*.42f&&point.Y>h*.5f&&MovementFinger==INDEX_NONE){MovementFinger=id;TouchOrigin=FVector2D(82*scale,h-82*scale);TouchMovement=StickInput((point-TouchOrigin)/float(54*scale));TouchMovement.Y*=-1;}else if(LookFinger==INDEX_NONE){LookFinger=id;TouchLook=point;}
}
void AWard13Pawn::TouchMoved(ETouchIndex::Type finger,FVector position){
 const int32 id=int32(finger);const FVector2D point(position.X,position.Y);if(Mode!=TEXT("play"))return;if(id==MovementFinger){auto* pc=Cast<APlayerController>(GetController());int32 w,h;pc->GetViewportSize(w,h);const float scale=FMath::Clamp(FMath::Min(w,h)/720.f,.7f,1.5f);TouchMovement=StickInput((point-TouchOrigin)/(54*scale));TouchMovement.Y*=-1;}else if(id==LookFinger){const auto delta=point-TouchLook;ViewYaw+=delta.X*.229183f;ViewPitch=FMath::Clamp(ViewPitch-delta.Y*.200535f,-67.f,60.f);TouchLook=point;}
}
void AWard13Pawn::TouchReleased(ETouchIndex::Type finger,FVector position){
 const int32 id=int32(finger);const auto* name=ReleaseButtons.Find(id);const auto* origin=ReleaseOrigins.Find(id);if(name&&origin&&(FVector2D(position.X,position.Y)-*origin).Size()<14){const FName action=*name;ReleaseButtons.Remove(id);ReleaseOrigins.Remove(id);Action(action);}else{ReleaseButtons.Remove(id);ReleaseOrigins.Remove(id);}if(id==MovementFinger){MovementFinger=INDEX_NONE;TouchMovement=FVector2D::ZeroVector;}if(id==LookFinger)LookFinger=INDEX_NONE;
}
