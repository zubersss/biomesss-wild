// 15 times the playable surface, with unchanged metre and cell units.
export const WIDTH=4096, DEPTH=3840, COLS=1+WIDTH/2, ROWS=1+DEPTH/2
export function expandPairs(list,oldStride,stride){
 const out=[]
 for(let i=0;i<list?.length;i+=2){
  const k=list[i]
  if(Number.isInteger(k)&&k>=0&&k<oldStride**2)out.push(k%oldStride+Math.floor(k/oldStride)*stride,list[i+1])
 }
 return out
}
