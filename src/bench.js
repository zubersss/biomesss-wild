// Optional phone route. Count frames the game actually rendered. Refresh
// callbacks that the 30 Hz pacer skipped do not count as frames.
const plan=[
  ['Warmup',3],['Gather',5],['Throw',3],['Whirl',6],['Gather and drift',6],
  ['Storm',4],['Sun',4],['Cut tower',3],['Climb to 300 m',7]
];
const duration=plan.reduce((n,row)=>n+row[1],0);
const key='wild.bench.route.1';
const names={prairie:'Prairie',dunes:'Dunes',snow:'Snow',jungle:'Jungle'};
const copyText='Copy report';
function summary(label,intervals,samples){
  if(!intervals.length)return label+' · no rendered frames';
  const sorted=intervals.slice().sort((a,b)=>a-b);
  const total=intervals.reduce((a,b)=>a+b,0),count=sorted.length;
  const p95=sorted[Math.ceil(.95*count)-1],fps=count*1000/total;
  let peak='';
  if(samples.length){
    // Display all four values from one real sample. Maxima from different
    // frames could otherwise overstate how much was captured at once.
    const s=samples.reduce((a,b)=>a.captured>b.captured||
      (a.captured===b.captured&&a.live>b.live)?a:b);
    peak=' · '+[s.live,s.moving,s.captured,s.submitted].join('/');
  }
  return label+' · '+fps.toFixed(2)+' fps · p95 '+p95.toFixed(1)+' ms · '+
    sorted.filter(v=>v>50).length+' hitches · '+count+' frames'+peak;
}
function makePanel(){
  const host=document.createElement('div');
  host.style.cssText='position:fixed;inset:0;z-index:2147483640;pointer-events:auto';
  const root=host.attachShadow({mode:'open'});
  root.innerHTML=`<style>
    *{box-sizing:border-box}section{position:absolute;left:50%;top:max(8px,env(safe-area-inset-top));
      transform:translateX(-50%);background:#101e20ee;color:#f4f4e7;
      padding:10px 15px;border:1px solid #9dddbc4f;border-radius:16px;
      box-shadow:0 5px 24px #06181935;font:500 14px/1.35 system-ui;width:min(92vw,375px)}
    header,footer{display:flex;align-items:center;justify-content:space-between;gap:10px}
    b{font-weight:650}span{font-size:12px;color:#b3dbc6;font-variant-numeric:tabular-nums}
    i{display:block;height:3px;border-radius:3px;background:#324e48;margin-top:8px}
    em{display:block;height:100%;background:#aee4ae;transform-origin:left;transform:scaleX(0)}
    .done{width:min(94vw,650px);top:50%;transform:translate(-50%,-50%);
      display:flex;flex-direction:column;height:min(89dvh,490px);gap:10px;padding:14px}
    textarea{width:100%;flex:1;min-height:30px;resize:none;color:#d9ece1;background:#0c1618;
      border:1px solid #354b47;border-radius:10px;padding:10px;font:12px/1.55 monospace;
      user-select:text;touch-action:pan-y}
    a,button{border:0;font:600 13px/1.25 system-ui;text-align:center;cursor:pointer;
      padding:11px;color:#cbe3d4;text-decoration:none;border-radius:10px}
    button{background:#b6edbb;color:#14221c}
    a:hover{background:#34504a}
  </style>
  <section><header><b>Preparing route</b><span></span></header><i><em></em></i></section>`;
  document.body.append(host);
  const find=sel=>root.querySelector(sel);
  return {
    progress(part,name,elapsed){
      find('b').textContent=part+' · '+name;
      find('span').textContent=Math.ceil(duration-elapsed)+'s';
      find('em').style.transform='scaleX('+Math.min(1,elapsed/duration)+')';
    },
    end(text,back,name){
      const card=find('section');
      card.className='done';
      card.innerHTML='<header><b>Field report</b><span>30 fps target</span></header>'+
        '<textarea aria-label="Benchmark results" readonly></textarea>'+
        '<footer><button type="button"></button><a></a></footer>';
      const result=find('textarea'),copy=find('button'),link=find('a');
      result.value=text;link.href=back;link.textContent='Back to '+name;
      copy.textContent=copyText;
      copy.onclick=async()=>{
        try{await navigator.clipboard.writeText(text);copy.textContent='Copied';}
        catch{result.focus();result.select();copy.textContent='Text selected';}
      };
    }
  };
}

export function runBench(game){
  const url=new URL(location.href),params=url.searchParams;
  if(params.get('bench')!=='all')return;
  const biome=game.world.biome;
  const million=params.get('million')==='1';
  const panel=makePanel(),route=params.get('benchrun');
  let prev;
  if(route){
    try{
      const s=JSON.parse(sessionStorage.getItem(key));
      if(s?.id===route&&s.million===million&&Date.now()-s.started<1800000)prev=s;
    }catch{}
  }
  const state=prev||{id:Date.now().toString(36),started:Date.now(),origin:biome,million};
  const back=new URL(url);
  back.searchParams.delete('bench');back.searchParams.delete('benchrun');
  back.searchParams.set('place',state.origin);
  function navigate(place){
    try{
      sessionStorage.setItem(key,JSON.stringify(state));
      url.searchParams.set('place',place);url.searchParams.set('benchrun',state.id);
      location.replace(url);
      return true;
    }catch{return false;}
  }
  function present(report){
    panel.end(['WILD · '+new Date(state.started).toISOString(),navigator.userAgent,
      'Target 30 fps · hitches over 50 ms · warmup excluded',
      'Sample with most captured · live / moving / captured / submitted',
      state.prairie,report].filter(Boolean).join('\n\n'),back.href,names[state.origin]||'game');
  }
  if(route&&!prev){present('Previous run unavailable. Open the original test link again.');return;}
  if(!prev&&biome!=='prairie'&&navigate('prairie'))return;
  const part=biome==='prairie'?'1/2 Prairie':biome==='dunes'?'2/2 Dunes':names[biome];
  const {grains,p,world,renderer}=game;
  const all=[],samples=[],stages=plan.map(([name])=>({name,dt:[],samples:[]}));
  const notes=[];
  let last=0,lastFrame=game.frame,phase=0,inStage=0,elapsed=0,readAt=0,nextUI=0;
  let paused=0,jumps=0,outstanding,finished=false;
  function visibility(){
    if(document.hidden)paused++;
    last=0;lastFrame=game.frame;
  }
  function sample(stage){
    if(outstanding)return;
    outstanding=grains.census().then(s=>{stage.samples.push(s);samples.push(s);})
      .catch(e=>notes.push('Particle readback failed · '+e.message))
      .finally(()=>{outstanding=null;});
  }
  async function finish(error){
    if(finished)return;
    finished=true;
    document.removeEventListener('visibilitychange',visibility);
    if(outstanding)await Promise.race([outstanding,new Promise(resolve=>setTimeout(resolve,1800))]);
    if(outstanding)notes.push('Particle readback timed out');
    if(error)notes.push('Interrupted · '+error);
    if(paused)notes.push('Hidden pauses excluded · '+paused);
    if(jumps)notes.push('Frame counter gaps · '+jumps);
    const {width,height}=renderer.domElement;
    const text=[names[biome]+' · '+width+'×'+height+' · '+
      (grains.stats.gpu?'GPU':'CPU')+' grains · capacity '+grains.stats.capacity,
      'Terrain moved '+(grains.stats.movedM3||0).toFixed(2)+' m³ · rocks '+(game.rocks?.count||0)+' · debris strikes '+(world.structures?.strikes||0),
      ...(game.impacts?['Throw contacts · '+Object.entries(game.impacts).map(([type,n])=>type+' '+n).join(' · ')]:[]),
      summary('Overall',all,samples),...stages.slice(1).filter(s=>s.dt.length)
        .map(s=>summary(s.name,s.dt,s.samples)),...notes].join('\n');
    if(biome==='prairie'&&!state.prairie&&!error){
      state.prairie=text;
      if(navigate('dunes'))return;
      present('Session storage unavailable. The second leg could not start.');return;
    }
    present(text);
  }
  function begin(){
    readAt=.7;
    switch(phase){
      case 0:
        p.x=514;p.z=498;p.y=world.height(p.x,p.z);p.flying=false;
        p.yaw=0;p.pitch=-.12;game.radius=24;
        break;
      case 1:
        if(million)grains.emit(p.x,p.y+1.2,p.z-9,biome==='dunes'?'sand':'grass',1000000,4);
        game.cast('gather',5,true);break;
      case 2:game.release(true);break;
      case 3:game.cast('whirl',4,true);break;
      case 4:game.cast('gather',3.5,false);break;
      case 5:game.radius=50;game.cast('storm',3.5);break;
      case 6:p.yaw=.78;game.radius=20;game.cast('sun',2,true);break;
      case 7:p.yaw=0;p.pitch=.105;game.cast('shear',1,true);break;
      case 8:p.flying=true;game.radius=50;game.cast('storm',6.5);break;
    }
  }
  function tick(now){
    if(finished)return;
    try{
      if(document.hidden){requestAnimationFrame(tick);return;}
      if(!last){last=now;lastFrame=game.frame;}
      if(game.frame!==lastFrame){
        const dt=now-last;
        jumps+=Math.max(0,game.frame-lastFrame-1);
        lastFrame=game.frame;last=now;
        if(phase){stages[phase].dt.push(dt);all.push(dt);}
        inStage+=dt*.001;elapsed+=dt*.001;
        if(phase&&inStage>=readAt){readAt=inStage+1.3;sample(stages[phase]);}
        if(phase===8){
          const fraction=Math.min(1,inStage/6);
          p.y=world.height(p.x,p.z)+fraction*300;
          p.pitch=-.14-.66*fraction;
        }
        if(inStage>=plan[phase][1]){
          elapsed+=plan[phase][1]-inStage;
          inStage=0;phase++;
          if(phase>=plan.length){finish();return;}
          begin();nextUI=0;
        }
        if(elapsed>=nextUI){
          panel.progress(part,plan[phase][0],elapsed);
          nextUI=elapsed+.25;
        }
      }else if(now-last>8000){finish('No rendered frames for 8 seconds');return;}
      requestAnimationFrame(tick);
    }catch(e){finish(e.message);}
  }
  document.addEventListener('visibilitychange',visibility);
  begin();requestAnimationFrame(tick);
}
