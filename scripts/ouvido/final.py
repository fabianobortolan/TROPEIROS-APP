
import json,rec
from multiprocessing import Pool
F={o['id']:o for o in json.load(open('fino.json'))}; L=[s for s in json.load(open('lista.json')) if s['id'] in F]
SAI={'VOU TOMA UM PIGAO','SELEÇÃO DE PAGODES'}; BASE0={'ÁGUAS DA SAUDADE','CIO DA TERRA','SOLIDÃO DE AMIGOS'}
def f(s):
    b=F[s['id']]['best']; o=0 if s['t'] in BASE0 else round(b); d=round(b-o,1) if s['t'] not in('CIO DA TERRA','SOLIDÃO DE AMIGOS') else 0
    r=rec.run(s,o%12,d); r['d']=d; r['k']=(rec.pc(s['k'])+o)%12; return r
if __name__=='__main__':
    with Pool(2) as p: R=p.map(f,[s for s in L if s['t'] not in SAI],chunksize=3)
    json.dump(R,open('rec2.json','w'),ensure_ascii=False); print(len(R),sum(1 for r in R if r['jan']))
