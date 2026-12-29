#!/usr/bin/env python3
"""Trainiert das kleine Netz für das Symbol der Basis-Energien (data/symbol.bin). Aufruf: train-symbol.py <Arbeitsordner von build-looks.py>"""
import os;os.environ['OPENBLAS_NUM_THREADS']='4'
import numpy as np,json,cv2,pathlib,re,sys
cv2.setNumThreads(1);R=sys.argv[1]+'/';HERE=pathlib.Path(__file__).parent.parent;C=json.load(open(HERE/'data/catalog.json'))
KINDS=['pflanzen?|grass|基本草','feuer|fire|基本炎','wasser|water|基本水','elektro|lightning|基本雷','psycho|psychic|基本超','kampf|fighting|基本闘','finsternis|darkness|基本悪','metall|metal|基本鋼','feen|fairy|基本フェアリー']
E=[(i,t,C['sets'][x[0]][0]) for i,x in enumerate(C['cards']) for t,p in enumerate(KINDS) if os.path.exists(R+f'{i}.rgba') and any(re.match(r'^(Basis-)?('+p+r')-?\s?(energie|energy|エネルギー)\*?$',n,re.I) for n in x[3])];E=[e for e in E if e[2]!='tk-sm-r']
im=[np.fromfile(R+f'{e[0]}.rgba',np.uint8).reshape(132,96,4)[...,:3].astype(np.float32) for e in E];y=np.array([e[1] for e in E]);K=20
U,V=np.meshgrid((np.arange(K*2)+.5)/(K*2),(np.arange(K*2)+.5)/(K*2));A=[.2,.27,.8,.73]
def feat(s): # K×K×3, unabhängig von Helligkeit und Kontrast
    s=s.reshape(K,2,K,2,3).mean((1,3));l=s@np.array([.299,.587,.114]);m=l.mean();d=np.sqrt(((l-m)**2).mean())+2;c=np.stack([(s[...,2]-l),(s[...,0]-l)],-1).reshape(K//4,4,K//4,4,2).mean((1,3));return np.concatenate([((l-m)/d).ravel(),(c/(m+5)*2).ravel()]).astype(np.float32)
def shot(f,q,hard=1):
    f=cv2.GaussianBlur(f,(7,7),q.uniform(.2,1.2));a=q.normal(0,.035);z=q.uniform(.86,1.14);dx,dy=q.normal(0,.045,2);u=A[0]+(A[2]-A[0])*U-.5;v=A[1]+(A[3]-A[1])*V-.5;r=132/96
    x=.5+dx+z*(u*np.cos(a)-v*r*np.sin(a));yy=.5+dy+z*(u*np.sin(a)/r+v*np.cos(a));s=cv2.remap(f,(x*96-.5).astype(np.float32),(yy*132-.5).astype(np.float32),cv2.INTER_LINEAR,borderMode=cv2.BORDER_REPLICATE)
    if q.random()<.35: # Farbe schwächer oder kräftiger: neue Motive sind blasser als die goldenen
        l=(s@np.array([.299,.587,.114]))[...,None];s=l+(s-l)*q.uniform(.45,1.15)
    s=s*q.uniform(.2,.8)*np.clip(q.uniform(.6,1)+(V-.5)*q.uniform(-.4,.8)+(U-.5)*q.uniform(-.4,.4),.2,2)[...,None]*np.array([1,q.uniform(.8,1.03),q.uniform(.5,1.02)])
    if q.random()<.3: # Farbe ist im warmen Licht unzuverlässig: manchmal muss die Form allein genügen
        l=(s@np.array([.299,.587,.114]))[...,None];s=l*np.array([1,q.uniform(.85,1),q.uniform(.6,1)])+(s-l)*q.uniform(0,.3)
    if q.random()<.5:s=s+q.uniform(3,30)*np.array([1,.97,.9])
    if q.random()<.45:
        t=U*np.cos(c:=q.uniform(0,3.14))+V*np.sin(c);p=q.uniform(t.min(),t.max());s=s+(np.exp(-((t-p)/q.uniform(.04,.2))**2)*q.uniform(20,110))[...,None]*q.uniform(.6,1.1,3)
    return feat(np.clip(s+q.normal(0,4,s.shape),0,255))
def make(idx,n,seed):
    q=np.random.default_rng(seed);w=1/np.bincount(y[idx],minlength=9)[y[idx]];w=w*np.array([3 if E[i][2].startswith(('sv','SV','swsh','S8','S12')) else 1 for i in idx]);p=q.choice(idx,n,p=w/w.sum());return np.stack([shot(im[i],q) for i in p]),y[p]
def train(X,Y,H=48,ep=14,seed=0):
    q=np.random.default_rng(seed);D=X.shape[1];W=[q.normal(0,1/np.sqrt(D),(D,H)),np.zeros(H),q.normal(0,1/np.sqrt(H),(H,9)),np.zeros(9)];W=[w.astype(np.float32) for w in W];m=[np.zeros_like(w) for w in W];v=[np.zeros_like(w) for w in W];t=0
    for e in range(ep):
        o=q.permutation(len(X));lr=2e-3*(1-e/ep)+1e-4
        for i in range(0,len(X)-127,128):
            b=o[i:i+128];x=X[b];h=np.maximum(0,x@W[0]+W[1]);d=h*(q.random(h.shape)<.8)/.8;z=d@W[2]+W[3];z-=z.max(1,keepdims=True);p=np.exp(z);p/=p.sum(1,keepdims=True);T=np.full(p.shape,.05/9,np.float32);T[np.arange(len(b)),Y[b]]+=.95;g=(p-T)/len(b);gh=(g@W[2].T)*(d>0)/.8
            G=[x.T@gh+2e-4*W[0],gh.sum(0),d.T@g+2e-4*W[2],g.sum(0)];t+=1
            for k in range(4):m[k]=.9*m[k]+.1*G[k];v[k]=.999*v[k]+.001*G[k]**2;W[k]-=lr*(m[k]/(1-.9**t)/(np.sqrt(v[k]/(1-.999**t))+1e-8)).astype(np.float32)
    return W
def prob(W,X):z=np.maximum(0,X@W[0]+W[1])@W[2]+W[3];z-=z.max(1,keepdims=True);p=np.exp(z);return p/p.sum(1,keepdims=True)
if __name__=='__main__':
    from multiprocessing import Pool
    sets=sorted({e[2] for e in E});q=np.random.default_rng(4);hold=set(q.choice(sets,len(sets)//4,replace=False));a=np.array([i for i,e in enumerate(E) if e[2] not in hold]);b=np.array([i for i,e in enumerate(E) if e[2] in hold]);al=np.arange(len(E))
    with Pool(4) as p:
        r=p.starmap(make,[(al,20000,s) for s in range(7,15)]+[(a,20000,s) for s in range(20,28)]+[(b,3000,s) for s in (30,31)])
    j=lambda r:(np.concatenate([x for x,_ in r]),np.concatenate([y for _,y in r]))
    X2,Y2=j(r[16:]);W=train(*j(r[8:16]),H=64,ep=10);p=prob(W,X2);k=p.argmax(1);s=p.max(1);print('fremde Sets: richtig',(k==Y2).mean().round(3),'sicher>.6',(s>.6).mean().round(3),'davon falsch',((k!=Y2)&(s>.6)).mean().round(4),flush=True)
    W=train(*j(r[:8]),H=64,ep=10);a=np.abs(W[0]).max()/127;b=np.abs(W[2]).max()/127
    (HERE/'data/symbol.bin').write_bytes(np.array(W[0].shape,np.uint32).tobytes()+np.array([a,b],np.float32).tobytes()+W[1].astype(np.float32).tobytes()+W[3].astype(np.float32).tobytes()+np.round(W[0]/a).astype(np.int8).tobytes()+np.round(W[2]/b).astype(np.int8).tobytes())
