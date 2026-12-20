// A square spiral of 32 m tiles starts at the aim. Each tile is
// clipped to the actual circle. The cursor is also its save state.
const side=32,half=side/2,diagonal=half*Math.SQRT2;
const valid=id=>id==='bloom'||id==='grow'||id==='giant'||id==='heal';
export function meadowWave(world,apply){
  const jobs=[],tile={x:0,z:0};
  function add(x,z,r,id,cursor=0){
    if(!valid(id)||!Number.isFinite(x+z+r)||r<=0||x<0||x>world.size||z<0||z>world.depth)return false;
    const distance=Math.max(x,z,world.size-x,world.depth-z);
    const rings=Math.ceil(Math.min(r,distance)/side+.5);
    const end=(2*rings+1)**2;
    if(!Number.isInteger(cursor)||cursor<0||cursor>=end)return false;
    if(jobs.length===8)jobs.pop();
    jobs.unshift({x,z,r,id,cursor,end,cx:Math.round(x/2)*2,cz:Math.round(z/2)*2,
      giant:id==='giant',repair:id==='heal',interval:Math.max(2,Math.round(end/20))});
    return true;
  }
  function step(){
    if(!jobs.length)return;
    // Cap both valid tiles and discarded visits near biome boundaries.
    // Expensive visible flowers and terrain uploads have a second budget.
    let sampled=0,tiles=0;
    for(let visits=0;visits<256&&tiles<64&&sampled<1300&&jobs.length;visits++){
      const job=jobs[0],i=job.cursor++;
      if(job.cursor===job.end)jobs.shift();
      const a=Math.floor((Math.sqrt(i)+1)/2),n=2*a,j=i-(n-1)**2;
      const dx=!i?0:j<n?a:j<2*n?a-1-(j-n):j<3*n?-a:1-a+(j-3*n);
      const dz=!i?0:j<n?1-a+j:j<2*n?a:j<3*n?a-1-(j-2*n):-a;
      const x=tile.x=job.cx+side*dx,z=tile.z=job.cz+side*dz;
      if(x+half<=0||z+half<=0||x-half>world.size||z-half>world.depth||
        (x-job.x)**2+(z-job.z)**2>(job.r+diagonal)**2)continue;
      tiles++;
      sampled+=apply(job,tile,i);
    }
  }
  function restore(list){
    jobs.length=0;
    if(Array.isArray(list))for(let i=Math.min(8,list.length)-1;i>=0;i--){
      const a=list[i];
      if(Array.isArray(a)&&a.length===5)add(a[0],a[1],a[2],a[3],a[4]);
    }
  }
  return {add,step,restore,get pending(){return jobs.length;},
    save:()=>jobs.length?jobs.map(j=>[j.x,j.z,j.r,j.id,j.cursor]):undefined};
}

// Broad growth is encoded as runs of identical stems, never millions of
// entries in the sparse damage set. Only changed rows need another scan.
export function meadowBands(cols,rows,growth){
  const bands=new Array(rows);
  function save(){
    let list;
    for(let j=0;j<rows;j++){
      if(bands[j]===undefined)continue;
      if(bands[j]===null){
        const row=bands[j]=[],end=(j+1)*cols;
        for(let k=j*cols;k<end;){
          const start=k,v=growth[k++];
          while(k<end&&growth[k]===v)k++;
          if(v)row.push(start,2*(k-start)+(v-1));
        }
      }
      if(bands[j].length)(list??=[]).push(...bands[j]);
    }
    return list;
  }
  function restore(list){
    bands.fill(undefined);
    if(!Array.isArray(list))return;
    let last=0;
    for(let i=0;i+1<list.length&&i<growth.length*2;i+=2){
      const a=list[i],n=list[i+1],end=a+Math.floor(n/2),row=Math.floor(a/cols);
      if(!Number.isSafeInteger(a)||!Number.isSafeInteger(n)||a<last||n<2||
        end>growth.length||end>(row+1)*cols)continue;
      growth.fill(1+n%2,a,end);last=end;bands[row]=null;
    }
  }
  return {save,restore,dirty(j){bands[j]=null;}};
}
