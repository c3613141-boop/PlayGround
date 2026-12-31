(() => {
  'use strict';
  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  const mini = document.getElementById('minimap');
  const mctx = mini.getContext('2d');
  const $ = (id) => document.getElementById(id);
  const W = 3200, H = 2240, roadsX = [230, 620, 1010, 1400, 1790, 2180, 2570, 2960], roadsY = [190, 560, 930, 1300, 1670, 2040];
  const roadX = 86, roadY = 80;
  const colors = ['#c77a5c','#dfa66e','#d4c29a','#8da8a0','#b66b5c','#d2d4c7','#9c9b7e','#d89a76','#b8a28c'];
  let seed = 48271;
  const rand = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
  const clamp = (v,a,b) => Math.max(a, Math.min(b,v));
  const dist = (a,b) => Math.hypot(a.x-b.x,a.y-b.y);
  const lerp = (a,b,t) => a+(b-a)*t;
  let dpr=1, vw=innerWidth, vh=innerHeight, cam={x:0,y:0};
  function resize(){ dpr=Math.min(devicePixelRatio||1,2); vw=innerWidth; vh=innerHeight; canvas.width=Math.round(vw*dpr); canvas.height=Math.round(vh*dpr); ctx.setTransform(dpr,0,0,dpr,0,0); }
  addEventListener('resize',resize); resize();

  const buildings=[], parks=[], palms=[], props=[];
  const blockRects=[];
  // A hand-laid grid of warm low-rise blocks, boulevards, and a quiet waterfront.
  for(let ix=0;ix<roadsX.length-1;ix++) for(let iy=0;iy<roadsY.length-1;iy++){
    const x1=roadsX[ix]+roadX/2+16, x2=roadsX[ix+1]-roadX/2-16;
    const y1=roadsY[iy]+roadY/2+15, y2=roadsY[iy+1]-roadY/2-15;
    if(x2<=x1||y2<=y1) continue;
    const cx=(x1+x2)/2, cy=(y1+y2)/2;
    const isPark=(ix===2&&iy===2)||(ix===5&&iy===1)||(ix===1&&iy===4);
    const isMarina=ix>=6;
    if(isPark||isMarina){parks.push({x:x1,y:y1,w:x2-x1,h:y2-y1,marina:isMarina});
      if(isPark) for(let n=0;n<15;n++) palms.push({x:x1+30+rand()*(x2-x1-60),y:y1+25+rand()*(y2-y1-50),scale:.75+rand()*.5});
      continue;
    }
    blockRects.push({x:x1,y:y1,w:x2-x1,h:y2-y1});
    const cols=(ix===3&&iy===2)?2:2+(rand()>.55?1:0), rows=2+(rand()>.55?1:0);
    const cw=(x2-x1)/cols,ch=(y2-y1)/rows;
    for(let bx=0;bx<cols;bx++) for(let by=0;by<rows;by++){
      if(rand()<.12) continue;
      const margin=10+rand()*9, x=x1+bx*cw+margin, y=y1+by*ch+margin;
      const w=cw-margin*2-(rand()>.65?15:0), h=ch-margin*2;
      buildings.push({x,y,w,h,color:colors[Math.floor(rand()*colors.length)],height:8+rand()*10,roof:rand(),seed:rand(),store:rand()>.73});
    }
  }
  for(let i=0;i<100;i++){
    const road=roadsY[Math.floor(rand()*roadsY.length)];
    palms.push({x:120+rand()*2490,y:road+(rand()>.5?1:-1)*(roadY/2+9),scale:.65+rand()*.4});
  }
  const jobs=[
    {name:'A QUICK FAVOR',pick:{x:1450,y:1280,label:'Little Havana'},drop:{x:2400,y:590,label:'Sunset Marina'},pay:2400,copy:'Pick up the package. Keep it clean.'},
    {name:'AFTER HOURS',pick:{x:850,y:1660,label:'Palm Gardens'},drop:{x:2200,y:940,label:'Neon Mile'},pay:3800,copy:'A friend needs a ride across town.'},
    {name:'LAST CALL',pick:{x:2390,y:1650,label:'The Boardwalk'},drop:{x:470,y:590,label:'Old Quarter'},pay:6200,copy:'One last delivery before sunrise.'}
  ];
  const player={x:650,y:945,angle:0,health:100,cash:8450,car:null,walkSpeed:175,anim:0};
  const ownCar={x:648,y:1000,angle:-Math.PI/2,speed:0,color:'#e9a95e',name:'PHOENIX GT',player:true};
  const cars=[ownCar];
  const carColors=['#d45f4c','#54847f','#ddb14f','#687f9b','#eee4ce','#7b5f79','#3a3936','#c77d57','#76a08e'];
  for(let i=0;i<18;i++){
    const vertical=rand()<.38, line=vertical?roadsX[Math.floor(rand()*roadsX.length)]:roadsY[Math.floor(rand()*roadsY.length)];
    const dir=rand()>.5?1:-1;
    cars.push({x:vertical?line+(rand()>.5?22:-22):200+rand()*2700,y:vertical?200+rand()*1800:line+(rand()>.5?20:-20),angle:vertical?(dir>0?Math.PI/2:-Math.PI/2):(dir>0?0:Math.PI),speed:35+rand()*42,cruise:35+rand()*42,color:carColors[Math.floor(rand()*carColors.length)],npc:true,vertical,dir,line,phase:rand()*8});
  }
  const keys=new Set(), touchKeys=new Set();
  let started=false,paused=false,soundOn=false,jobIndex=0,jobStage=0,wanted=0,wantedTimer=0,clockMinutes=19*60+42,elapsed=0,toastTimer=0,crashCooldown=0,flashTimer=0;
  let audio=null;
  function beep(freq=440,duration=.07,type='sine',vol=.04){if(!soundOn)return;try{audio ||= new (window.AudioContext||window.webkitAudioContext)();const o=audio.createOscillator(),g=audio.createGain();o.type=type;o.frequency.value=freq;g.gain.setValueAtTime(vol,audio.currentTime);g.gain.exponentialRampToValueAtTime(.001,audio.currentTime+duration);o.connect(g);g.connect(audio.destination);o.start();o.stop(audio.currentTime+duration);}catch{}}
  function toast(text){const el=$('toast');el.textContent=text;el.classList.add('show');toastTimer=2.2;}
  function setWanted(n){wanted=clamp(n,0,5);wantedTimer=14+wanted*6;document.querySelectorAll('#stars i').forEach((s,i)=>s.classList.toggle('active',i<wanted));}
  function uiJob(){if(jobIndex>=jobs.length){$('mission-card').classList.add('hidden');$('objective-title').textContent='FREE ROAM';$('objective-sub').textContent='BAY CITY IS YOURS';$('distance').textContent='';return;}
    const j=jobs[jobIndex];$('job-number').textContent=`0${jobIndex+1} / 03`;$('mission-title').textContent=j.name;$('mission-copy').textContent=jobStage===0?j.copy:`Drop the package at ${j.drop.label}.`;$('reward').textContent='$'+j.pay.toLocaleString();$('mission-progress').style.width=jobStage?'52%':'0%';$('objective-title').textContent=jobStage?`DELIVER TO ${j.drop.label.toUpperCase()}`:`HEAD TO ${j.pick.label.toUpperCase()}`;$('objective-sub').textContent=jobStage?'LOSE THE HEAT. MAKE THE DROP.':'FOLLOW THE GOLD MARKER';}
  uiJob();
  function interact(){if(!started||paused)return;if(player.car){const c=player.car;player.x=c.x-Math.cos(c.angle)*36;player.y=c.y-Math.sin(c.angle)*36;player.angle=c.angle;player.car=null;c.speed=0;$('vehicle-hud').classList.add('hidden');$('crosshair').classList.remove('hidden');toast('ON FOOT · KEEP MOVING');beep(330,.08);return;}
    let near=null,nd=88;for(const c of cars){if(c===ownCar||c.npc){const d=Math.hypot(player.x-c.x,player.y-c.y);if(d<nd){near=c;nd=d;}}}
    if(near){player.car=near;near.speed=Math.max(near.speed,0);$('vehicle-hud').classList.remove('hidden');$('crosshair').classList.add('hidden');$('vehicle-name').textContent=near.player?'PHOENIX GT':'BORROWED RIDE';toast('VEHICLE ACQUIRED · DRIVE');beep(520,.1);return;}
    toast('GET CLOSER TO A VEHICLE');
  }
  function setStarted(){started=true;$('start-screen').classList.add('hidden');toast('WELCOME TO BAY CITY · FIND A RIDE');}
  $('start-button').addEventListener('click',setStarted);$('resume-button').addEventListener('click',()=>{paused=false;$('pause-screen').classList.add('hidden')});$('free-roam-button').addEventListener('click',()=>$('completion-screen').classList.add('hidden'));
  $('sound-toggle').addEventListener('click',()=>{soundOn=!soundOn;$('sound-toggle').innerHTML=(soundOn?'♫':'♪')+' <span>'+(soundOn?'SOUND ON':'SOUND')+'</span>';beep(600,.08);});
  addEventListener('keydown',e=>{const k=e.key.toLowerCase();if(['arrowup','arrowdown','arrowleft','arrowright',' '].includes(k))e.preventDefault();keys.add(k);if(k==='e'&&!e.repeat)interact();if(k==='escape'&&started){paused=!paused;$('pause-screen').classList.toggle('hidden',!paused);}if(k==='m'){$('map-panel').classList.toggle('hidden');}});
  addEventListener('keyup',e=>keys.delete(e.key.toLowerCase()));
  document.querySelectorAll('.mobile-pad button').forEach(b=>{const key=b.dataset.key.toLowerCase();b.addEventListener('pointerdown',e=>{e.preventDefault();touchKeys.add(key);b.setPointerCapture(e.pointerId)});['pointerup','pointercancel','lostpointercapture'].forEach(type=>b.addEventListener(type,()=>touchKeys.delete(key)));});
  document.querySelectorAll('.mobile-action').forEach(b=>{b.addEventListener('pointerdown',e=>{e.preventDefault();if(b.dataset.action==='interact')interact();else keys.add('shift')});['pointerup','pointercancel'].forEach(type=>b.addEventListener(type,()=>keys.delete('shift')));});
  const down=(...ks)=>ks.some(k=>keys.has(k)||touchKeys.has(k));
  function insideBuilding(x,y,pad=0){return buildings.some(b=>x>b.x-pad&&x<b.x+b.w+pad&&y>b.y-pad&&y<b.y+b.h+pad);}
  function coastX(y){return 2875+Math.sin(y*.004)*38+Math.sin(y*.011)*13;}
  function walk(dt){
    let dx=(down('d','arrowright')?1:0)-(down('a','arrowleft')?1:0),dy=(down('s','arrowdown')?1:0)-(down('w','arrowup')?1:0);
    if(dx||dy){const mag=Math.hypot(dx,dy);dx/=mag;dy/=mag;const speed=player.walkSpeed*(down('shift')?1.55:1);const nx=clamp(player.x+dx*speed*dt,12,W-12),ny=clamp(player.y+dy*speed*dt,12,H-12);
      if(!insideBuilding(nx,player.y,7))player.x=nx;if(!insideBuilding(player.x,ny,7))player.y=ny;player.angle=Math.atan2(dy,dx);player.anim+=dt*12;
    }
  }
  function drive(dt){
    const c=player.car;let throttle=(down('w','arrowup')?1:0)-(down('s','arrowdown')?1:0);
    const steer=(down('d','arrowright')?1:0)-(down('a','arrowleft')?1:0);
    const boost=down('shift');
    c.speed+=throttle*(boost?650:470)*dt;
    if(!throttle)c.speed*=Math.pow(down(' ')?0.76:0.94,dt*60);
    c.speed=clamp(c.speed,-105,boost?560:410);
    const turnFactor=clamp(Math.abs(c.speed)/85,.18,1.15)*(c.speed<0?-1:1);
    c.angle+=steer*turnFactor*2.15*dt;
    const nx=clamp(c.x+Math.cos(c.angle)*c.speed*dt,12,W-12),ny=clamp(c.y+Math.sin(c.angle)*c.speed*dt,12,H-12);
    const hitBuilding=insideBuilding(nx,ny,17)||nx>coastX(ny)-7;
    let hitCar=null;if(!hitBuilding&&Math.abs(c.speed)>30)hitCar=cars.find(o=>o!==c&&Math.hypot(o.x-nx,o.y-ny)<24);
    if(hitBuilding||hitCar){c.speed*=-.22;if(Math.abs(c.speed)>65&&crashCooldown<=0){crashCooldown=2;player.health=Math.max(15,player.health-5);flashTimer=.2;toast(hitCar?'TRAFFIC COLLISION · KEEP IT MOVING':'WATCH THE ROAD');if(wanted<3)setWanted(Math.max(1,wanted));beep(100,.16,'sawtooth',.055);} }
    else{c.x=nx;c.y=ny;}
    c.speed=Math.abs(c.speed)<2?0:c.speed;
    $('speed').textContent=String(Math.round(Math.abs(c.speed)*.32)).padStart(3,'0');$('gear').textContent=c.speed>0?'D':c.speed<0?'R':'N';
  }
  function updateTraffic(dt){
    for(const c of cars){if(!c.npc)continue;
      c.phase+=dt;
      if(c.vertical){c.y+=c.dir*c.cruise*dt;if(c.y<130)c.y=2110;if(c.y>2110)c.y=130;}
      else{c.x+=c.dir*c.cruise*dt;if(c.x<115)c.x=3080;if(c.x>3080)c.x=115;}
      if(player.car&&Math.hypot(c.x-player.car.x,c.y-player.car.y)<80)c.speed=c.cruise*.5;else c.speed=c.cruise;
      if(wanted>0&&c.police){const tx=player.car?player.car.x:player.x,ty=player.car?player.car.y:player.y;const a=Math.atan2(ty-c.y,tx-c.x);c.angle=a;c.x+=Math.cos(a)*(65+wanted*10)*dt;c.y+=Math.sin(a)*(65+wanted*10)*dt;}
    }
    if(wanted&&wantedTimer<=0){setWanted(wanted-1);if(!wanted){toast('YOU LOST THE HEAT');for(let i=cars.length-1;i>=0;i--)if(cars[i].police)cars.splice(i,1);}else wantedTimer=12;}
    if(wanted&&wanted>0&&!cars.some(c=>c.police)){const p=player.car||player;const angle=rand()*Math.PI*2;cars.push({x:clamp(p.x+Math.cos(angle)*310,100,3050),y:clamp(p.y+Math.sin(angle)*310,100,2140),angle:0,speed:0,cruise:100,color:'#e9e8dc',npc:true,police:true,vertical:false,dir:1,line:0,phase:0});}
  }
  function updateJob(){
    if(jobIndex>=jobs.length)return;const j=jobs[jobIndex],target=jobStage?j.drop:j.pick,actor=player.car||player,d=Math.hypot(target.x-actor.x,target.y-actor.y);
    $('distance').textContent=`${Math.round(d/10)} m`;
    if(d<55){if(jobStage===0){jobStage=1;toast(`PACKAGE SECURED · ${j.drop.label.toUpperCase()}`);setWanted(Math.max(wanted,1));beep(690,.12);}
      else{player.cash+=j.pay;$('cash').textContent='$'+player.cash.toLocaleString();toast(`DELIVERY COMPLETE · +$${j.pay.toLocaleString()}`);jobIndex++;jobStage=0;setWanted(0);beep(820,.2);if(jobIndex>=jobs.length){$('completion-screen').classList.remove('hidden');} }
      uiJob();
    }
  }
  function updateUI(dt){
    clockMinutes+=dt*1.7;if(clockMinutes>=24*60)clockMinutes-=24*60;const hr=Math.floor(clockMinutes/60),mn=Math.floor(clockMinutes%60);$('clock').textContent=String(hr).padStart(2,'0')+':'+String(mn).padStart(2,'0');
    const p=player.car||player;let nearest=roadsX[0],nd=1e9;for(const x of roadsX)if(Math.abs(p.x-x)<nd){nd=Math.abs(p.x-x);nearest=x;}
    const ix=roadsX.indexOf(nearest);const regions=['OLD QUARTER','PALM HEIGHTS','LITTLE HAVANA','NEON MILE','CIVIC CENTER','SUNSET MARINA','THE BOARDWALK','OCEAN DRIVE'];$('district-label').textContent=regions[Math.max(0,Math.min(7,ix))];
    $('health-bar').style.width=player.health+'%';$('health-value').textContent=Math.round(player.health);
    if(toastTimer>0){toastTimer-=dt;if(toastTimer<=0)$('toast').classList.remove('show');}if(crashCooldown>0)crashCooldown-=dt;if(flashTimer>0)flashTimer-=dt;
  }
  function update(dt){if(!started||paused)return;elapsed+=dt;updateTraffic(dt);if(player.car)drive(dt);else walk(dt);if(wanted)wantedTimer-=dt;updateJob();updateUI(dt);}
  function visible(x,y,w,h){return x+w>cam.x-vw/2-80&&x<cam.x+vw/2+80&&y+h>cam.y-vh/2-80&&y<cam.y+vh/2+80;}
  function roundRect(c,x,y,w,h,r){c.beginPath();c.roundRect(x,y,w,h,r);}
  function drawWorld(){
    ctx.fillStyle='#738a76';ctx.fillRect(0,0,W,H);
    // Softly mottled tropical ground, kept deliberately subtle behind the city blocks.
    for(let i=0;i<30;i++){const x=(i*733+119)%W,y=(i*419+271)%H;ctx.fillStyle=i%2?'#82917a12':'#e8d2a00c';ctx.beginPath();ctx.ellipse(x,y,90+i%4*20,42+i%3*18,.3,0,Math.PI*2);ctx.fill();}
    ctx.beginPath();ctx.moveTo(W,0);for(let y=0;y<=H;y+=45)ctx.lineTo(coastX(y),y);ctx.lineTo(W,H);ctx.closePath();ctx.fillStyle='#4d8887';ctx.fill();
    // Ocean bands and little reflected sunset flecks.
    ctx.save();ctx.beginPath();ctx.moveTo(W,0);for(let y=0;y<=H;y+=45)ctx.lineTo(coastX(y),y);ctx.lineTo(W,H);ctx.closePath();ctx.clip();
    for(let i=0;i<90;i++){const x=2940+(i*67)%300,y=(i*173)%H;ctx.strokeStyle=i%3?'#d9c99718':'#e6a87c20';ctx.lineWidth=1+(i%3)*.2;ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x+22+(i%17),y+1);ctx.stroke();}ctx.restore();
    // Sand edge and boulevard network.
    ctx.strokeStyle='#ead0a0';ctx.lineWidth=14;ctx.beginPath();for(let y=0;y<=H;y+=22){const x=coastX(y);if(!y)ctx.moveTo(x,y);else ctx.lineTo(x,y);}ctx.stroke();
    ctx.strokeStyle='#aa9c7d';ctx.lineWidth=4;ctx.setLineDash([]);for(const x of roadsX){ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x,H);ctx.stroke();}for(const y of roadsY){ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(W,y);ctx.stroke();}
    for(const x of roadsX){ctx.strokeStyle='#343d3c';ctx.lineWidth=roadX;ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x,H);ctx.stroke();ctx.strokeStyle='#414846';ctx.lineWidth=roadX-5;ctx.stroke();ctx.strokeStyle='#ddd0a75f';ctx.lineWidth=1;ctx.setLineDash([15,18]);ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x,H);ctx.stroke();ctx.setLineDash([]);}
    for(const y of roadsY){ctx.strokeStyle='#343d3c';ctx.lineWidth=roadY;ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(W,y);ctx.stroke();ctx.strokeStyle='#414846';ctx.lineWidth=roadY-5;ctx.stroke();ctx.strokeStyle='#ddd0a75f';ctx.lineWidth=1;ctx.setLineDash([15,18]);ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(W,y);ctx.stroke();ctx.setLineDash([]);}
    // Shorefront boardwalk and calm green neighborhood parks.
    for(const p of parks){if(!visible(p.x,p.y,p.w,p.h))continue;ctx.fillStyle=p.marina?'#b49b70':'#78936f';ctx.fillRect(p.x,p.y,p.w,p.h);ctx.fillStyle=p.marina?'#d1bd91':'#8e9d75';ctx.fillRect(p.x+8,p.y+8,p.w-16,p.h-16);if(p.marina){ctx.fillStyle='#4e8586';ctx.fillRect(p.x+p.w*.68,p.y+5,p.w*.3,p.h-10);for(let y=p.y+18;y<p.y+p.h;y+=30){ctx.strokeStyle='#d9c494';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(p.x+p.w*.67,y);ctx.lineTo(p.x+p.w,y);ctx.stroke();}}
      else{ctx.strokeStyle='#d2c59d';ctx.lineWidth=5;ctx.beginPath();ctx.moveTo(p.x+18,p.y+p.h*.52);ctx.bezierCurveTo(p.x+p.w*.35,p.y+p.h*.35,p.x+p.w*.54,p.y+p.h*.72,p.x+p.w-20,p.y+p.h*.4);ctx.stroke();for(let k=0;k<9;k++){const x=p.x+28+(k*73)%(p.w-56),y=p.y+25+(k*61)%(p.h-50);ctx.fillStyle=k%2?'#507a63':'#e8c586';ctx.beginPath();ctx.arc(x,y,3,0,Math.PI*2);ctx.fill();}}}
    // Corner crossing stripes provide street scale and readable intersections.
    for(const x of roadsX)for(const y of roadsY){ctx.fillStyle='#dfd9c65a';for(let i=0;i<5;i++){ctx.fillRect(x-roadX/2+8+i*11,y-roadY/2+7,6,13);ctx.fillRect(x-roadX/2+8+i*11,y+roadY/2-20,6,13);}}
    // Block-by-block architecture. Shadow extrusion gives the flat map a little depth.
    for(const b of buildings){if(!visible(b.x,b.y,b.w,b.h))continue;
      ctx.fillStyle='#17211e40';ctx.beginPath();ctx.roundRect(b.x+8,b.y+10,b.w,b.h,3);ctx.fill();
      ctx.fillStyle='#b9ab8b';ctx.fillRect(b.x-2,b.y-2,b.w+4,b.h+4);
      ctx.fillStyle=b.color;ctx.fillRect(b.x,b.y,b.w,b.h);
      ctx.fillStyle='#ffffff1c';ctx.fillRect(b.x+2,b.y+2,b.w-4,3);
      ctx.fillStyle='#514e43';ctx.fillRect(b.x+b.w*.17,b.y+b.h*.18,b.w*.66,b.h*.64);
      ctx.fillStyle='#c8b899';ctx.fillRect(b.x+b.w*.19,b.y+b.h*.2,b.w*.62,b.h*.6);
      if(b.store){ctx.fillStyle='#e9bd7c';ctx.fillRect(b.x+b.w*.12,b.y+b.h-10,b.w*.76,5);ctx.fillStyle='#31524f';ctx.fillRect(b.x+b.w*.25,b.y+b.h-5,b.w*.5,5);}
      const n=Math.max(2,Math.floor(b.w/23));for(let i=0;i<n;i++){const wx=b.x+8+i*(b.w-16)/n;ctx.fillStyle='#35514e';ctx.fillRect(wx,b.y+5,Math.max(4,b.w/n-6),3);ctx.fillRect(wx,b.y+b.h-8,Math.max(4,b.w/n-6),3);}
      ctx.fillStyle='#7b7664';ctx.fillRect(b.x+b.w*.36,b.y+b.h*.35,b.w*.28,b.h*.28);
      if(b.roof>.45){ctx.fillStyle='#b8a989';ctx.fillRect(b.x+b.w*.08,b.y+b.h*.1,b.w*.2,b.h*.14);ctx.fillStyle='#a79a7f';ctx.fillRect(b.x+b.w*.69,b.y+b.h*.63,b.w*.2,b.h*.2);}
      ctx.fillStyle='#e9d9b5';ctx.fillRect(b.x+b.w*.46,b.y+b.h-2,b.w*.08,3);
    }
    // Palm crowns and trunks, set above streets and green space.
    for(const p of palms){if(!visible(p.x-15,p.y-15,30,30))continue;ctx.fillStyle='#20251c48';ctx.beginPath();ctx.ellipse(p.x+4,p.y+8,12*p.scale,6*p.scale,.2,0,Math.PI*2);ctx.fill();ctx.strokeStyle='#8c6949';ctx.lineWidth=3*p.scale;ctx.beginPath();ctx.moveTo(p.x,p.y+6);ctx.lineTo(p.x-2*p.scale,p.y-5*p.scale);ctx.stroke();for(let a=0;a<7;a++){const an=a*Math.PI*2/7;ctx.strokeStyle=a%2?'#39725b':'#5d8864';ctx.lineWidth=3*p.scale;ctx.beginPath();ctx.moveTo(p.x,p.y-4*p.scale);ctx.quadraticCurveTo(p.x+Math.cos(an)*6*p.scale,p.y-Math.sin(an)*9*p.scale,p.x+Math.cos(an)*15*p.scale,p.y+Math.sin(an)*9*p.scale-4*p.scale);ctx.stroke();}}
    // Current contract marker, with a broad translucent pulse.
    if(jobIndex<jobs.length){const j=jobs[jobIndex],t=jobStage?j.drop:j.pick,pulse=12+Math.sin(elapsed*4)*4;ctx.fillStyle='#ffd3841a';ctx.beginPath();ctx.arc(t.x,t.y,32+pulse,0,Math.PI*2);ctx.fill();ctx.strokeStyle='#ffcf75c7';ctx.lineWidth=2;ctx.beginPath();ctx.arc(t.x,t.y,pulse+12,0,Math.PI*2);ctx.stroke();ctx.fillStyle='#ffcf75';ctx.beginPath();ctx.arc(t.x,t.y,5,0,Math.PI*2);ctx.fill();ctx.fillStyle='#fff1cf';ctx.font='700 10px DM Sans';ctx.textAlign='center';ctx.fillText(jobStage?'DROP':'PICK UP',t.x,t.y-31-pulse);}
    for(const c of cars)drawCar(c);
    if(!player.car)drawPlayer();
    if(flashTimer>0){ctx.fillStyle=`rgba(255,74,42,${flashTimer*1.2})`;ctx.fillRect(cam.x-vw/2,cam.y-vh/2,vw,vh);}
  }
  function drawCar(c){if(!visible(c.x-30,c.y-30,60,60))return;ctx.save();ctx.translate(c.x,c.y);ctx.rotate(c.angle);ctx.fillStyle='#1014134c';roundRect(ctx,-20,-8,44,25,7);ctx.fill();
    ctx.fillStyle=c.color;roundRect(ctx,-23,-11,46,22,6);ctx.fill();ctx.fillStyle='#ffffff29';roundRect(ctx,-17,-10,31,3,2);ctx.fill();
    ctx.fillStyle=c.police?'#253536':'#33484a';roundRect(ctx,-8,-8,18,16,4);ctx.fill();ctx.fillStyle='#98b9b3';roundRect(ctx,-6,-7,9,14,3);ctx.fill();ctx.fillStyle='#385352';roundRect(ctx,5,-7,3,14,2);ctx.fill();
    ctx.fillStyle='#ffe9ae';ctx.fillRect(19,-7,3,5);ctx.fillRect(19,2,3,5);ctx.fillStyle='#c95e4c';ctx.fillRect(-23,-7,3,5);ctx.fillRect(-23,2,3,5);
    ctx.fillStyle='#202322';ctx.fillRect(-14,-13,9,3);ctx.fillRect(7,-13,9,3);ctx.fillRect(-14,10,9,3);ctx.fillRect(7,10,9,3);
    if(c.police){ctx.fillStyle='#e24b45';ctx.fillRect(-2,-8,5,4);ctx.fillStyle='#5596d4';ctx.fillRect(3,-8,5,4);}
    ctx.restore();}
  function drawPlayer(){const p=player;ctx.save();ctx.translate(p.x,p.y);ctx.rotate(p.angle);ctx.fillStyle='#10141455';ctx.beginPath();ctx.ellipse(2,5,9,12,.2,0,Math.PI*2);ctx.fill();
    const step=Math.sin(p.anim)*2;ctx.fillStyle='#293d43';ctx.fillRect(-5,-2+step,4,9);ctx.fillRect(1,-2-step,4,9);ctx.fillStyle='#df9f70';ctx.beginPath();ctx.arc(0,-6,5,0,Math.PI*2);ctx.fill();ctx.fillStyle='#e5c17f';ctx.fillRect(-6,-2,12,9);ctx.fillStyle='#35474a';ctx.fillRect(-4,5,3,4);ctx.fillRect(2,5,3,4);ctx.fillStyle='#342a25';ctx.beginPath();ctx.arc(1,-8,4.6,Math.PI,Math.PI*2);ctx.fill();ctx.restore();}
  function drawMinimap(){
    const actor=player.car||player,scale=.085,cx=actor.x,cy=actor.y,w=180,h=180;mctx.clearRect(0,0,w,h);mctx.fillStyle='#607a6c';mctx.fillRect(0,0,w,h);
    mctx.save();mctx.translate(w/2-cx*scale,h/2-cy*scale);mctx.fillStyle='#4a8585';mctx.beginPath();mctx.moveTo(W,0);for(let y=0;y<=H;y+=60)mctx.lineTo(coastX(y),y);mctx.lineTo(W,H);mctx.closePath();mctx.fill();
    mctx.fillStyle='#9d9b83';for(const b of buildings)mctx.fillRect(b.x,b.y,b.w,b.h);
    mctx.strokeStyle='#343d3c';mctx.lineCap='butt';mctx.lineWidth=roadX;mctx.beginPath();for(const x of roadsX){mctx.moveTo(x,0);mctx.lineTo(x,H);}mctx.stroke();mctx.lineWidth=roadY;mctx.beginPath();for(const y of roadsY){mctx.moveTo(0,y);mctx.lineTo(W,y);}mctx.stroke();
    for(const c of cars){if(!c.police)continue;mctx.fillStyle='#f55';mctx.beginPath();mctx.arc(c.x,c.y,22,0,Math.PI*2);mctx.fill();}
    if(jobIndex<jobs.length){const j=jobs[jobIndex],t=jobStage?j.drop:j.pick;mctx.fillStyle='#ffe09a';mctx.beginPath();mctx.arc(t.x,t.y,23,0,Math.PI*2);mctx.fill();mctx.fillStyle='#fff7dc';mctx.beginPath();mctx.arc(t.x,t.y,8,0,Math.PI*2);mctx.fill();}
    mctx.restore();mctx.save();mctx.translate(w/2,h/2);mctx.rotate(actor.angle);mctx.fillStyle='#fff';mctx.beginPath();mctx.moveTo(8,0);mctx.lineTo(-5,-5);mctx.lineTo(-3,0);mctx.lineTo(-5,5);mctx.closePath();mctx.fill();mctx.restore();
  }
  function frame(now){const dt=Math.min(.04,(now-(frame.last||now))/1000);frame.last=now;update(dt);const actor=player.car||player;cam.x=lerp(cam.x,actor.x,.12);cam.y=lerp(cam.y,actor.y,.12);cam.x=clamp(cam.x,vw/2,W-vw/2);cam.y=clamp(cam.y,vh/2,H-vh/2);
    ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,vw,vh);ctx.translate(vw/2-cam.x,vh/2-cam.y);drawWorld();drawMinimap();requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();
