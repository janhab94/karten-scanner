#!/usr/bin/env python3
"""Lernt den Bildvergleich an künstlichen Aufnahmen aller Katalogkarten im dunklen Kartenständer und baut data/looks.bin.
Vorher tools/build-looks.py ausführen. Aufruf: train-looks.py <Arbeitsordner von build-looks.py>"""
import os;os.environ['OPENBLAS_NUM_THREADS']='1'
import numpy as np,json,pathlib,sys,time,cv2;cv2.setNumThreads(1)
from multiprocessing import Pool
R=sys.argv[1]+'/';ids=np.fromfile(R+'all.f32',np.float32).reshape(-1,289)[:,0].astype(int);clean=np.fromfile(R+'all.f32',np.float32).reshape(-1,289)[:,1:]
U,V=np.meshgrid((np.arange(48)+.5)/48,(np.arange(64)+.5)/64)
NOISE=np.random.default_rng(1).normal(0,3,(64,64,48,3))
SIZE=96
# Rohmerkmale wie describe() in lib/looks.js
def describe(s):
    r,g,b=s[...,0],s[...,1],s[...,2];l=.299*r+.587*g+.114*b;L=l.reshape(16,4,12,4).mean((1,3)).ravel();B=(b-l).reshape(8,8,6,8).mean((1,3)).ravel();Rr=(r-l).reshape(8,8,6,8).mean((1,3)).ravel()
    L=L-L.mean();L=L/np.sqrt((L**2).sum()+1);C=np.concatenate([B,Rr]);C=C-C.mean();C=.8*C/np.sqrt((C**2).sum()+1);return np.concatenate([L,C])
CUT=.35
def cover(s,q): # abgeschnitten, Finger oder andere Karte darüber
    k=q.integers(3)
    if k==0:
        e=q.integers(4);a=q.uniform(.06,.3);t=[U<a,U>1-a,V<a,V>1-a][e];s[t]=q.uniform(60,235)*np.array([1,q.uniform(.93,1),q.uniform(.85,1)])
    elif k==1:
        cx,cy=[(q.uniform(-.05,.12),q.uniform(.1,.95)),(q.uniform(.88,1.05),q.uniform(.1,.95)),(q.uniform(.1,.9),q.uniform(.92,1.08))][q.integers(3)];th=q.uniform(0,3.14);du,dv=(U-cx),(V-cy)*1.375;p=du*np.cos(th)+dv*np.sin(th);r=-du*np.sin(th)+dv*np.cos(th);t=(p/q.uniform(.15,.42))**2+(r/q.uniform(.07,.13))**2<1;s[t]=np.array([205,158,128])*q.uniform(.6,1.1)
    else:
        th=q.uniform(-.6,.6)+q.integers(4)*np.pi/2;o=q.uniform(.18,.42);t=(U-.5)*np.cos(th)+(V-.5)*np.sin(th)>o;s[t]=q.uniform(20,235,3)
    return s
def shot(im,q):
    f=im.astype(np.float32);f=cv2.GaussianBlur(f,(7,7),q.uniform(.2,1.1))
    a=q.normal(0,.025);z=q.uniform(.94,1.07);dx,dy=q.normal(0,.022,2);u=.03+.94*U-.5;v=.03+.94*V-.5;asp=132/96
    x=.5+dx+z*(u*np.cos(a)-v*asp*np.sin(a));y=.5+dy+z*(u*np.sin(a)/asp+v*np.cos(a));X=np.clip(x*96-.5,-6,101);Y=np.clip(y*132-.5,-8,139)
    s=cv2.remap(f,X.astype(np.float32),Y.astype(np.float32),cv2.INTER_LINEAR,borderMode=cv2.BORDER_REPLICATE)
    out=(x<0)|(x>1)|(y<0)|(y>1);s[out]=q.uniform(60,220)
    if q.random()<CUT:s=cover(s,q)
    d=q.uniform(.25,.75);w=np.clip(q.uniform(.6,1)+(V-.3)*q.uniform(-.2,.9)+(U-.5)*q.uniform(-.35,.35),.2,2)[...,None]
    s=s*d*w*np.array([1,q.uniform(.88,.99),q.uniform(.7,.98)])
    if q.random()<.5:s=s+q.uniform(5,30)*np.array([1,.97,.9])
    if q.random()<.45: # Spiegelung
        t=(U*np.cos(c:=q.uniform(0,3.14))+V*np.sin(c));p=q.uniform(t.min(),t.max());s=s+(np.exp(-((t-p)/q.uniform(.03,.16))**2)*q.uniform(25,110))[...,None]*q.uniform(.6,1.1,3)
    s=s+NOISE[q.integers(64)];return describe(np.clip(s,0,255).round())
def job(a):
    lo,hi,n,seed=a;q=np.random.default_rng(seed+lo);o=np.zeros((hi-lo,n,288),np.float32)
    for i in range(lo,hi):
        im=np.fromfile(R+f'{ids[i]}.rgba',np.uint8).reshape(132,96,4)[...,:3]
        for k in range(n):o[i-lo,k]=shot(im,q)
    return lo,o
if __name__=='__main__':
    n=6;N=len(ids);A=np.zeros((N,n,288),np.float32)
    with Pool(max(1,os.cpu_count()-1)) as p:
        for lo,o in p.imap_unordered(job,[(i,min(i+200,N),n,5) for i in range(0,N,200)]):A[lo:lo+len(o)]=o
    # Was sich zwischen Katalogbild und Aufnahme ändert, soll wenig zählen; was Karten unterscheidet, viel (lineare Diskriminanzanalyse).
    mean=clean.mean(0);D=(A-clean[:,None]).reshape(-1,288);within=D.T@D/len(D);between=np.cov(clean.T)
    inverse=np.linalg.inv(np.linalg.cholesky(within+.003*np.trace(within)/288*np.eye(288)));w,v=np.linalg.eigh(inverse@between@inverse.T);o=np.argsort(w)[::-1][:SIZE]
    axes=(v[:,o]*(w[o]/(1+w[o]))**.25).T@inverse;axes=(axes/np.abs(axes).max()).astype(np.float32)
    f=(clean-mean)@axes.T;f=np.clip(np.round(f/np.abs(f).max(1,keepdims=True)*127),-127,127).astype(np.int8)
    s=np.fromfile(R+'all.f32.symbols',np.float32).reshape(-1,289);types=s[:,0].astype(np.uint8);s=s[:,1:];s=np.round(s/np.abs(s).max(1,keepdims=True)*127).astype(np.int8)
    out=pathlib.Path(__file__).parent.parent/'data/looks.bin'
    out.write_bytes(np.array([N,SIZE,len(s)],np.uint32).tobytes()+mean.astype(np.float32).tobytes()+axes.tobytes()+ids.astype(np.uint32).tobytes()+f.tobytes()+types.tobytes()+s.tobytes())
    print(N,'Karten,',N*n,'Aufnahmen,',out.stat().st_size//1024,'KB. Danach CURVE in lib/looks.js prüfen.')
