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

  /* Meta e plano que valiam numa data. config/historico guarda {lista: [{desde, meta, refeicoes}]}:
     vale a última entrada com desde até a data (data antes da primeira: a primeira).
     Sem histórico, valem os atuais (config/perfil e plano/padrao). Assim mudar a meta não muda o resultado dos dias passados. */
  function vigente(hist, data, plano, meta) {
    const l = ((hist && hist.lista) || []).filter(h => h && h.desde && h.meta && Array.isArray(h.refeicoes))
      .sort((a, b) => a.desde < b.desde ? -1 : a.desde > b.desde ? 1 : 0);
    if (!l.length) return { plano, meta };
    const h = l.filter(x => x.desde <= data).pop() || l[0], m = h.meta;
    return { plano: { refeicoes: h.refeicoes }, meta: { kcal: +m.kcal || 0, p: +m.p || 0, c: +m.c || 0, g: +m.g || 0 } };
  }
  /* Dia fechado julgado pela meta e pelo plano da data dele */
  function fechadoEm(dias, d, hist, plano, meta) {
    if (!dias[d]) return false;
    const v = vigente(hist, d, plano, meta);
    return fechado(dias[d], v.plano, v.meta);
  }

  /* Sequência: dias fechados seguidos até hoje; hoje ainda aberto não quebra */
  function sequencia(dias, plano, meta, hoje, hist) {
    const ok = d => fechadoEm(dias, d, hist, plano, meta);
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

  /* Atividades do dia: treinos (lista de tipos), alongamento e meditação. Não entram no dia fechado. */
  const TIPOS = { casa: 'Em casa', academia: 'Academia', futebol: 'Futebol', corrida: 'Corrida' };
  const nomeTipo = t => TIPOS[t] || t;
  function atividades(dias) {
    const out = { treinos: 0, tipos: {}, along: 0, medit: 0 };
    Object.values(dias).forEach(d => {
      (d && Array.isArray(d.treinos) ? d.treinos : []).forEach(t => { out.treinos++; out.tipos[t] = (out.tipos[t] || 0) + 1; });
      if (d && d.along) out.along++;
      if (d && d.medit) out.medit++;
    });
    return out;
  }

  /* Troféus em cinco níveis. Sobe de nível ao ganhar todos os troféus do nível. */
  const NIVEIS = ['Começo', 'Ritmo', 'Disciplina', 'Elite', 'Lenda'];
  const MARCOS = [5, 10, 25, 50, 100];
  /* +1 cm (ou −1 cm) desde a primeira medição completa; vale o lado que mudar primeiro */
  const CM = [['ombro', 'ombro', ['ombro'], 1], ['torax', 'tórax', ['torax'], 1], ['braco', 'braço', ['bracoD', 'bracoE'], 1], ['ant', 'antebraço', ['antD', 'antE'], 1],
    ['coxa', 'coxa', ['coxaD', 'coxaE'], 1], ['pant', 'panturrilha', ['pantD', 'pantE'], 1], ['cintura', 'cintura', ['cintura'], -1], ['abdomen', 'abdômen', ['abdomen'], -1]];

  /* Musculação nos troféus: semanas com todos os músculos na faixa e recordes de carga */
  function semanasCompletas(treino, exs, metas) {
    const sems = [...new Set(Object.keys(treino || {}).map(segunda))];
    return sems.filter(s => {
      const r = seriesMusc(treino, exs, s, soma1(s, 6));
      return MUSC.every(([k]) => (r[k] || 0) >= metas[k][0]);
    }).length;
  }
  /* Aumento de carga: treino em que o exercício passou da maior carga que já tinha feito */
  function aumentosCarga(treino) {
    const max = {};
    let n = 0;
    Object.keys(treino || {}).sort().forEach(d => {
      const dia = {};
      (treino[d].itens || []).forEach(it => (it.series || []).forEach(x => { dia[it.ex] = Math.max(dia[it.ex] || 0, +x.kg || 0); }));
      Object.entries(dia).forEach(([ex, kg]) => {
        if (kg > 0 && max[ex] != null && kg > max[ex]) n++;
        max[ex] = Math.max(max[ex] || 0, kg);
      });
    });
    return n;
  }

  function conquistas(st) {
    const { dias, plano, meta, meds, pesos } = st;
    const treino = st.treino || {}, exs = st.exs || {}, metas = st.metas || METAS;
    const datas = Object.keys(dias);
    const fech = d => fechadoEm(dias, d, st.hist, plano, meta);
    const best = maiorSeq(datas, fech);
    const protBest = maiorSeq(datas, d => { const v = vigente(st.hist, d, plano, meta); return protOk(totalDia(dias[d], v.plano), v.meta); });
    const o = ordena(meds), mc = o.filter(completa), base = mc[0];
    const ps = pesos.map(p => p.data).sort();
    let semanas = 0, bestSem = 0;
    ps.forEach((d, i) => { semanas = i && entre(ps[i - 1], d) <= 8 ? semanas + 1 : 1; bestSem = Math.max(bestSem, semanas); });
    const cints = mc.map(m => m.v.cintura);
    let estavel = false;
    for (let i = 2; i < cints.length; i++) if (cints[i - 1] <= cints[i - 2] + 0.5 && cints[i] <= cints[i - 1] + 0.5) estavel = true;
    const c40 = Math.max(0, ...meds.map(bracoC).filter(Boolean));
    const sh = shapeAtual(meds);
    const at = atividades(dias);
    const semC = semanasCompletas(treino, exs, metas), cargas = aumentosCarga(treino);
    const v2 = Math.max(0, ...(st.vo2 || []).map(x => +x.valor || 0));
    const f1 = v => String(Math.round(v * 10) / 10).replace('.', ',');
    const f3 = v => v.toFixed(3).replace('.', ',');
    const seq = (n, nv) => ({ id: 'seq' + n, nivel: nv, nome: n + ' dias seguidos', ok: best >= n, prog: `${Math.min(best, n)} de ${n}` });
    const ativ = (nv) => {
      const n = MARCOS[nv];
      return [['treino', 'treinos', at.treinos], ['along', 'alongamentos', at.along], ['medit', 'meditações', at.medit]]
        .map(([k, nome, v]) => ({ id: k + n, nivel: nv, nome: n + ' ' + nome, ok: v >= n, prog: `${Math.min(v, n)} de ${n}` }));
    };
    /* Escadinhas: shape até 1,618 e braço contraído até 40, um degrau por nível */
    const shapeDeg = (alvo, nv, id, nome) => ({ id, nivel: nv, nome: nome || 'Shape ' + String(alvo.toFixed(2)).replace('.', ','), ok: !!sh && sh.valor >= alvo, prog: sh ? `${f3(sh.valor)} de ${f3(alvo)}` : 'medir ombro e cintura' });
    const bracoDeg = (cm, nv, id, nome) => ({ id, nivel: nv, nome: nome || `Braço ${cm} cm`, ok: c40 >= cm, prog: c40 ? `${f1(c40)} de ${cm} cm contraído` : 'medir contraído' });
    /* VO2 máx. do Garmin: escadinha até 54, o "superior" da tabela da Garmin pra 30 a 39 anos */
    const vo2Deg = (alvo, nv, id, nome) => ({ id, nivel: nv, nome: nome || 'VO2 ' + alvo, ok: v2 >= alvo, prog: v2 ? `${f1(v2)} de ${alvo}` : 'mandar o VO2 do Garmin' });
    const musc = nv => {
      const s = [1, 4, 12, 26][nv - 1], c = [5, 10, 25, 50][nv - 1];
      return [
        { id: 'sem' + s, nivel: nv, nome: s === 1 ? '1 semana completa' : s + ' semanas completas', ok: semC >= s, prog: `${Math.min(semC, s)} de ${s}` },
        { id: 'carga' + c, nivel: nv, nome: c + ' aumentos de carga', ok: cargas >= c, prog: `${Math.min(cargas, c)} de ${c}` }
      ];
    };
    const cm = CM.map(([id, nome, ks, dir]) => {
      let mud = 0;
      if (base) ks.forEach(k => {
        if (typeof base.v[k] !== 'number') return;
        o.filter(m => m.data > base.data && m.v && typeof m.v[k] === 'number').forEach(m => { mud = Math.max(mud, dir * (m.v[k] - base.v[k])); });
      });
      return { id: 'cm' + id, nivel: 3, nome: (dir > 0 ? '+1 cm de ' : '−1 cm de ') + nome, ok: mud >= 1, prog: base ? `${f1(mud)} de 1 cm` : 'depois da primeira medição' };
    });
    return [
      { id: 'dia1', nivel: 0, nome: 'Primeiro dia fechado', ok: best >= 1, prog: best >= 1 ? '' : 'feche um dia' },
      { id: 'med1', nivel: 0, nome: 'Primeira medição completa', ok: mc.length >= 1, prog: mc.length ? '' : 'medir tudo, dos dois lados' },
      ...ativ(0),
      seq(7, 1),
      { id: 'prot7', nivel: 1, nome: 'Semana de proteína', ok: protBest >= 7, prog: `${Math.min(protBest, 7)} de 7 dias` },
      { id: 'peso4', nivel: 1, nome: 'Mês de pesagens', ok: bestSem >= 4, prog: `${Math.min(bestSem, 4)} de 4 semanas` },
      shapeDeg(1.40, 1, 'shape140'),
      bracoDeg(37, 1, 'braco37'),
      vo2Deg(50, 1, 'vo250'),
      ...musc(1),
      ...ativ(1),
      seq(30, 2),
      { id: 'cint3', nivel: 2, nome: 'Cintura estável por 3 medições', ok: estavel, prog: `${Math.min(cints.length, 3)} de 3 medições` },
      shapeDeg(1.45, 2, 'shape145'),
      bracoDeg(38, 2, 'braco38'),
      vo2Deg(51, 2, 'vo251'),
      ...musc(2),
      ...ativ(2),
      ...cm,
      shapeDeg(1.50, 3, 'shape150'),
      bracoDeg(39, 3, 'braco39'),
      vo2Deg(52, 3, 'vo252'),
      ...musc(3),
      ...ativ(3),
      seq(100, 4),
      bracoDeg(40, 4, 'road40', 'Road to 40'),
      shapeDeg(1.618, 4, 'adonis', 'Road to 1.618'),
      vo2Deg(54, 4, 'vo254', 'VO2 Elite'),
      ...musc(4),
      ...ativ(4)
    ];
  }

  /* Nível atual: o primeiro com troféu faltando (todos completos: fica no último) */
  function nivel(cq) {
    const por = NIVEIS.map((_, i) => cq.filter(c => c.nivel === i));
    let i = por.findIndex(l => l.some(c => !c.ok));
    const fim = i < 0; if (fim) i = NIVEIS.length - 1;
    const l = por[i], feitos = l.filter(c => c.ok).length;
    return { i, nome: NIVEIS[i], feitos, total: l.length, trofeus: l, todos: cq.filter(c => c.ok).length, de: cq.length, fim, pct: feitos / l.length * 100 };
  }

  /* Boneco: largura de cada parte cresce com a medida, com o exagero calibrado pra 1 cm aparecer */
  const REF = { ombro: 120, ombroFrente: 64, torax: 104, cintura: 86, quadril: 105, braco: 33.5, ant: 28, coxa: 64, pant: 40 };
  const fator = (v, ref) => v ? v / ref : 1; /* largura proporcional aos centímetros, sem exagero */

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
      /* tronco: larguras-base tiradas da foto dele. Braço, antebraço, coxa e panturrilha: a largura é a volta medida dividida por pi, na escala do desenho (cabeça de 23 cm) */
      S: 40 * ombroF, T: 33 * fator(v.torax, REF.torax, 2), W: 28 * fator(v.cintura, REF.cintura, 2), H: 32 * fator(v.quadril, REF.quadril, 2),
      bD: 18.3 * fator(v.bracoD, REF.braco), bE: 18.3 * fator(v.bracoE, REF.braco),
      aD: 15.3 * fator(v.antD, REF.ant), aE: 15.3 * fator(v.antE, REF.ant),
      cD: 35 * fator(v.coxaD, REF.coxa), cE: 35 * fator(v.coxaE, REF.coxa),
      pD: 21.9 * fator(v.pantD, REF.pant), pE: 21.9 * fator(v.pantE, REF.pant)
    };
  }

  /* Musculação: séries por músculo na semana (segunda a domingo) e progressão de carga por exercício */
  const MUSC = [['peito', 'Peito'], ['costas', 'Costas'], ['trapezio', 'Trapézio'], ['ombroFrontal', 'Ombro frontal'], ['ombroLateral', 'Ombro lateral'], ['ombroPosterior', 'Ombro posterior'],
    ['biceps', 'Bíceps'], ['triceps', 'Tríceps'], ['antebraco', 'Antebraço'], ['abdomen', 'Abdômen'], ['quadriceps', 'Quadríceps'], ['posterior', 'Posterior de coxa'], ['gluteo', 'Glúteo'], ['panturrilha', 'Panturrilha']];
  /* Faixa de séries por semana: 10 a 20 (Schoenfeld, Ogborn e Krieger, 2017); a partir de 14 nos que fazem o V e o braço */
  const PRIORIDADE = ['costas', 'ombroLateral', 'biceps', 'triceps'];
  const METAS = Object.fromEntries(MUSC.map(([k]) => [k, PRIORIDADE.includes(k) ? [14, 20] : [10, 20]]));
  const segunda = s => soma1(s, -((dt(s).getDay() + 6) % 7));

  /* Séries de cada músculo entre duas datas: cada série vale o peso do músculo no exercício (1 o principal, 0,5 o secundário) */
  function seriesMusc(treino, exs, de, ate) {
    const out = {};
    Object.entries(treino).forEach(([d, t]) => {
      if (d < de || d > ate) return;
      (t.itens || []).forEach(it => {
        const e = exs[it.ex], n = (it.series || []).length;
        if (e) Object.entries(e.musc || {}).forEach(([m, w]) => { out[m] = (out[m] || 0) + n * w; });
      });
    });
    return out;
  }
  /* Último dia em que cada músculo trabalhou, como principal ou secundário */
  function ultimoMusc(treino, exs) {
    const out = {};
    Object.keys(treino).sort().forEach(d => (treino[d].itens || []).forEach(it => {
      const e = exs[it.ex];
      if (e && (it.series || []).length) Object.keys(e.musc || {}).forEach(m => { out[m] = d; });
    }));
    return out;
  }
  /* Pra treinar: os músculos com mais séries faltando na semana, fora os que trabalharam hoje ou ontem.
     Empate: primeiro os do V e do braço, depois os grandes; ombro frontal, trapézio e antebraço já ganham série dos outros exercícios */
  const ORDEM = ['costas', 'ombroLateral', 'biceps', 'triceps', 'peito', 'quadriceps', 'posterior', 'gluteo', 'ombroPosterior', 'panturrilha', 'abdomen', 'trapezio', 'ombroFrontal', 'antebraco'];
  function sugestoes(treino, exs, metas, hoje) {
    const s = seriesMusc(treino, exs, segunda(hoje), hoje), ult = ultimoMusc(treino, exs);
    const todos = MUSC.map(([k, nome]) => ({ k, nome, falta: Math.max(0, metas[k][0] - (s[k] || 0)), ult: ult[k] || null })).filter(m => m.falta > 0);
    const livres = todos.filter(m => !m.ult || entre(m.ult, hoje) >= 2)
      .sort((a, b) => b.falta - a.falta || ORDEM.indexOf(a.k) - ORDEM.indexOf(b.k)).slice(0, 4);
    return { livres, faltando: todos.length };
  }

  /* Força estimada de uma série (Epley): carga × (1 + repetições / 30). Sem carga (peso do corpo), vale a repetição. */
  const e1rm = (kg, r) => kg * (1 + r / 30);
  const forca = x => (+x.kg || 0) > 0 ? e1rm(+x.kg, +x.r || 0) : +x.r || 0;
  function sessoes(treino, id) {
    return Object.keys(treino).sort()
      .map(d => ({ data: d, series: (treino[d].itens || []).filter(it => it.ex === id).flatMap(it => it.series || []) }))
      .filter(s => s.series.length);
  }
  const melhor = s => Math.max(...s.series.map(forca));
  const cargaDe = s => Math.max(...s.series.map(x => +x.kg || 0));
  /* Carga de referência do treino: a carga com mais séries (empate: a mais pesada); a série pesada isolada fica só como recorde */
  function cargaRef(s) {
    const n = {};
    s.series.forEach(x => { const k = +x.kg || 0; n[k] = (n[k] || 0) + 1; });
    return Object.keys(n).map(Number).sort((a, b) => n[b] - n[a] || b - a)[0];
  }
  /* Dupla progressão: todas as séries na carga de referência no topo da faixa, sobe a carga;
     três treinos seguidos na mesma carga sem ganhar repetição, parado; senão, mantém e busca o topo */
  function progressao(ses, ex) {
    const u = ses[ses.length - 1];
    if (!u) return null;
    const [, hi] = ex.faixa || [8, 12], passo = ex.passo || 2.5, kg = cargaRef(u);
    const reps = s => s.series.filter(x => (+x.kg || 0) === kg).reduce((a, x) => a + (+x.r || 0), 0);
    if (u.series.filter(x => (+x.kg || 0) === kg).every(x => (+x.r || 0) >= hi)) return { tipo: 'sobe', kg: kg + passo, de: kg };
    const t3 = ses.slice(-3);
    if (t3.length === 3 && t3.every(s => cargaRef(s) === kg) && reps(t3[2]) <= reps(t3[0])) return { tipo: 'parado', kg };
    return { tipo: 'mantem', kg, hi };
  }

  const api = { MUSC, PRIORIDADE, METAS, segunda, seriesMusc, ultimoMusc, sugestoes, e1rm, forca, sessoes, melhor, cargaDe, cargaRef, progressao, kcal, soma, iso, soma1, entre, itensDaRefeicao, totalDia, marcadas, fechado, vigente, fechadoEm, sequencia, maiorSeq, MED, COMPLETA, ordena, completa, shapeDe, shapeAtual, shapeLevel, bracoC, alertaCintura, recordes, proximas, gasto, TIPOS, nomeTipo, atividades, NIVEIS, MARCOS, conquistas, nivel, corpoEm, formas, REF };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.BO = api;
})(this);
