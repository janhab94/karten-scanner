# Lädt Kartenbilder je Set und Sprache von TCGdex nach t/ und schreibt liste.json. Aufruf: lade.py <Sekunden> [Prüfkarten.json ...]; Prüfkarten kommen nie ins Training
import json,os,random,collections,urllib.request,concurrent.futures as F,cv2,numpy as np,sys,time
K=os.path.join(os.path.dirname(os.path.abspath(__file__)),'../../data/catalog.json')
cat=json.load(open(K));reg={s[0]:s[2] for s in cat['sets']}
test=set()
for f in sys.argv[2:]: test|={c['id'] for c in json.load(open(f))}
by=collections.defaultdict(list)
for l in('en','de','ja'):
    for c in json.load(urllib.request.urlopen(f'https://api.tcgdex.net/v2/{l}/cards',timeout=60)):
        if c.get('image') and '/tcgp/' not in c['image'] and c['id'] not in test: by[c['id'].rsplit('-',1)[0],l].append((c['id'],l,c['image']))
random.seed(5);J=[]
for (s,l),c in sorted(by.items()):
    if s not in reg: continue
    random.shuffle(c);J+=[(s,*x) for x in c[:{'en':26,'de':16,'ja':34}[l]]]
os.makedirs('t',exist_ok=True);json.dump([[s,i,l] for s,i,l,_ in J],open('liste.json','w'))
end=time.time()+float(sys.argv[1])
def g(j):
    s,i,l,u=j;f='t/'+l+'_'+i.replace('/','_')+'.jpg'
    if os.path.exists(f): return 1
    if time.time()>end: return 0
    try:
        b=urllib.request.urlopen(urllib.request.Request(u+'/high.webp',headers={'User-Agent':'Mozilla/5.0'}),timeout=20).read()
        k=cv2.imdecode(np.frombuffer(b,np.uint8),1);cv2.imwrite(f,cv2.resize(k,(600,825),interpolation=cv2.INTER_AREA),[1,92]);return 1
    except Exception: return 0
with F.ThreadPoolExecutor(16) as e:r=list(e.map(g,J))
print(len(J),sum(r),len({j[0] for j in J}))
