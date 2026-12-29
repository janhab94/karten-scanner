# Vier Ausschnitte je Karte, an denen das Set-Symbol sitzt, mit künstlichen Störungen
import cv2,numpy as np,json,os
F=[(556,457),(553,744),(556,787),(56,785)];R=44;K=64
def norm(w):
    w=w.astype(np.float32);m=w.mean((-1,-2),keepdims=True);s=w.std((-1,-2),keepdims=True);return (w-m)/(s+3)
def fenster(k,H=None):
    "k: grau 600x825; H bildet Kartenkoordinaten auf Bild ab"
    o=[]
    for cx,cy in F:
        s=2*R/K;A=np.array([[s,0,cx-R+s/2-.5],[0,s,cy-R+s/2-.5],[0,0,1]],np.float64)
        M=A if H is None else H@A
        o.append(cv2.warpPerspective(k,M,(K,K),flags=cv2.INTER_LINEAR|cv2.WARP_INVERSE_MAP,borderMode=cv2.BORDER_REPLICATE))
    return np.stack(o)
C=np.float32([[0,0],[600,0],[600,825],[0,825]])
def aug(k,r):
    j=C+r.normal(0,1,(4,2)).astype(np.float32)*4.5+r.normal(0,1,(1,2)).astype(np.float32)*4.5
    H=cv2.getPerspectiveTransform(C,j.astype(np.float32));w=fenster(k,H).astype(np.float32)
    sb=r.uniform(.3,1.7)
    for i in range(4):
        v=w[i]
        if r.random()<.15: # Bewegung
            n=int(r.integers(2,5));kk=np.zeros((n,n),np.float32);kk[n//2]=1/n;v=cv2.filter2D(v,-1,cv2.warpAffine(kk,cv2.getRotationMatrix2D((n/2-.5,n/2-.5),float(r.uniform(0,180)),1),(n,n))+1e-6)
        v=cv2.GaussianBlur(v,(0,0),sb)
        g=np.linspace(-1,1,K,dtype=np.float32);a,b=r.normal(0,.12,2);v=v*(1+a*g[None]+b*g[:,None])*r.uniform(.3,1.1)+r.uniform(0,60)
        if r.random()<.15:
            x=r.uniform(0,K);an=r.uniform(-1,1);d=np.abs(g[None]*32+32+an*(g[:,None]*32)-x);v=v+np.exp(-(d/r.uniform(3,10))**2)*r.uniform(30,150)
        if r.random()<.1:
            x,y=r.integers(0,K,2);v[y:y+int(r.integers(5,30)),x:x+int(r.integers(5,30))]=r.uniform(20,220)
        v=np.clip(v,0,255)
        if r.random()<.3:v=v**r.uniform(.7,1.4)
        w[i]=v+r.normal(0,r.uniform(1,7)*(v.mean()/128+.2),v.shape)
    if r.random()<.2:w[int(r.integers(4))]=r.uniform(20,200)+r.normal(0,5,(K,K)) # verdeckt
    return norm(w)
