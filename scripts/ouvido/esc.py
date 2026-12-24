# escolhe os trechos do treino a partir de rec2.json
import json,collections
L={x['id']:x for x in json.load(open('lista.json'))}; out=[]
for r in json.load(open('rec2.json')):
    por={}
    for w in r['jan']:
        g=set(w['g']); d=w['fim']-w['ini']; n=len(w['g'])
        if w['m']<.08 or not 8<=d<=45 or g-{'I','IV','V','vi','ii'}: continue
        e=3 if g&{'vi','ii'} else 2 if 'IV' in g else 1
        if n<5 and e==1: continue
        por.setdefault(e,[]).append((w['m']*3+min(n,8)*.1+len(g)*.15,w))
    for e,ws in por.items():
        w=max(ws,key=lambda x:x[0])[1]; S=r['segs'][w['i']:w['j']+1]
        o=dict(id=r['id'],u=L[r['id']]['u'].split('/')[-1],e=e,t=r['k'],g=w['g'],c=[w['ini']]+[x[1] for x in S[1:]],f=w['fim'],m=round(w['m'],2))
        if abs(r['d'])>=.15: o['d']=r['d']
        out.append(o)
out.sort(key=lambda x:(x['e'],-x['m']))
open('/home/claude/tropeiros-app/src/data/ouvidoTrechos.json','w').write('[\n'+',\n'.join(json.dumps(x,separators=(',',':')) for x in out)+'\n]\n')
print(len(out),collections.Counter(x['e'] for x in out),len({x['id'] for x in out}),'afinados',len({x['id'] for x in out if 'd' in x}))
for e in(1,2,3): print(e,[L[x['id']]['t'] for x in out if x['e']==e][:6])
T={L[x['id']]['t']:(x['t'],x.get('d')) for x in out}
for t in ['LUAR DO SERTAO','ULTIMO ADEUS','SESSENTA DIAS APAIXONADO','APRENDI A VIVER','MORENINHA LINDA','ÁGUAS DA SAUDADE','HOJE EU NAO POSSO IR','ARRIBADA','NO RASTRO DA LUA CHEIA','O MENINO DA PORTEIRA']: print(t,T.get(t))
