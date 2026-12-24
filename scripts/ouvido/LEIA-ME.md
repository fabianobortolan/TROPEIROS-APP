# Trechos do "Tocar de ouvido"
Gera `src/data/ouvidoTrechos.json`: ouve cada playback, acha a hora de cada troca de acorde e guarda só os trechos
em que a sequência de graus ouvida é igual à da cifra (análise do motor harmônico).
1. `lista.json`: músicas com playback (id, t título, k tom, bpm, u url, pr progressions).
2. `rec.json`: primeira passada (`rec.run` em cada música).
3. `fino.py` → `fino.json`: altura da gravação em relação à cifra, em passos de 1/5 de semitom. É ele que separa
   "outro tom" (perto de um número inteiro) de "gravação desafinada" (0,4 ou 0,6). Não decidir tom sem este passo.
4. `final.py` → `rec2.json`: segunda passada, já com o tom e a afinação certos.
5. `esc.py`: escolhe os trechos (folga ≥ 0,08; 8 a 45 s; um por música e etapa: 1 I e V; 2 com IV; 3 com vi ou ii).
Se o playback de uma música for trocado, o treino ignora o trecho antigo até rodar de novo.
