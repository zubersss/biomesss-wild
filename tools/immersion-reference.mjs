// Node-only convergence check. Run node tools/immersion-reference.mjs [--json]
// The 480 Hz path independently integrates the same constitutive model.
// This measures discretization error in flat water, not device performance
// or agreement with measured material properties. No bed, spells or wind.
// The reference models immersion forces alone. The game also applies air
// drag when e.g. a leaf briefly clears the water after a hard entry.
import assert from 'node:assert/strict'
import {hydro,immerse} from '../src/grain-water.js'

const referenceHz=480,seconds=4,h=0
const rates=[20,30,60]
// Kind numbers and neutral-tint air drag from src/grains.js. Water
// parameters come directly from the exported hydro table.
const materials=[
 {name:'plant',kind:3,drag:2.7,gravity:4.2},
 {name:'chip',kind:10,drag:.88,gravity:9.8},
 {name:'ice',kind:6,drag:.21,gravity:9.8},
 {name:'sand',kind:0,drag:.46,gravity:9.8}
]
const entries={light:[.4,-1,.15],medium:[2.4,-5,-1.2],heavy:[8,-16,4]}
const currents={still:[0,0],flow:[.8,-.32]}

function reference({kind,gravity},input,cx,cz){
 const [r,b,L,Q]=hydro.slice(4*kind,4*kind+4)
 const dt=1/referenceHz,states=[]
 let x=0,y=h+r,z=0,[vx,vy,vz]=input
 for(let i=0;i<referenceHz*seconds;i++){
  const q=Math.max(0,Math.min(1,(h-y+r)/(2*r))),fraction=q*q*(3-2*q)
  vy+=gravity*(b*fraction-1)*dt
  const speed=Math.hypot(vx-cx,vy,vz-cz)
  const damp=Math.exp(-(L+Q*speed)*fraction*dt)
  vx=cx+(vx-cx)*damp;vy*=damp;vz=cz+(vz-cz)*damp
  x+=vx*dt;y+=vy*dt;z+=vz*dt
  states.push({x,y,z,vx,vy,vz})
 }
 return states
}

function compare({kind,drag},input,cx,cz,hz,states){
 const r=hydro[4*kind],tip=hydro[4*kind+1]>1?r:0
 const dt=1/hz,steps=seconds*hz,stride=referenceHz/hz
 const p=new Float32Array([0,h+r+tip,0]),v=new Float32Array(input)
 let sum=0,sumY=0,peak=0,peakY=0,peakSpeed=0,peakTime=0,end=0,endSpeed=0
 for(let step=1;step<=steps;step++){
  // The fallback first predicts an air step. immerse replaces just
  // the wet portion with buoyancy and drag relative to the current.
  const weight=9.81,resistance=1/(1+dt*drag)
  v[0]*=resistance;v[1]=(v[1]-weight*dt)*resistance;v[2]*=resistance
  const dx=v[0]*dt,dy=v[1]*dt,dz=v[2]*dt
  p[0]+=dx;p[1]+=dy;p[2]+=dz
  immerse(p,v,0,kind,h,dt,dx,dy,dz,drag,weight,0,0,0,cx,cz)
  const s=states[step*stride-1],errY=p[1]-tip-s.y
  end=Math.hypot(p[0]-s.x,errY,p[2]-s.z)
  endSpeed=Math.hypot(v[0]-s.vx,v[1]-s.vy,v[2]-s.vz)
  assert(Number.isFinite(end+endSpeed),'Non-finite state at '+step*dt+' s')
  sum+=end*end;sumY+=errY*errY
  if(end>peak){peak=end;peakTime=step*dt}
  peakY=Math.max(peakY,Math.abs(errY));peakSpeed=Math.max(peakSpeed,endSpeed)
 }
 const last=states.at(-1)
 return {rms:Math.sqrt(sum/steps),rmsY:Math.sqrt(sumY/steps),peak,peakY,peakTime,end,
  peakSpeed,endSpeed,finalY:p[1]-tip,referenceY:last.y,finalVy:v[1],referenceVy:last.vy}
}

const results=[]
for(const m of materials)for(const [entry,input] of Object.entries(entries)){
 for(const [water,[cx,cz]] of Object.entries(currents)){
  const ref=reference(m,input,cx,cz)
  for(const hz of rates)results.push({material:m.name,entry,water,hz,...compare(m,input,cx,cz,hz,ref)})
 }
}
assert.equal(results.length,72)
const summary=rates.map(hz=>{
 const rows=results.filter(r=>r.hz===hz)
 const rms=(key,sample=rows)=>Math.sqrt(sample.reduce((s,r)=>s+r[key]**2,0)/sample.length)
 const worst=rows.reduce((a,b)=>b.peak>a.peak?b:a)
 return {hz,rms:rms('rms'),rmsY:rms('rmsY'),endRms:rms('end'),endSpeedRms:rms('endSpeed'),
  stillRms:rms('rms',rows.filter(r=>r.water==='still')),flowRms:rms('rms',rows.filter(r=>r.water==='flow')),
  peak:worst.peak,at:worst.peakTime,case:[worst.material,worst.entry,worst.water].join('/')}
})
if(process.argv.includes('--json')){
 console.log(JSON.stringify({referenceHz,seconds,entries,currents,summary,results}))
}else{
 const f=x=>x.toFixed(5)
 console.log('Matched samples vs 480 Hz, 4 s. Positions in metres. Velocity errors in m/s.')
 console.log('material entry current Hz rms_xyz rms_y peak_xyz peak_y end_xyz peak_dv end_dv end_y ref_y')
 for(const r of results)console.log(r.material,r.entry,r.water,r.hz,
  ...[r.rms,r.rmsY,r.peak,r.peakY,r.end,r.peakSpeed,r.endSpeed,r.finalY,r.referenceY].map(f))
 console.log('Hz  rms_xyz rms_y still_rms flow_rms end_rms_xyz end_rms_dv max_xyz worst_case time_s')
 for(const row of summary)console.log(row.hz,...[row.rms,row.rmsY,row.stillRms,row.flowRms,row.endRms,
  row.endSpeedRms,row.peak].map(f),row.case,f(row.at))
}
// Regression guard for this fixture at the game's intended cadence. Omitting
// the position correction after undoing dry gravity gives ~0.21 m vertical
// RMS error and a 0.59 m peak. Leave room for different air-entry timing.
const mobile=summary.find(row=>row.hz===30)
assert(mobile.rmsY<.05,'Vertical RMS displacement exceeds 5 cm at 30 Hz')
assert(mobile.peak<.35,'Peak displacement exceeds 35 cm at 30 Hz')
