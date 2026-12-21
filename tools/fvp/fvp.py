"""Reference implementation of Samozino et al. 2016 sprint FVP method (split-time version).
Used to generate expected values for test cases."""
import numpy as np
from scipy.optimize import least_squares

G = 9.81
RHO0 = 1.293
CD = 0.9


def x_model(t, vmax, tau):
    return vmax * (t + tau * np.exp(-t / tau)) - vmax * tau


def v_model(t, vmax, tau):
    return vmax * (1 - np.exp(-t / tau))


def a_model(t, vmax, tau):
    return vmax / tau * np.exp(-t / tau)


def air_density(T=20.0, Pb=760.0):
    return RHO0 * (Pb / 760.0) * (273.0 / (273.0 + T))


def frontal_area(h, m):
    return 0.2025 * h ** 0.725 * m ** 0.425 * 0.266


def drag_k(h, m, T=20.0, Pb=760.0):
    return 0.5 * air_density(T, Pb) * frontal_area(h, m) * CD


def split_time(d, vmax, tau):
    """Invert x_model numerically: time to reach distance d."""
    lo, hi = 0.0, 60.0
    for _ in range(200):
        mid = (lo + hi) / 2
        if x_model(mid, vmax, tau) < d:
            lo = mid
        else:
            hi = mid
    return (lo + hi) / 2


def fit_splits(dist, times, x0=(9.0, 1.2)):
    dist = np.asarray(dist, float)
    times = np.asarray(times, float)
    res = least_squares(lambda p: x_model(times, p[0], p[1]) - dist, x0,
                        bounds=([3, 0.2], [15, 4]), xtol=1e-14, ftol=1e-14, gtol=1e-14)
    vmax, tau = res.x
    pred = x_model(times, vmax, tau)
    ss_res = np.sum((dist - pred) ** 2)
    ss_tot = np.sum((dist - dist.mean()) ** 2)
    return vmax, tau, 1 - ss_res / ss_tot


def profile(vmax, tau, m, h, T=20.0, Pb=760.0, vw=0.0, t_end=None, dt=0.1):
    k = drag_k(h, m, T, Pb)
    if t_end is None:
        t_end = 6.0
    t = np.arange(0.0, t_end + 1e-9, dt)
    v = v_model(t, vmax, tau)
    a = a_model(t, vmax, tau)
    Fh = m * a + k * (v - vw) ** 2
    P = Fh * v
    # F-v linear regression
    slope, intercept = np.polyfit(v, Fh, 1)
    F0 = intercept
    V0 = -intercept / slope
    Pmax = F0 * V0 / 4
    # RF for t >= 0.3 s
    mask = t >= 0.3 - 1e-9
    Fres = np.sqrt(Fh ** 2 + (m * G) ** 2)
    RF = Fh / Fres * 100
    drf_slope, _ = np.polyfit(v[mask], RF[mask], 1)
    RFmax = RF[mask].max()
    return dict(k=k, rho=air_density(T, Pb), Af=frontal_area(h, m), F0=F0, F0_rel=F0 / m, V0=V0,
                Pmax=Pmax, Pmax_rel=Pmax / m, SFv=slope, SFv_rel=slope / m,
                RFmax=RFmax, DRF=drf_slope, Pmax_curve=P.max(), amax=vmax / tau)


def show(name, d):
    print(name)
    for k_, v_ in d.items():
        print(f"  {k_}: {v_:.4f}" if isinstance(v_, float) or isinstance(v_, np.floating) else f"  {k_}: {v_}")
