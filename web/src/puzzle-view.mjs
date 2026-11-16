const escape=value=>String(value).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));

// Small diagrams use the same symbols on the notes, controls, and film strip.
export function artwork(name) {
  const drawings={
    key:'<circle cx="29" cy="32" r="13"/><path d="m39 42 29 29m-8-8 8-8m-1 15 8-8"/>',
    lock:'<rect x="27" y="39" width="46" height="36" rx="4"/><path d="M36 39V28a14 14 0 0 1 28 0v11m-14 16v9"/>',
    exit:'<path d="M17 83V15h47v68M32 83V24l32-9M38 53h1m21-3h28m-9-10 10 10-10 10"/>',
    valve:'<path d="M10 67h80M50 67V37M30 20l40 17m0-17L30 37"/><circle cx="50" cy="29" r="20"/>',
    drain:'<path d="M17 17v49h65M24 77h52M34 86h30M50 20v36m-12-11 12 12 12-12"/>',
    water:'<path d="M18 15v68h64V15M18 52q8-8 16 0t16 0t16 0t16 0M50 12v25m-8-8 8 8 8-8"/>',
    power:'<path d="M13 20h74v64H13zM26 32v13m24-13v13m24-13v13M21 48h10m14 0h10m14 0h10M29 60v12m21-12v12m21-12v12"/>',
    light:'<rect x="26" y="29" width="48" height="52" rx="5"/><path d="M33 29V15h34v14M24 41h52M24 69h52M37 42v26m26-26v26M32 87h36"/>',
    projector:'<circle cx="32" cy="30" r="15"/><circle cx="67" cy="30" r="15"/><rect x="16" y="47" width="58" height="32" rx="3"/><path d="m74 56 15-8v30l-15-8M26 86h38"/>'
  };
  return '<svg viewBox="0 0 100 100" aria-hidden="true">'+(drawings[name]||drawings.lock)+'</svg>';
}

export function panelHTML(puzzle,state) {
  const s=puzzle.station;
  const clues=(s.ui==='film'?s.requiredNotes||[]:s.ui==='power'?['projection-poster']:['valve-note'])
    .filter(id=>state.notes.includes(id));
  const reference=clues.length?'<details class="panel-reference"><summary>View collected '+(s.ui==='film'?'fragments':'instructions')+'</summary><div id="panel-clues"></div></details>':'';
  let body;
  if(s.ui==='power') {
    body='<div class="power-readout"><span>SUPPLY LIMIT <b>'+s.capacity+' units</b></span><output id="power-load"></output></div><div class="power-circuits">'+
      s.slotLabels.map((label,i)=>'<button class="circuit" data-power="'+i+'" aria-pressed="false">'+artwork(['light','projector','exit'][i])+'<strong>'+escape(label)+'</strong><small>'+s.loads[i]+' units</small><b id="circuit-state-'+i+'">OFF</b></button>').join('')+'</div>';
  } else {
    body=(s.ui==='valves'?'<div class="cabinet-preview" aria-label="Cabinet sequence preview"><div class="cabinet-window"><i id="cabinet-water"></i>'+artwork('light')+'</div><div><small>SEQUENCE PREVIEW</small><output id="cabinet-state"></output></div></div>':'')+
      '<ol class="sequence-slots" aria-label="Your selected order">'+s.slotLabels.map((label,i)=>'<li><small>'+escape(label)+'</small><div id="sequence-slot-'+i+'">?</div></li>').join('')+'</ol>'+
      '<div class="sequence-choices">'+s.choices.map(c=>'<button class="sequence-choice" data-choice="'+c.value+'">'+artwork(c.art)+'<span><strong>'+escape(c.label)+'</strong><small>'+(c.note&&!state.notes.includes(c.note)?'Fragment not collected':escape(c.detail||'Add to the film'))+'</small></span><kbd>'+c.value+'</kbd></button>').join('')+'</div>'+
      '<div class="sequence-tools"><button id="puzzle-undo" class="settings-button">Undo last</button><button id="puzzle-reset" class="settings-button">Start over</button></div>';
  }
  return '<p class="puzzle-instructions">'+escape(s.text)+'</p>'+body+'<p id="puzzle-feedback" class="puzzle-feedback" role="status" aria-live="polite"></p>'+reference;
}

export function updatePanel(puzzle,state) {
  const s=puzzle.station,$=id=>document.getElementById(id),values=puzzle.values;
  $('puzzle-feedback').classList.remove('error');
  if(s.ui==='power') {
    const load=values.reduce((sum,value,i)=>sum+value*s.loads[i],0);
    $('power-load').textContent=load+' / '+s.capacity+' units';
    $('power-load').dataset.overloaded=String(load>s.capacity);
    document.querySelectorAll('[data-power]').forEach(button=>{
      const i=Number(button.dataset.power);button.setAttribute('aria-pressed',String(values[i]===1));
      $('circuit-state-'+i).textContent=values[i]?'ON':'OFF';
    });
    $('puzzle-feedback').textContent=load>s.capacity?'Overloaded. Switch off a circuit before restoring power.':values[1]&&values[2]?'Projector and door release connected. Restore power to unlock the Blackout exit.':'The exit needs both the projector and door release. House lights do not open the exit.';
    $('dialog-primary').disabled=false;
    return;
  }
  for(let i=0;i<s.solution.length;i++){
    const choice=s.choices.find(c=>c.value===values[i]);
    $('sequence-slot-'+i).innerHTML=choice?artwork(choice.art)+'<span>'+escape(choice.label)+'</span>':'<span class="empty-slot">'+(i+1)+'</span>';
  }
  document.querySelectorAll('[data-choice]').forEach(button=>{
    const value=Number(button.dataset.choice),choice=s.choices.find(c=>c.value===value);
    button.disabled=values.includes(value)||(choice.note&&!state.notes.includes(choice.note))||values.length>=s.solution.length;
    button.setAttribute('aria-pressed',String(values.includes(value)));
  });
  $('puzzle-undo').disabled=$('puzzle-reset').disabled=!values.length;
  const missing=(s.requiredNotes||[]).filter(id=>!state.notes.includes(id));
  $('dialog-primary').disabled=values.length!==s.solution.length||missing.length>0||(s.requiredProp&&state.kept!==s.requiredProp);
  if(s.ui==='valves') {
    let incoming=true,full=true,open=false,problem='';
    for(const action of values){
      if(action===3)incoming=false;
      if(action===1){if(incoming)problem='Water keeps coming in. Close the inlet before draining.';else full=false;}
      if(action===2){if(full)problem='The latch is under water. Drain the cabinet before opening it.';else open=true;}
    }
    $('cabinet-water').style.height=full?'76%':'0%';
    $('cabinet-state').textContent=(incoming?'Inlet flowing':'Inlet stopped')+' · '+(full?'Cabinet full':open?'Cabinet unlocked':'Cabinet empty');
    $('puzzle-feedback').textContent=problem||(!values.length?'What must happen before a flooded cabinet can open? Choose the first action.':values.length<3?'Choose the next action. The diagram previews your sequence.':'The cabinet can drain safely. Run the sequence to release the lamp.');
  } else {
    $('puzzle-feedback').textContent=missing.length?'Collect all three fragments before editing. '+(3-missing.length)+'/3 collected.':state.kept!=='reel'?'Keep the film reel from B before playing the ending.':values.length<3?'Place the fragments from beginning to end. What has to happen first?':'Play the ending to check whether these actions tell a complete escape story.';
  }
}
