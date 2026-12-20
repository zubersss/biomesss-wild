"""Rebuild the five Nightfall lookup tables on Colab with PyTorch and CUDA.
Print the 3 atmospheric layers then the calm and rough water glint rows.
The browser reads these bytes from src/skylight.js. No runtime GPU service.
"""
import math
import base64
import torch

assert torch.cuda.is_available()
print(torch.cuda.get_device_name(0))
torch.set_default_device('cuda')
torch.manual_seed(347)
R = 6371.  # km
N, M = 160, 80
A = torch.arange(N)
B = (torch.arange(M) + .5) / M
sR = torch.tensor([.005802, .013558, .0331])
sM = torch.tensor([.0053, .0053, .0053])


def edge(r, c):
    return torch.sqrt((r*c)**2 + (R+90)**2 - r*r) - r*c


def column(h):
    return torch.stack((torch.exp(-h/8.), torch.exp(-h/1.24)), dim=-1)


def sky(sun):
    angles = torch.linspace(-1., 1., 12).repeat(10)
    V = torch.linspace(0, 1, 10).square().repeat_interleave(12)
    C = sun*V + (1-sun**2)**.5*(1-V**2).sqrt()*angles
    g = .78
    phaseR = 3*(1+C**2)/(16*math.pi)
    phaseM = (1-g**2)/(4*math.pi*(1+g**2-2*g*C)**1.5)
    total = 0
    for _ in range(32):
        v = V[:, None, None]
        dl = edge(R, v)/N
        x = (A+torch.rand(120, 16, 1))*dl
        r = (R**2+x*x+2*R*v*x).sqrt()
        den = column((r-R).clamp_min(0))*dl[..., None]
        tau = den.cumsum(2)-.5*den
        q = (R*sun+x*C[:, None, None])/r
        ds = edge(r, q)
        s = ds[..., None]*B
        h = (r[..., None]**2+s*s+2*(r*q)[..., None]*s).sqrt()-R
        optical = tau+column(h.clamp_min(0)).mean(3)*ds[..., None]
        tr = torch.exp(-optical[..., :1]*sR-optical[..., 1:]*sM*1.11)
        e = (den[..., :1]*sR*phaseR[:, None, None, None] +
             den[..., 1:]*sM*phaseM[:, None, None, None])
        total = total+(tr*e).sum(2).mean(1)
    return total/32


def encode(x):
    return base64.b64encode(x.contiguous().cpu().numpy().tobytes()).decode()


for s in [.41, .135, .267]:
    y = sky(s)
    assert torch.isfinite(y).all()
    print('AIR', s, encode((y*1.8).clamp(0, 1).sqrt().mul(255).round().byte()))

# Capillary slopes are independent of the animated FFT normals.
for sig in [.017, .049]:
    h = torch.linspace(0, .48, 32)
    v = 0
    for _ in range(64):
        a, b = torch.randn(2, 262144, 1)*(sig*2)
        v = v+torch.exp(-((h+a)**2+b*b)/.0018).mean(0)
    print('GLINT', sig, encode((v/64).sqrt().mul(255).round().byte()))
