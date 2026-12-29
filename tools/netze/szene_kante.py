# Wie szene.py, dazu vergrößerte Streifen je Kartenkante mit dem Abstand der wahren Kante
import cv2,numpy as np
W,H=96,128;M=.16 # Ausschnitt: vermutete Karte plus 16 % Rand der Breite
CW,CH=450,628
Q=np.float32([[0,0],[CW,0],[CW,CH],[0,CH]])
def maske():
    m=np.zeros((CH,CW),np.uint8);r=int(CW*.045);cv2.rectangle(m,(r,0),(CW-r,CH),255,-1);cv2.rectangle(m,(0,r),(CW,CH-r),255,-1)
    for x,y in((r,r),(CW-r-1,r),(r,CH-r-1),(CW-r-1,CH-r-1)):cv2.circle(m,(x,y),r,255,-1)
    return m
MK=maske()
def lage(cx,cy,w,a,r,pers=.006):
    c,s=np.cos(a),np.sin(a);h=w*88/63;p=np.array([[-w/2,-h/2],[w/2,-h/2],[w/2,h/2],[-w/2,h/2]]);return (p@np.array([[c,s],[-s,c]])+[cx,cy]+r.normal(0,pers*w,(4,2))).astype(np.float32)
def auge(q):
    "Eingang -> Bild: Rechteck mit Rand um das vermutete Viereck"
    a=np.float32([[M/(1+2*M)*W,M/(1.397+2*M)*H],[(1+M)/(1+2*M)*W,M/(1.397+2*M)*H],[(1+M)/(1+2*M)*W,(1.397+M)/(1.397+2*M)*H],[M/(1+2*M)*W,(1.397+M)/(1.397+2*M)*H]]);return cv2.getPerspectiveTransform(a,q.astype(np.float32))
def szene(karten,bg,r):
    B=640;HB=860;s=np.zeros((HB,B,3),np.float32)
    u=r.random()
    if u<.4:
        y,x=r.integers(0,bg.shape[0]-HB//2),r.integers(0,bg.shape[1]-B//2);s[:]=cv2.resize(bg[y:y+HB//2,x:x+B//2],(B,HB))*r.uniform(.6,1.4)
    else:
        s[:]=r.uniform(10,230)*r.uniform(.8,1.1,3)
        if u<.7:s+=cv2.resize(r.normal(0,1,(r.integers(3,40),r.integers(3,40),3)).astype(np.float32),(B,HB))*r.uniform(3,35)
    w=r.uniform(400,480);cx,cy=B/2+r.normal(0,15),HB/2+r.normal(0,15);n=int(r.choice([0,1,2,3],p=[.25,.2,.4,.15]));ec=None
    for k in range(n+1):
        last=k==n;q=lage(cx+(0 if last else r.normal(0,.028*w)),cy+(0 if last else r.normal(-.015*w,.032*w)),w*r.uniform(.985,1.015),r.normal(0,.03 if r.random()<.85 else .09),r)
        T=cv2.getPerspectiveTransform(Q,q);c=karten[k];m=cv2.warpPerspective(MK,T,(B,HB),flags=cv2.INTER_LINEAR).astype(np.float32)/255;i=cv2.warpPerspective(c,T,(B,HB),flags=cv2.INTER_LINEAR,borderMode=cv2.BORDER_REPLICATE)
        sh=cv2.GaussianBlur(np.roll(m,int(r.integers(0,4)),0),(0,0),r.uniform(1,8))*r.uniform(0,.6);s*=(1-sh)[...,None];s=s*(1-m[...,None])+i*m[...,None];ec=q
    if r.random()<.25: # Hülle
        T=cv2.getPerspectiveTransform(Q,lage(*ec.mean(0),w*r.uniform(1.03,1.1),r.normal(0,.03),r));m=cv2.warpPerspective(MK,T,(B,HB))/255.;s=s*(1-.08*m[...,None])+190*.08*m[...,None];e=np.abs(cv2.Laplacian(m.astype(np.float32),-1))[...,None];s=s*(1-.5*np.clip(e,0,1))+210*.5*np.clip(e,0,1)
    u=r.random()
    if u<.15: # Finger
        p=ec[r.integers(4)]*.5+ec[r.integers(4)]*.5;cv2.ellipse(s,(int(p[0]),int(p[1])),(int(w*r.uniform(.15,.4)),int(w*r.uniform(.06,.12))),float(r.uniform(0,180)),0,360,(130*r.uniform(.6,1.2),160*r.uniform(.6,1.2),214*r.uniform(.7,1.2)),-1)
    elif u<.27: # abgedeckter Rand
        x=r.uniform(.05,.2);k=r.integers(4);a,b=ec[k],ec[(k+1)%4];c=ec[(k+3)%4]-a;d=ec[(k+2)%4]-b;cv2.fillPoly(s,[np.int32([a-c*.5,b-d*.5,b+d*x,a+c*x])],tuple(float(v) for v in r.uniform(20,220)*r.uniform(.85,1.1,3)))
    elif u<.35 and len(karten)>n+1:
        T=cv2.getPerspectiveTransform(Q,lage(cx+w*r.choice([-.65,.65]),cy+w*.85*r.choice([-1,1]),w,r.normal(0,.3),r));m=cv2.warpPerspective(MK,T,(B,HB))/255.;s=s*(1-m[...,None])+cv2.warpPerspective(karten[n+1],T,(B,HB),borderMode=cv2.BORDER_REPLICATE)*m[...,None]
    g=np.linspace(-1,1,HB,dtype=np.float32)[:,None,None];h=np.linspace(-1,1,B,dtype=np.float32)[None,:,None]
    s*=(1+r.normal(0,.2)*g+r.normal(0,.2)*h)*r.uniform(.3,1.1)*np.float32(r.uniform(.8,1.1,3))
    if r.random()<.3:
        a=r.uniform(-1,1);d=np.abs(g*HB/2+a*h*B/2-r.uniform(-HB/2,HB/2));s+=np.exp(-(d/r.uniform(5,30))**2)*r.uniform(40,180)
    return s,ec,w

LX,LY=128,64;REICH=.1 # Streifen je Kante: Länge x Tiefe; Tiefe +-10 % der Kartenbreite
def kante(q,k):
    "Streifen -> Bild. x laeuft von Ecke k zu k+1, y von innen nach aussen; vier Stuetzpunkte"
    a,b=q[k].astype(np.float64),q[(k+1)%4].astype(np.float64);w=np.linalg.norm(q[1]-q[0]);e=(b-a)/np.linalg.norm(b-a);n=np.array([e[1],-e[0]]);d=REICH*w
    return a,b,e,n,w,cv2.getPerspectiveTransform(np.float32([[0,0],[LX,0],[LX,LY],[0,LY]]),np.float32([a-n*d,b-n*d,b+n*d,a+n*d]))
def viele(karten,bg,r,n=4):
    s,ec,w=szene(karten,bg,r);o=[];s=cv2.GaussianBlur(np.clip(s,0,255),(0,0),r.uniform(.3,1.4));s=s+r.normal(0,r.uniform(1,7),s.shape).astype(np.float32);ec=ec.astype(np.float64)
    for _ in range(n):
        g=.03 if r.random()<.55 else .01;q=ec+r.normal(0,g*.7*w,2)+r.normal(0,g*.8*w,(4,2))
        for k in range(4):
            a,b,e,nn,wq,T=kante(q,k);x=cv2.warpPerspective(s,T@np.diag([.5,.5,1]),(2*LX,2*LY),flags=cv2.INTER_LINEAR|cv2.WARP_INVERSE_MAP,borderMode=cv2.BORDER_REPLICATE);x=cv2.resize(x,(LX,LY),interpolation=cv2.INTER_AREA)
            A,Bc=ec[k],ec[(k+1)%4];ee=Bc-A # Abstand der wahren Kante an beiden Enden, nach aussen positiv
            off=[]
            for p in(a,b):
                t=np.linalg.solve(np.array([ee,-nn]).T,p-A);off.append(t[1]/wq/REICH)
            o.append((((x-x.mean())/(x.std()+3)).astype(np.float16),np.eye(4)[k].astype(np.float32),np.float32(np.clip(off,-1.5,1.5))))
    return o
