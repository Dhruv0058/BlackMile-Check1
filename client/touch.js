const root=document.querySelector('#touch-controls');
if(root){
  const stick=root.querySelector('#touch-stick'), knob=stick.querySelector('span'); let pointer=null, origin=null;
  const zone=root.querySelector('#stick-zone');
  addEventListener('pointerdown',e=>document.body.classList.toggle('mouse-input',e.pointerType==='mouse'),true);
  const emit=(type,payload)=>window.dispatchEvent(new CustomEvent('blackout-touch',{detail:{type,...payload}}));
  const move=e=>{if(e.pointerId!==pointer)return;const dx=e.clientX-origin.x,dy=e.clientY-origin.y,len=Math.max(1,Math.hypot(dx,dy)),r=42,m=Math.min(r,len);const x=dx/len*m,y=dy/len*m;knob.style.transform=`translate(${x}px,${y}px)`;emit('move',{x:Math.max(-1,Math.min(1,dx/r)),z:Math.max(-1,Math.min(1,dy/r))});};
  const end=e=>{if(e.pointerId!==pointer)return;pointer=null;stick.style.left=stick.style.top='';knob.style.transform='translate(0,0)';emit('move',{x:0,z:0});};
  zone.addEventListener('pointerdown',e=>{
    if(pointer!==null) return;
    pointer=e.pointerId;origin={x:e.clientX,y:e.clientY};const rect=zone.getBoundingClientRect();stick.style.left=(e.clientX-rect.left)+'px';stick.style.top=(e.clientY-rect.top)+'px';zone.setPointerCapture(pointer);move(e);
  });
  zone.addEventListener('pointermove',move);
  zone.addEventListener('lostpointercapture',end);
  for(const button of root.querySelectorAll('[data-touch]')) {
    const action=button.dataset.touch;
    if(action!=='sprint'&&action!=='interact') {
      button.onclick=()=>emit('action',{action});
      continue;
    }
    button.onpointerdown=e=>{
      button.setPointerCapture(e.pointerId);
      emit('hold',{action,pressed:true});
      if(action==='interact') emit('action',{action});
    };
    button.onlostpointercapture=()=>emit('hold',{action,pressed:false});
  }
}
