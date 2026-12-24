import json,rec,sys
from multiprocessing import Pool
L=json.load(open('lista.json'))
def f(s):
    try: return rec.run(s)
    except Exception as e: return dict(id=s['id'],t=s['t'],erro=str(e)[:200])
if __name__=='__main__':
    with Pool(2) as p: R=p.map(f,L,chunksize=4)
    json.dump(R,open('rec.json','w'),ensure_ascii=False); print(len(R),[r for r in R if 'erro' in r][:5]); 
    import collections; print(collections.Counter(r.get('off') for r in R))
