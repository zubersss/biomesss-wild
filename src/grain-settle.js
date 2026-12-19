// Each sampled trajectory owns one transferable parcel. Pickup reserves
// a source location, without subtracting from the heightfield in advance.
// On landing we debit and credit exactly the same volume in one update.
// A save or an overwritten airborne grain cannot strand missing soil.
export const PARCELS=512;
const HEIGHT_STEP=4096;
export function createSettling(world,capacity,stats){
  const N=world.cols||513,rows=world.rows||513,neighbours=[-1,1,-N,N];
  const snow=world.biome==='snow';
  const material=snow?1:world.biome==='dunes'?0:-1;
  const h=world.heights,base=world.base;
  if(material<0||h?.length!==N*rows||base?.length!==N*rows)return null;
  const shift=Math.max(0,Math.ceil(Math.log2(capacity/PARCELS)));
  const stride=1<<shift,slots=Math.ceil(capacity/stride);
  const seen=new Uint32Array(slots);
  const cover=snow?1.65:2.4;
  // Adjacent samples are two metres apart. Drier grains form a broader,
  // lower cone, compacted snow accepts a steeper face.
  const slope=snow?1.81:1.24;
  function allowed(i){
    const x=i%N,z=Math.floor(i/N);
    return x>0&&x<N-1&&z>0&&z<rows-1&&h[i]>.07&&!world.clearAt?.(2*x,2*z);
  }
  function move(from,to,units){
    if(!units||from===to||!allowed(to))return 0;
    const low=Math.min(h[to-1],h[to+1],h[to-N],h[to+N]);
    const headroom=Math.min(base[to]+8,low+slope)-h[to];
    const available=h[from]-Math.max(.06,base[from]-cover);
    const q=Math.min(units,Math.floor(HEIGHT_STEP*Math.min(available,headroom)));
    if(q<=0)return 0;
    const rise=q/HEIGHT_STEP;
    const a=Math.fround(h[from]-rise),b=Math.fround(h[to]+rise);
    // Crossing a float32 exponent boundary can lose a low bit. Skip such
    // a transfer rather than rounding a pile up a little on each sample.
    if(h[from]-a!==rise||b-h[to]!==rise)return 0;
    h[from]=a;h[to]=b;world.mark?.(from);world.mark?.(to);
    return q;
  }
  function commit(records){
    let transferred=0;
    for(let j=0;j<slots;j++){
      const i=4*j,from=records[i],to=records[i+1],stamp=records[i+2];
      if(!to||!stamp||seen[j]===stamp)continue;
      seen[j]=stamp;
      if(from===to||!allowed(from)||!allowed(to))continue;
      const units=Math.min(1024,records[i+3]);
      // Scatter part of the landing over the nearest four samples. Spill
      // towards a lower neighbour if the landing face is already saturated.
      const skirt=units>>(snow?4:3);
      let used=move(from,to,units-4*skirt),lowest=to;
      for(const d of neighbours){
        used+=move(from,to+d,skirt);
        if(h[to+d]<h[lowest])lowest=to+d;
      }
      used+=move(from,lowest,units-used);
      transferred+=used;
    }
    if(transferred){
      // Interior samples on this regular 2 m grid each represent 4 m².
      stats.movedM3+=4*transferred/HEIGHT_STEP;
      world.version++;
    }
    return transferred;
  }
  function weight(r,strength){
    // Balance pickup against the number of sampled parcels, independently
    // of the rendering budget. A longer cast can only mine the loose layer.
    const area=Math.min(64,r*r*(snow?.159:.125))*(.5+.5*strength);
    return Math.min(1024,Math.max(1,Math.round(area*HEIGHT_STEP/slots)));
  }
  return {commit,weight,slots,shift,stride,material,clear(){seen.fill(0);}};
}
