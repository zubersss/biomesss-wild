"""CPU reference for the waterpack's refracted sunlight on a flat receiver.

python tools/caustic-reference.py --quick      # frame 0, 4 x 4 rays per pixel
python tools/caustic-reference.py              # all frames, 8 x 8 rays per pixel
python tools/caustic-reference.py --bake [PATH] # write only the 1 m reference
python tools/caustic-reference.py --fit --quick # preview all 14 depth curves
python tools/caustic-reference.py --fit        # expensive 16x CPU reference

Distances are metres. The output is a periodic relative incident flux, not
bed albedo or water colour. The flat refracted offset is removed at bake time.
At runtime sample (worldXZ - flat_offset * depth) / 14, plus wave animation.
NumPy only. No browser, network, or GPU. Only --bake writes to disk.
"""
import argparse
import gzip
import math
from pathlib import Path
import struct
import numpy as np


ROOT = Path(__file__).resolve().parents[1]
N, FRAMES, DOMAIN = 128, 32, 14.
DEPTHS = (.05, .15, .3, .5, .75, 1., 1.5, 2., 3., 4.)
MU, AMPLITUDE, ETA = .4, .105, 1 / 1.333


def load_frames():
    with gzip.open(ROOT / 'assets/waterpack_v1.gz', 'rb') as f:
        raw = f.read()
    if len(raw) != 64 + FRAMES*N*N*4 or struct.unpack_from('<4s5I', raw) != (
        b'BMWT', 1, 1, N, N, FRAMES
    ):
        raise ValueError('Unexpected waterpack_v1 format')
    # Match weather.js: one byte delta per channel, with no reset at row
    # or frame boundaries. uint8 cumsum wraps like the Uint8Array.
    delta = np.frombuffer(raw, dtype=np.uint8, offset=64).reshape(-1, 4)
    return delta.cumsum(axis=0, dtype=np.uint8).reshape(FRAMES, N, N, 4) / 255.


def solar(mu):
    if not 0 < mu <= 1:
        raise ValueError('The incident beam must be above the horizon')
    h = math.sqrt(1 - mu*mu) / math.hypot(.46, .91)
    sx, sz = -.46*h, -.91*h
    flat_cos = math.sqrt(1 - ETA*ETA*(1 - mu*mu))
    return sx, sz, -ETA*sx/flat_cos, -ETA*sz/flat_cos


def refract(rx, rz, mu, incident=None):
    # Unit surface normal = normalize(rx, 1, rz). Incident light travels
    # from the sun towards the bed, with -Y down and XZ horizontal.
    sx, sz, flat_x, flat_z = solar(mu)
    if incident is not None:
        # Every solar disk sample shares the centre's flat-bed offset.
        sx, mu, sz = incident
    ny = 1. / np.sqrt(1 + rx*rx + rz*rz)
    ci = np.clip(ny * (mu + sx*rx + sz*rz), 0., 1.)
    ct = np.sqrt(1 - ETA*ETA*(1 - ci*ci))
    rs = (ETA*ci - ct) / (ETA*ci + ct)
    rp = (ci - ETA*ct) / (ci + ETA*ct)
    weight = ci / (ny*mu) * (1 - .5*(rs*rs + rp*rp))
    # T = -eta * sun + (eta * ci - ct) * normal, intersect y = -depth.
    c = (ETA*ci - ct) * ny
    down = ETA*mu - c
    dx = ((-ETA*sx + c*rx) / down - flat_x) * (N / DOMAIN)
    dz = ((-ETA*sz + c*rz) / down - flat_z) * (N / DOMAIN)
    return dx, dz, weight


def splat(out, x, z, weight):
    """Bilinear deposition. Wrap both neighbours, including across corners."""
    i, j = np.floor(x).astype(np.int32), np.floor(z).astype(np.int32)
    a, b = x-i, z-j
    left, right = i % N, (i+1) % N
    for row, w in ((j, weight*(1-b)), (j+1, weight*b)):
        base = row % N * N
        out += np.bincount((base+left).ravel(), (w*(1-a)).ravel(), minlength=N*N)
        out += np.bincount((base+right).ravel(), (w*a).ravel(), minlength=N*N)


def trace(frame, samples, mu, amplitude, depths, incident=None):
    # Texel i is centred at (i+.5)/N in the game's repeated linear texture.
    # Interpolate signed slopes first, then normalize, as the shader does.
    coord = (np.arange(N*samples) + .5) / samples - .5
    base = np.floor(coord).astype(np.int32)
    frac = coord - base
    rg = (2 * frame[:, :, :2] - 1) * amplitude
    across = rg[:, base % N] * (1-frac[:, None]) + rg[:, (base+1) % N] * frac[:, None]
    result = np.zeros((len(depths), N*N))
    energy = 0.
    # Keep temporary buffers bounded even during the full resolution bake.
    for start in range(0, coord.size, 128):
        rows = slice(start, start+128)
        j, b = base[rows], frac[rows, None, None]
        slopes = across[j % N] * (1-b) + across[(j+1) % N] * b
        dx, dz, w = refract(slopes[:, :, 0], slopes[:, :, 1], mu, incident)
        energy += w.sum()
        for receiver, depth in zip(result, depths):
            splat(receiver, coord[None, :] + depth*dx, coord[rows, None] + depth*dz, w)
    if not energy > 0:
        raise ValueError('No rays reached the receiver')
    error = np.max(np.abs(result.sum(axis=1)/energy - 1))
    if not error < 1e-12:
        raise ValueError(f'Flux conservation error {error:g}')
    result /= result.mean(axis=1, keepdims=True)
    return result.reshape(-1, N, N), energy/coord.size**2, error


def validate(frame):
    flat, power, _ = trace(frame, 4, MU, 0., (.05, 1., 4.))
    np.testing.assert_allclose(flat, 1., atol=1e-12, rtol=0)
    # At normal incidence the Fresnel transmission is 4*n/(1+n)^2.
    dx, dz, normal = refract(0., 0., 1.)
    np.testing.assert_allclose([dx, dz, normal], [0., 0., 4*ETA/(1+ETA)**2], atol=1e-14)
    if not 0 < power < 1:
        raise ValueError('Invalid flat-surface beam transmission')
    # Four copies landing on the same wrapped corner must divide evenly.
    out = np.zeros(N*N)
    p = np.array([-.5, N-.5, 2*N-.5, -N-.5])
    splat(out, p, p[::-1], np.ones(4))
    np.testing.assert_array_equal(np.flatnonzero(out), [0, N-1, N*N-N, N*N-1])
    np.testing.assert_array_equal(out[out > 0], np.ones(4))
    # Translating the source across a seam must translate the image exactly.
    shift = (7, -11)
    args = (4, MU, AMPLITUDE, (1.,))
    a = trace(frame, *args)[0]
    b = trace(np.roll(frame, shift, axis=(0, 1)), *args)[0]
    np.testing.assert_allclose(np.roll(a, shift, axis=(1, 2)), b, atol=1e-12, rtol=0)
    print(f'Flat beam T={power:.9f}, normal incidence, corner splat and seam translation passed.')


def study(frames, samples):
    print(f'{len(frames)} frame(s), {samples} x {samples} samples, mu={MU}, '
          f'flat displacement x,z per metre={solar(MU)[2:]}')
    for amplitude in (AMPLITUDE, -AMPLITUDE):
        stats = []
        for frame in frames:
            gain, energy, error = trace(frame, samples, MU, amplitude, DEPTHS)
            ref = frame[:, :, 3]
            std = gain.std(axis=(1, 2))
            corr = ((gain-1)*(ref-ref.mean())).mean(axis=(1, 2)) / (std*ref.std())
            stats.append((std, corr, energy, error))
        print(f'Slope scale {amplitude:+.3f}, mean transmitted {np.mean([s[2] for s in stats]):.8f}, '
              f'worst mass error {max(s[3] for s in stats):.2g}')
        print('depth_m    mean_std    mean_corr_W')
        for d, s, r in zip(DEPTHS, np.mean([v[0] for v in stats], axis=0),
                           np.mean([v[1] for v in stats], axis=0)):
            print(f'{d:7.2f}   {s:10.7f}   {r:+11.7f}')


def bake(frames, path):
    # R8, tightly packed in (frame, z, x) order. One std per frame.
    texels = np.empty((FRAMES, N, N), dtype=np.uint8)
    scales = []
    for i, frame in enumerate(frames):
        gain = trace(frame, 8, MU, AMPLITUDE, (1.,))[0][0]
        std = gain.std()
        if not std > 0:
            raise ValueError(f'Degenerate focus at frame {i}')
        scales.append(std)
        texels[i] = np.rint(255 * np.clip(.5 + (gain-1)/(6*std), 0., 1.)).astype(np.uint8)
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open('wb') as handle:
        with gzip.GzipFile(fileobj=handle, filename='', mode='wb', mtime=0) as dst:
            dst.write(texels.tobytes())
    print(f'{path}: {texels.nbytes} raw bytes, {path.stat().st_size} compressed. '
          f'Gain std range {min(scales):.7f}..{max(scales):.7f}, mean {np.mean(scales):.7f}.')


def solar_disk(mu):
    a, b = np.array([-.46, -.91]) / math.hypot(.46, .91)
    h = math.sqrt(1 - mu*mu)
    center = np.array([a*h, mu, b*h])
    u = np.array([-b, 0., a])
    v = np.array([-a*mu, h, -b*mu])
    for j in range(8):
        radius, angle = .00465*math.sqrt((j+.5)/8), j*2.399963
        direction = center + radius*(math.cos(angle)*u + math.sin(angle)*v)
        yield direction / np.linalg.norm(direction)


def fit(frames, quick):
    """Fit the runtime cubic in depth to the calibrated 1 m proxy."""
    with gzip.open(ROOT / 'assets/wave-focus.gz', 'rb') as f:
        raw = np.frombuffer(f.read(), dtype=np.uint8).reshape(FRAMES, N, N)
    proxy = (raw / 255. - .5) * 6.
    depth = np.asarray(DEPTHS)
    basis = np.vander(depth, 4, increasing=True)
    x = np.clip((depth-1)/3, 0., 1.)
    weight = 1 - .9*x*x*(3-2*x)
    samples, indices = (4, (0,)) if quick else (16, range(0, FRAMES, 2))
    print('curve  slope     mu     constant     depth     depth^2     depth^3')
    for amplitude in (.105, .163):
        for mu in (.16, .25, .32, .4, .46, .56, .72):
            disk = (None,) if quick else tuple(solar_disk(mu))
            target = np.zeros_like(depth)
            for i in indices:
                gain = np.zeros((len(depth), N, N))
                for ray in disk:
                    gain += trace(frames[i], samples, mu, amplitude, DEPTHS, ray)[0]
                gain /= len(disk)
                p = proxy[i]
                target += ((gain-1)*p).mean(axis=(1, 2)) / (p*p).mean()
            target /= len(indices)
            curve = np.linalg.lstsq(basis*weight[:, None], target*weight, rcond=None)[0]
            if not np.isfinite(curve).all():
                raise ValueError('Invalid fit for a water depth curve')
            print(f'fit  {amplitude:.3f}    {mu:.2f}', *(f'{a: .8f}' for a in curve), flush=True)


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument('--quick', action='store_true', help='Only frame zero at 4x per axis')
    cli.add_argument('--fit', action='store_true', help='Fit cubic depth response to assets/wave-focus.gz')
    cli.add_argument('--bake', type=Path, nargs='?', const=ROOT/'captures/caustic-reference.gz',
                     help='Bake all 32 frames at 8x per axis. Defaults to captures/caustic-reference.gz')
    args = cli.parse_args()
    frames = load_frames()
    validate(frames[0])
    if args.fit:
        fit(frames, args.quick)
    elif args.quick or args.bake is None:
        study(frames[:1] if args.quick else frames, 4 if args.quick else 8)
    if args.bake is not None:
        bake(frames, args.bake)


if __name__ == '__main__':
    main()
