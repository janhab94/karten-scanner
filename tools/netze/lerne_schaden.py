# Trainiert data/damage.onnx. Aufruf: lerne_schaden.py <Schritte gesamt> <Name> <Sekunden> [Vorlage.pkl]; setzt bei <Name>.stand fort, danach onnx_schaden.py. Zuletzt zwei Runden: 1.900 und 5.000 Schritte
import os,sys,time,pickle,itertools,numpy as np,cv2
from multiprocessing import Pool;from collections import deque
def arbeit(a):
    from szene_schaden import muster,LERN,PRUEF,ECHT;seed,n,art=a;cv2.setNumThreads(1);r=np.random.default_rng(seed);X=[];Y=[]
    for _ in range(n):
        f,b,y=muster(r,PRUEF if art else LERN,[] if art else ECHT);e=eingang(f,b).astype(np.float16)
        for _ in range(1 if art else 2):
            oy,ox=(int(r.integers(0,3))*8,int(r.integers(0,3))*8) if not art else (0,0)
            for i in(0,1):
                for j in(0,1):
                    y0=min(i*(BH//2)+(oy if not i else -oy),BH//2);x0=min(j*240+(ox if not j else -ox),240);X.append(e[y0:y0+328,x0:x0+240]);Y.append(y[y0//8:y0//8+41,x0//8:x0//8+30])
    return np.stack(X),np.stack(Y).astype(np.int8)
from szene_schaden import *
import jax,jax.numpy as jnp
PLAN=[('a',6,16,5,2,1),('b',16,24,3,1,1),('c',24,40,3,2,1),('d',40,40,3,1,1),('e',40,64,3,2,1),('f',64,64,3,1,1),('g',64,64,3,1,2),('h',64,64,3,1,4),('i',64,64,3,1,8)]
def anfang():
    ks=jax.random.split(jax.random.PRNGKey(2),20);p={}
    for (n,i,o,k,s,d),q in zip(PLAN,ks):
        p['w'+n]=jax.random.normal(q,(o,i,k,k))*np.sqrt(2/(i*k*k))*(.3 if n in'ghi' else 1);p['b'+n]=jnp.zeros(o)
    p['wz']=jax.random.normal(ks[15],(3,64,1,1))*.02;p['bz']=jnp.full(3,-3.);return p
def netz(p,h):
    def c(h,n,s,d,k):
        q=d*(k//2);return jax.lax.conv_general_dilated(h,p['w'+n],(s,s),[(q,q)]*2,rhs_dilation=(d,d),dimension_numbers=('NHWC','OIHW','NHWC'))+p['b'+n]
    for n,i,o,k,s,d in PLAN:
        z=jax.nn.relu(c(h,n,s,d,k));h=h+z if n in'dfghi' else z
    return c(h,'z',1,1,1)
def ap(s,y):
    o=np.argsort(-s);y=y[o];tp=np.cumsum(y);return float((tp/np.arange(1,len(y)+1)*y).sum()/max(1,y.sum()))
if __name__=='__main__':
    N=int(sys.argv[1]);name=sys.argv[2];T=float(sys.argv[3]);t0=time.time();P=Pool(3);import optax
    opt=optax.chain(optax.clip_by_global_norm(1.),optax.adamw(optax.warmup_cosine_decay_schedule(1e-4,1.6e-3 if len(sys.argv)<5 else 8e-4,200,N,1e-5),weight_decay=1e-4));G=jnp.float32([3.,3.,3.])
    if os.path.exists(name+'.stand'):n0,par,st,ema,off=pickle.load(open(name+'.stand','rb'))
    else:
        par=anfang() if len(sys.argv)<5 else jax.tree.map(jnp.asarray,pickle.load(open(sys.argv[4],'rb')));st=opt.init(par);ema=par;n0=0;off=0 if len(sys.argv)<5 else 5*10**7
    if n0>=N:sys.exit(3)
    def loss(p,x,y):
        l=netz(p,x);t=(y>0)*1.;b=jnp.maximum(l,0)-l*t+jnp.log1p(jnp.exp(-jnp.abs(l)));q=jax.nn.sigmoid(l);b=b*(1+(G-1)*t)*(jnp.abs(t-q)**1.);return (b*(y>=0)).sum()/((y>0).sum()+50.)
    @jax.jit
    def step(p,s,e,x,y):
        l,g=jax.value_and_grad(loss)(p,x,y);u,s=opt.update(g,s,p);p=optax.apply_updates(p,u);return p,s,jax.tree.map(lambda a,b:a*.995+b*.005,e,p),l
    m=[];q=deque();Z=itertools.count(n0+off);n=n0
    while n<N and time.time()-t0<T:
        while len(q)<8:q.append(P.apply_async(arbeit,((next(Z),2,0),)))
        x,y=q.popleft().get();par,st,ema,l=step(par,st,ema,x.astype(np.float32),y);m.append(float(l));n+=1
        if n==200:ema=par
    pickle.dump((n,*[jax.tree.map(np.asarray,a) for a in(par,st,ema)],off),open(name+'.tmp','wb'));os.replace(name+'.tmp',name+'.stand');pickle.dump(jax.tree.map(np.asarray,ema),open(name+'.pkl','wb'));o=''
    if n//1000!=n0//1000 or n==N:
        f=jax.jit(netz);V=P.map(arbeit,[(10**9+i,8,1) for i in range(9)]);s=np.concatenate([np.asarray(f(ema,v[0].astype(np.float32))) for v in V]);yy=np.concatenate([v[1] for v in V]);o='AP '+' '.join('%.3f'%ap(s[...,a][yy[...,a]>=0],(yy[...,a]>0)[yy[...,a]>=0]) for a in range(3))
    print(n,'%.0fs'%(time.time()-t0),'Verlust %.3f'%np.mean(m),o,flush=True);P.terminate()
