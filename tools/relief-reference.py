"""Offline reference for direct sunlight over a rough height field.

python tools/relief-reference.py --quick     # NumPy CPU smoke test
python tools/relief-reference.py             # Full PyTorch CUDA sweep
python tools/relief-reference.py --quick --device cuda  # Reduced CUDA run
python tools/relief-reference.py --fit       # Five final CUDA tables + SciPy

Each response is the mean illuminated cosine over visible projected area,
relative to a flat surface under the same sunlight. The axes are RMS
gradient, relative azimuth, solar elevation sine and view elevation sine.
The projected-area check omits the solar axis. A value near one means
that the visible facets cover the flat footprint. At grazing angles the
finite horizon can miss distant occluders and overestimate this value.
Quick results use coarser steps, a smaller grid and one seed. NumPy uses a
different random stream, so those values are for validation only. Each
stdout line is one JSON object. The first describes the sampling grid.
"""
import argparse
import json
import math

import numpy as np


MU = (.08, .16, .25, .4, .6, .8, 1.)
RMS = (0., .18, .46, .82)
AZIMUTH = (0, 45, 90, 135, 180)
AXES = (0., math.pi*.27, math.pi*.58, math.pi*.83)
PITCHES = (4, 8, 16, 32, 64)
SEEDS = (395, 7081, 9171, 1779)
RIDGES = (.57, .87)
STUDIES = ((768, 1.), (1536, 1.), (1536, .5), (2304, .5), (3072, .25))


def check(condition, message):
    if not condition:
        raise ValueError(message)


def cubic(n, pitch):
    """Central crop of a bicubic enlargement, with half-pixel centres."""
    p = (np.arange(n) + .5) / pitch + 1.5
    k = np.floor(p).astype(int)
    t = p - k
    # Keys' cubic convolution kernel, a = -0.75 as in torch.interpolate.
    def inner(x):
        return (1.25*x-2.25)*x*x+1

    def outer(x):
        return -.75*x*(1-x)**2

    return k, (outer(t), inner(t), inner(1-t), outer(1-t))


def cpu_patch(n, seed, ridge, edge):
    rng = np.random.default_rng(seed)
    h = np.zeros((n, n))
    for pitch in PITCHES:
        a = rng.standard_normal((n//pitch+4,)*2)
        k, weights = cubic(n, pitch)
        a = sum(w*a[:, k+j] for j, w in enumerate(weights, -1))
        h += pitch**ridge * sum(w[:, None]*a[k+j] for j, w in enumerate(weights, -1))
    dz, dx = np.gradient(h)
    gain = 1/math.sqrt((dx*dx+dz*dz).mean())
    crop = (slice(edge, -edge),)*2
    return h*gain, dx[crop]*gain, dz[crop]*gain


def cpu_direction(src, u, v, edge, angle, step, reach):
    """Reference bilinear translation. All rays lie inside the padded grid."""
    h = src[edge:-edge, edge:-edge]
    side = len(h)
    x, z = math.cos(angle), math.sin(angle)
    horizon = np.zeros_like(h)
    for length in np.arange(step, reach+1e-6, step):
        px, pz = edge + x*length, edge + z*length
        i, j = math.floor(px), math.floor(pz)
        a, b = px-i, pz-j
        samples = src[j:j+side+1, i:i+side+1]
        other = ((1-a)*samples[:-1, :-1] + a*samples[:-1, 1:])*(1-b)
        other += ((1-a)*samples[1:, :-1] + a*samples[1:, 1:])*b
        np.maximum(horizon, (other-h)/length, out=horizon)
    return horizon, u*x+v*z


def projected(direction, rms, torch=None):
    horizon, gradient = direction
    rows = []
    for mu in MU:
        slope = math.sqrt(max(0., 1-mu*mu))*rms
        flux = mu-slope*gradient
        if torch is None:
            rows.append(np.where(slope*horizon < mu, np.maximum(flux, 0), 0.))
        else:
            rows.append(torch.where(slope*horizon < mu, flux.clamp_min_(0), 0.))
    return (torch if torch is not None else np).stack(rows)


def integrate(u, v, direction, torch=None):
    xp = np if torch is None else torch
    mu = np.array(MU) if torch is None else torch.tensor(MU, device=u.device)
    answers, footprints = [], []

    def linear(a):
        return a.reshape(len(MU), -1) if torch is None else a.flatten(1).double()

    def host(a):
        return a if torch is None else a.cpu().numpy()

    for axis in AXES:
        rays = [direction(axis+math.radians(deg)) for deg in AZIMUTH]
        response, area = [], []
        for rms in RMS:
            square = 1+(u*u+v*v)*rms**2
            invarea = 1/np.sqrt(square) if torch is None else square.rsqrt()
            incoming = linear(projected(rays[0], rms, torch)*invarea)
            views, coverage = [], []
            for ray in rays:
                eye = linear(projected(ray, rms, torch))
                norm = eye.sum(1)
                views.append((incoming @ eye.T) / norm[None, :] / mu[:, None])
                coverage.append(norm / eye.shape[1] / mu)
            response.append(xp.stack(views))
            area.append(xp.stack(coverage))
        answers.append(host(xp.stack(response)))
        footprints.append(host(xp.stack(area)))
    return np.mean(answers, axis=0), np.mean(footprints, axis=0)


def torch_field(torch, device, n, seed, ridge, step, reach):
    """Shared relief and wet-film input. Rays may have one heading per pixel."""
    F = torch.nn.functional
    gen = torch.Generator(device=device).manual_seed(seed)
    grid = torch.arange(n, device=device, dtype=torch.float32)
    y, x = torch.meshgrid(grid, grid, indexing='ij')
    h = torch.zeros_like(x)
    for pitch in PITCHES:
        r = torch.randn((1, 1, n//pitch+4, n//pitch+4), generator=gen, device=device)
        h += pitch**ridge * F.interpolate(
            r, scale_factor=pitch, mode='bicubic', align_corners=False
        )[0, 0, 2*pitch:-2*pitch, 2*pitch:-2*pitch]
    dz, dx = torch.gradient(h)
    gain = (dx.square()+dz.square()).mean().rsqrt()
    h *= gain
    dx *= gain
    dz *= gain
    edge = reach+2
    crop = (slice(edge, -edge),)*2
    X, Z, H, U, V = [a[crop].contiguous() for a in (x, y, h, dx, dz)]
    src = h[None, None]
    coords = torch.empty((*X.shape, 2), device=device)

    def trace(u, v):
        horizon = torch.zeros_like(H)
        for length in np.arange(step, reach+1e-6, step):
            d = float(length)
            coords[:, :, 0] = X*(2./(n-1)) + (d*u*2./(n-1)-1)
            coords[:, :, 1] = Z*(2./(n-1)) + (d*v*2./(n-1)-1)
            other = F.grid_sample(src, coords[None], mode='bilinear', align_corners=True)[0, 0]
            torch.maximum(horizon, (other-H)/d, out=horizon)
        return horizon

    return U, V, trace


def torch_study(torch, device, n, seed, ridge, step, reach):
    U, V, trace = torch_field(torch, device, n, seed, ridge, step, reach)

    def direction(angle):
        u, v = math.cos(angle), math.sin(angle)
        return trace(u, v), U*u+V*v

    return integrate(U, V, direction, torch)


def verify(table, area):
    check(np.isfinite(table).all() and np.isfinite(area).all(), 'Non-finite transport')
    check(table.min() >= 0 and area.min() > 0, 'Negative light or empty visible area')
    check(np.max(np.abs(table[0]-1)) < .003, 'Flat surface changed direct light')
    check(np.max(np.abs(area[0]-1)) < .003, 'Flat footprint changed')
    check(np.max(np.abs(area[..., -1]-1)) < 1e-5, 'Overhead footprint changed')
    check(np.max(np.ptp(table[:, :, -1, -1], axis=1)) < 1e-5, 'Azimuth-dependent zenith')
    check((np.diff(table[:, 0, -1, -1]) <= 1e-6).all(), 'Inverted zenith response')


def references():
    # A flat receiver is fully lit and visible at every pair of directions.
    zero = np.zeros((3, 4))
    table, area = integrate(zero, zero, lambda angle: (zero, zero))
    verify(table, area)
    check(np.allclose(table, 1) and np.allclose(area, 1), 'Flat reference')
    # A ridge 2 units high and 4 units away blocks the low sun from +x.
    src = np.zeros((17, 17))
    src[:, 12] = 2.
    one = np.zeros((1, 1))
    forward = cpu_direction(src, one, one, 8, 0, .5, 6)
    reverse = cpu_direction(src, one, one, 8, math.pi, .5, 6)
    check(forward[0].item() == .5 and reverse[0].item() == 0, 'Ridge horizon')
    flux = projected(forward, 1.)[:, 0, 0]
    check(np.allclose(flux, [0, 0, 0, 0, .6, .8, 1]), 'Ridge visibility')


def beam(coeff, limits):
    """The tangent dot has no azimuth dependence at either zenith."""
    a, b, c, d = coeff
    sun = np.asarray(MU)[None, :, None]
    view = np.asarray(MU)[None, None, :]
    phi = np.radians(AZIMUTH)[:, None, None]
    q = np.cos(phi)*np.sqrt((1-sun**2)*(1-view**2))
    ratio = a + q*(b+d*np.maximum(q, 0))/np.sqrt((c+sun*sun)*(c+view*view))
    return np.clip(ratio, *limits)


def fit_finishes(tables, least_squares):
    # Keep the holdout out of every fit. Include both spectra when
    # evaluating how well the runtime's tighter highlight limits transfer.
    training = np.mean([tables[.57, s] for s in SEEDS if s != 1779], axis=0)
    holdout = np.mean([tables[r, 1779] for r in RIDGES], axis=0)
    mask = np.minimum.outer(MU, MU) >= .16
    finish, validation = {}, {}
    for i, name in enumerate(('fine', 'loose', 'broken'), 1):
        def residual(x):
            return (beam(x, (.08, 1.9))-training[i])[:, mask].ravel()

        solution = least_squares(residual, [.9, .06, .06, .025],
                                 bounds=([.48, 0, .0001, -.12], [1, 1.4, 2, 3]))
        check(solution.success, 'Fit failed for '+name)
        coeff = solution.x.round(6)
        finish[name] = coeff.tolist()
        diff = beam(coeff, (.22, 1.48))-holdout[i]
        check(np.isfinite(diff).all(), 'Invalid validation residual')
        validation[name] = dict(runtime_rmse=float(np.sqrt(np.mean(diff[:, mask]**2))),
                                runtime_rmse_all=float(np.sqrt(np.mean(diff**2))),
                                runtime_max_abs_all=float(np.max(np.abs(diff))))
    return dict(finish=finish, validation=validation, holdout_seed=1779)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--quick', action='store_true', help='Reduced validation sweep')
    parser.add_argument('--device', choices=('cpu', 'cuda'), help='Select the PyTorch backend')
    parser.add_argument('--fit', action='store_true', help='Run only final tables needed for src/ground-light.js')
    args = parser.parse_args()
    if args.fit:
        if args.quick:
            parser.error('--fit requires the production grid and seeds')
        from scipy.optimize import least_squares
    references()
    device = args.device or ('numpy' if args.quick else 'cuda')
    if device != 'numpy':
        import torch
        if device == 'cuda' and not torch.cuda.is_available():
            parser.error('CUDA unavailable. Use --quick for the NumPy CPU check.')
    studies = ((512, 2.),) if args.quick else STUDIES
    reach = 160
    seeds = SEEDS[:1] if args.quick else SEEDS
    tables = {}
    if args.fit:
        studies = STUDIES[-1:]
    print(json.dumps(dict(device=device, quick=args.quick, reach=reach, rms=RMS,
                          azimuth=AZIMUTH, mu=MU, seeds=seeds)), flush=True)
    for ridge in RIDGES:
        previous = None
        for n, step in studies:
            results = []
            for seed in seeds:
                if args.fit and ridge != .57 and seed != 1779:
                    continue
                if device == 'numpy':
                    h, u, v = cpu_patch(n, seed, ridge, reach+2)
                    result = integrate(u, v, lambda a: cpu_direction(h, u, v, reach+2, a, step, reach))
                else:
                    with torch.inference_mode():
                        result = torch_study(torch, device, n, seed, ridge, step, reach)
                verify(*result)
                if args.fit:
                    tables[ridge, seed] = result[0]
                    continue
                results.append(result)
            if args.fit:
                continue
            table = np.mean([r[0] for r in results], axis=0)
            area = np.mean([r[1] for r in results], axis=0)
            change = None if previous is None else float(np.max(np.abs(table-previous)))
            spread = max(float(np.max(np.abs(r[0]-table))) for r in results)
            print(json.dumps(dict(n=n, step=step, ridge=ridge,
                                  max_change=change, max_seed_deviation=spread,
                                  max_area_error=float(np.max(np.abs(area-1))),
                                  response=table.round(7).tolist(),
                                  projected_area=area.round(7).tolist())), flush=True)
            previous = table
    if args.fit:
        print(json.dumps(fit_finishes(tables, least_squares)), flush=True)


if __name__ == '__main__':
    main()
