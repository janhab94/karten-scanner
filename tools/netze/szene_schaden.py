# Aufnahmen mit nachgemalten Schäden für lerne_schaden.py: Foto und Originalbild liegen genau aufeinander, dazu je Feld (8 × 8 Punkte, rund 1,1 mm) das Ziel für weiß, Fleck, Linie
# Die Vorbereitung bis `eingang` muss genau zu lib/damage.js passen
import glob,os,cv2,numpy as np
BW,BH,R,KW,KH=480,656,16,448,624
def karte(x0=R,y0=R,w=KW,h=KH,r=21,soft=False):
    s=4 if soft else 1;m=np.zeros((BH*s,BW*s),np.uint8);x0,y0,w,h,r=[int(round(v*s)) for v in(x0,y0,w,h,r)]
    cv2.rectangle(m,(x0+r,y0),(x0+w-r,y0+h),255,-1);cv2.rectangle(m,(x0,y0+r),(x0+w,y0+h-r),255,-1)
    for x,y in((x0+r,y0+r),(x0+w-r,y0+r),(x0+r,y0+h-r),(x0+w-r,y0+h-r)):cv2.circle(m,(x,y),r,255,-1)
    return cv2.resize(m,(BW,BH),interpolation=cv2.INTER_AREA).astype(np.float32)/255 if soft else (m>0).astype(np.float32)
MK=karte();INN=cv2.erode(MK,np.ones((9,9)))
def block(a):return a.reshape(BH//8,8,BW//8,8,-1).mean((1,3))
def weich(a):
    for _ in range(2):a=cv2.blur(a,(11,11),borderType=cv2.BORDER_CONSTANT)
    return a
W8=weich(block(INN))
def licht(f,r):
    "Verstaerkung je Kanal, die das Foto grossflaechig an das Original angleicht"
    a=weich(block(f*INN[...,None]));b=weich(block(r*INN[...,None]));w=W8[...,None]+1e-6
    return cv2.resize(np.clip((b/w+6)/(a/w+6),.25,12).astype(np.float32),(BW,BH),interpolation=cv2.INTER_LINEAR)
def eingang(f,r):
    f=f.astype(np.float32);r=r.astype(np.float32);g=licht(f,r);n=np.clip(f*g,0,383)
    return np.concatenate([n/128-1,np.where(MK[...,None]>0,r/128-1,-2)],2).astype(np.float32)
K=8 # ein Feld der Ausgabe = 8 Punkte, rund 1,1 mm
ART=('weiss','fleck','linie')
def rauschen(r,h,w,z):
    a=r.normal(0,1,(max(2,int(h/z)+2),max(2,int(w/z)+2))).astype(np.float32);return cv2.resize(a,(w,h),interpolation=cv2.INTER_CUBIC)
def lagefeld(m): # Abstand zum Kartenrand nach innen
    return cv2.distanceTransform((m>.5).astype(np.uint8),cv2.DIST_L2,5)
def rand_weiss(r,ph,ab,stark):
    "abgeriebene Kanten und Ecken: je Punkt eine Tiefe, dazu ausgefranst"
    x0,y0,w,h=ph;yy,xx=np.mgrid[0:BH,0:BW].astype(np.float32);tief=np.zeros((BH,BW),np.float32)
    ecken=[(x0,y0),(x0+w,y0),(x0+w,y0+h),(x0,y0+h)]
    if r.random()<.75:
        for (cx,cy) in ecken:
            if r.random()<.5:
                q=r.uniform(8,30)*stark;d=np.hypot(xx-cx,yy-cy);tief=np.maximum(tief,r.uniform(1.5,8)*stark*np.clip(1.6-d/q/1.6,0,1))
    if r.random()<.75:
        for _ in range(r.integers(1,6)):
            k=r.integers(4);l=r.uniform(8,220);t=(yy if k%2 else xx);a=r.uniform(0,(h if k%2 else w));o=t-(y0 if k%2 else x0)-a
            nah=(np.abs(xx-x0-(w if k==1 else 0)) if k%2 else np.abs(yy-y0-(h if k==2 else 0)))<18
            tief=np.maximum(tief,nah*r.uniform(1,5)*stark*np.clip((l/2-np.abs(o))/6,0,1))
    n=rauschen(r,BH,BW,r.uniform(1.5,6))*.6+rauschen(r,BH,BW,14)*.5
    return np.clip(tief*(1+.7*n)-ab+.5,0,1)*(tief>.3)
def blase(r,cx,cy,g,laenglich=None):
    yy,xx=np.mgrid[0:BH,0:BW].astype(np.float32);a=r.uniform(0,3.14);dx,dy=xx-cx,yy-cy;u=dx*np.cos(a)+dy*np.sin(a);v=-dx*np.sin(a)+dy*np.cos(a);s=laenglich or r.uniform(1,2.2)
    w=np.arctan2(v,u);p=1+sum(r.normal(0,.22/k**.6)*np.cos(k*w+r.uniform(0,6.3)) for k in range(1,8))
    return p*g-np.hypot(u/s**.5,v*s**.5)
def linie(r,ph):
    x0,y0,w,h=ph;u=r.random()
    if u<.45: # ueber eine Ecke
        cx,cy=[(x0,y0),(x0+w,y0),(x0+w,y0+h),(x0,y0+h)][r.integers(4)];sx,sy=(1 if cx==x0 else -1),(1 if cy==y0 else -1);p=np.array([[cx+sx*r.uniform(20,190),cy],[cx,cy+sy*r.uniform(20,190)]])
    elif u<.65:y=y0+r.uniform(.1,.9)*h;p=np.array([[x0,y],[x0+w,y+r.normal(0,60)]])
    else:c=np.array([x0+r.uniform(.05,.95)*w,y0+r.uniform(.05,.95)*h]);a=r.uniform(0,3.14);l=r.uniform(20,130);p=np.array([c-l*np.array([np.cos(a),np.sin(a)]),c+l*np.array([np.cos(a),np.sin(a)])])
    n=24;t=np.linspace(0,1,n)[:,None];q=p[0]*(1-t)+p[1]*t;d=p[1]-p[0];nn=np.array([-d[1],d[0]])/(np.hypot(*d)+1e-6);wob=np.cumsum(r.normal(0,.7,n));wob-=np.linspace(wob[0],wob[-1],n);return q+nn*(wob[:,None]+r.normal(0,4)*np.sin(t*3.14)),nn
def strich(q,dicke,versatz=(0,0)):
    m=np.zeros((BH,BW),np.uint8);cv2.polylines(m,[np.int32((q+versatz)*16)],False,255,max(1,int(round(dicke))),cv2.LINE_AA,4);return m.astype(np.float32)/255
NUR=None # zum Pruefen: nur diese Art
def schaeden(r,ph,ab,innen):
    "-> Liste (Art, Deckkraft, Farbe oder Faktor). Farbe None: Faktor auf das Bild"
    L=[];u=r.random;x0,y0,w,h=ph;an=lambda k,p:(u()<p) if NUR is None else (u(),NUR==k)[1]
    papier=lambda:np.float32([r.uniform(205,245)]*3)+np.float32([r.uniform(-18,2),r.uniform(-6,2),r.uniform(-2,4)])
    if an('kante',.6):L.append((0,rand_weiss(r,ph,ab,r.choice([.6,1,1.5]))*innen*r.uniform(.6,1),papier()))
    if an('abplatzer',.4): # abgeplatzte Farbe
        for _ in range(r.integers(1,4)):
            am_rand=u()<.65;cx,cy=x0+u()*w,y0+u()*h
            if am_rand:
                k=r.integers(4);cx,cy=[(cx,y0),(x0+w,cy),(cx,y0+h),(x0,cy)][k]
            g=r.uniform(3,9) if u()<.6 else r.uniform(9,32);m=np.clip(blase(r,cx,cy,g)+rauschen(r,BH,BW,3)*1.2,0,1)*innen;L.append((0,m*r.uniform(.8,1),papier()+rauschen(r,BH,BW,8)[...,None]*r.uniform(0,8)))
    if an('fleck',.45): # Flecken
        for _ in range(r.integers(1,4)):
            cx,cy=x0+u()*w,y0+u()*h;g=r.uniform(2.5,7) if u()<.6 else r.uniform(7,38);b=blase(r,cx,cy,g);wv=r.uniform(.6,max(.7,g*.35));m=np.clip(b/wv,0,1)*innen
            if u()<.3:m*=np.clip(.35+np.exp(-(b/2.5)**2),0,1) # Rand wie bei Kaffee
            f=np.float32(r.choice([[.55,.45,.3],[.35,.33,.3],[.7,.55,.35],[.15,.15,.18],[.3,.35,.6]]))*r.uniform(.8,1.3);L.append((1,m*r.uniform(.45,1),('mal',np.clip(f,0,.95))))
    if an('schmutzrand',.2): # Schmutz an der Kante
        t=np.clip(rand_weiss(r,ph,ab,1)*1.0,0,1)*innen;L.append((1,t*r.uniform(.4,.9),('mal',np.float32([.45,.4,.33])*r.uniform(.6,1.4))))
    if an('punkte',.35): # viele kleine Schmutzpunkte, am Rand dichter
        n=int(r.integers(8,160));m=np.zeros((BH,BW),np.float32);am=u()
        for _ in range(n):
            x,y=x0+u()*w,y0+u()*h
            if u()<am:
                k=r.integers(4);d=abs(r.normal(0,10));x,y=[(x,y0+d),(x0+w-d,y),(x,y0+h-d),(x0+d,y)][k]
            cv2.ellipse(m,(int(x*8),int(y*8)),(int(r.uniform(.4,1.5+r.exponential(.5))*8),int(r.uniform(.4,1.3)*8)),float(u()*180),0,360,float(r.uniform(.4,1)),-1,cv2.LINE_AA,3) if 0<=x<BW and 0<=y<BH else None
        L.append((1,np.clip(m,0,1)*innen,('mal',np.float32([.3,.25,.2])*r.uniform(.4,1.8))))
    if an('knick',.4): # Knick
        for _ in range(r.integers(1,3)):
            q,nn=linie(r,ph);b=np.clip(rauschen(r,BH,BW,7)*.6+r.uniform(.3,1.1),0,1);s=r.uniform(1.5,3)
            hell=strich(q,r.uniform(1,3))*b;L.append((2,hell*innen*r.uniform(.4,1),papier()));f=r.uniform(.05,.4)
            L.append((2,cv2.GaussianBlur(strich(q,3,nn*s),(0,0),1.2)*innen,('mal',np.float32([1-f]*3))));L.append((2,cv2.GaussianBlur(strich(q,3,-nn*s),(0,0),1.2)*innen,('mal',np.float32([1+f*.7]*3))))
    if an('kratzer',.2): # Kratzerbuendel
        for _ in range(r.integers(2,9)):
            c=np.array([x0+u()*w,y0+u()*h]);a=r.uniform(0,3.14);l=r.uniform(15,90);t=np.linspace(-1,1,8)[:,None];q=c+t*l*np.array([np.cos(a),np.sin(a)])+(t**2)*r.normal(0,8)*np.array([-np.sin(a),np.cos(a)])
            L.append((2,strich(q,1)*innen*r.uniform(.3,.9)*np.clip(rauschen(r,BH,BW,10)*.6+.7,0,1),papier()))
    return L
def male(bild,L,hell):
    for _,m,f in L:
        if isinstance(f,tuple):bild=bild*(1+m[...,None]*(f[1]-1))
        else:bild=bild*(1-m[...,None])+f*hell*m[...,None]
    return bild
def ziel(C,D,L,hell):
    "Feld zaehlt nur, wenn der Schaden im Bild wirklich zu sehen ist. 1 Schaden, 0 nichts, -1 zaehlt nicht"
    d=np.abs(D-C).max(2)/(hell.mean(2)*255+8);d=cv2.blur(d.astype(np.float32),(2,2));Y=np.zeros((BH//K,BW//K,3),np.float32)
    for a in range(3):
        m=np.max([x[1] for x in L if x[0]==a] or [np.zeros((BH,BW),np.float32)],0);nah=cv2.dilate((m>.12).astype(np.uint8),np.ones((3,3)))
        s=((d>.13)&(nah>0)).astype(np.float32).reshape(BH//K,K,BW//K,K).sum((1,3));t=((d>.045)&(nah>0)).astype(np.float32).reshape(BH//K,K,BW//K,K).sum((1,3))
        Y[...,a]=np.where(s>=(5 if a else 6),1,np.where(t>=2,-1,0))
    return Y
def licht_echt(f,r_): # oertliche Helligkeit des Fotos gegenueber dem Original
    return 1/licht(f,r_)
def reflex(r,s,shiny,innen):
    yy,xx=np.mgrid[0:BH,0:BW].astype(np.float32);add=np.zeros((BH,BW,3),np.float32)
    if r.random()<.35: # Lampe: weicher heller Fleck
        cx,cy=r.uniform(0,BW),r.uniform(0,BH);d=np.hypot((xx-cx)/r.uniform(20,150),(yy-cy)/r.uniform(20,150));add+=(np.exp(-d**2)*r.uniform(20,150))[...,None]
    for _ in range(r.integers(0,4) if r.random()<.45 else 0): # Streifen, bei Holo farbig
        a=r.uniform(-1.6,1.6);d=(xx-r.uniform(0,BW))*np.cos(a)+(yy-r.uniform(0,BH))*np.sin(a);b=r.uniform(1.5,30);f=np.float32(r.uniform(.3,1,3) if shiny else r.uniform(.9,1,3));add+=(np.exp(-(d/b)**2)*r.uniform(15,130))[...,None]*f
    if shiny:
        n=rauschen(r,BH,BW,r.uniform(1,6));f=rauschen(r,BH,BW,60)[...,None]*np.float32(r.uniform(-1,1,3));add+=np.clip(n,0,3)[...,None]*r.uniform(2,22)*(1+f)
        if r.random()<.3:p=(r.random((BH,BW))>r.uniform(.992,.9995)).astype(np.float32);add+=cv2.GaussianBlur(p,(0,0),r.uniform(.6,1.4))[...,None]*r.uniform(100,500)
    if r.random()<.25: # Huelle: Dunst und feine helle Kante ausserhalb
        s=s*.93+14;q=r.uniform(3,14);k=np.abs(lagefeld(1-innen)-q)<r.uniform(.6,1.6);add+=(k*r.uniform(20,110)).astype(np.float32)[...,None]
        if r.random()<.35: # Kante der Huelle quer ueber der Karte: gerade, lang, haarfein
            y=r.uniform(0,.12)*BH;add+=(np.abs(yy-y-xx*r.normal(0,.01))<.8)[...,None]*r.uniform(15,70)
    return s+add
def verzogen(r,b,st=None):
    "Druck und Originalscan liegen nie genau gleich: oertlich leicht verschoben"
    st=r.choice([.3,.8,1.6,2.6]) if st is None else st;yy,xx=np.mgrid[0:BH,0:BW].astype(np.float32);z=r.uniform(50,220)
    return cv2.remap(b.astype(np.float32),(xx+rauschen(r,BH,BW,z)*st).astype(np.float32),(yy+rauschen(r,BH,BW,z)*st).astype(np.float32),cv2.INTER_LINEAR,borderMode=cv2.BORDER_REPLICATE)
def tinte(r,F):
    F=F.astype(np.float32)
    "Schwarz sitzt versetzt zu den Farben, Schrift faellt fetter oder duenner aus"
    g=F.min(2)*.3+F.max(2)*.7;hell=cv2.morphologyEx(g,cv2.MORPH_CLOSE,np.ones((9,9)));k=np.clip((hell-g)/(hell+20),0,1);grund=F/np.maximum(1-k,.12)[...,None]
    k=cv2.warpAffine(k,np.float32([[1,0,r.normal(0,1.1)],[0,1,r.normal(0,1.1)]]),(BW,BH),borderMode=cv2.BORDER_REPLICATE)
    if r.random()<.5:k=k*(1-(p:=r.uniform(0,.8)))+p*(cv2.dilate(k,np.ones((3,3))) if r.random()<.7 else cv2.erode(k,np.ones((2,2))))
    return np.clip(grund,0,300)*(1-np.clip(k*r.uniform(.8,1.2),0,.97))[...,None]
def scharf(b,s,a):return b+a*(b-cv2.GaussianBlur(b,(0,0),s))
def kunst(foto,ref,andere,r,shiny,mit=True):
    "foto, ref: Karte (KH,KW,3) RGB float, evtl. verschiedene Sprache"
    def leinwand(b):return cv2.copyMakeBorder(b,R,R,R,R,cv2.BORDER_REPLICATE)
    F=leinwand(foto);RF=verzogen(r,leinwand(ref))
    if r.random()<.5:F=tinte(r,F)
    if r.random()<.4:RF=scharf(RF,r.uniform(.8,2),r.uniform(0,1.5)) if r.random()<.6 else cv2.GaussianBlur(RF,(0,0),r.uniform(.4,1.4))
    RF=np.clip(RF,0,255)
    w,h=KW*r.uniform(.985,1.015),KH*r.uniform(.985,1.015);ph=(BW/2-w/2+r.normal(0,2.5),BH/2-h/2+r.normal(0,3.5),w,h);rad=r.uniform(18,25)
    M=karte(ph[0],ph[1],w,h,rad,True);ab=lagefeld(M)
    # Druck: Farbe, Deckung, Muster
    F=255*np.clip(F/255,0,1)**r.uniform(.7,1.45);F=(F-128)*r.uniform(.7,1.15)+128+r.normal(0,6,3);g=F.mean(2,keepdims=True);F=g+(F-g)*r.uniform(.6,1.25)
    if shiny and r.random()<.6: # Muster einer Reverse-Karte
        n=rauschen(r,BH,BW,r.uniform(2,12));n=(np.abs(n)<r.uniform(.1,.6)) if r.random()<.5 else (n>0);F=F*(1+cv2.GaussianBlur(n.astype(np.float32),(0,0),1)[...,None]*r.uniform(-.2,.35))
    # Untergrund: Farbe, Holz oder Karten darunter
    u=r.random();B=np.zeros((BH,BW,3),np.float32)+(r.uniform(5,250)*r.uniform(.85,1.1,3) if u<.6 else r.uniform(200,255)*r.uniform(.93,1,3))
    if u<.6:B+=cv2.resize(r.normal(0,1,(r.integers(2,80),r.integers(2,80),3)).astype(np.float32),(BW,BH))*r.uniform(0,30)
    if r.random()<.5:
        for _ in range(r.integers(1,3)):
            T=cv2.getRotationMatrix2D((BW/2,BH/2),r.normal(0,1.3),r.uniform(.99,1.01));T[:,2]+=r.normal(0,7,2);m=cv2.warpAffine(MK,T,(BW,BH));B=B*(1-m[...,None])+cv2.warpAffine(leinwand(andere),T,(BW,BH),borderMode=cv2.BORDER_REPLICATE)*m[...,None]*r.uniform(.5,1)
    sch=cv2.GaussianBlur(np.roll(M,(int(r.integers(-4,5)),int(r.integers(-4,5))),(0,1)),(0,0),r.uniform(1,5));B*=(1-sch*r.uniform(0,.75))[...,None]
    L=schaeden(r,ph,ab,(M>.5).astype(np.float32)) if mit else [];hell=np.ones((BH,BW,3),np.float32)
    D=male(F,L,1.0);C=F;kr=np.clip(1-ab/r.uniform(.8,2),0,1)[...,None]*r.uniform(-.2,.2) # Schnittkante leicht heller oder dunkler
    C,D=[(x*(1+kr))*M[...,None]+B*(1-M[...,None]) for x in(C,D)]
    # Licht: Verlauf, Schattenkante, Farbstich
    yy,xx=np.mgrid[0:BH,0:BW].astype(np.float32);I=np.exp(cv2.GaussianBlur(rauschen(r,BH,BW,r.uniform(120,400)),(0,0),5)*r.uniform(0,.3))
    for _ in range(r.integers(0,3)):
        a=r.uniform(0,6.3);d=(xx-r.uniform(0,BW))*np.cos(a)+(yy-r.uniform(0,BH))*np.sin(a);I=I*(1-r.uniform(.05,.6)/(1+np.exp(-np.clip(d/r.uniform(1,40),-40,40))))
    hell=(I*r.uniform(.25,1.05))[...,None]*np.float32([1,r.uniform(.8,1),r.uniform(.5,1)])
    st=r.bit_generator.state;o=[]
    for x in(C,D):
        r.bit_generator.state=st;o.append(reflex(r,x*hell,shiny,(M>.5).astype(np.float32)))
    sig=r.uniform(.4,1.7);C,D=[cv2.GaussianBlur(x,(0,0),sig) for x in o]
    if r.random()<.5:q=(r.uniform(.8,2.5),r.uniform(.2,2.2));C,D=[scharf(x,*q) for x in(C,D)]
    # Ausrichtung ist nie ganz genau
    T=cv2.getPerspectiveTransform(np.float32([[0,0],[BW,0],[BW,BH],[0,BH]]),np.float32([[0,0],[BW,0],[BW,BH],[0,BH]])+r.normal(0,r.uniform(.2,1.3),(4,2)).astype(np.float32));RF=cv2.warpPerspective(RF,T,(BW,BH),borderMode=cv2.BORDER_REPLICATE)
    return ende(C,D,L,hell,r),RF,ziel(C,D,L,hell) if L else np.zeros((BH//K,BW//K,3),np.float32)
def ende(C,D,L,hell,r):
    x=np.clip(D,0,255)+r.normal(0,r.uniform(.5,5),(BH,BW,1))+r.normal(0,r.uniform(.3,3),(BH,BW,3));x=np.clip(x,0,255).astype(np.uint8)
    if r.random()<.6:x=cv2.imdecode(cv2.imencode('.jpg',x,[1,int(r.integers(55,95))])[1],1)
    return x
def echt(foto,ref,r,mit=True):
    "echtes Foto als Untergrund, Schaeden im Licht des Fotos"
    C=foto.astype(np.float32);RF=verzogen(r,ref.astype(np.float32),r.choice([0,.5,1.2,2]));hell=np.clip(licht_echt(C,RF),.05,1.5).astype(np.float32);ph=(R+r.normal(0,1.5),R+r.normal(0,1.5),KW+r.normal(0,2),KH+r.normal(0,2));M=karte(*ph,r=21);ab=lagefeld(M)
    L=schaeden(r,ph,ab,M) if mit else []
    # erst weichzeichnen, dann mischen, damit das Foto selbst scharf bleibt
    s=r.uniform(.6,1.5);L=[(a,cv2.GaussianBlur(m,(0,0),s),f) for a,m,f in L];D=male(C,L,hell);Y=ziel(C,D,L,hell) if L else np.zeros((BH//K,BW//K,3),np.float32)
    g=r.uniform(.6,1.25)*r.uniform(.92,1.08,3);x=np.clip(D*g+r.normal(0,r.uniform(0,4),D.shape),0,255).astype(np.uint8)
    if r.random()<.4:x=cv2.imdecode(cv2.imencode('.jpg',x,[1,int(r.integers(60,95))])[1],1)
    if r.random()<.5:x,RF,Y=x[:,::-1].copy(),RF[:,::-1].copy(),Y[:,::-1].copy()
    if r.random()<.5:x,RF,Y=x[::-1].copy(),RF[::-1].copy(),Y[::-1].copy()
    return x,RF,Y
# Karten aus lade.py (Ordner t: <Sprache>_<Karte>.jpg). Jede zwanzigste kommt nie ins Training. Eigene Fotos unbeschädigter Karten sind freiwillig: Ordner paare mit <Name>.foto und <Name>.ref, je 480 × 656 RGBA roh und schon ausgerichtet
import collections,zlib
K_=collections.defaultdict(dict)
for f in glob.glob('t/*.jpg'):l,c=os.path.basename(f)[:-4].split('_',1);K_[c][l]=f
PRUEF=[c for c in sorted(K_) if zlib.crc32(c.encode())%20==0];LERN=[c for c in sorted(K_) if zlib.crc32(c.encode())%20];ECHT=[f[:-5] for f in sorted(glob.glob('paare/*.foto'))]
def bild(f):return cv2.resize(cv2.imread(f)[...,::-1],(KW,KH),interpolation=cv2.INTER_AREA).astype(np.float32)
def hol(c,r):
    v=K_[c];l=r.choice(sorted(v));a=bild(v[l]);o=[x for x in v if x!=l]
    return a,(bild(v[r.choice(o)]) if o and r.random()<.35 else a)
def muster(r,karten,echte):
    mit=r.random()<.8
    if echte and r.random()<.45:
        f=echte[r.integers(len(echte))];return echt(*[np.fromfile(f+e,np.uint8).reshape(BH,BW,4)[...,:3] for e in('.foto','.ref')],r,mit)
    a,b=hol(karten[r.integers(len(karten))],r);z,_=hol(karten[r.integers(len(karten))],r);return kunst(a,b,z,r,r.random()<.5,mit)
