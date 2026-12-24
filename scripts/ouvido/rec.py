import json,sys,os,subprocess,re,warnings; warnings.filterwarnings('ignore')
import numpy as np, librosa
PC=dict(C=0,D=2,E=4,F=5,G=7,A=9,B=11)
def pc(s): return (PC[s[0]]+(s[1:2]=='#')-(s[1:2]=='b'))%12
def chord(c):
    m=re.match(r'^([A-G][#b]?)(.*?)(/.*)?$',c); r=pc(m[1]); q=m[2]
    mi=bool(re.match(r'(m|M)(?!aj)(?!7M)',q)) and not q.startswith('Maj'); dim=bool(re.match(r'(°|º|o|dim)',q))
    return r,('d' if dim else 'm' if mi else 'M')
ST={'I':(0,'M'),'ii':(2,'m'),'iii':(4,'m'),'IV':(5,'M'),'V':(7,'M'),'vi':(9,'m')}
def tpl(r,q,sev):
    v=np.zeros(12); v[r]=1; v[(r+{'M':4,'m':3,'d':3}[q])%12]=.9; v[(r+(6 if q=='d' else 7))%12]=.8
    if sev: v[(r+10)%12]=.35
    v-=v.mean(); return v/np.linalg.norm(v)
def feats(u,id,tun=None):
    p=f'a/{id}'; 
    if not os.path.exists(p): subprocess.run(['curl','-sS','-m','120','-f','-o',p,u],check=True)
    y=np.frombuffer(subprocess.run(['ffmpeg','-v','error','-i',p,'-ac','1','-ar','22050','-f','f32le','-'],capture_output=True,check=True).stdout,np.float32)
    H=1024; tun=librosa.estimate_tuning(y=y,sr=22050) if tun is None else tun
    C=np.abs(librosa.cqt(y,sr=22050,hop_length=H,fmin=librosa.note_to_hz('C2'),n_bins=60,tuning=tun))
    L=np.log1p(20*C/np.percentile(C,99)); ch=np.zeros((12,L.shape[1])); ba=np.zeros_like(ch)
    for b in range(60):
        if b>=12: ch[b%12]+=L[b]
        if b<24: ba[b%12]+=L[b]
    oe=librosa.onset.onset_strength(y=y,sr=22050,hop_length=H)
    return y,H,ch,ba,oe
def simples(g):
    if g in('V7/IV','V/IV'): return 'I'
    m=re.match(r'^(I|IV|V|vi|ii|iii)(7M|7|6)?(sus)?(/[0-9b#]+)?$',g or ''); return m[1] if m else '?'
def grausCifra(s):
    """lista de sequências de graus (sem repetição imediata): cada seção em ciclo e a emenda com a seguinte"""
    S=[[simples(g) for g in p['degrees'] or []] for p in s['pr'] or [] if p.get('degrees') and not p.get('modulated_key') and not (p.get('key') or '').endswith('m')]
    col=lambda q:[g for i,g in enumerate(q) if i==0 or g!=q[i-1]]
    R=[col(q*3) for q in S]+[col(a+b) for a,b in zip(S,S[1:])]
    return [' '+' '.join(q)+' ' for q in R]
MIN=.04
def janelas(segs,cif):
    """trechos do áudio que repetem a cifra: começam e terminam na casa, 4 a 9 acordes, reconhecidos com folga"""
    W=[]
    ok=lambda x: x[3]>=MIN and 1.1<=x[2]-x[1]<=13
    for i,a in enumerate(segs):
        if a[0]!='I': continue
        for j in range(i+2,min(i+9,len(segs))):
            b=segs[j]
            if not all(ok(x) for x in segs[i+1:j]) or a[3]<MIN: break
            if b[0]!='I' or b[3]<MIN or b[2]-b[1]<1.1: continue
            g=[x[0] for x in segs[i:j+1]]
            ini=max(a[1],a[2]-4); fim=min(b[2],b[1]+3.5); d=fim-ini
            if j-i+1<4 and not(j-i==2 and False): continue
            if d>55 or a[2]-a[1]<1.1: continue
            if any(' '+' '.join(g)+' ' in q for q in cif): W.append(dict(i=i,j=j,g=g,ini=round(ini,2),fim=round(fim,2),d=d,m=min(x[3] for x in segs[i:j+1])))
    W.sort(key=lambda w:-(len(set(w['g']))*3+len(w['g'])+20*w['m'])); us=set(); R=[]
    for w in W:
        r=set(range(w['i'],w['j']))
        if not r&us: R.append(w); us|=r
    return R
def run(s,forca=None,tun=None):
    y,H,ch,ba,oe=feats(s['u'],s['id'],tun); T=ch.shape[1]
    bpm=float(s['bpm'] or 100)
    tempo,beats=librosa.beat.beat_track(onset_envelope=oe,sr=22050,hop_length=H,start_bpm=bpm,tightness=100)
    beats=np.unique(np.r_[0,beats,T-1]); B=len(beats)-1
    X=np.stack([ch[:,a:b].mean(1) for a,b in zip(beats[:-1],beats[1:])],1); W=np.stack([ba[:,a:b].mean(1) for a,b in zip(beats[:-1],beats[1:])],1)
    nz=X.sum(0)>X.sum(0).max()*.08
    def norm(Z): Z=Z-Z.mean(0); return Z/(np.linalg.norm(Z,axis=0)+1e-9)
    Xn,Wn=norm(X),norm(W); key=pc(s['k'])
    voc={(0+d[0],d[1]) for d in ST.values() if d!=ST['iii']}
    for p in s['pr'] or []:
        for c in p['chords'] or []:
            try: r,q=chord(c); voc.add(((r-key)%12,q))
            except Exception: pass
    voc=sorted(voc)
    def emi(off):
        E=[]
        for r,q in voc:
            R=(r+key+off)%12; t=np.maximum(tpl(R,q,0)@Xn,tpl(R,q,1)@Xn-.01) ; E.append(t+.35*(tpl(R,q,0)@Wn)*0+.35*Wn[R])
        return np.array(E)
    # deslocamento de altura entre playback e cifra: soma das notas dos graus I,IV,V
    sc=[]
    for off in range(12):
        E=emi(off); i=[voc.index(ST[g]) for g in('I','V')]; best=E.max(0); sc.append(float((E[i].max(0)[nz]).mean()+.3*E[i[0]][nz].mean()))
    def decod(off):
        E=emi(off)*9; n=len(voc); stay=0; sw=-3.2
        V=E[:,0].copy(); bk=[]
        for t in range(1,B):
            b=V.argmax(); m=V[b]+sw; a=np.where(V>=m,np.arange(n),b); V=np.maximum(V,m)+E[:,t]; bk.append(a)
        path=[int(V.argmax())]
        for a in bk[::-1]: path.append(int(a[path[-1]]))
        path=path[::-1]
        names={v:k for k,v in ST.items()}
        segs=[]
        for t,p in enumerate(path):
            g=names.get(voc[p],f"{voc[p][0]}{voc[p][1]}")
            if segs and segs[-1][0]==g: segs[-1][2]=t+1
            else: segs.append([g,t,t+1])
        tm=librosa.frames_to_time(beats,sr=22050,hop_length=H)
        out=[]
        for g,a,b in segs:
            p=path[a]; M=np.sort(np.delete(E[:,a:b].mean(1),p))[-1]; out.append([g,round(float(tm[a]),2),round(float(tm[b]),2),round(float((E[p,a:b].mean()-M)/9),3)])
        return out
    cif=grausCifra(s); cand=[]
    for off in range(12):
        if forca is not None and off!=forca: continue
        if forca is None and off and sc[off]<max(sc)-.12: continue
        out=decod(off); js=janelas(out,cif); cand.append((sum(j['d'] for j in js)+(8 if off==0 else 0),sc[off],off,out,js))
    _,_,off,out,js=max(cand,key=lambda x:(x[0],x[1]))
    return dict(id=s['id'],t=s['t'],off=off,sc=[round(x,3) for x in sc],tempo=round(float(np.atleast_1d(tempo)[0]),1),dur=round(T*H/22050,1),segs=out,jan=js)
if __name__=='__main__':
    L=json.load(open('lista.json')); sel=sys.argv[1:]; 
    for s in L:
        if s['t'] in sel:
            r=run(s); print('##',r['t'],s['k'],'desloc',r['off'],'tempo',r['tempo'],s['bpm'],'dur',r['dur']); print([(w['g'],w['ini'],w['fim'],round(w['m'],2)) for w in r['jan'][:3]]);print('  ',' '.join(f"{g}@{a:.1f}" for g,a,b,m in r['segs'][:40])); print('  cifra:',' / '.join(p['section']+': '+' '.join(p['degrees'] or []) for p in (s['pr'] or [])[:4])[:300])
