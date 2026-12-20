"""Single sky reflections on a water film over rough terrain.

python tools/wet-reference.py --quick     # Small NumPy CPU check
python tools/wet-reference.py             # Full CUDA sweep using PyTorch
python tools/wet-reference.py --holdout   # Different grids, angles and longer rays
python tools/wet-reference.py --quick --device cpu  # Small PyTorch check

Keep relief-reference.py beside this script. Output is JSON Lines on
stdout. The last two table dimensions are view elevation sine and
measurement. sky is the Fresnel-weighted response to a uniform sky.
sky_y is its first vertical moment. open is the fraction of projected
area reflecting the sky. area compares visible area with a flat footprint.
The finite horizon may overestimate coverage near grazing angles.

The quick run keeps the horizon length, lowers spatial sampling and uses
one seed. The NumPy and PyTorch random streams differ. Use full CUDA
results to estimate production coefficients.
"""
import argparse
import json
import math
from pathlib import Path
import runpy

import numpy as np


relief = runpy.run_path(str(Path(__file__).with_name('relief-reference.py')))
check = relief['check']
RMS = relief['RMS']
RIDGES = relief['RIDGES']
AXES = (0., math.pi*.37)
MU = (.10, .16, .22, .30, .4, .55, .7, .84, .96, 1.)
SEEDS = (1859, 9131, 5021)
STUDIES = ((1024, 1.), (1792, .5), (2304, .5), (3072, .25))
REACH = 160
ETA = 1.333


def fresnel(c, xp=np):
    t = xp.sqrt(1-(1-c*c)/(ETA*ETA))
    return .5*(((c-ETA*t)/(c+ETA*t))**2 + ((ETA*c-t)/(ETA*c+t))**2)


def cpu_field(n, seed, ridge, step):
    edge = REACH+2
    h, u, v = relief['cpu_patch'](n, seed, ridge, edge)
    src = h[edge:-edge, edge:-edge]
    z, x = np.indices(src.shape)+edge

    def trace(dx, dz):
        # All incident rays share a heading, but every reflected ray
        # follows its own direction. Interpolate the same padded heights.
        if np.isscalar(dx):
            return relief['cpu_direction'](h, u, v, edge, math.atan2(dz, dx), step, REACH)[0]
        horizon = np.zeros_like(src)
        for d in np.arange(step, REACH+1e-6, step):
            px, pz = x+d*dx, z+d*dz
            i, j = px.astype(np.intp), pz.astype(np.intp)
            a, b = px-i, pz-j
            other = ((1-a)*h[j, i] + a*h[j, i+1])*(1-b)
            other += ((1-a)*h[j+1, i] + a*h[j+1, i+1])*b
            np.maximum(horizon, (other-src)/d, out=horizon)
        return horizon

    return u, v, trace


def measure(U, V, trace, torch=None):
    xp = np if torch is None else torch
    axes = []
    for angle in AXES:
        u, v = math.cos(angle), math.sin(angle)
        view_limit = trace(u, v)
        materials = []
        for rm in RMS:
            square = 1+rm**2*(U*U+V*V)
            ny = 1/np.sqrt(square) if torch is None else square.rsqrt()
            nx, nz = -rm*U*ny, -rm*V*ny
            rows = []
            for mu in MU:
                s = math.sqrt(1-mu*mu)
                cos_i = xp.clip(mu*ny+s*(nx*u+nz*v), 0, 1)
                weight = xp.where(s*rm*view_limit < mu, cos_i/ny, 0.)
                rx, rz = 2*cos_i*nx-s*u, 2*cos_i*nz-s*v
                ry = 2*cos_i*ny-mu
                if rm > 0:
                    tang = xp.sqrt(rx*rx+rz*rz)
                    tang = np.maximum(tang, 1e-6) if torch is None else tang.clamp_min(1e-6)
                    valid = ry > tang*rm*trace(rx/tang, rz/tang)
                else:
                    valid = ry > 0
                spec = weight*fresnel(cos_i, xp)*valid
                den = max(weight.sum(), 1e-8) if torch is None else weight.sum().clamp_min(1e-8)
                rows.append(xp.stack((spec.sum()/den, (spec*ry).sum()/den,
                                      (weight*valid).sum()/den, weight.mean()/mu)))
            materials.append(xp.stack(rows))
        axes.append(xp.stack(materials))
    result = xp.stack(axes).mean(0)
    return result if torch is None else result.cpu().numpy()


def verify(table):
    check(table.shape == (len(RMS), len(MU), 4), 'Unexpected dimensions')
    check(np.isfinite(table).all(), 'Non-finite result')
    sky, moment, visible, area = np.moveaxis(table, -1, 0)
    check((area > 0).all(), 'Empty projected area')
    check((moment >= 0).all() and (moment <= sky+1e-5).all(), 'Invalid sky moment')
    check((sky <= visible+1e-5).all() and (visible <= 1.00001).all(), 'Invalid reflection')
    mu = np.array(MU)
    expected = np.column_stack((fresnel(mu), mu*fresnel(mu), np.ones((len(mu), 2))))
    check(np.allclose(table[0], expected, atol=2e-6), 'Flat-film response')
    if MU[-1] == 1.:
        check(np.allclose(area[:, -1], 1, atol=2e-6), 'Zenith projected area')


def references():
    check(abs(fresnel(1.)-((ETA-1)/(ETA+1))**2) < 1e-12, 'Normal incidence')
    check(fresnel(0.) == 1., 'Grazing incidence')
    zero = np.zeros((3, 4))
    flat = measure(zero, zero, lambda x, z: zero)
    verify(flat)
    check(np.allclose(flat, flat[0]), 'Flat patch depended on gradient scale')
    # A vertical screen on every reflected path blocks an oblique ray,
    # while leaving the incoming view and the straight-up ray open.
    screen = measure(zero, zero, lambda x, z: zero if np.isscalar(x) else zero+30)
    oblique = np.array(MU) < 1
    check(np.all(screen[1:, oblique, :3] == 0), 'Occluded reflections')
    check(np.allclose(screen[:, ~oblique], flat[:, ~oblique]), 'Occluded vertical rays')


def main():
    global MU, AXES, RMS, REACH
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--quick', action='store_true', help='Small validation sweep')
    parser.add_argument('--holdout', action='store_true', help='Check the fit on unseen surfaces')
    parser.add_argument('--device', choices=('cpu', 'cuda'), help='Select the PyTorch backend')
    args = parser.parse_args()
    studies, seeds, ridges = STUDIES, SEEDS, RIDGES
    if args.holdout:
        MU = (.13, .19, .26, .35, .47, .62, .77, .9, .98)
        AXES = (.83, math.pi*.74)
        RMS = (0., .18, .32, .46, .64, .82)
        REACH = 320
        studies = ((1792, .5), (2304, .25), (3072, .125))
        seeds, ridges = (452, 1099, 8376), (.61, .83)
    references()
    device = args.device or ('numpy' if args.quick else 'cuda')
    if device != 'numpy':
        import torch
        if device == 'cuda' and not torch.cuda.is_available():
            parser.error('CUDA unavailable. Use --quick for the NumPy check.')
    if args.quick:
        studies, seeds = ((2*REACH+64, 4.),), seeds[:1]
    print(json.dumps(dict(device=device, quick=args.quick, reach=REACH, rms=RMS, mu=MU,
                          axes=AXES, seeds=seeds, columns=['sky', 'sky_y', 'open', 'area'])),
          flush=True)
    grids = {n: [] for n, step in studies}
    for ridge in ridges:
        previous = None
        for n, step in studies:
            rows = []
            for seed in seeds:
                if device == 'numpy':
                    result = measure(*cpu_field(n, seed, ridge, step))
                else:
                    with torch.inference_mode():
                        field = relief['torch_field'](torch, device, n, seed, ridge, step, REACH)
                        result = measure(*field, torch=torch)
                        del field
                verify(result)
                rows.append(result)
                print(json.dumps(dict(n=n, step=step, ridge=ridge, seed=seed,
                                      table=result.tolist())), flush=True)
            mean = np.mean(rows, axis=0)
            grids[n].append(mean[:, :, 0])
            change = None if previous is None else float(np.max(np.abs(mean-previous)))
            spread = max(float(np.max(np.abs(row-mean))) for row in rows)
            print(json.dumps(dict(n=n, step=step, ridge=ridge, max_change=change,
                                  max_seed_deviation=spread, mean=mean.tolist())), flush=True)
            previous = mean
    u = 1-np.array(MU)
    basis = np.stack([u**degree for degree in (0, 1, 3, 6)], axis=1)
    for n, samples in grids.items():
        returns = np.mean(samples, axis=0)
        if args.holdout:
            fit = np.array([[.020358, .0071537, .2954229, .0532984],
                            [.0203785, .0143019, .1034466, .006452],
                            [.0139756, .0173784, .0333204, .0111279]])
            diff = np.abs(fit @ basis.T - returns[[1, 3, 5]])
            print(json.dumps(dict(n=n, max_error=diff.max(1).tolist())))
        else:
            fit = np.linalg.lstsq(basis, returns[1:].T, rcond=None)[0].T
            print(json.dumps(dict(n=n, coefficients=fit.tolist())))


if __name__ == '__main__':
    main()
