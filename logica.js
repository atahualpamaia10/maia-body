/* MAIA Body Office: as contas (dia, macros, jogo, shape, boneco). Sem DOM, testável no node. */
(function (root) {
  const kcal = i => 4 * (+i.p || 0) + 4 * (+i.c || 0) + 9 * (+i.g || 0);
  const soma = itens => (itens || []).reduce((a, i) => ({ p: a.p + (+i.p || 0), c: a.c + (+i.c || 0), g: a.g + (+i.g || 0) }), { p: 0, c: 0, g: 0 });

  /* Datas locais em AAAA-MM-DD */
  const pad = n => String(n).padStart(2, '0');
  const iso = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  const dt = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
  const soma1 = (s, n) => { const d = dt(s); d.setDate(d.getDate() + n); return iso(d); };
  const entre = (a, b) => Math.round((dt(b) - dt(a)) / 864e5);

  /* Refeição: marcada usa os itens trocados ou os do plano; não marcada não conta */
  function itensDaRefeicao(ref, dia) {
    const r = dia && dia.ref && dia.ref[ref.id];
    if (!r || !r.ok) return [];
    return Array.isArray(r.itens) && r.itens.length ? r.itens : ref.itens;
  }

  function totalDia(dia, plano) {
    const itens = [];
    (plano.refeicoes || []).forEach(ref => itens.push(...itensDaRefeicao(ref, dia)));
    if (dia && Array.isArray(dia.extras)) itens.push(...dia.extras);
    const t = soma(itens);
    t.kcal = 4 * t.p + 4 * t.c + 9 * t.g;
    return t;
  }

  const marcadas = (dia, plano) => (plano.refeicoes || []).filter(r => dia && dia.ref && dia.ref[r.id] && dia.ref[r.id].ok).length;
  const protOk = (t, meta) => t.p >= 0.9 * meta.p;

  /* Dia fechado: todas marcadas, calorias entre 90% e 110% da meta, proteína em 90% ou mais */
  function fechado(dia, plano, meta) {
    const n = (plano.refeicoes || []).length;
    if (!n || marcadas(dia, plano) < n) return false;
    const t = totalDia(dia, plano);
    return t.kcal >= 0.9 * meta.kcal && t.kcal <= 1.1 * meta.kcal && protOk(t, meta);
  }

  /* Sequência: dias fechados seguidos até hoje; hoje ainda aberto não quebra */
  function sequencia(dias, plano, meta, hoje) {
    const ok = d => !!dias[d] && fechado(dias[d], plano, meta);
    let d = ok(hoje) ? hoje : soma1(hoje, -1), n = 0;
    while (ok(d)) { n++; d = soma1(d, -1); }
    return n;
  }

  function maiorSeq(datas, teste) {
    let best = 0, cur = 0, prev = null;
    datas.slice().sort().forEach(d => {
      if (teste(d)) { cur = prev && entre(prev, d) === 1 ? cur + 1 : 1; prev = d; best = Math.max(best, cur); }
      else { cur = 0; prev = null; }
    });
    return best;
  }

  /* Medidas */
  const MED = [
    ['ombro', 'Ombro (volta)', 1], ['ombroFrente', 'Ombro (frente)', 1], ['torax', 'Tórax', 1],
    ['cintura', 'Cintura', -1], ['abdomen', 'Abdômen', -1], ['quadril', 'Quadril', 0],
    ['bracoD', 'Braço dir.', 1], ['bracoE', 'Braço esq.', 1],
    ['bracoCD', 'Braço contraído dir.', 1], ['bracoCE', 'Braço contraído esq.', 1],
    ['antD', 'Antebraço dir.', 1], ['antE', 'Antebraço esq.', 1],
    ['coxaD', 'Coxa dir.', 1], ['coxaE', 'Coxa esq.', 1],
    ['pantD', 'Panturrilha dir.', 1], ['pantE', 'Panturrilha esq.', 1]
  ];
  const COMPLETA = ['ombro', 'torax', 'cintura', 'abdomen', 'quadril', 'bracoD', 'bracoE', 'antD', 'antE', 'coxaD', 'coxaE', 'pantD', 'pantE'];
  const ordena = meds => meds.slice().sort((a, b) => a.data < b.data ? -1 : a.data > b.data ? 1 : 0);
  const completa = m => !m.aprox && COMPLETA.every(k => m.v && typeof m.v[k] === 'number');

  const shapeDe = m => m && m.v && m.v.ombro && m.v.cintura ? m.v.ombro / m.v.cintura : null;
  function shapeAtual(meds) {
    const c = ordena(meds).filter(shapeDe);
    return c.length ? { valor: shapeDe(c[c.length - 1]), med: c[c.length - 1] } : null;
  }
  /* Levels de 0,05 em 0,05 a partir de 1,20; o LEVEL 1 vai de 1,20 a 1,25 */
  function shapeLevel(s) {
    const n = Math.max(1, Math.floor((s - 1.2) / 0.05 + 1e-9) + 1);
    const base = 1.2 + (n - 1) * 0.05, meta = base + 0.05;
    return { n, base, meta, pct: Math.max(0, Math.min(100, (s - base) / 0.05 * 100)) };
  }

  const bracoC = m => m && m.v ? Math.max(m.v.bracoCD || 0, m.v.bracoCE || 0) || null : null;

  /* Cintura subiu nas duas últimas medições que têm cintura */
  function alertaCintura(meds) {
    const c = ordena(meds).filter(m => m.v && typeof m.v.cintura === 'number').map(m => m.v.cintura);
    const n = c.length;
    return n >= 3 && c[n - 1] > c[n - 2] && c[n - 2] > c[n - 3];
  }

  function recordes(meds) {
    const out = {};
    ordena(meds).forEach(m => MED.forEach(([k, , dir]) => {
      const v = m.v && m.v[k];
      if (dir === 0 || typeof v !== 'number') return;
      if (!out[k] || (dir > 0 ? v > out[k].v : v < out[k].v)) out[k] = { v, rotulo: m.rotulo || m.data };
    }));
    return out;
  }

  /* Contagem: medir 28 dias depois da última medição completa; pesar 7 depois da última pesagem */
  function proximas(meds, pesos, hoje) {
    const mc = ordena(meds).filter(completa), ps = pesos.map(p => p.data).sort();
    const um = mc.length ? mc[mc.length - 1].data : null, up = ps.length ? ps[ps.length - 1] : null;
    return {
      medir: um ? Math.max(0, entre(hoje, soma1(um, 28))) : 0,
      pesar: up ? Math.max(0, entre(hoje, soma1(up, 7))) : 0
    };
  }

  /* Gasto calórico como na planilha: Harris-Benedict com fator de atividade */
  const gasto = (kg, perfil) => (66.5 + 13.75 * kg + 5 * perfil.altura - 6.8 * perfil.idade) * perfil.fa;

  /* Jogo */
  const XP = { refeicao: 10, fechado: 50, proteina: 20, pesagem: 30, medicao: 100, conquista: 100 };

  function conquistas(st) {
    const { dias, plano, meta, meds, pesos } = st;
    const datas = Object.keys(dias);
    const fech = d => fechado(dias[d], plano, meta);
    const best = maiorSeq(datas, fech);
    const protBest = maiorSeq(datas, d => protOk(totalDia(dias[d], plano), meta));
    const mc = ordena(meds).filter(completa);
    const base = mc[0];
    const ult = ordena(meds);
    const ps = pesos.map(p => p.data).sort();
    let semanas = 0, bestSem = 0;
    ps.forEach((d, i) => { semanas = i && entre(ps[i - 1], d) <= 8 ? semanas + 1 : 1; bestSem = Math.max(bestSem, semanas); });
    const bracoMax = Math.max(0, ...mc.map(m => Math.max(m.v.bracoD, m.v.bracoE)));
    const bracoBase = base ? Math.max(base.v.bracoD, base.v.bracoE) : null;
    const ombroF = Math.max(0, ...ult.map(m => (m.v && m.v.ombroFrente) || 0));
    const shapes = ordena(meds).map(shapeDe).filter(Boolean);
    const shapeRec = shapes.length >= 2 && shapes[shapes.length - 1] > Math.max(...shapes.slice(0, -1));
    const cints = mc.map(m => m.v.cintura);
    let estavel = false;
    for (let i = 2; i < cints.length; i++) if (cints[i - 1] <= cints[i - 2] + 0.5 && cints[i] <= cints[i - 1] + 0.5) estavel = true;
    const c40 = Math.max(0, ...meds.map(bracoC).filter(Boolean));
    const sh = shapeAtual(meds);
    const f1 = v => String(Math.round(v * 10) / 10).replace('.', ',');
    return [
      { id: 'dia1', nome: 'Primeiro dia fechado', ok: best >= 1, prog: best >= 1 ? '' : 'feche um dia' },
      { id: 'med1', nome: 'Primeira medição completa', ok: mc.length >= 1, prog: mc.length ? '' : 'medir tudo, dos dois lados' },
      { id: 'seq7', nome: '7 dias seguidos', ok: best >= 7, prog: `${Math.min(best, 7)} de 7` },
      { id: 'prot7', nome: 'Semana de proteína', ok: protBest >= 7, prog: `${Math.min(protBest, 7)} de 7 dias` },
      { id: 'peso4', nome: 'Mês de pesagens', ok: bestSem >= 4, prog: `${Math.min(bestSem, 4)} de 4 semanas` },
      { id: 'seq30', nome: '30 dias seguidos', ok: best >= 30, prog: `${Math.min(best, 30)} de 30` },
      { id: 'braco1', nome: '+1 cm de braço', ok: bracoBase != null && bracoMax >= bracoBase + 1, prog: bracoBase != null ? `${f1(Math.max(0, bracoMax - bracoBase))} de 1 cm` : 'depois da primeira medição' },
      { id: 'ombro66', nome: 'Ombro passou de 66', ok: ombroF > 66, prog: `${f1(ombroF)} pela frente` },
      { id: 'shape', nome: 'Shape recorde', ok: shapeRec, prog: 'shape acima de todas as medições anteriores' },
      { id: 'cint3', nome: 'Cintura estável por 3 medições', ok: estavel, prog: `${Math.min(cints.length, 3)} de 3 medições` },
      { id: 'seq100', nome: '100 dias seguidos', ok: best >= 100, prog: `${Math.min(best, 100)} de 100` },
      { id: 'road40', nome: 'Road to 40', ok: c40 >= 40, prog: c40 ? `${f1(c40)} de 40 cm contraído` : 'medir contraído' },
      { id: 'adonis', nome: 'Road to 1.618', ok: !!sh && sh.valor >= 1.618, prog: sh ? `${sh.valor.toFixed(3).replace('.', ',')} de 1,618` : 'medir ombro e cintura' }
    ];
  }

  function xp(st) {
    const { dias, plano, meta, meds, pesos } = st;
    const partes = { refeicoes: 0, fechados: 0, proteina: 0, pesagens: 0, medicoes: 0, conquistas: 0 };
    Object.keys(dias).forEach(d => {
      const dia = dias[d];
      partes.refeicoes += marcadas(dia, plano) * XP.refeicao;
      if (fechado(dia, plano, meta)) partes.fechados += XP.fechado;
      if (marcadas(dia, plano) && protOk(totalDia(dia, plano), meta)) partes.proteina += XP.proteina;
    });
    partes.pesagens = pesos.length * XP.pesagem;
    partes.medicoes = meds.filter(completa).length * XP.medicao;
    partes.conquistas = conquistas(st).filter(c => c.ok).length * XP.conquista;
    const total = Object.values(partes).reduce((a, b) => a + b, 0);
    return { total, partes };
  }

  /* Level n começa em 125·n·(n−1) XP: 0, 250, 750, 1.500, 2.500... */
  function level(total) {
    let n = 1;
    while (125 * (n + 1) * n <= total) n++;
    const de = 125 * n * (n - 1), ate = 125 * (n + 1) * n;
    return { n, de, ate, pct: (total - de) / (ate - de) * 100 };
  }

  /* Boneco: largura de cada parte cresce com a medida, com o exagero calibrado pra 1 cm aparecer */
  const REF = { ombro: 120, ombroFrente: 64, torax: 104, cintura: 86, quadril: 105, braco: 33.5, ant: 28, coxa: 64, pant: 40 };
  const fator = (v, ref, e) => v ? 1 + (e || 3) * (v / ref - 1) : 1; /* tronco com exagero 2, braços e pernas com 3 */

  /* Junta as medidas mais recentes de cada chave até a medição dada (valores que faltam vêm da anterior) */
  function corpoEm(meds, ate) {
    const v = {};
    ordena(meds).filter(m => m.data <= ate).forEach(m => {
      const mv = m.v || {};
      if (mv.ombro || mv.ombroFrente) { delete v.ombro; delete v.ombroFrente; } /* ombro vem só da medição mais recente que mediu ombro */
      Object.assign(v, mv);
    });
    return v;
  }

  /* modo 'frente' ou 'volta': o boneco e o contorno usam a mesma régua de ombro */
  function formas(v, modo) {
    const ombroF = modo === 'frente' ? fator(v.ombroFrente, REF.ombroFrente, 2) : fator(v.ombro, REF.ombro, 2);
    return {
      /* larguras-base tiradas da foto dele, em cabeças: ombro 1,8, peito 1,5, cintura 1,3, braço 0,4, coxa 0,65 */
      S: 40 * ombroF, T: 33 * fator(v.torax, REF.torax, 2), W: 28 * fator(v.cintura, REF.cintura, 2), H: 32 * fator(v.quadril, REF.quadril, 2),
      bD: 17 * fator(v.bracoD, REF.braco), bE: 17 * fator(v.bracoE, REF.braco),
      aD: 14 * fator(v.antD, REF.ant), aE: 14 * fator(v.antE, REF.ant),
      cD: 30 * fator(v.coxaD, REF.coxa), cE: 30 * fator(v.coxaE, REF.coxa),
      pD: 19 * fator(v.pantD, REF.pant), pE: 19 * fator(v.pantE, REF.pant)
    };
  }

  const api = { kcal, soma, iso, soma1, entre, itensDaRefeicao, totalDia, marcadas, fechado, sequencia, maiorSeq, MED, COMPLETA, ordena, completa, shapeDe, shapeAtual, shapeLevel, bracoC, alertaCintura, recordes, proximas, gasto, XP, conquistas, xp, level, corpoEm, formas, REF };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.BO = api;
})(this);
