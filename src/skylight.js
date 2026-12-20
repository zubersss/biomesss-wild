// Wild Nightfall atmospheric tables. Radius and distance in kilometres.
// Reproduce with tools/nightfall-sky.py. All channels store sqrt(linear).
import * as T from 'three/webgpu'
import {texture3D,texture,vec2,vec3,uniform,dot,mix} from 'three/tsl'

const sky=[
 'UFZMS09GRkpBQkU9P0M6PkE5P0I5QkQ7SEk/UFBEXltMinxeUVlOS1JIRkxDQkg/QEU8PkM7P0Q7QkY9R0tATlFGWlxNf3hfSVdSRFFMP0tGO0dCOUQ/OEI+OEM+O0VAPklERE9JTVhRaW9hO01SN0dMM0JGMD5CLjw/LTs+Ljs/MD1BM0FFOEZKP05RWGNhL0BLKztFKDdBJjQ9JTI7JTI6JTI7JzQ+KjhBLjxGNENNUVpeJTRBIzE9IS45Hys2Hio1Hio1Hys2IS04IzA8JjRALDpGUVdbHis4HCg0GyYyGiUwGiQvGiUvGyYxHCczHio2IS06JjI/S09TGCMvFyEsFyArFiAqFiAqFyArGCEsGSMuGiUxHSg0ICs4MDdBFB0nFBwmFBwmFBwmFB0mFR0nFR4pFh8qFyEsGSMuGyUxHig0ExslExslExslExslExslExslExslExslExslExslExslExsl',
 'S0QqRT8mQDokPDchOTQgODMfOTQfPTYhQjsjS0ImXk4s8q1STUksR0MpQT4mPTojOjciOTYhOjchPTkjQj0lSkQpWU8u1qJSR001QUYwPEEtODwqNTkoNDgnNTgnNzspOz8rQUUvTE41poxSOkY7NkA2MTsyLjcvLDQsKzMrKzMsLTUtMDkwNT40PUU6gXVRLzs6Kzc1KDIxJS8uIy0sIywrIywrJC4tJzEvKzUzMTs4YlxJJjI1Iy4xISotHygqHSYoHSUoHSYoHicpICksIy0vKDI0QkQ9HykuHSYrGyQoGiImGSEkGCAkGSAkGiIlGyQoHiYqISouLDIzGiInGCAlFx4jFh0hFRwhFRwgFRwhFh0iFx8jGSEmGyMoHycsFRwhFBsfExoeExkeExkdExkdExkeExoeFBsfFRwhFh0iGB8kERcbERcbERcbERcbERcbERcbERcbERcbERcbERcbERcbERcb',
 'UFJBSks8REY4QEE0Pj4xPT0wPj4wQUAyRkU2UE07YVpCuphiUVZES08+RUk6QUQ2PkEzPT8yPkAyQUI0Rkc3Tk48XFpEp5BiSlZKRE9EP0k+O0Q6OEE4Nz82N0A2OkI4PkY8RE1BT1ZIh4FjPExMN0ZGM0FAMDw8Ljo5LTg4LTk4Lzs7Mj8+N0RDP0xKc3NjMEBHLDtBKTY8JjM5JTE2JDA1JTA2JjI4KTY7LTpANEFHZ2hgJjU/JDE6IS02HyszHikxHikwHikxICszIi42JTI6KzdAVllVHys2HSgyGyYvGiQtGSMsGSMrGiQsGyUuHSgxICs0JC85OkBEGSQtGCIrFyApFh8nFh8nFh8nFyAoGCEqGSMsGyUvHigyJS43FR0lFBwkFBsjExsjExsjFBwjFBwkFR0lFh4nFyApGSIrGyQtEhkhEhkhEhkhEhkhEhkhEhkhEhkhEhkhEhkhEhkhEhkhEhkh'
]
const water=['qaSWgmpROygaEAkFAwEBAAAAAAAAAAAAAAAAAAAAAAA=','S0pJR0RBPTg0LyolIRwYFREODAoIBgUEAwICAQEBAAA=']

export function unpack(samples,channels,count){
 const bytes=new Uint8Array(4*count*samples.length)
 for(let z=0;z<samples.length;z++){
  const raw=atob(samples[z])
  if(raw.length!==count*channels)throw Error('Incomplete sky data')
  for(let i=0;i<count;i++){
   for(let c=0;c<channels;c++)bytes[4*(z*count+i)+c]=raw.charCodeAt(i*channels+c)
   bytes[4*(z*count+i)+3]=255
  }
 }
 return bytes
}
export function skyTables(){
 const air=new T.Data3DTexture(unpack(sky,3,120),12,10,3)
 const glitter=new T.DataTexture(unpack(water,1,32),32,2)
 for(const t of [air,glitter]){
  t.magFilter=t.minFilter=T.LinearFilter
  t.needsUpdate=true
 }
 return {air,glitter}
}
export function skylight(){
 const {air,glitter}=skyTables(),phase=uniform(0)
 return {phase,
  radiance(ray,sun,night){
   // Horizontal relative azimuth and sqrt elevation. Rays close to
   // the horizon get more samples. No longitude seam at the zenith.
   const az=dot(ray.xz,sun.xz).div(ray.xz.length().mul(sun.xz.length()).max(.0001)).clamp(-1,1)
   const uvw=vec3(az.mul(5.5).add(6).div(12),ray.y.clamp(0,1).sqrt().mul(.9).add(.05),phase.add(.5).div(3))
   const L=texture3D(air,uvw).level(0).rgb.toVar()
   return L.mul(L).mul(mix(vec3(6.8,7.8,10.6),vec3(.22,.36,.76),night))
  },
  glint(alignment,storm){
   // Sample the integrated angular lobe of wind-driven capillary waves.
   const angle=alignment.oneMinus().max(0).mul(2).sqrt()
   const u=angle.div(.48).clamp(0,1).mul(31/32).add(.5/32)
   const light=texture(glitter,vec2(u,storm.mul(.5).add(.25))).level(0).r
   return light.mul(light).mul(5.75)
  }
 }
}
