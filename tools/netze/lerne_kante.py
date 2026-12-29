# Trainiert data/side.onnx. KARTEN und GRUND wie in lerne_lage.py. Aufruf: lerne_kante.py <Schritte>, danach onnx_kante.py
import json,os,sys,time,glob,numpy as np,cv2;from multiprocessing import Pool;from collections import deque
import szene_kante as szene
F=sorted(glob.glob(os.environ['KARTEN']+'/*.jpg'))
def lies(f):k=cv2.imread(f);return None if k is None else cv2.resize(k,(szene.CW,szene.CH),interpolation=cv2.INTER_AREA)
def batch(a):
    seed,n=a;r=np.random.default_rng(seed);o=[x for _ in range(n//16) for x in szene.viele([B[i] for i in r.integers(0,len(B),5)],BG,r)];return np.stack([x[0] for x in o]),np.stack([x[1] for x in o]),np.stack([x[2] for x in o])
if __name__=='__main__':
    cv2.setNumThreads(1);BG=cv2.imread(os.environ['GRUND'])
    if '-bild' in sys.argv:
        B=[lies(f) for f in F[::60]];x,h,y=batch((3,16*6));o=[]
        for a,d in zip(x,y):
            i=np.clip(a.astype(np.float32)*50+120,0,255).astype(np.uint8);i=cv2.resize(i,None,fx=2,fy=2);cv2.line(i,(0,int((d[0]+1)*64)),(256,int((d[1]+1)*64)),(0,255,0),1);o.append(np.pad(i,((2,2),(2,2),(0,0))))
        cv2.imwrite('kanten.png',np.vstack([np.hstack(o[j*16+0:j*16+4]) for j in range(6)]));t=time.time();batch((5,160));print((time.time()-t)/10*1000,'ms je Szene');sys.exit()
    with Pool(4) as p:B=[b for b in p.imap(lies,F,64) if b is not None]
    P=Pool(3);import jax,jax.numpy as jnp,optax,pickle
    N=int(sys.argv[1]);ch=[3,16,32,48,64,96];L=len(ch)-1;ks=jax.random.split(jax.random.PRNGKey(1),12);he=lambda k,s,f:jax.random.normal(k,s)*np.sqrt(2/f)
    par={f'w{i}':he(ks[i],(ch[i+1],ch[i],3,3),ch[i]*9) for i in range(L)}|{f'b{i}':jnp.zeros(ch[i+1]) for i in range(L)}|{'d':he(ks[8],(2*4*96+4,128),772),'db':jnp.zeros(128),'o':he(ks[9],(128,2),128)*.05,'ob':jnp.zeros(2)}
    pool=lambda x:x.reshape(x.shape[0],x.shape[1]//2,2,x.shape[2]//2,2,x.shape[3]).max((2,4))
    def net(p,h,k):
        for i in range(L):h=pool(jax.nn.relu(jax.lax.conv_general_dilated(h,p[f'w{i}'],(1,1),'SAME',dimension_numbers=('NHWC','OIHW','NHWC'))+p[f'b{i}']))
        h=jnp.concatenate([h.transpose(0,3,1,2).reshape(h.shape[0],-1),k],1);return jax.nn.relu(h@p['d']+p['db'])@p['o']+p['ob']
    opt=optax.adamw(optax.warmup_cosine_decay_schedule(1e-4,1.5e-3,200,N,1e-5),weight_decay=1e-4);st=opt.init(par)
    loss=lambda p,x,k,y:(jnp.sqrt((net(p,x,k)-y)**2+1e-4)-1e-2).mean()
    @jax.jit
    def step(p,s,x,k,y):
        l,g=jax.value_and_grad(loss)(p,x,k,y);u,s=opt.update(g,s,p);return optax.apply_updates(p,u),s,l
    f=jax.jit(net);V=P.map(batch,[(10**6+i,192) for i in range(6)]);vx=np.concatenate([v[0] for v in V]).astype(np.float32);vk=np.concatenate([v[1] for v in V]);vy=np.concatenate([v[2] for v in V])
    er=lambda o:np.abs(o-vy).max(1)*60
    e0=er(np.zeros_like(vy));print('vorher: mittel %.0f, unter 8: %.0f%%'%(np.median(e0),100*(e0<8).mean()),flush=True);t=time.time();m=[];q=deque();import itertools;Z=itertools.count()
    for n in range(N):
        while len(q)<8:q.append(P.apply_async(batch,((next(Z),128),)))
        x,k,y=q.popleft().get();par,st,l=step(par,st,x.astype(np.float32),k,y);m.append(float(l))
        if n%200==199 or n==N-1 or n==20:
            e=er(np.asarray(f(par,vx,vk)));print(n+1,'%.0fs'%(time.time()-t),'Verlust %.4f'%np.mean(m),'schlechteres Kantenende: mittel %.1f, unter 8: %.0f%%'%(np.median(e),100*(e<8).mean()),flush=True);m=[];pickle.dump(jax.tree.map(np.asarray,par),open('netz2.pkl','wb'))
    P.terminate()
