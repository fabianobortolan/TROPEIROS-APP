// Consultas feitas no próprio aparelho, sobre a cópia completa de uma tabela.
// Usado quando falta internet e não existe cópia da consulta exata:
// reproduz (o suficiente para o app) o filtro/ordem/paginação do adaptador.
const META = new Set(['id', 'created_date', 'updated_date', 'created_by', 'created_by_id']);

const igual = (a, b) => {
  if (a === b) return true;
  if (typeof a === 'number' || typeof b === 'number') return Number(a) === Number(b);
  if (a && b && typeof a === 'object') return JSON.stringify(a) === JSON.stringify(b);
  return false;
};

// Igualdade "contém" do jsonb: em listas, basta conter os itens pedidos
function contem(valor, cond) {
  if (Array.isArray(valor)) {
    const itens = Array.isArray(cond) ? cond : [cond];
    return itens.every((c) => valor.some((v) => igual(v, c)));
  }
  if (cond && typeof cond === 'object' && valor && typeof valor === 'object') {
    return Object.entries(cond).every(([k, c]) => contem(valor[k], c));
  }
  return igual(valor, cond);
}

const vazio = (v) => v === null || v === undefined;
const texto = (v) => (vazio(v) ? null : typeof v === 'object' ? JSON.stringify(v) : String(v));

function casa(reg, query) {
  for (const [k, cond] of Object.entries(query || {})) {
    const v = reg[k];
    if (cond && typeof cond === 'object' && !Array.isArray(cond) && Object.keys(cond).some((o) => o.startsWith('$'))) {
      for (const [op, val] of Object.entries(cond)) {
        switch (op) {
          case '$in': if (!(val || []).some((x) => texto(x) === texto(v))) return false; break;
          case '$nin': if ((val || []).some((x) => texto(x) === texto(v))) return false; break;
          case '$ne': if (val === null ? vazio(v) : texto(v) === texto(val)) return false; break;
          case '$exists': if (val ? vazio(v) : !vazio(v)) return false; break;
          case '$gt': if (vazio(v) || !(v > val)) return false; break;
          case '$gte': if (vazio(v) || !(v >= val)) return false; break;
          case '$lt': if (vazio(v) || !(v < val)) return false; break;
          case '$lte': if (vazio(v) || !(v <= val)) return false; break;
          case '$regex': {
            const re = new RegExp(String(val).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), (cond.$options || '').includes('i') ? 'i' : '');
            if (vazio(v) || !re.test(String(v))) return false;
            break;
          }
          default: break;
        }
      }
    } else if (vazio(cond)) {
      if (!vazio(v)) return false;
    } else if (META.has(k)) {
      if (!igual(v, cond)) return false;
    } else if (!contem(v, cond)) {
      return false;
    }
  }
  return true;
}

function ordenar(lista, sort) {
  const partes = String(sort || '-created_date').split(',').map((x) => x.trim()).filter(Boolean)
    .map((p) => ({ desc: p.startsWith('-'), campo: p.replace(/^[-+]/, '') }));
  return [...lista].sort((a, b) => {
    for (const { desc, campo } of partes) {
      const x = a[campo]; const y = b[campo];
      if (vazio(x) && vazio(y)) continue;
      if (vazio(x)) return 1; // nulos sempre por último
      if (vazio(y)) return -1;
      const c = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), 'pt-BR');
      if (c) return desc ? -c : c;
    }
    return String(a.id).localeCompare(String(b.id));
  });
}

const escolherCampos = (r, fields) => {
  if (!fields) return r;
  const lista = Array.isArray(fields) ? fields : String(fields).split(',');
  const out = {};
  for (const k of [...META, ...lista]) if (k in r) out[k] = r[k];
  return out;
};

const codCursor = (n) => btoa(`o:${n}`);
const lerCursor = (c) => { try { const s = atob(c); return s.startsWith('o:') ? Number(s.slice(2)) || 0 : 0; } catch { return 0; } };

// Mesmo contrato de list/filter do adaptador (formato simples ou paginado)
export function consultarLocal(todos, query, sort, limit, skip, fields) {
  const filtrados = (todos || []).filter((r) => casa(r, query));
  if (sort && typeof sort === 'object') {
    const op = sort;
    if ('distinct' in op) {
      const vals = new Set();
      for (const r of filtrados) { const v = r[op.distinct]; if (!vazio(v) && v !== '') vals.add(v); }
      return { items: [...vals], next_cursor: null };
    }
    const lim = Number(op.limit) || 100;
    const de = op.cursor ? lerCursor(op.cursor) : 0;
    const lista = ordenar(filtrados, op.sort);
    const pagina = lista.slice(de, de + lim).map((r) => escolherCampos(r, op.fields));
    return { items: pagina, next_cursor: de + lim < lista.length ? codCursor(de + lim) : null };
  }
  const de = Number(skip) || 0;
  const lista = ordenar(filtrados, sort).slice(de, limit ? de + Number(limit) : undefined);
  return lista.map((r) => escolherCampos(r, fields));
}
