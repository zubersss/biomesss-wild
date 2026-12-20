"""Leaf transmission sampler for Wild Nightfall, on an isolated patch.

Run with --quick for a small NumPy check. Default mode uses an existing
PyTorch CUDA runtime. Values are simulation design inputs, not measured
plant spectra. The reference notebook sampled eight depths and nineteen
elevations. The phone uses only LAI 2 at the nine elevations below.
"""
import argparse
import math
import numpy as np

MATERIALS = (
    ((.078,.156,.046),(.059,.137,.031),2.6),
    ((.243,.187,.061),(.195,.166,.049),2.6),
    ((.061,.129,.042),(.046,.103,.022),.62),
    ((.053,.092,.047),(.018,.036,.011),1.25),
)
SUN = (.08,.16,.25,.4,.5,.6,.75,.9,1.)
LAI = 2.


def sample(kind, mu0, seed, quick):
    reflect, transmit, tilt = MATERIALS[kind]
    if quick:
        xp, n, blocks = np, 4096, 1
        generator = np.random.default_rng(seed)
        def rand():
            return generator.random(n)
        def array(v):
            return np.asarray(v)
    else:
        import torch as xp
        if not xp.cuda.is_available():
            raise RuntimeError('Use --quick on a CPU')
        xp.manual_seed(seed)
        n, blocks = 65536, 16
        def rand():
            return xp.rand(n,device='cuda')
        def array(v):
            return xp.as_tensor(v,device='cuda')

    zero = rand()*0.
    r, t = array(reflect), array(transmit)
    combined = array([0.,0.,0.,0.])
    for _ in range(blocks):
        z, mu = zero, zero + mu0
        live = mu > 0
        gaps = live
        weight = zero[:,None]+r*0.+1.
        for step in range(88):
            z = z-mu*xp.log(xp.clip(rand(),1.e-30,None))
            ground = live & (z >= LAI)
            combined[:3] += (ground[:,None]*weight).sum(0)
            combined[3] += (ground & gaps).sum()
            live = live & (z > 0) & (z < LAI)

            # Sample a candidate leaf. Projected area determines whether
            # the ray hits it. Reflection and transmission have opposite
            # Lambertian hemispheres around that leaf's actual normal.
            ny = rand()**tilt
            dp = mu*ny+xp.sqrt(xp.clip((1-mu*mu)*(1-ny*ny),0.,None))*xp.cos(rand()*math.tau)
            hit = live & (rand() < xp.abs(dp))
            gaps = gaps & ~hit
            reflected = rand() < .57
            coeff = xp.where(reflected[:,None],r/.57,t/.43)
            weight = xp.where(hit[:,None],weight*coeff,weight)
            axis = xp.where((dp>0)^reflected,ny,-ny)
            q = rand()
            out = axis*xp.sqrt(q)+xp.sqrt(xp.clip((1-axis*axis)*(1-q),0.,None))*xp.cos(rand()*math.tau)
            mu = xp.where(hit,xp.clip(out,-1.,1.),mu)
            if step%8 == 7:
                live = live & (xp.amax(weight,1)>1.e-7)
                if not live.any():
                    break
    values = combined/(n*blocks)
    return values if quick else values.cpu().numpy()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--quick',action='store_true')
    quick = parser.parse_args().quick
    for u in SUN:
        row = [u]
        for k in range(4):
            a,b = [sample(k,u,61019+j+100*k+int(10000*u),quick) for j in (0,1)]
            est = (a+b)*.5
            if not (np.isfinite(est).all() and est.min()>=0 and est.max()<=1 and (est[:3]>=est[3]-1e-6).all()):
                raise ArithmeticError('Light transport violated the energy bound')
            if np.max(abs(a-b))>(.06 if quick else .006):
                raise ArithmeticError('Independent trials diverged')
            row.extend(int(round(float(v)*100000)) for v in est)
        print(','.join(map(str,row)),flush=True)


if __name__ == '__main__':
    main()
