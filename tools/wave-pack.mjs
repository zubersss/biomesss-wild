import {gunzipSync,gzipSync} from 'node:zlib'

// Insert the baked scalar into the original delta stream at build time.
// All slope/foam bytes stay intact. The phone still opens a single pack.
export function packFocus(source,caustic){
 const wave=gunzipSync(source),pixels=gunzipSync(caustic)
 if(wave.length!==64+4*128*128*32||wave.toString('ascii',0,4)!=='BMWT'||
   wave.readUInt32LE(12)!==128||wave.readUInt32LE(16)!==128||wave.readUInt32LE(20)!==32||
   pixels.length!==32*128*128)throw new Error('Mismatched wave focus data')
 let previous=0
 for(let i=0;i<pixels.length;i++){
  wave[67+4*i]=pixels[i]-previous
  previous=pixels[i]
 }
 return gzipSync(wave,{level:9})
}
