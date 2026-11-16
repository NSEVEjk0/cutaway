#include "CutawayGame.h"
#include "GameFramework/PlayerController.h"
#include "Misc/CoreDelegates.h"
#include "HAL/PlatformTime.h"

namespace {
bool Contains(const FCutawayUIControl& Control,const FVector2D& Point)
{
    return Point.X>=Control.Position.X&&Point.Y>=Control.Position.Y
        &&Point.X<Control.Position.X+Control.Size.X&&Point.Y<Control.Position.Y+Control.Size.Y;
}
}

TArray<FCutawayUIControl> ACutawayPawn::GetUIControls(float Width,float Height) const
{
    TArray<FCutawayUIControl> Controls;
    const float Scale=TouchControls?FMath::Clamp(FMath::Min(Width,Height)/720.f,.7f,1.6f):FMath::Clamp(Width/1440.f,.7f,1.5f);
    const float Gap=10*Scale,ButtonH=TouchControls?FMath::Clamp(FMath::Min(Width,Height)*.12f,52.f,120.f):52*Scale;
    auto Add=[&](const TCHAR* Action,const FString& Label,float X,float Y,float W,bool Enabled=true,bool Active=false)
    {
        Controls.Add({FName(Action),Label,FVector2D(X,Y),FVector2D(W,ButtonH),Enabled,Active});
    };
    if(IsReading())
    {
        if(const auto* Station=GetPuzzleStation())
        {
            const bool Power=std::string(Station->UI)=="power";
            const float Left=Width*.075f,W=(Width*.85f-Gap*2)/3,Y=Height-ButtonH*2-Gap-25*Scale;
            for(int Index=0;Index<3;Index++)
            {
                const int Value=Index+1;
                FString Label;
                bool Enabled=true,Active=false;
                if(Power)
                {
                    Label=UTF8_TO_TCHAR(Station->SlotLabels[static_cast<std::size_t>(Index)]);
                    Active=PuzzleValues.size()==3&&PuzzleValues[static_cast<std::size_t>(Index)]==1;
                    Label+=Active?TEXT(" / ON"):TEXT(" / OFF");
                }
                else
                {
                    for(const auto& Choice:Station->Choices)if(Choice.Value==Value)
                    {
                        Label=UTF8_TO_TCHAR(Choice.Label);
                        Active=std::find(PuzzleValues.begin(),PuzzleValues.end(),Value)!=PuzzleValues.end();
                        Enabled=!Active&&PuzzleValues.size()<Station->Solution.size();
                        if(std::string(Station->UI)=="film")
                        {
                            const std::string Note=Value==2?"carrier-note":Value==1?"interval-note":"echo-note";
                            Enabled=Enabled&&std::find(Rules.Notes.begin(),Rules.Notes.end(),Note)!=Rules.Notes.end();
                        }
                    }
                }
                const TCHAR* Action=Index==0?TEXT("Choice1"):Index==1?TEXT("Choice2"):TEXT("Choice3");
                Add(Action,Label,Left+Index*(W+Gap),Y,W,Enabled,Active);
            }
            const float W4=(Width*.85f-Gap*3)/4,Y2=Height-ButtonH-25*Scale;
            bool Ready=PuzzleValues.size()==Station->Solution.size();
            for(const char* Note:Station->RequiredNotes)Ready=Ready&&std::find(Rules.Notes.begin(),Rules.Notes.end(),Note)!=Rules.Notes.end();
            Ready=Ready&&(Station->RequiredProp==Cutaway::Prop::None||Rules.Kept==Station->RequiredProp);
            Add(TEXT("Enter"),Power?TEXT("Restore power"):std::string(Station->UI)=="film"?TEXT("Play ending"):TEXT("Run sequence"),Left,Y2,W4,Ready);
            Add(TEXT("Undo"),Power?TEXT("Reset circuits"):TEXT("Undo last"),Left+W4+Gap,Y2,W4,!PuzzleValues.empty());
            Add(TEXT("ResetPuzzle"),TEXT("Start over"),Left+(W4+Gap)*2,Y2,W4);
            Add(TEXT("Close"),TEXT("Leave controls"),Left+(W4+Gap)*3,Y2,W4);
        }
        else if(JournalOpen)
        {
            const float Left=Width*.075f,W=(Width*.85f-Gap*2)/3,Y=Height-ButtonH-25*Scale;
            Add(TEXT("JournalPrevious"),TEXT("Previous clue"),Left,Y,W,JournalPage>0);
            Add(TEXT("Enter"),TEXT("Close journal"),Left+W+Gap,Y,W);
            Add(TEXT("JournalNext"),TEXT("Next clue"),Left+(W+Gap)*2,Y,W,JournalPage+1<static_cast<int32>(Rules.Notes.size()));
        }
        else Add(TEXT("Enter"),Playback?TEXT("Find Mara"):TEXT("Close clue"),Width*.35f,Height-ButtonH-25*Scale,Width*.30f);
        return Controls;
    }
    if(!Started||Paused||Finished||Rules.Completed||Rules.Dead)
    {
        const float W=Width*.22f,Y=Height-ButtonH-25*Scale;
        Add(TEXT("Enter"),Rules.Dead?TEXT("Retry checkpoint"):Finished?TEXT("Play again"):Paused?TEXT("Resume"):Rules.Completed?TEXT("Next location"):TEXT("Begin / continue"),Width*.075f,Y,W);
        Add(Paused||Rules.Dead?TEXT("Restart"):TEXT("Help"),Paused||Rules.Dead?TEXT("Restart location"):TEXT("How to survive"),Width*.075f+W+Gap,Y,W);
        Add(TEXT("Story"),Rules.Story?TEXT("Story / ON"):TEXT("Survival / ON"),Width*.075f+(W+Gap)*2,Y,W,true,Rules.Story);
        Add(TEXT("Mute"),Muted?TEXT("Sound / OFF"):TEXT("Sound / ON"),Width*.075f+(W+Gap)*3,Y,Width*.13f);
        return Controls;
    }
    if(!TouchControls)return Controls;
    const float W=FMath::Min(116*Scale,(Width-32*Scale-3*Gap)/4),Right=Width-3*(W+Gap)-16*Scale,Y=Height-ButtonH*2-Gap-18*Scale;
    const auto Target=Cutaway::NearbyTarget(Rules);
    Add(TEXT("Interact"),Target?FString(UTF8_TO_TCHAR(Target.Label.c_str())):TEXT("Interact"),Right,Y,W*2+Gap,static_cast<bool>(Target));
    Add(TEXT("Cut"),TEXT("Next take"),Right+2*(W+Gap),Y,W);
    Add(TEXT("Jump"),TEXT("Jump"),Right,Y+ButtonH+Gap,W);
    Add(TEXT("Crouch"),Rules.Crouched?TEXT("Stand"):TEXT("Crouch"),Right+W+Gap,Y+ButtonH+Gap,W,true,Rules.Crouched);
    Add(TEXT("Run"),TouchRunning?TEXT("Run / ON"):TEXT("Run"),Right+2*(W+Gap),Y+ButtonH+Gap,W,true,TouchRunning);
    const float Top=18*Scale;
    Add(TEXT("Pause"),TEXT("Pause"),Width-4*(W+Gap)-16*Scale,Top,W);
    Add(TEXT("Journal"),TEXT("Journal"),Width-3*(W+Gap)-16*Scale,Top,W);
    Add(TEXT("Hint"),TEXT("Hint"),Width-2*(W+Gap)-16*Scale,Top,W);
    Add(TEXT("Light"),Rules.Flashlight?TEXT("Light / ON"):TEXT("Light"),Width-(W+Gap)-16*Scale,Top,W,true,Rules.Flashlight);
    const float TakeW=(3*W-Gap)/4,TakeY=Height-ButtonH*3-Gap*2-18*Scale;
    Add(TEXT("TakeA"),TEXT("A"),Right,TakeY,TakeW,true,Rules.Take==0);
    Add(TEXT("TakeB"),TEXT("B"),Right+TakeW+Gap,TakeY,TakeW,true,Rules.Take==1);
    if(Cutaway::SceneFor(Rules).TakeCount>2)Add(TEXT("TakeC"),TEXT("C"),Right+2*(TakeW+Gap),TakeY,TakeW,true,Rules.Take==2);
    if(Rules.Kept!=Cutaway::Prop::None)Add(TEXT("Drop"),TEXT("Release"),Right+3*(TakeW+Gap),TakeY,TakeW,Rules.Kept!=Cutaway::Prop::Mara||Rules.Take==2);
    return Controls;
}

void ACutawayPawn::UIAction(FName Action)
{
    if(Action==TEXT("Enter"))Enter();
    else if(Action==TEXT("Interact"))Interact();
    else if(Action==TEXT("Cut"))NextTake();
    else if(Action==TEXT("TakeA"))TakeA();
    else if(Action==TEXT("TakeB"))TakeB();
    else if(Action==TEXT("TakeC"))TakeC();
    else if(Action==TEXT("Drop"))Drop();
    else if(Action==TEXT("Jump"))Jump();
    else if(Action==TEXT("Crouch"))Crouch();
    else if(Action==TEXT("Run"))
    {
        if(!TouchRunning&&Rules.Crouched){const auto Result=Cutaway::Crouch(Rules,0);Apply(Result);if(!Result.Ok)return;}
        TouchRunning=!TouchRunning;
        SetMessage(TouchRunning?TEXT("Run is on. Move the left stick. Tap Run again to walk."):TEXT("Run is off. Stay quiet."),3);
    }
    else if(Action==TEXT("Light"))ToggleFlashlight();
    else if(Action==TEXT("Pause"))Pause();
    else if(Action==TEXT("Journal"))Journal();
    else if(Action==TEXT("JournalPrevious")){JournalPage=FMath::Max(0,JournalPage-1);UpdateJournalPage();}
    else if(Action==TEXT("JournalNext")){JournalPage=FMath::Min(JournalPage+1,FMath::Max(0,static_cast<int32>(Rules.Notes.size())-1));UpdateJournalPage();}
    else if(Action==TEXT("Hint"))Hint();
    else if(Action==TEXT("Mute"))Mute();
    else if(Action==TEXT("Story"))StoryMode();
    else if(Action==TEXT("Restart"))Restart();
    else if(Action==TEXT("Choice1"))Digit(1);
    else if(Action==TEXT("Choice2"))Digit(2);
    else if(Action==TEXT("Choice3"))Digit(3);
    else if(Action==TEXT("Undo"))ClearEntry();
    else if(Action==TEXT("ResetPuzzle"))ResetPuzzle();
    else if(Action==TEXT("Close"))CloseDialog();
    else if(Action==TEXT("Help"))
    {
        CloseDialog();DialogTitle=TEXT("KEEP ONE THING THROUGH THE CUT");
        DialogText=TEXT("Mara is trapped in a film without its ending. Follow the cinema, ward and tower clues to restore her escape.\n\nAt a gold circle, keep one thing and choose A, B or C. Repairs and collected clues stay. Your kept thing survives the changed room.\n\nThe Cutter hears cuts, running, jumps and wrong puzzle actions. Break sight before hiding. Reading and puzzle panels pause danger.\n\nTouch: left stick moves; drag the room to look. Run toggles, and other fingers can jump, crouch and interact while you move.\n\nDesktop: WASD, mouse, E interact, Q or 1/2/3 takes, Space jump, C crouch, Shift run, F light, J journal, H hint, Escape pause.");
    }
    UpdateInputMode();
}

void ACutawayPawn::ResetPuzzle()
{
    const auto* Station=GetPuzzleStation();
    if(Station&&std::string(Station->UI)=="power")PuzzleValues={1,0,0};else PuzzleValues.clear();
}

void ACutawayPawn::Click()
{
    if(FPlatformTime::Seconds()<SuppressMouseUntil)return;
    auto* Player=Cast<APlayerController>(GetController());if(!Player)return;
    float X=0,Y=0;if(!Player->GetMousePosition(X,Y))return;
    int32 W=0,H=0;Player->GetViewportSize(W,H);
    for(const auto& Control:GetUIControls(W,H))if(Control.Enabled&&Contains(Control,FVector2D(X,Y))){UIAction(Control.Action);return;}
}

void ACutawayPawn::TouchPressed(ETouchIndex::Type Finger,FVector Location)
{
    auto* Player=Cast<APlayerController>(GetController());if(!Player)return;
    TouchControls=true;
    SuppressMouseUntil=FPlatformTime::Seconds()+1;
    int32 W=0,H=0;Player->GetViewportSize(W,H);const FVector2D Point(Location.X,Location.Y);const int32 ID=static_cast<int32>(Finger);
    for(const auto& Control:GetUIControls(W,H))if(Contains(Control,Point))
    {
        if(!Control.Enabled)return;
        if(IsReading()||!Started||Paused||Finished||Rules.Completed||Rules.Dead)
        {TouchButtons.Add(ID,Control.Action);TouchButtonOrigins.Add(ID,Point);}
        else UIAction(Control.Action);
        return;
    }
    if(!Started||Paused||Finished||IsReading()||!Cutaway::Alive(Rules))return;
    if(Point.X<W*.35f&&Point.Y>H*.52f&&MovementFinger==INDEX_NONE)
    {MovementFinger=ID;TouchOrigin=Point;TouchMovement=FVector2D::ZeroVector;}
    else if(LookFinger==INDEX_NONE){LookFinger=ID;TouchLook=Point;}
}

void ACutawayPawn::TouchMoved(ETouchIndex::Type Finger,FVector Location)
{
    const int32 ID=static_cast<int32>(Finger);const FVector2D Point(Location.X,Location.Y);
    if(ID==MovementFinger)
    {
        auto* Player=Cast<APlayerController>(GetController());int32 W=0,H=0;if(Player)Player->GetViewportSize(W,H);
        const float Radius=FMath::Clamp(FMath::Min(W,H)*.11f,55.f,145.f);
        const FVector2D Delta=Point-TouchOrigin;TouchMovement=FVector2D(Delta.X,-Delta.Y)/Radius;
        if(TouchMovement.Size()>1)TouchMovement.Normalize();
    }
    else if(ID==LookFinger&&Started&&!Paused&&!IsReading()&&!Finished)
    {
        const FVector2D Delta=Point-TouchLook;TouchLook=Point;
        ViewYaw+=Delta.X*.18f;ViewPitch=FMath::Clamp(ViewPitch-Delta.Y*.18f,-65.f,60.f);
    }
}

void ACutawayPawn::TouchReleased(ETouchIndex::Type Finger,FVector Location)
{
    SuppressMouseUntil=FPlatformTime::Seconds()+1;
    const int32 ID=static_cast<int32>(Finger);const FVector2D Point(Location.X,Location.Y);
    if(ID==MovementFinger){MovementFinger=INDEX_NONE;TouchMovement=FVector2D::ZeroVector;}
    if(ID==LookFinger)LookFinger=INDEX_NONE;
    FName Action;const FName* Pressed=TouchButtons.Find(ID);if(Pressed)Action=*Pressed;
    const FVector2D* Origin=TouchButtonOrigins.Find(ID);const bool Tap=Origin&&(Point-*Origin).Size()<18.f;
    TouchButtons.Remove(ID);TouchButtonOrigins.Remove(ID);
    if(!Tap||Action.IsNone())return;
    auto* Player=Cast<APlayerController>(GetController());if(!Player)return;int32 W=0,H=0;Player->GetViewportSize(W,H);
    for(const auto& Control:GetUIControls(W,H))if(Control.Action==Action&&Control.Enabled&&Contains(Control,Point)){UIAction(Action);return;}
}

void ACutawayPawn::ResetControls()
{
    ForwardInput=RightInput=TurnInput=0;Sprinting=TouchRunning=false;
    TouchMovement=FVector2D::ZeroVector;MovementFinger=LookFinger=INDEX_NONE;TouchButtons.Empty();TouchButtonOrigins.Empty();
    SuppressForward=SuppressRight=SuppressTurn=true;
}

void ACutawayPawn::UpdateInputMode()
{
    const bool Overlay=!Started||Paused||Finished||IsReading()||Rules.Completed||Rules.Dead;
    if(auto* Player=Cast<APlayerController>(GetController()))
    {
        Player->bShowMouseCursor=Overlay&&!TouchControls;
        if(Overlay!=CursorOverlay)
        {
            ResetControls();
            if(Overlay){FInputModeGameAndUI Mode;Mode.SetHideCursorDuringCapture(false);Mode.SetLockMouseToViewportBehavior(EMouseLockMode::DoNotLock);Player->SetInputMode(Mode);}
            else Player->SetInputMode(FInputModeGameOnly());
            CursorOverlay=Overlay;
        }
    }
}

void ACutawayPawn::OnAppDeactivated()
{
    ResetControls();if(Started&&!Finished&&!Rules.Dead&&!Rules.Completed)Paused=true;
    SaveProgress(Finished);UpdateInputMode();
}

void ACutawayPawn::EndPlay(const EEndPlayReason::Type Reason)
{
    FCoreDelegates::ApplicationWillDeactivateDelegate.RemoveAll(this);
    FCoreDelegates::ApplicationWillEnterBackgroundDelegate.RemoveAll(this);
    Super::EndPlay(Reason);
}
