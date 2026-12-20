"""Reproduce Wild Nightfall's ripple dispersion and submerged light tables.

python tools/water-reference.py --quick       # NumPy, reduced photon count
python tools/water-reference.py               # full PyTorch CUDA study
python tools/water-reference.py --device cpu  # full NumPy study (slow)

All output is stdout. No game writes, uploads or downloads. The light study
uses estimated uniform water and bed properties. Results are RGB energy
returned through the surface per unit incident energy. Direct reflection
of sky or sunlight is excluded and is handled by the game separately.
Monte Carlo estimates vary with random seeds and backend.
"""
import argparse
import json
import math
import numpy as np


PACKET_DEPTHS = (.03, .06, .12, .25, .5, 1, 2, 4, 8, 16)
DEPTHS = (.05, .15, .35, .65, 1., 1.5, 2.5, 4., 7., 12.)
SUN = (.08, .16, .4, .75, 1.)
# RGB absorption and scalar scattering in inverse metres, diffuse bed albedo.
MATERIALS = {
    'prairie': ((.37, .104, .085), .19, (.28, .237, .156)),
    'jungle': ((.48, .201, .223), .62, (.126, .099, .063)),
    'dunes': ((.36, .115, .088), .106, (.53, .43, .27)),
    'snow': ((.351, .062, .028), .069, (.38, .421, .43)),
}
N_WATER = 1.333
G = .83
BOUNCES = 112
SEEDS = (1907, 7501)


def packet_table():
    """Moments of nondimensional finite-depth group speed, not phase speed."""
    bins = 32768
    k = (np.arange(bins) + .5) * (6. / bins)
    weights = k**3 * np.exp(-k*k)
    weights /= weights.sum()
    rows = []
    for depth in PACKET_DEPTHS:
        kd = k * depth
        speed = .5 * np.sqrt(np.tanh(kd) / k) * (1 + 2*kd / np.sinh(2*kd))
        mean = (weights * speed).sum()
        spread = np.sqrt((weights * (speed - mean)**2).sum())
        if not (0 < mean <= math.sqrt(depth) and spread > 0):
            raise ValueError(f'Invalid wave packet at d={depth}')
        rows.append([depth, round(float(mean), 6), round(float(spread), 6)])
    return rows


def interface(xp, mu, ratio):
    """Snell cosine and unpolarized Fresnel reflectance, ratio = n1/n2."""
    ct = xp.sqrt(xp.clip(1 - ratio**2 * (1 - mu*mu), 0., 1.))
    rs = (ratio*mu - ct) / xp.clip(ratio*mu + ct, 1e-12, None)
    rp = (mu - ratio*ct) / xp.clip(mu + ratio*ct, 1e-12, None)
    return ct, xp.where(ct > 0, .5 * (rs*rs + rp*rp), 1.)


def transport(material, seed, n, batches, device):
    """One independent estimate at every angle and depth, grouped by material."""
    shape = (len(SUN), len(DEPTHS), n)
    if device == 'cuda':
        import torch as xp
        if not xp.cuda.is_available():
            raise RuntimeError('No CUDA device. Use --quick for a local smoke test.')
        rng = xp.Generator(device='cuda').manual_seed(seed)

        def rand():
            return xp.rand(shape, device='cuda', generator=rng)

        def array(v):
            return xp.as_tensor(v, device='cuda', dtype=xp.float32)
    else:
        xp = np
        rng = np.random.default_rng(seed)

        def rand():
            return rng.random(shape, dtype=np.float32)

        def array(v):
            return np.asarray(v, dtype=np.float32)

    absorb, scatter, bed = material
    absorb, bed = array(absorb), array(bed)
    depth = array(DEPTHS)[None, :, None]
    initial, reflected = interface(xp, array(SUN)[:, None, None], 1 / N_WATER)
    zero = xp.zeros(shape, device='cuda') if device == 'cuda' else np.zeros(shape, dtype=np.float32)
    flux = residual = 0.
    for _ in range(batches):
        # Positive z points down. Horizontal position doesn't change the
        # transport in a uniform slab, so only the vertical cosine is needed.
        z, mu = zero, zero + initial
        weight = (1 - reflected + zero)[..., None]
        escaped = 0.
        for step in range(BOUNCES):
            free = -xp.log(xp.clip(rand(), 1e-30, None)) / scatter
            down = mu > 0
            distance = xp.where(down, depth-z, z) / xp.clip(xp.abs(mu), 1e-12, None)
            boundary = free >= distance
            bottom = boundary & down
            top = boundary & ~down
            length = xp.minimum(free, distance)
            weight = weight * xp.exp(-length[..., None] * absorb)
            z = xp.where(bottom, depth, xp.where(top, 0., z + length*mu))

            # Split power at the surface, including total internal reflection.
            # A bed hit loses the absorbed share and returns a Lambertian ray.
            _, reflect = interface(xp, xp.abs(mu), N_WATER)
            out = weight * xp.where(top, 1-reflect, 0.)[..., None]
            escaped = escaped + out
            weight = xp.where(bottom[..., None], weight*bed, weight-out)

            # Keep the CPU smoke inexpensive. Once even the strongest
            # remaining ray carries less than a billionth, account for
            # the tiny tail as residual rather than tracing subnormals.
            if device == 'cpu' and step % 4 == 3 and weight.max() < 1e-9:
                break

            # Henyey-Greenstein phase angle and a uniform azimuth. Distinct
            # draws for floor and volume are unnecessary as hits are exclusive.
            u = rand()
            ratio = (1 - G*G) / (1 - G + 2*G*u)
            cosine = xp.clip((1 + G*G - ratio*ratio) / (2*G), -1., 1.)
            radial = xp.sqrt(xp.clip((1 - mu*mu) * (1 - cosine*cosine), 0., 1.))
            scattered = mu*cosine + radial*xp.cos(math.tau * rand())
            mu = xp.where(bottom, -xp.sqrt(u), xp.where(top, -mu, xp.clip(scattered, -1., 1.)))

        flux = flux + escaped.mean(2)
        residual = residual + weight.mean(2)

    def result(a):
        a = a / batches
        return a.cpu().numpy() if device == 'cuda' else a

    return result(flux), result(residual)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--quick', action='store_true', help='Small CPU convergence check')
    parser.add_argument('--device', choices=['cpu', 'cuda'], default='cuda')
    args = parser.parse_args()
    device = 'cpu' if args.quick else args.device
    n, batches = (2048, 1) if args.quick else (32768, 12)
    print('packets', json.dumps(packet_table()))
    print(f'{device}, {len(SEEDS)} seeds x {batches} batches x {n} rays per condition')
    print('water depths (m)', DEPTHS)
    table = {}
    for name, material in MATERIALS.items():
        a, left_a = transport(material, SEEDS[0], n, batches, device)
        b, left_b = transport(material, SEEDS[1], n, batches, device)
        mismatch = float(np.max(np.abs(a-b)))
        residual = float(np.maximum(left_a, left_b).max())
        print(f'{name}: max seed disagreement {mismatch:.7g}, residual {residual:.7g}', flush=True)
        if not (mismatch < (.04 if args.quick else .006) and residual < .0025):
            raise ValueError(f'{name} did not converge')
        flux = (a.astype(np.float64) + b) / 2
        if not np.all((flux >= 0) & (flux <= 1)):
            raise ValueError(f'{name} returned invalid flux')
        rows = []
        for mu, rgb in zip(SUN, flux):
            print(name, mu, json.dumps(rgb.round(7).tolist()))
            narrow = rgb[[DEPTHS.index(d) for d in (.15, 1., 4.)]]
            rows.append([mu, *np.rint(narrow.ravel()*1e5).astype(int).tolist()])
        table[name] = rows
    print('water-column rows' + (' (smoke only)' if args.quick else ''), json.dumps(table))


if __name__ == '__main__':
    main()
