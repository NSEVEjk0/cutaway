#include "CutawayGame.h"
#include "Engine/Canvas.h"
#include "Engine/Engine.h"

namespace {
FLinearColor Ink(uint32 Hex,float Alpha=1)
{
    auto Value=FLinearColor::FromSRGBColor(FColor((Hex>>16)&255,(Hex>>8)&255,Hex&255));
    Value.A=Alpha;return Value;
}
FString Words(const std::string& Value){return FString(UTF8_TO_TCHAR(Value.c_str()));}
}

void ACutawayHUD::DrawHUD()
{
    Super::DrawHUD();if(!Canvas)return;
    auto* Pawn=Cast<ACutawayPawn>(GetOwningPawn());if(!Pawn)return;
    const auto& State=Pawn->GetRules();const float Width=Canvas->ClipX,Height=Canvas->ClipY;
    const bool Touch=Pawn->UsesTouchControls();
    const float Scale=Touch?FMath::Clamp(FMath::Min(Width,Height)/720.f,.7f,1.6f):FMath::Clamp(Width/1440.f,.65f,1.6f);
    UFont* Font=GEngine?GEngine->GetMediumFont():nullptr;
    const FLinearColor Cream=Ink(0xf1e7d2),Gold=Ink(0xe3b56c),Teal=Ink(0x8bc3ba),Muted=Ink(0x8e9b9d),Dark=Ink(0x101b20,.94f);
    const auto Label=[&](const FString& Text,float X,float Y,float Size,const FLinearColor& Tint,float Limit=0.f)
    {
        if(Limit>0){float W=0,H=0;GetTextSize(Text,W,H,Font,Size);if(W>Limit)Size*=Limit/W;}
        DrawText(Text,Tint,X,Y,Font,Size,false);
    };
    const auto Wrap=[&](const FString& Text,float Span,float Size)
    {
        TArray<FString> Result,Paragraphs;Text.ParseIntoArrayLines(Paragraphs,false);
        for(const auto& Paragraph:Paragraphs)
        {
            FString Rest=Paragraph;
            while(!Rest.IsEmpty())
            {
                int32 Count=Rest.Len();float W=0,H=0;GetTextSize(Rest,W,H,Font,Size);
                if(W>Span)
                {
                    Count=FMath::Max(1,FMath::FloorToInt(Rest.Len()*Span/W));
                    while(Count>1){GetTextSize(Rest.Left(Count),W,H,Font,Size);if(W<=Span)break;Count--;}
                    int32 Break=Count;while(Break>Count/2&&Rest[Break]!=TEXT(' '))Break--;
                    if(Break>Count/2)Count=Break;
                }
                Result.Add(Rest.Left(Count));Rest=Rest.Mid(Count).TrimStart();
            }
            if(Paragraph.IsEmpty())Result.Add(TEXT(""));
        }
        return Result;
    };
    const auto Paragraph=[&](const FString& Text,float X,float Y,float Span,float Size,float Available=0.f)
    {
        auto Lines=Wrap(Text,Span,Size);float W=0,H=0;GetTextSize(TEXT("Ag"),W,H,Font,Size);
        float LineHeight=FMath::Max(18*Scale,H+5*Scale);
        if(Available>0&&Lines.Num()*LineHeight>Available)
        {
            const float Ratio=FMath::Sqrt(Available/(Lines.Num()*LineHeight));Size*=FMath::Clamp(Ratio,.65f,1.f);
            Lines=Wrap(Text,Span,Size);GetTextSize(TEXT("Ag"),W,H,Font,Size);LineHeight=FMath::Max(14*Scale,H+3*Scale);
        }
        for(const auto& Line:Lines){Label(Line,X,Y,Size,Cream);Y+=LineHeight;}
        return Y;
    };
    const auto Ring=[&](float X,float Y,float Radius,const FLinearColor& Tint,float Thickness=2.f)
    {
        for(int32 I=0;I<40;I++){const float A=I*2*PI/40,B=(I+1)*2*PI/40;DrawLine(X+FMath::Cos(A)*Radius,Y+FMath::Sin(A)*Radius,X+FMath::Cos(B)*Radius,Y+FMath::Sin(B)*Radius,Tint,Thickness);}
    };
    const auto Border=[&](float X,float Y,float W,float H,const FLinearColor& Tint)
    {
        DrawLine(X,Y,X+W,Y,Tint,2*Scale);DrawLine(X+W,Y,X+W,Y+H,Tint,2*Scale);
        DrawLine(X+W,Y+H,X,Y+H,Tint,2*Scale);DrawLine(X,Y+H,X,Y,Tint,2*Scale);
    };
    const auto Person=[&](float X,float Y,float Unit,const FLinearColor& Coat)
    {
        Ring(X,Y,Unit*.095f,Coat,Unit*.12f);DrawRect(Coat,X-Unit*.10f,Y+Unit*.11f,Unit*.20f,Unit*.37f);
        DrawLine(X-Unit*.055f,Y+Unit*.46f,X-Unit*.08f,Y+Unit*.74f,Coat,Unit*.07f);
        DrawLine(X+Unit*.055f,Y+Unit*.46f,X+Unit*.11f,Y+Unit*.74f,Coat,Unit*.07f);
    };
    const auto FilmFrame=[&](int32 Value,float X,float Y,float W,float H,bool Bright=true)
    {
        const auto Tone=Bright?Gold:Muted;DrawRect(Ink(0x18292d),X,Y,W,H);Border(X,Y,W,H,Tone);
        for(int32 I=0;I<4;I++){DrawRect(Tone,X+5*Scale,Y+H*.12f+I*H*.20f,5*Scale,8*Scale);DrawRect(Tone,X+W-10*Scale,Y+H*.12f+I*H*.20f,5*Scale,8*Scale);}
        if(Value==0){Label(TEXT("Empty shot"),X+W*.12f,Y+H*.42f,.76f*Scale,Muted,W*.76f);return;}
        const float DoorX=X+W*.54f,DoorY=Y+H*.17f,DoorW=W*.28f,DoorH=H*.70f;
        if(Value==3){DrawRect(Ink(0xabd2c3,.5f),DoorX,DoorY,DoorW,DoorH);DrawLine(DoorX+DoorW,DoorY,DoorX+DoorW+W*.09f,DoorY+H*.12f,Tone,3*Scale);}
        else DrawRect(Ink(0x344449),DoorX,DoorY,DoorW,DoorH);
        Border(DoorX,DoorY,DoorW,DoorH,Tone);
        Person(X+W*(Value==3?.66f:.34f),Y+H*.29f,H*.62f,Ink(0xc39462));
        if(Value!=3)
        {
            const float KeyX=Value==2?X+W*.68f:DoorX+DoorW*.14f,KeyY=Y+H*.45f;
            Ring(KeyX,KeyY,H*.045f,Tone,2*Scale);DrawLine(KeyX,KeyY+H*.045f,KeyX,KeyY+H*.16f,Tone,3*Scale);
            DrawLine(KeyX,KeyY+H*.13f,KeyX+H*.05f,KeyY+H*.13f,Tone,2*Scale);
            if(Value==2)DrawLine(KeyX,KeyY-H*.15f,KeyX,KeyY-H*.05f,Tone,2*Scale);
        }
    };
    const auto Power=[&](float X,float Y,float W,float H)
    {
        const int32 Loads[]={3,4,2};const TCHAR* Names[]={TEXT("House lights"),TEXT("Projector"),TEXT("Door release")};
        const auto& Entry=Pawn->GetPuzzleValues();int32 Used=0;const bool Editing=Pawn->HasPuzzle();
        for(int32 I=0;I<3;I++)if(Editing&&Entry.size()==3&&Entry[I])Used+=Loads[I];
        Label(Editing?FString::Printf(TEXT("BACKUP SUPPLY / %d OF 6 UNITS"),Used):TEXT("BACKUP SUPPLY / 6 UNITS"),X,Y,.90f*Scale,Used>6?Ink(0xe69d91):Gold,W);
        const float RowW=W/3,Top=Y+H*.25f;
        for(int32 I=0;I<3;I++)
        {
            const bool On=Editing&&Entry.size()==3&&Entry[I];const auto Tone=On?Teal:Muted;
            const float Left=X+I*RowW+8*Scale;DrawLine(X+W*.5f,Y+H*.18f,Left+RowW*.42f,Top,Tone,2*Scale);
            DrawRect(Ink(0x24373b),Left,Top,RowW-16*Scale,H*.55f);Border(Left,Top,RowW-16*Scale,H*.55f,Tone);
            Label(Names[I],Left+8*Scale,Top+8*Scale,.77f*Scale,Cream,RowW-32*Scale);
            Label(FString::Printf(TEXT("%d units%s"),Loads[I],Editing?(On?TEXT(" / ON"):TEXT(" / OFF")):TEXT("")),Left+8*Scale,Top+H*.25f,.75f*Scale,Tone,RowW-32*Scale);
        }
    };
    const auto Water=[&](float X,float Y,float W,float H)
    {
        bool Inlet=true,Flooded=true,Open=false;
        for(const auto Value:Pawn->GetPuzzleValues()){if(Value==3)Inlet=false;else if(Value==1&&!Inlet)Flooded=false;else if(Value==2&&!Flooded)Open=true;}
        const float CabinetX=X+W*.34f,CabinetY=Y+H*.18f,CabinetW=W*.31f,CabinetH=H*.70f;
        Border(CabinetX,CabinetY,CabinetW,CabinetH,Cream);
        if(Flooded)DrawRect(Ink(0x4a8996,.70f),CabinetX+3*Scale,CabinetY+CabinetH*.22f,CabinetW-6*Scale,CabinetH*.76f);
        DrawLine(X+W*.10f,Y+H*.34f,CabinetX,Y+H*.34f,Inlet?Teal:Gold,5*Scale);
        Ring(X+W*.23f,Y+H*.34f,12*Scale,Inlet?Teal:Gold,3*Scale);
        DrawLine(CabinetX+CabinetW,Y+H*.75f,X+W*.91f,Y+H*.75f,Flooded?Muted:Teal,5*Scale);
        Label(Inlet?TEXT("INLET OPEN"):TEXT("INLET CLOSED"),X,Y,.78f*Scale,Inlet?Teal:Gold,W*.31f);
        Label(Flooded?TEXT("WATER REMAINS"):TEXT("CABINET DRAINED"),CabinetX+8*Scale,CabinetY+8*Scale,.72f*Scale,Cream,CabinetW-16*Scale);
        Label(Open?TEXT("LANTERN RELEASED"):Flooded?TEXT("LATCH SUBMERGED"):TEXT("LATCH IS SAFE"),X+W*.67f,Y+H*.32f,.73f*Scale,Open?Gold:Cream,W*.33f);
        Label(TEXT("DRAIN OUTLET"),X+W*.69f,Y+H*.79f,.70f*Scale,Teal,W*.30f);
    };
    const auto Buttons=[&]()
    {
        for(const auto& Control:Pawn->GetUIControls(Width,Height))
        {
            const auto Tint=!Control.Enabled?Muted:Control.Active?Gold:Cream;
            DrawRect(Control.Active?Ink(0x59452e,.93f):Ink(0x1c3037,.93f),Control.Position.X,Control.Position.Y,Control.Size.X,Control.Size.Y);
            Border(Control.Position.X,Control.Position.Y,Control.Size.X,Control.Size.Y,Tint);
            const float Size=.85f*Scale,Padding=8*Scale;auto Lines=Wrap(Control.Label,Control.Size.X-Padding*2,Size);
            if(Lines.Num()<=2)
            {
                float W=0,H=0;GetTextSize(TEXT("Ag"),W,H,Font,Size);
                float Y=Control.Position.Y+(Control.Size.Y-Lines.Num()*(H+2*Scale))*.5f;
                for(const auto& Line:Lines){GetTextSize(Line,W,H,Font,Size);Label(Line,Control.Position.X+(Control.Size.X-W)*.5f,Y,Size,Tint);Y+=H+2*Scale;}
            }
            else Label(Control.Label,Control.Position.X+Padding,Control.Position.Y+Control.Size.Y*.32f,Size,Tint,Control.Size.X-Padding*2);
        }
    };

    if(Pawn->IsReading())
    {
        DrawRect(Ink(0x0b161b,.98f),0,0,Width,Height);
        const float Left=Width*.075f,Span=Width*.85f;auto Controls=Pawn->GetUIControls(Width,Height);
        float Bottom=Height-25*Scale;for(const auto& Control:Controls)Bottom=FMath::Min(Bottom,static_cast<float>(Control.Position.Y));
        Label(Pawn->GetDialogTitle(),Left,25*Scale,1.35f*Scale,Gold,Span);
        const auto* Station=Pawn->GetPuzzleStation();const auto* Note=Pawn->GetNoteStation();
        const std::string NoteId=Note?Note->Id:"",UI=Station?Station->UI:"";
        const bool Illustrated=Station||Pawn->IsPlayback()||NoteId=="projection-poster"||NoteId=="valve-note"||NoteId=="carrier-note"||NoteId=="interval-note"||NoteId=="echo-note";
        const float DiagramH=Illustrated?FMath::Clamp((Bottom-95*Scale)*.34f,75.f,210*Scale):0;
        const float EntryH=Station?85*Scale:0;
        float Y=Paragraph(Pawn->GetDialogText(),Left,80*Scale,Span,.92f*Scale,Bottom-100*Scale-DiagramH-EntryH);
        if(Illustrated)
        {
            Y+=10*Scale;
            if(UI=="power"||NoteId=="projection-poster")Power(Left,Y,Span,DiagramH);
            else if(UI=="valves"||NoteId=="valve-note")Water(Left,Y,Span,DiagramH);
            else if(UI=="film"||Pawn->IsPlayback())
            {
                const float Gap=14*Scale,W=(Span-Gap*2)/3;
                const auto& Values=Pawn->GetPuzzleValues();const int32 Restored[]={2,1,3};
                for(int32 I=0;I<3;I++)
                {
                    const int32 Value=Pawn->IsPlayback()?Restored[I]:I<static_cast<int32>(Values.size())?Values[I]:0;
                    const auto Tint=Pawn->IsPlayback()&&Pawn->GetPlaybackFrame()==I?Teal:Gold;
                    const TCHAR* Slot=I==0?TEXT("BEGINNING"):I==1?TEXT("MIDDLE"):TEXT("ENDING");
                    Label(Slot,Left+I*(W+Gap),Y,.73f*Scale,Tint,W);FilmFrame(Value,Left+I*(W+Gap),Y+25*Scale,W,DiagramH-27*Scale);
                }
            }
            else FilmFrame(NoteId=="carrier-note"?2:NoteId=="interval-note"?1:3,Left+Span*.25f,Y,Span*.50f,DiagramH);
            Y+=DiagramH+12*Scale;
        }
        if(Station)Paragraph(Pawn->GetPuzzleEntry(),Left,Y,Span,.77f*Scale,FMath::Max(30*Scale,Bottom-Y-8*Scale));
        if(Pawn->GetMessageTime()>0&&Station)Label(Pawn->GetMessage(),Left,Bottom-25*Scale,.72f*Scale,Gold,Span);
        Buttons();return;
    }

    if(!Pawn->IsStarted()||Pawn->IsOnBreak()||Pawn->IsFinished()||State.Completed||State.Dead)
    {
        DrawRect(Ink(0x0b161b,.91f),0,0,Width,Height);const float Left=Width*.075f,Span=Width*.85f;
        const FString Title=State.Dead?TEXT("THE TAKE WAS LOST"):Pawn->IsFinished()?TEXT("DON'T CUT YET"):State.Completed?TEXT("FOLLOW MARA'S ROUTE"):Pawn->IsOnBreak()?TEXT("BETWEEN TAKES"):TEXT("CUTAWAY / THE LAST TAKE");
        Label(Title,Left,Height*.14f,1.9f*Scale,Cream,Span);
        FString Text=State.Dead?Words(Cutaway::ObjectiveText(State))+TEXT("\nSolved mechanisms and collected clues stay at the checkpoint."):Pawn->IsFinished()?TEXT("You kept the missing seconds. You kept Mara.\nThis time, you both reach the other side."):State.Completed?Words(Cutaway::SceneFor(Cutaway::MakeState(FMath::Min(State.Scene+1,2),State.Story)).Intro):Pawn->IsOnBreak()?Words(Cutaway::ObjectiveText(State)):TEXT("Mara is trapped in a film whose ending was cut out. Follow her escape through the cinema, flooded ward and tower.\n\nAt gold splice marks, keep one thing through a changed take. Repairs and understood clues stay with you. The final cut will ask whom you keep.");
        float Y=Paragraph(Text,Left,Height*.14f+65*Scale,Span,.96f*Scale,Height*.35f);
        if(Pawn->IsFinished())
        {
            const float H=FMath::Min(170*Scale,Height*.23f),W=H*1.8f;
            FilmFrame(3,Left,Y+15*Scale,W,H);Person(Left+W*.28f,Y+H*.39f,H*.57f,Teal);
            Label(TEXT("Mara: Don't cut yet."),Left+W+20*Scale,Y+H*.45f,.95f*Scale,Gold,FMath::Max(1.f,Span-W-20*Scale));
        }
        else Paragraph(Touch?TEXT("Left stick: move. Drag the room: look. Run toggles. Other fingers can jump, crouch and interact while moving. Read clues and use hints; panels pause danger."):TEXT("WASD + mouse: move and look. E: interact. Space: jump. C: crouch. Shift: run. Q or 1/2/3: takes. X: release. F: light. J: journal. H: hint. Escape: pause.\nThe Cutter hears loud movement and cuts. Break sight before hiding."),Left,Y+25*Scale,Span,.78f*Scale,Height*.23f);
        Buttons();return;
    }

    const float Margin=18*Scale,Top=Touch?FMath::Clamp(FMath::Min(Width,Height)*.12f,52.f,120.f)+32*Scale:Margin;
    const float InfoW=FMath::Min(Width-Margin*2,390*Scale);
    DrawRect(Dark,Margin,Top,InfoW,110*Scale);
    Label(FString::Printf(TEXT("%s / TAKE %c"),UTF8_TO_TCHAR(Cutaway::SceneFor(State).Name),TEXT('A')+State.Take),Margin+12*Scale,Top+10*Scale,.89f*Scale,Gold,InfoW-24*Scale);
    Label(FString::Printf(TEXT("KEEP / %s"),UTF8_TO_TCHAR(Cutaway::Props[static_cast<std::size_t>(State.Kept)].Name)),Margin+12*Scale,Top+42*Scale,.73f*Scale,Cream,InfoW-24*Scale);
    Label(FString::Printf(TEXT("%s / STAMINA %d%%"),State.Crouched?TEXT("CROUCHED"):State.Sprinting?TEXT("RUNNING"):TEXT("WALKING"),static_cast<int32>(FMath::RoundToInt(State.Stamina))),Margin+12*Scale,Top+75*Scale,.69f*Scale,Teal,InfoW-24*Scale);
    const auto Mode=State.Hunter.Mode;
    const FString Warning=!State.Hiding.empty()?State.Hunter.SeenHide==State.Hiding?TEXT("IT SAW YOU ENTER / LEAVE"):TEXT("HIDDEN / LISTEN"):Mode=="chase"?TEXT("RUN / BREAK ITS SIGHT"):Mode=="investigate"?TEXT("IT HEARD SOMETHING"):Mode=="search"?TEXT("IT IS SEARCHING"):Mode=="stunned"?TEXT("IT'S STUNNED / MOVE"):Mode=="dormant"?TEXT("THE CUTTER IS WAITING"):TEXT("THE CUTTER IS PATROLLING");
    Label(Warning,Margin,Top+120*Scale,.73f*Scale,Mode=="chase"?Ink(0xe69d91):Gold,Width-Margin*2);
    const float ObjectiveY=Touch?Top+151*Scale:Height-112*Scale;
    DrawRect(Dark,Margin,ObjectiveY,Width-Margin*2,78*Scale);
    Paragraph(Words(Cutaway::ObjectiveText(State)),Margin+12*Scale,ObjectiveY+9*Scale,Width-Margin*2-24*Scale,.77f*Scale,60*Scale);
    DrawRect(Cream,Width*.5f-1,Height*.5f-1,3,3);
    const auto Target=Cutaway::NearbyTarget(State);
    if(Target&&!Touch)Label(TEXT("E / ")+Words(Target.Label),Width*.29f,Height*.63f,.88f*Scale,Gold,Width*.64f);
    if(Pawn->GetMessageTime()>0)Paragraph(Pawn->GetMessage(),Width*.15f,Touch?Height*.44f:Height*.30f,Width*.70f,.80f*Scale,Height*.15f);
    if(Touch)
    {
        const float Radius=FMath::Clamp(FMath::Min(Width,Height)*.11f,55.f,145.f);
        const FVector2D Origin=Pawn->HasMovementFinger()?Pawn->GetTouchOrigin():FVector2D(Width*.18f,Height-Radius-22*Scale);
        Ring(Origin.X,Origin.Y,Radius,Ink(0xb8c7c3,.45f),3*Scale);
        const auto Movement=Pawn->GetTouchMovement();Ring(Origin.X+Movement.X*Radius*.7f,Origin.Y-Movement.Y*Radius*.7f,Radius*.32f,Ink(0xe3b56c,.85f),8*Scale);
        Buttons();
    }
    if(Pawn->GetCutFlash()>0)
    {
        DrawRect(Ink(0x0a151a,.95f),0,0,Width,Height);Label(FString::Printf(TEXT("TAKE %c"),TEXT('A')+State.Take),Width*.39f,Height*.43f,2.0f*Scale,Gold,Width*.4f);
    }
}
