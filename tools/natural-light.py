"""Reproduce Wild Nightfall's offline natural light reference tables.

On a Colab GPU, run:   !python tools/natural-light.py --device cuda
Local smoke check:     python tools/natural-light.py --quick
Optional subsets:      --study solar   or   --study cloud

Full quality uses PyTorch. Quick mode uses only the standard library, a
smaller quadrature and fewer photons to validate the integrators.
All output goes to stdout. No downloads, network services or file writes.

SUN rows give beam transmittance and diffuse sky irradiance on a horizontal
surface in linear RGB for a unit incident beam. Irradiance is pi times
mean radiance under the cosine-weighted sampling distribution.
CLOUD rows give fractions of incident energy. A
photon still scattering at the bounce limit contributes to residual only.
Monte Carlo results may differ slightly with GPU and random draw order.
"""

import argparse
import math
import random

R = 6371.0  # km
RAY = (.005802, .013558, .0331)
MIE = (.0053,) * 3
OZONE = (.00065, .001881, .000085)
ELEVATIONS = (3, 6, 10, 14, 18, 24, 30, 42, 55, 72)
MUS = (.12, .18, .25, .32, .45, .55, .70, .95)
DEPTHS = (.25, .5, 1., 2., 3., 5., 8., 12., 18., 26.)
CONDITIONS = [(mu, depth) for mu in MUS for depth in DEPTHS]
BOUNCES = 640
ALBEDO = .999
REFERENCE = {
    3: (.402293, .134499, .017578, .014303, .015511, .017948),
    24: (.856549, .703998, .512736, .023151, .038947, .065234),
}


def check(ok, name):
    if not ok:
        raise ValueError(f"Reference check failed for {name}")


def top(r, mu):
    return math.sqrt((r*mu)**2 + (R+90)**2 - r*r) - r*mu


def column(r, mu, n):
    """Integrate optical depth along the ray from r to the top boundary."""
    step = top(r, mu) / n
    a = b = c = 0.
    for j in range(n):
        s = (j+.5)*step
        h = max(0., math.sqrt(r*r+s*s+2*r*mu*s)-R)
        a += math.exp(-h/8)
        b += math.exp(-h/1.24)
        c += max(0., 1-abs(h-25)/15)
    return [(a*x + 1.11*b*y + c*z)*step for x, y, z in zip(RAY, MIE, OZONE)]


def quick_sun():
    # Two-dimensional Sobol sequence with a digital shift for the smoke
    # check. The production sequence uses PyTorch's full scrambling.
    rng = random.Random(119)
    x, y = rng.getrandbits(32), rng.getrandbits(32)
    rays = []
    for k in range(1, 513):
        rays.append((math.sqrt(x / 2**32), math.cos(math.tau*y / 2**32)))
        j = (k & -k).bit_length()-1
        x ^= 1 << (31-j)
        v = 1 << 31
        for _ in range(j):
            v ^= v >> 1
        y ^= v
    n = 64
    for angle in ELEVATIONS:
        sun = math.sin(math.radians(angle))
        beam = [math.exp(-v) for v in column(R, sun, 4096)]
        sky = [0., 0., 0.]
        for mu, az in rays:
            c = sun*mu+math.sqrt((1-sun*sun)*(1-mu*mu))*az
            pr = 3*(1+c*c)/(16*math.pi)
            pm = (1-.78**2)/(4*math.pi*(1+.78**2-1.56*c)**1.5)
            ds = top(R, mu)/n
            tau = [0., 0., 0.]
            for j in range(n):
                s = (j+.5)*ds
                r = math.sqrt(R*R+s*s+2*R*mu*s)
                h = r-R
                a, b = math.exp(-h/8)*ds, math.exp(-h/1.24)*ds
                o = max(0., 1-abs(h-25)/15)*ds
                path = column(r, (R*sun+s*c)/r, 24)
                for i in range(3):
                    dt = a*RAY[i]+1.11*b*MIE[i]+o*OZONE[i]
                    sky[i] += (a*RAY[i]*pr+b*MIE[i]*pm)*math.exp(-path[i]-tau[i]-.5*dt)
                    tau[i] += dt
        yield angle, beam+[math.pi*x/len(rays) for x in sky]


def solar(torch, device):
    def coords(n):
        return (torch.arange(n, device=device, dtype=torch.float32)+.5)/n

    def edge(r, mu):
        return torch.sqrt((r*mu)**2+(R+90)**2-r*r)-r*mu

    def density(h):
        return torch.stack((torch.exp(-h/8), torch.exp(-h/1.24),
                            (1-(h-25).abs()/15).clamp(0, 1)), dim=-1)

    def path(r, mu, steps):
        ds = edge(r, mu)
        s = ds[..., None]*steps
        h = torch.sqrt((r*r)[..., None]+s*s+2*(r*mu)[..., None]*s)-R
        return density(h.clamp_min_(0)).mean(-2)*ds[..., None]

    ray, mie, ozone = torch.tensor([RAY, MIE, OZONE], device=device)

    def transmission(optical):
        return torch.exp(-optical[..., :1]*ray-1.11*optical[..., 1:2]*mie
                         -optical[..., 2:]*ozone)

    # Midpoint quadrature in a curved 90 km shell. Reuse the primary
    # column across all ten solar elevations and bound peak CUDA storage.
    uv = torch.quasirandom.SobolEngine(2, scramble=True, seed=119).draw(65536).to(device)
    sun = torch.tensor([math.sin(math.radians(a)) for a in ELEVATIONS], device=device)
    direct = transmission(path(torch.full_like(sun, R), sun, coords(4096)))
    sky = torch.zeros_like(direct)
    primary, secondary = coords(128), coords(64)
    for chunk in uv.split(2048 if device == 'cuda' else 256):
        v = chunk[:, :1].sqrt()
        az = torch.cos(chunk[:, 1:]*math.tau)
        dl = edge(R, v)
        s = dl*primary
        r = (R*R+s*s+2*R*v*s).sqrt()
        den = density((r-R).clamp_min_(0))*(dl/128)[..., None]
        tau = den.cumsum(1)-.5*den
        for i, mu in enumerate(sun):
            c = mu*v+((1-mu*mu)*(1-v*v)).sqrt()*az
            pr = 3*(1+c*c)/(16*math.pi)
            pm = (1-.78**2)/(4*math.pi*(1+.78**2-1.56*c)**1.5)
            optical = tau+path(r, (R*mu+s*c)/r, secondary)
            source = den[..., :1]*ray*pr[..., None]+den[..., 1:2]*mie*pm[..., None]
            sky[i] += (source*transmission(optical)).sum((0, 1))
    table = torch.cat([direct, math.pi*sky/len(uv)], dim=1)
    yield from zip(ELEVATIONS, table.cpu().tolist())

def quick_cloud(n):
    rand = random.Random(912).random
    for start, depth in CONDITIONS:
        direct = through = residual = 0.
        for _ in range(n):
            z, mu, weight = 0., start, 1.
            for bounce in range(BOUNCES):
                z -= mu*math.log(max(1.e-30, rand()))
                if z <= 0:
                    break
                if z >= depth:
                    through += weight
                    direct += bounce == 0
                    break
                weight *= ALBEDO
                g = .858 if rand() < .97 else -.24
                c = (1+g*g-((1-g*g)/(1-g+2*g*rand()))**2)/(2*g)
                mu = mu*c+math.sqrt(max(0., (1-mu*mu)*(1-c*c)))*math.cos(math.tau*rand())
            else:
                residual += weight
        yield start, depth, through/n, direct/n, residual/n


def cloud(torch, device, n, seed):
    # Axis points into the cloud. Count zero-collision transmission
    # separately. Absorption occurs only when a scattering event happens.
    torch.manual_seed(seed)
    conditions = torch.tensor(CONDITIONS, device=device)
    start, depth = conditions[:, :1], conditions[:, 1:]
    shape = (len(CONDITIONS), 65536)
    sums = torch.zeros((len(CONDITIONS), 3), device=device, dtype=torch.float64)
    for _ in range(n//shape[1]):
        z = torch.zeros(shape, device=device)
        mu = start.expand(shape)
        alive = torch.ones(shape, dtype=torch.bool, device=device)
        weight = 1.
        for bounce in range(BOUNCES):
            z -= mu*torch.rand_like(z).clamp_min_(1.e-30).log_()
            escaped = (alive & (z >= depth)).sum(1)
            if bounce == 0:
                sums[:, 1] += escaped
            sums[:, 0] += escaped.double()*weight
            alive &= (z > 0) & (z < depth)
            weight *= ALBEDO
            g = torch.where(torch.rand_like(z) < .97, .858, -.24)
            c = (1+g*g-((1-g*g)/(1-g+2*g*torch.rand_like(z)))**2)/(2*g)
            projected = ((1-mu*mu)*(1-c*c)).clamp_min_(0).sqrt_()
            mu = (mu*c+projected*torch.cos(torch.rand_like(z)*math.tau)).clamp_(-1, 1)
        sums[:, 2] += alive.sum(1).double()*weight
    for (mu, tau), values in zip(CONDITIONS, (sums/n).cpu().tolist()):
        yield mu, tau, *values


def converged(torch, device, n):
    # Two independent seeds allow a convergence check before rounding.
    # The notebook includes extra optical depths for out-of-grid validation.
    runs = [list(cloud(torch, device, n//2, seed)) for seed in (1137, 1138)]
    for a, b in zip(*runs):
        check(a[:2] == b[:2] and abs(a[2]-b[2]) < .006, 'cloud convergence')
        check(max(a[4], b[4]) < .0025, 'cloud truncation')
        yield a[0], a[1], *((x+y)/2 for x, y in zip(a[2:], b[2:]))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--study', choices=('all', 'solar', 'cloud'), default='all')
    parser.add_argument('--device', choices=('auto', 'cpu', 'cuda'), default='auto')
    parser.add_argument('--quick', action='store_true', help='small standard-library CPU check')
    args = parser.parse_args()
    if args.quick:
        if args.device == 'cuda':
            parser.error('--quick is CPU only')
        print('# CPU quick check, reduced sample count. Do not ship these rows.')
    else:
        try:
            import torch
        except ImportError:
            parser.error('Full bake requires PyTorch. Use --quick for a CPU smoke check.')
        device = args.device
        if device == 'auto':
            device = 'cuda' if torch.cuda.is_available() else 'cpu'
        if device == 'cuda' and not torch.cuda.is_available():
            parser.error('CUDA is not available')
        print('# Full bake', torch.__version__,
              torch.cuda.get_device_name(0) if device == 'cuda' else 'CPU', flush=True)

    if args.study in ('all', 'solar'):
        print('# SUN,elevation,beam_r,beam_g,beam_b,sky_r,sky_g,sky_b')
        rows = quick_sun() if args.quick else solar(torch, device)
        for a, rgb in rows:
            check(all(math.isfinite(x) and 0 <= x <= 1 for x in rgb), f'sun {a}')
            if a in REFERENCE:
                errors = [abs(x-y) for x, y in zip(rgb, REFERENCE[a])]
                check(max(errors[:3]) < .0002, f'beam {a}')
                check(max(errors[3:]) < (.001 if args.quick else .0003), f'sky {a}')
            print(f'SUN,{a},'+','.join(f'{v:.6f}' for v in rgb), flush=True)

    if args.study in ('all', 'cloud'):
        n = 1024 if args.quick else 64*65536
        print('# CLOUD,mu,depth,total_through,direct,expected_direct,residual')
        rows = quick_cloud(n) if args.quick else converged(torch, device, n)
        for mu, tau, through, direct, residual in rows:
            expected = math.exp(-tau/mu)
            bound = 6*math.sqrt(expected*(1-expected)/n)+8/n
            check(abs(direct-expected) <= bound, f'Beer-Lambert {mu} {tau}')
            check(0 <= direct <= through <= 1 and 0 <= residual <= 1-through+1.e-10,
                  f'cloud energy {mu} {tau}')
            print(f'CLOUD,{mu:.2f},{tau:g},{through:.6f},{direct:.6f},{expected:.6f},{residual:.6f}')


if __name__ == '__main__':
    main()
