# Trainiert data/edge.onnx. KARTEN: Ordner mit Kartenbildern (lade.py), GRUND: Foto eines Untergrunds. Aufruf: lerne_lage.py <Schritte>, danach onnx_lage.py
import json,os,sys,time,glob,numpy as np,cv2;from multiprocessing import Pool;from collections import deque
import szene
F=sorted(glob.glob(os.environ['KARTEN']+'/*.jpg'))
def lies(f):k=cv2.imread(f);return None if k is None else cv2.resize(k,(szene.CW,szene.CH),interpolation=cv2.INTER_AREA)
def batch(a):
    seed,n=a;r=np.random.default_rng(seed);o=[x for _ in range(n//4) for x in szene.viele([B[i] for i in r.integers(0,len(B),5)],BG,r)];return np.stack([x[0] for x in o]),np.stack([x[1] for x in o])
if __name__=='__main__':
    cv2.setNumThreads(1);BG=cv2.imread(os.environ['GRUND'])
    if '-bild' in sys.argv:
        B=[lies(f) for f in F[::60]];x,y=batch((3,12));v=szene.auge_ecken();o=[]
        for a,b in zip(x,y):
            i=np.clip(a.astype(np.float32)*50+120,0,255).astype(np.uint8);i=cv2.resize(i,None,fx=2.5,fy=2.5);q=(v+b*[szene.W/(1+2*szene.M),szene.H/(1.397+2*szene.M)])*2.5;cv2.polylines(i,[np.int32(q)],True,(0,255,0),1);o.append(i)
        cv2.imwrite('szenen.png',np.vstack([np.hstack(o[:6]),np.hstack(o[6:])]));t=time.time();batch((5,60));print((time.time()-t)/60*1000,'ms je Bild');sys.exit()
    with Pool(4) as p:B=[b for b in p.imap(lies,F,64) if b is not None]
    P=Pool(3);import jax,jax.numpy as jnp,optax,pickle
    N=int(sys.argv[1]);ch=[3,16,32,48,64,96];L=len(ch)-1;ks=jax.random.split(jax.random.PRNGKey(1),12);he=lambda k,s,f:jax.random.normal(k,s)*np.sqrt(2/f)
    par={f'w{i}':he(ks[i],(ch[i+1],ch[i],3,3),ch[i]*9) for i in range(L)}|{f'b{i}':jnp.zeros(ch[i+1]) for i in range(L)}|{'d':he(ks[8],(1152,128),1152),'db':jnp.zeros(128),'o':he(ks[9],(128,8),128)*.05,'ob':jnp.zeros(8)}
    pool=lambda x:x.reshape(x.shape[0],x.shape[1]//2,2,x.shape[2]//2,2,x.shape[3]).max((2,4))
    def net(p,h):
        for i in range(L):h=pool(jax.nn.relu(jax.lax.conv_general_dilated(h,p[f'w{i}'],(1,1),'SAME',dimension_numbers=('NHWC','OIHW','NHWC'))+p[f'b{i}']))
        h=h.transpose(0,3,1,2).reshape(h.shape[0],-1);return jax.nn.relu(h@p['d']+p['db'])@p['o']+p['ob']
    opt=optax.adamw(optax.warmup_cosine_decay_schedule(1e-4,1.5e-3,200,N,1e-5),weight_decay=1e-4);st=opt.init(par)
    loss=lambda p,x,y:(jnp.sqrt((net(p,x)-y)**2+1e-4)-1e-2).mean()
    @jax.jit
    def step(p,s,x,y):
        l,g=jax.value_and_grad(loss)(p,x,y);u,s=opt.update(g,s,p);return optax.apply_updates(p,u),s,l
    f=jax.jit(net);V=P.map(batch,[(10**6+i,64) for i in range(6)]);vx=np.concatenate([v[0] for v in V]).astype(np.float32);vy=np.concatenate([v[1] for v in V]).reshape(-1,8)
    er=lambda o:np.linalg.norm((o-vy).reshape(-1,4,2),axis=2).max(1)*600
    e0=er(np.zeros_like(vy));print('vorher: mittel %.0f, unter 15: %.0f%%'%(np.median(e0),100*(e0<15).mean()),flush=True);t=time.time();m=[];q=deque()
    for n in range(N):
        while len(q)<8:q.append(P.apply_async(batch,((n*10+len(q)+7*n,64),)))
        x,y=q.popleft().get();par,st,l=step(par,st,x.astype(np.float32),y.reshape(-1,8));m.append(float(l))
        if n%200==199 or n==N-1 or n==20:
            e=er(np.asarray(f(par,vx)));print(n+1,'%.0fs'%(time.time()-t),'Verlust %.4f'%np.mean(m),'schlechteste Ecke: mittel %.1f, unter 15: %.0f%%'%(np.median(e),100*(e<15).mean()),flush=True);m=[];pickle.dump(jax.tree.map(np.asarray,par),open('netz.pkl','wb'))
    P.terminate()
