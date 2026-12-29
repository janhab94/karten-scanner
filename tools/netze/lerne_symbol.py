# Trainiert data/setsign.onnx mit den Karten aus lade.py (Ordner t, liste.json). Aufruf: lerne_symbol.py <Sekunden> <Schritte>, danach onnx_symbol.py; sets.json wird data/signs.json
import json,os,sys,time,numpy as np,cv2;from multiprocessing import Pool
import daten_symbol as daten
L=[x for x in json.load(open('liste.json')) if os.path.exists('t/'+x[2]+'_'+x[1].replace('/','_')+'.jpg')]
S=sorted({x[0] for x in L});ix={s:i for i,s in enumerate(S)}
def lies(x):return cv2.imread('t/'+x[2]+'_'+x[1].replace('/','_')+'.jpg',0)
def batch(a):
    seed,ids=a;r=np.random.default_rng(seed);return np.stack([daten.aug(B[i],r) for i in ids]).astype(np.float16)
if __name__=='__main__':
    global B
    cv2.setNumThreads(1)
    with Pool(4) as p:B=p.map(lies,L,64)
    ok=[i for i,b in enumerate(B) if b is not None and b.shape==(825,600)];Y=np.array([ix[x[0]] for x in L]);r=np.random.default_rng(0)
    va=set(r.choice(ok,400,replace=False).tolist());tr=np.array([i for i in ok if i not in va]);va=np.array(sorted(va))
    cnt=np.bincount(Y[tr],minlength=len(S));w=1/np.sqrt(cnt[Y[tr]]);w/=w.sum()
    P=Pool(2)
    os.environ['XLA_FLAGS']='--xla_cpu_multi_thread_eigen=true'
    import jax,jax.numpy as jnp,optax,pickle
    def conv(x,w,b):return jax.lax.conv_general_dilated(x,w,(1,1),'SAME',dimension_numbers=('NHWC','OIHW','NHWC'))+b
    pool=lambda x:x.reshape(x.shape[0],x.shape[1]//2,2,x.shape[2]//2,2,x.shape[3]).max((2,4))
    ch=[1,16,32,48,64];k=jax.random.PRNGKey(1);he=lambda k,s,f:jax.random.normal(k,s)*np.sqrt(2/f)
    ks=jax.random.split(k,12);par={f'w{i}':he(ks[i],(ch[i+1],ch[i],3,3),ch[i]*9) for i in range(4)}|{f'b{i}':jnp.zeros(ch[i+1]) for i in range(4)}
    par|={'d':he(ks[5],(4,1024,40),1024),'db':jnp.zeros((4,40)),'o':he(ks[6],(160,len(S)),160)*.3,'ob':jnp.zeros(len(S))}
    def net(p,x,key=None):
        n=x.shape[0];h=x.reshape(n*4,64,64,1)
        for i in range(4):h=pool(jax.nn.relu(conv(h,p[f'w{i}'],p[f'b{i}'])))
        h=h.transpose(0,3,1,2).reshape(n,4,1024)
        if key is not None:h=h*jax.random.bernoulli(key,.75,h.shape)/.75
        h=jax.nn.relu(jnp.einsum('nfi,fio->nfo',h,p['d'])+p['db']).reshape(n,160)
        return h@p['o']+p['ob']
    dur=float(sys.argv[1]);N=int(sys.argv[2]);sched=optax.warmup_cosine_decay_schedule(1e-4,2e-3,200,N,2e-5);opt=optax.adamw(sched,weight_decay=3e-4)
    st=opt.init(par);n0=0
    if os.path.exists('stand.pkl') and len(sys.argv)>3:par,st,n0=pickle.load(open('stand.pkl','rb'))
    def loss(p,x,y,key):return optax.softmax_cross_entropy(net(p,x,key),optax.smooth_labels(jax.nn.one_hot(y,len(S)),.05)).mean()
    @jax.jit
    def step(p,s,x,y,key):
        l,g=jax.value_and_grad(loss)(p,x,y,key);u,s=opt.update(g,s,p);return optax.apply_updates(p,u),s,l
    f=jax.jit(net);vx=np.concatenate(P.map(batch,[(9000+i,v) for i,v in enumerate(np.array_split(va,8))])).astype(np.float32)
    t=time.time();m=[]
    def jobs():
        for n in range(n0,N):
            rr=np.random.default_rng(n+50);yield (n,rr.choice(tr,96,p=w))
    order=[x[1] for x in jobs()]
    from collections import deque
    def vorrat():
        q=deque();i=0
        while i<len(order) or q:
            while len(q)<8 and i<len(order):q.append(P.apply_async(batch,((n0+i,order[i]),)));i+=1
            yield q.popleft().get()
    for n,x in enumerate(vorrat(),n0):
        par,st,l=step(par,st,x.astype(np.float32),Y[order[n-n0]],jax.random.PRNGKey(n));m.append(float(l))
        if n%200==199 or n==n0+30 or n==N-1:
            o=np.asarray(f(par,vx));print(n+1,'%.0fs'%(time.time()-t),'Fehler %.3f'%np.mean(m),'Prüfkarten richtig %.3f'%(o.argmax(1)==Y[va]).mean(),flush=True);m=[];pickle.dump((jax.tree.map(np.asarray,par),st,n+1),open('stand.pkl','wb'));json.dump(S,open('sets.json','w'))
        if time.time()-t>dur:break
    P.terminate()
