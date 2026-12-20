"""Wild Nightfall • trajectory convergence on sand and snow (no game writes).

    python grain-study.py --quick --device cpu
    python grain-study.py --device cuda --n 65536 --reference-hz 480

Independent post-release grains follow src/grains.js across planar terrain
triangles. The high-frequency reference is the game's own integrator at
a shorter timestep, not ground truth about real snow or an Adreno benchmark.
Study bulk grains only. Excludes atmospheric fines, controllers, rigid bodies,
parcel redeposition and crossings between triangles with different slopes.
"""
import argparse
import json
import math
import time
import numpy as np


def options():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('--device', choices=['auto', 'cpu', 'cuda'], default='auto')
    p.add_argument('--quick', action='store_true', help='2048 paths, 240 Hz, 2 s')
    p.add_argument('--seed', type=int, default=347)
    p.add_argument('--n', type=int, default=65536, help='independent trajectories per method')
    p.add_argument('--seconds', type=int, default=3)
    p.add_argument('--reference-hz', type=int, default=480)
    p.add_argument('--timeout', type=int, default=120, help='wall time budget in seconds')
    a = p.parse_args()
    if a.quick:
        a.n, a.reference_hz, a.seconds = 2048, 240, 2
    if a.seed < 0 or not 256 <= a.n <= 524288 or a.n % 16:
        p.error('Use a non-negative seed and a multiple of 16 from 256 to 524288 paths.')
    if not 120 <= a.reference_hz <= 2400 or a.reference_hz % 60:
        p.error('The reference rate must be a multiple of 60 between 120 and 2400 Hz.')
    if not 2 <= a.seconds <= 6 or not 1 <= a.timeout <= 600:
        p.error('Use 2–6 simulation seconds and a wall time budget of 1–600 seconds.')
    return a


def samples(a):
    """Randomized blocks give each material and launch class equal weight in both halves."""
    rng = np.random.default_rng(a.seed)
    n = a.n
    def u(lo, hi):
        return rng.uniform(lo, hi, n)

    i = np.arange(n)
    snow = i % 2 == 1
    # 0 = long free flight, 1 = slide, 2 = falling chip, 3 = thrown spray.
    case = i // 2 % 4
    slope = np.where(case == 1, u(.12, 1.38), u(0, .58))
    angle = u(0, math.tau)
    gx, gz = slope*np.cos(angle), slope*np.sin(angle)
    tint = u(.01, .98)
    gust = np.where(rng.random(n) < .5, 0., u(.25, 1.))
    drag = np.where(snow, 2.86, .46)*(.82+.38*tint)
    # y = 0 is the contact plane at the launch point, including the
    # renderer's .036 m offset. Free-flight cases cannot hit the plane.
    y0 = np.choose(case, [400., 0., u(1.4, 4.), u(.1, .8)])
    vx = np.where(case == 1, 0., u(-6, 6))
    vz = np.where(case == 1, 0., u(-5, 5))
    vy = np.choose(case, [u(-2, 8), 0., u(-9, -1), u(3.5, 8.5)])
    return dict(snow=snow, gust=gust, gx=gx, gz=gz, tint=tint,
                drag=drag, y=y0, vx=vx, vy=vy, vz=vz, phase=u(0, 1)), case


def simulate(xp, values, hz, seconds, guard, drag_bias=1., travel_bias=1.):
    """Match the game at (1,1). A bias of .5 uses a centred update.
    All math stays on the selected device until the batch has completed.
    """
    v = values
    gx, gz, snow, gust = v['gx'], v['gz'], v['snow'], v['gust']
    tint, drag = v['tint'], v['drag']
    y, vx, vy, vz = v['y'], v['vx'], v['vy'], v['vz']
    dt = 1. / hz
    take = xp.where
    zero = y*0.
    x, z = zero, zero
    first_hit, rebound = zero-1., zero
    settled = snow & (~snow)
    slope2 = gx*gx+gz*gz
    ny = 1./xp.sqrt(1.+slope2)
    nx, nz = -gx*ny, -gz*ny
    mu = take(snow, .905, .62)
    bounce = take(snow, .025, .19)*(.91+.34*tint)
    stable = take(snow, xp.maximum(xp.abs(gx), xp.abs(gz)) < .945, slope2 < .4356)
    gain = dt/(1.+drag_bias*dt*drag)
    air_gain, fall = gain*drag, gain*9.81
    shield = air_gain*(.96-.54*gust)
    flutter_gain = snow*(1.+.56*gust)

    for frame in range(1, seconds*hz+1):
        if frame % 32 == 1:
            guard()
        t = frame * dt
        # Wind in world space. Each path has its own initial spatial phase.
        wave = v['phase']+.028*x-.042*z+.15*t
        leaf = t*(.37+.58*tint)+tint
        eddy = 1.-4.*xp.abs(wave-xp.floor(wave)-.5)
        flutter = 1.-4.*xp.abs(leaf-xp.floor(leaf)-.5)
        bx = 1.52+.55*math.sin(.42*t)+4.3*gust+flutter_gain*(1.5*flutter-.83*eddy)
        by = .08*math.cos(.83*t)-.48*gust+flutter_gain*(.72*flutter+.63*eddy)
        bz = .72+.67*math.cos(.21*t)+2.5*gust+flutter_gain*(1.7*eddy-.82*flutter+1.95*(tint-.5))
        ax, ay, az = (bx-vx)*air_gain, (by-vy)*air_gain-fall, (bz-vz)*air_gain
        fx, fy, fz = vx+ax, vy+ay, vz+az
        # Bulk travel uses end-of-step velocity in the current game.
        qx = x+dt*(vx+travel_bias*ax)
        qy = y+dt*(vy+travel_bias*ay)
        qz = z+dt*(vz+travel_bias*az)
        hit = qy < gx*qx+gz*qz

        # Projection onto the contact plane with load-dependent friction.
        sx, sy, sz = fx-shield*bx, fy-shield*by, fz-shield*bz
        closing = xp.clip(-(nx*sx+ny*sy+nz*sz), 0., None)
        tx, ty, tz = sx+nx*closing, sy+ny*closing, sz+nz*closing
        tangent2 = tx*tx+ty*ty+tz*tz
        e = take(closing > 1.1, bounce, 0.)
        grip = mu*take(tangent2 > .19, .74, 1.)
        friction = xp.clip(1.-grip*closing*(1.+e)/xp.sqrt(xp.clip(tangent2, 1.e-7, None)), 0., None)
        normal = closing*e
        vx = take(hit, tx*friction+nx*normal, fx)
        vy = take(hit, ty*friction+ny*normal, fy)
        vz = take(hit, tz*friction+nz*normal, fz)
        slide = hit & (closing < 1.1)
        x, z = take(slide, x+dt*vx, qx), take(slide, z+dt*vz, qz)
        y = take(hit, gx*x+gz*z, qy)
        first = hit & (first_hit < 0.)
        first_hit = take(first, t, first_hit)
        rebound = take(first, normal, rebound)
        settled = hit & stable & (vx*vx+vy*vy+vz*vz < .36)

    guard()
    data = xp.stack((x, y, z, vx, vy, vz, first_hit, rebound, 1.*settled), 1)
    out = data if xp is np else data.cpu().numpy()
    if not np.isfinite(out).all():
        raise ArithmeticError('Non-finite trajectory')
    return out.astype(np.float64, copy=False)

def errors(paths, ref, case, snow):
    delta = paths[:, :3]-ref[:, :3]
    dist = np.linalg.norm(delta, axis=1)
    impacts = case >= 2
    both = impacts & (paths[:, 6] >= 0) & (ref[:, 6] >= 0)
    if not np.any(both):
        raise ArithmeticError('No shared impacts in evaluation set')

    def rms(a):
        return float(np.sqrt(np.mean(a*a)))

    shift = (paths[:, 6] >= 0) != (ref[:, 6] >= 0)
    return {
        'position_rms_m': rms(dist),
        'p95_m': float(np.percentile(dist, 95)),
        'sand_m': rms(dist[~snow]),
        'snow_m': rms(dist[snow]),
        'wind_m': rms(np.linalg.norm(delta[case == 0, ::2], axis=1)),
        'slope_m': rms(dist[case == 1]),
        'hit_mae_ms': float(1000*np.mean(np.abs(paths[both, 6]-ref[both, 6]))),
        'hit_disagree_pct': float(100*np.mean(shift[impacts])),
        'rebound_rms_mps': rms(paths[both, 7]-ref[both, 7]),
        'settled_disagree_pct': float(100*np.mean(paths[case != 0, 8] != ref[case != 0, 8])),
    }


def main():
    a = options()
    start = time.perf_counter()
    xp, device = np, 'CPU NumPy'
    if a.device != 'cpu':
        try:
            import torch
            if torch.cuda.is_available():
                xp, device = torch, torch.cuda.get_device_name(0)
        except ImportError:
            pass
        if a.device == 'cuda' and xp is np:
            raise RuntimeError('CUDA requested but unavailable. No fallback job was started.')

    def guard():
        if xp is not np:
            xp.cuda.synchronize()
        if time.perf_counter()-start >= a.timeout:
            raise TimeoutError('Study exceeded its time budget. Discard the partial run.')

    trajectories, case = samples(a)
    values = {name: arr.astype(np.float32) if arr.dtype.kind == 'f' else arr
              for name, arr in trajectories.items()}
    if xp is not np:
        values = {k: xp.as_tensor(v, device='cuda') for k, v in values.items()}
    n = a.n
    held_out = slice(n//2, n)
    snow = trajectories['snow']
    work = 0

    def run(label, rate, bias=(1., 1.), subset=slice(None)):
        nonlocal work
        selected = {k: v[subset] for k, v in values.items()}
        count = len(selected['y'])
        t0 = time.perf_counter()
        out = simulate(xp, selected, rate, a.seconds, guard, *bias)
        work += count*rate*a.seconds
        print(f'{label} · {count:,} paths × {rate} Hz · {time.perf_counter()-t0:.2f}s', flush=True)
        return out

    print(f'Wild grains · {device} · seed {a.seed} · {a.seconds}s simulated', flush=True)
    ref = run('Reference', a.reference_hz)
    # A few drops can stay airborne in a gust over a descending slope.
    if np.any(ref[case == 0, 6] >= 0) or np.mean(ref[case == 2, 6] >= 0) < .85:
        raise ArithmeticError('Reference contact sanity check failed')
    # Estimate the numerical uncertainty of this finite-step reference.
    probe = slice(0, min(n, 4096))
    finer = run('Reference convergence check', a.reference_hz*2, subset=probe)
    uncertainty = errors(finer, ref[probe], case[probe], snow[probe])
    del finer

    # Select a change solely on the training half at 30 Hz. The other
    # half and other rates measure whether a change actually generalized.
    train = slice(0, n//2)
    options_to_try = [(1., 1.), (.5, 1.), (1., .5), (.5, .5)]
    scores = []
    for bias in options_to_try:
        trial = run(f'Fit {bias}', 30, bias, train)
        scores.append(errors(trial, ref[train], case[train], snow[train])['position_rms_m'])
    best = int(np.argmin(scores))
    chosen = options_to_try[best]
    # Do not repeat the baseline if the training set found no gain.
    results = {}
    improved = best != 0
    for hz in (20, 30, 60):
        row = results[str(hz)] = {}
        for label, bias in [('game', (1., 1.)), ('trial', chosen)]:
            if label == 'trial' and best == 0:
                break
            trial = run(f'Holdout {label}', hz, bias, held_out)
            row[label] = errors(trial, ref[held_out], case[held_out], snow[held_out])
        if best:
            g, t = row['game'], row['trial']
            improved &= (t['position_rms_m'] < g['position_rms_m']
                         and t['hit_disagree_pct'] <= g['hit_disagree_pct']
                         and t['settled_disagree_pct'] <= g['settled_disagree_pct']
                         and t['hit_mae_ms'] <= g['hit_mae_ms']
                         and t['rebound_rms_mps'] <= g['rebound_rms_mps'])

    def compact(d):
        return {k: compact(v) if isinstance(v, dict) else round(v, 5) for k, v in d.items()}

    print('GRAIN_STUDY '+json.dumps({
        'device': device, 'seed': a.seed, 'paths': n, 'holdout': n//2,
        'seconds': a.seconds, 'reference_hz': a.reference_hz,
        'reference_uncertainty': compact(uncertainty),
        'train_drag_travel_rms': [[*k, round(v, 5)] for k, v in zip(options_to_try, scores)],
        'trial_drag_travel': chosen, 'holdout_by_hz': compact(results),
        'recommendation': 'test_trial_in_engine' if improved else 'retain_game',
        'trajectory_steps': work, 'wall_s': round(time.perf_counter()-start, 3)
    }, allow_nan=False, separators=(',', ':')), flush=True)


if __name__ == '__main__':
    main()
