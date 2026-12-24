# Trechos do "Tocar de ouvido"
Gera `src/data/ouvidoTrechos.json`: ouve cada playback, acha a hora de cada troca de acorde e guarda só os trechos
em que a sequência de graus ouvida é igual à da cifra (análise do motor harmônico).
1. `lista.json`: músicas com playback (id, t título, k tom, bpm, u url, pr progressions).
2. `python3 batch.py` (precisa de numpy, librosa e ffmpeg) → `rec.json`, com o tom real e os trechos (`jan`).
3. Escolha: folga ≥ 0,08; 8 a 45 s; um trecho por música e etapa (1: I e V; 2: com IV; 3: com vi ou ii).
Se o playback de uma música for trocado, o treino ignora o trecho antigo até rodar de novo.
