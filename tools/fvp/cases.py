import numpy as np
from fvp import *
D = [5,10,20,30,40]
# TC1 no drag exact
vmax,tau,m,h=10.0,1.2,75.0,1.80
ts=[split_time(d,vmax,tau) for d in D]
print("TC1 splits", [round(x,4) for x in ts])
print("TC1 fit", fit_splits(D,ts))
# no drag profile: monkeypatch k=0 via m-only formula
F0=m*vmax/tau; print("TC1 nodrag F0",F0,F0/m,"Pmax",F0*vmax/4,(F0*vmax/4)/m,"SFv",-F0/vmax)
# TC2 drag
for tend in [ts[-1], 6.0, 10.0]:
    show(f"TC2 tend={tend:.3f}", profile(vmax,tau,m,h,t_end=tend))
# TC3 Samozino means
D3=[10,15,20,30,40]; T3=[1.84,2.49,3.05,4.08,5.10]
f=fit_splits(D3,T3); print("TC3 fit",f)
show("TC3 prof", profile(f[0],f[1],76.4,1.82,t_end=T3[-1]))
# TC4 noise
rng=np.random.default_rng(1)
res=[]
for i in range(2000):
    tn=np.array(ts)+rng.uniform(-0.01,0.01,5)
    vm,ta,_=fit_splits(D,tn); p=profile(vm,ta,m,h,t_end=tn[-1]); res.append((vm,ta,p['F0_rel'],p['Pmax_rel']))
res=np.array(res); print("TC4 noise max abs dev", np.abs(res-res.mean(0)).max(0), "mean",res.mean(0), "p95 abs err", np.percentile(np.abs(res-np.array([vmax,tau,0,0])),95,axis=0))
ref=profile(vmax,tau,m,h,t_end=ts[-1]); 
print("TC4 p95 rel err F0,Pmax", np.percentile(np.abs(res[:,2]/ref['F0_rel']-1),95), np.percentile(np.abs(res[:,3]/ref['Pmax_rel']-1),95))
# TC5 late trigger 0.5m
for off in [0.2,0.5]:
    t0=split_time(off,vmax,tau); tl=[split_time(d,vmax,tau)-t0 for d in D]
    vm,ta,r2=fit_splits(D,tl); p=profile(vm,ta,m,h,t_end=tl[-1])
    print("TC5 off",off,"t0",round(t0,4),"splits",[round(x,4) for x in tl],"fit",vm,ta,r2,"F0rel",p['F0_rel'],"Pmax_rel",p['Pmax_rel'])
# TC7 wind
for vw in [-2.0, 2.0]:
    show(f"TC7 vw={vw}", profile(vmax,tau,m,h,vw=vw,t_end=ts[-1]))
# TC8 density
print("TC8 rho", air_density(30,700), drag_k(1.8,75,30,700), air_density(20,760), frontal_area(1.8,75))
# 4 splits
D4=[5,10,20,30]; t4=[split_time(d,vmax,tau) for d in D4]; print("TC 4splits", fit_splits(D4,t4), [round(x,4) for x in t4])
