// Wild Nightfall A100 photon paths for leaf area index 2. Each group
// stores total transmitted RGB and unscattered fraction per 100,000.
// Rows use the sine of sun altitude. Columns group green blades,
// straw, broad leaves and needles. Optical inputs are design estimates.
const samples=[
 [0.08,1172,2920,624,0,5081,3748,922,0,947,2315,533,2,572,1085,458,0],
 [0.16,1409,3403,785,79,5842,4332,1123,81,1459,3069,962,348,795,1377,661,153],
 [0.25,2622,4885,1910,1107,7648,5955,2309,1118,3815,5641,3236,2547,2313,2970,2158,1594],
 [0.4,8333,10856,7532,6629,13865,12032,7975,6627,10792,12744,10149,9430,8493,9202,8318,7729],
 [0.5,13987,16541,13173,12259,19506,17684,13583,12209,15734,17678,15081,14378,13939,14639,13760,13193],
 [0.6,20433,22945,19631,18733,25826,24068,20043,18687,20159,22071,19504,18825,19600,20274,19422,18891],
 [0.75,31173,33507,30427,29597,36206,34628,30917,29659,25412,27266,24763,24119,27884,28503,27711,27247],
 [0.9,43957,45996,43303,42585,48273,46958,43742,42647,29051,30853,28410,27795,35872,36427,35707,35316],
 [1,58434,60072,57909,57347,61806,60832,58275,57399,30351,32132,29714,29110,41557,42062,41399,41064]
]
export function groundLight(mu,out){
 let i=1
 while(i<samples.length-1&&samples[i][0]<mu)i++
 const a=samples[i-1],b=samples[i],t=Math.max(0,Math.min(1,(mu-a[0])/(b[0]-a[0])))
 for(let j=0;j<16;j++)out[j]=(a[j+1]+t*(b[j+1]-a[j+1]))*.00001
 return out
}
// Exclude paths through gaps, since directional lighting already
// supplies that component. Reweight the remainder to fit the art's
// one-sided, softly folded leaf normals at the same exposure.
function tint(rgb,t,k){
 const gap=t[k+3]
 rgb.set(.064+3.1*(t[k]-gap),.054+3.1*(t[k+1]-gap),.04+3.1*(t[k+2]-gap))
}
export function createLeafLight(T,uniform,biome){
 const fresh=uniform(new T.Vector3()),straw=uniform(new T.Vector3()),crown=uniform(new T.Vector3())
 const t=new Float32Array(16),k=biome==='snow'?12:8
 return {fresh,straw,crown,shade:1,update(mu,beam){
   groundLight(mu,t)
   tint(fresh.value,t,0);tint(straw.value,t,4);tint(crown.value,t,k)
   const pass=.2126*t[k]+.7152*t[k+1]+.0722*t[k+2]
   this.shade=(1-pass)*(.37+.63*beam)
 }}
}
