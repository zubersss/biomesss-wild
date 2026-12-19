// Usage: node tools/import-weather.mjs ../original
// zubersss/biomesss @ 69ff6e8. Preserve density & core from all 16
// archetypes, the 64³ detail and the original 32 spectral frames.
import {readFileSync,writeFileSync} from 'node:fs'
import {gzipSync,gunzipSync} from 'node:zlib'
import assert from 'node:assert/strict'
const source=process.argv[2]+'/site/assets/'
const cloud=gunzipSync(readFileSync(source+'clouds/cloudpack_v4.bin.gz'))
assert.equal(cloud.toString('ascii',0,4),'BMCL')
assert.deepEqual([...new Uint32Array(cloud.buffer,cloud.byteOffset+4,5)],[4,31,128,64,256])
assert.deepEqual([...new Uint16Array(cloud.buffer,cloud.byteOffset+52,3)],[256,64,256])
const atlas=64+4*(128**3+64**3+256**2)
function extract(start,count,channels){
 const data=Buffer.alloc(count*channels.length)
 for(let i=0;i<count;i++)for(let j=0;j<channels.length;j++){
  const k=i*channels.length+j
  data[k]=(i?data[k-channels.length]:0)+cloud[start+4*i+channels[j]]
 }
 return data
}
const fields=[extract(atlas,256*64*256,[0,3]),extract(64+4*128**3,64**3,[0,2]),extract(atlas-4*256**2,256**2,[0,1,2,3])]
writeFileSync('assets/cumulus.gz',gzipSync(Buffer.concat(fields),{level:9}))
const water=readFileSync(source+'aaa/waterpack_v1.bin.gz')
const raw=gunzipSync(water)
assert.equal(raw.toString('ascii',0,4),'BMWT')
assert.deepEqual([...new Uint32Array(raw.buffer,raw.byteOffset+4,5)],[1,1,128,128,32])
assert.equal(raw.readFloatLE(36),8)
writeFileSync('assets/waterpack_v1.gz',water)
