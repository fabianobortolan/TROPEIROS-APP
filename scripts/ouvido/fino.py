import json,sys,numpy as np,warnings,subprocess; warnings.filterwarnings('ignore')
import librosa; from rec import *
from multiprocessing import Pool
R={r['id']:r for r in json.load(open('rec.json'))}; ids={x['id'] for x in json.load(open('/home/claude/tropeiros-app/src/data/ouvidoTrechos.json'))}
L=[s for s in json.load(open('lista.json')) if s['id'] in ids]
Q=5 # partes por semitom (20 cents)
def f(s):
    p='a/'+s['id']; y=np.frombuffer(subprocess.run(['ffmpeg','-v','error','-i',p,'-ac','1','-ar','22050','-f','f32le','-'],capture_output=True).stdout,np.float32)
    y=y[:22050*110]; H=2048
    C=np.abs(librosa.cqt(y,sr=22050,hop_length=H,fmin=librosa.note_to_hz('C2'),n_bins=12*Q*5,bins_per_octave=12*Q,tuning=0.0,filter_scale=1.0))
    P=C.copy(); P[1:-1][(C[1:-1]<C[:-2])|(C[1:-1]<C[2:])]=0  # só picos: separa a afinação
    P=np.sqrt(P); ch=sum(P[o*12*Q:(o+1)*12*Q] for o in range(5)); ba=sum(P[o*12*Q:(o+1)*12*Q] for o in range(2))
    # histograma da afinação (fração de semitom)
    e=ch.sum(1).reshape(12,Q).sum(0); 
    k=np.array([.5,1,.5])
    out=[]
    oe=librosa.onset.onset_strength(y=y,sr=22050,hop_length=H)
    step=6; T=ch.shape[1]//step
    A=ch[:,:T*step].reshape(60,T,step).mean(2); Bx=ba[:,:T*step].reshape(60,T,step).mean(2)
    secs=[]
    for pz in s['pr'] or []:
        c=[]
        for x in pz['chords'] or []:
            try: c.append((*chord(x),'7' in x and '7M' not in x))
            except Exception: pass
        if c: secs.append(c)
    st=[];ini=[];fim=[]
    for c in secs: ini.append(len(st)); st+=c; fim.append(len(st)-1)
    ini=np.array(ini);fim=np.array(fim);first=np.zeros(len(st),bool);first[ini]=1; sc=np.zeros(60)
    for o in range(60):
        idx=lambda n:(n*Q+o)%60
        g=lambda Z:np.stack([Z[idx(n)]+.6*Z[(idx(n)+1)%60]+.6*Z[(idx(n)-1)%60] for n in range(12)])
        X,W=g(A),g(Bx); en=np.linalg.norm(A,axis=0)+1e-9; X=(X-X.mean(0))/en; W=(W-W.mean(0))/(np.linalg.norm(Bx,axis=0)+1e-9)
        E=np.array([tpl(r,q,sv)@X+.35*W[r] for r,q,sv in st])*6
        V=np.where(first,0,-3)+E[:,0]
        for t in range(1,T):
            adv=np.r_[-1e9,V[:-1]]-.8; adv[first]=V[fim].max()-1.5; V=np.maximum(V,adv)+E[:,t]
        sc[o]=V.max()/T/6
    b=int(sc.argmax()); far=[i for i in range(60) if min((i-b)%60,(b-i)%60)>4]; b2=max(far,key=lambda i:sc[i])
    return dict(id=s['id'],t=s['t'],k=s['k'],off=R[s['id']]['off'],best=b/Q if b<=30 else b/Q-12,m=round(float(sc[b]-sc[b2]),3),b2=b2/Q if b2<=30 else b2/Q-12,nota=round(float(sc[b]),3))
if __name__=='__main__':
    L.sort(key=lambda x:-bool(R[x['id']]['off'])); O=[]
    with Pool(2) as p:
        for o in p.imap(f,L): O.append(o); json.dump(O,open('fino.json','w'))
    c=[o for o in O if o['off']==0]; ok=[o for o in c if abs(o['best'])<.7]; print('controle',len(c),'ok',len(ok)); print([(o['t'],o['best'],o['m'],o['b2']) for o in c if abs(o['best'])>=.7])
    print('desafinados no controle',[(o['t'],o['best']) for o in ok if abs(o['best'])>=.39])
    for o in O:
        if o['off']: print(o['t'],o['k'],'antes',o['off'],'| fino',round(o['best'],1),'margem',o['m'],'2º',round(o['b2'],1))
