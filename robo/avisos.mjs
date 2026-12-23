/* The Journey: robô dos avisos no iPhone. Monta as mensagens a partir do banco; quem envia é o index.ts.
   Usa as contas do app (logica.js, passado como BO), então a tela e o aviso dizem a mesma coisa.
   Tipos: minuto (troféu novo e cintura), manha (8h), treino (11h), dieta (19h30), noite (22h30), semana (domingo 21h). */

const TZ = 'America/Sao_Paulo';
export const hojeSP = (d = new Date()) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);

const n0 = v => Math.round(v).toLocaleString('pt-BR');
const n1 = v => String(Math.round(v * 10) / 10).replace('.', ',');
const lista = a => a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' e ' + a[a.length - 1];
const min = s => s.charAt(0).toLowerCase() + s.slice(1);

export function estado(BO, rows) {
  const s = { dias: {}, treino: {}, exs: {}, meds: [], pesos: [], vo2: [], subs: [], perfil: {}, plano: { refeicoes: [] }, cfgTreino: {},
    rewards: { anim: [], vistos: [] }, avisos: {} };
  rows.forEach(({ colecao: c, id, data }) => {
    if (c === 'dias') s.dias[id] = data;
    else if (c === 'treino') s.treino[id] = data;
    else if (c === 'exercicios') s.exs[id] = data;
    else if (c === 'medidas') s.meds.push(Object.assign({ id }, data));
    else if (c === 'pesos') s.pesos.push(Object.assign({ id }, data));
    else if (c === 'push') s.subs.push(Object.assign({ id }, data));
    else if (c === 'vo2') s.vo2.push(data);
    else if (c === 'plano' && id === 'padrao') s.plano = data;
    else if (c === 'config' && id === 'perfil') s.perfil = data;
    else if (c === 'config' && id === 'historico') s.hist = data;
    else if (c === 'config' && id === 'treino') s.cfgTreino = data || {};
    else if (c === 'config' && id === 'rewards') s.rewards = Object.assign({ anim: [], vistos: [] }, data);
    else if (c === 'config' && id === 'avisos') s.avisos = data || {};
  });
  const p = s.perfil || {};
  s.meta = { kcal: +p.kcal || 0, p: +p.p || 0, c: +p.c || 0, g: +p.g || 0 };
  s.metas = Object.assign({}, BO.METAS, s.cfgTreino.metas || {});
  /* cópia funda: mexer em s.av não pode mexer em s.avisos, senão a comparação no fim não vê a mudança e nada é gravado */
  s.av = JSON.parse(JSON.stringify({ pend: {}, env: {}, ganhos: {}, ...s.avisos }));
  return s;
}

/* Meta e plano que valiam na data (os mesmos da tela) */
const vg = (BO, s, d) => BO.vigente(s.hist, d, s.plano, s.meta);
const cqDe = (BO, s) => BO.conquistas({ dias: s.dias, plano: s.plano, meta: s.meta, hist: s.hist, meds: s.meds, pesos: s.pesos, treino: s.treino, exs: s.exs, metas: s.metas, vo2: s.vo2 });

/* Troféu de contagem que sai com mais 1 (treinos, alongamentos, semanas completas, aumentos de carga) */
function falta1(cq, re) {
  return cq.filter(c => !c.ok && re.test(c.id)).filter(c => {
    const m = /^(\d+) de (\d+)$/.exec(c.prog || '');
    return m && +m[2] - +m[1] === 1;
  });
}
const UM = { treino: 'treino', carga: 'aumento de carga', along: 'alongamento', medit: 'meditação' };
const mais1 = c => `Mais 1 ${UM[c.id.replace(/\d+$/, '')]} e sai o troféu de ${c.nome}.`;

/* Troféu novo com o app fechado: espera 1 minuto; se o app estiver aberto, ele já comemorou e marcou. Cintura subindo, logo depois de medir. */
function minuto(BO, s, hoje, agora) {
  const out = [], cq = cqDe(BO, s), anim = new Set(s.rewards.anim || []), env = s.av.env;
  cq.forEach(c => { if (c.ok && !s.av.ganhos[c.id]) s.av.ganhos[c.id] = hoje; });
  const pend = {}, prontos = [];
  cq.filter(c => c.ok && !anim.has(c.id) && !env['t:' + c.id]).forEach(c => {
    const t = s.av.pend[c.id] || agora;
    if (agora - t >= 60e3) prontos.push(c); else pend[c.id] = t;
  });
  s.av.pend = pend;
  if (prontos.length) {
    prontos.forEach(c => { env['t:' + c.id] = hoje; });
    const vistos = new Set(s.rewards.vistos || []);
    out.push({
      title: prontos.length === 1 ? 'Troféu novo: ' + prontos[0].nome : prontos.length + ' troféus novos',
      body: (prontos.length > 1 ? lista(prontos.map(c => c.nome)) + '. ' : '') + 'Abre o Rewards pra ver.',
      aba: 'rewards', tag: 'trofeu', badge: cq.filter(c => c.ok && !vistos.has(c.id)).length
    });
  }
  if (BO.alertaCintura(s.meds)) {
    const ms = BO.ordena(s.meds).filter(m => m.v && typeof m.v.cintura === 'number').slice(-3);
    const k = 'cint:' + ms[2].data;
    if (!env[k]) {
      env[k] = hoje;
      out.push({ title: 'Cintura subindo', body: `Duas medições seguidas subindo: ${lista(ms.map(m => n1(m.v.cintura)))} cm.`, aba: 'corpo', tag: 'cintura' });
    }
  }
  return out;
}

/* 8h: pesar 7 dias depois da última pesagem, medir 28 dias depois da última medição completa */
function manha(BO, s, hoje) {
  const pr = BO.proximas(s.meds, s.pesos, hoje), linhas = [];
  const up = s.pesos.map(p => p.data).sort().pop(), um = BO.ordena(s.meds).filter(BO.completa).map(m => m.data).pop();
  if (pr.pesar === 0) linhas.push('Pesar em jejum, antes do café' + (up ? ` (${BO.entre(up, hoje)} dias desde a última pesagem).` : '.'));
  if (pr.medir === 0) linhas.push('Medir tudo, dos dois lados' + (um ? ` (${BO.entre(um, hoje)} dias desde a última medição completa).` : '.'));
  if (!linhas.length) return [];
  const t = pr.pesar === 0 && pr.medir === 0 ? 'Dia de pesar e medir' : pr.pesar === 0 ? 'Dia de pesar' : 'Dia de medir';
  return [{ title: t, body: linhas.join(' '), aba: 'corpo', tag: 'manha' }];
}

/* 11h: os músculos pra hoje, o exercício que pode subir de carga e o troféu de treino que sai com mais 1 */
function treino(BO, s, hoje) {
  if (s.treino[hoje] || ((s.dias[hoje] || {}).treinos || []).length) return [];
  const sg = BO.sugestoes(s.treino, s.exs, s.metas, hoje), linhas = [];
  if (sg.livres.length) linhas.push('Pra hoje: ' + lista(sg.livres.map((m, i) => `${min(m.nome)} (${i ? '' : 'faltam '}${n1(m.falta)}${i ? '' : ' séries'})`)) + '.');
  else if (!sg.faltando) linhas.push('Semana completa em todos os músculos. Hoje dá pra descansar.');
  else linhas.push('O que falta na semana treinou ontem ou hoje. Dia de descanso ou cardio.');
  const alvo = new Set(sg.livres.map(m => m.k));
  const sobe = Object.keys(s.exs).map(id => ({ id, ex: s.exs[id], p: BO.progressao(BO.sessoes(s.treino, id), s.exs[id]) }))
    .filter(x => x.p && x.p.tipo === 'sobe')
    .sort((a, b) => Object.keys(b.ex.musc || {}).some(m => alvo.has(m)) - Object.keys(a.ex.musc || {}).some(m => alvo.has(m)))
    .slice(0, 2);
  if (sobe.length) linhas.push(lista(sobe.map(x => `${x.ex.nome} sobe pra ${n1(x.p.kg)} kg`)) + '.');
  const cq = cqDe(BO, s);
  falta1(cq, /^(treino|carga)\d+$/).slice(0, 1).forEach(c => linhas.push(mais1(c)));
  return [{ title: 'Treino de hoje', body: linhas.join(' '), aba: 'treino', tag: 'treino' }];
}

/* 19h30 (jantar às 20h): quanto falta e quanto pôr no prato. Refeição de antes não marcada conta como a do plano. */
function dieta(BO, s, hoje) {
  const v = vg(BO, s, hoje), refs = v.plano.refeicoes || [], jan = refs.find(r => r.id === 'r20') || refs[refs.length - 1];
  if (!jan) return [];
  const dia = JSON.parse(JSON.stringify(s.dias[hoje] || {}));
  dia.ref = dia.ref || {};
  if (dia.ref[jan.id] && dia.ref[jan.id].ok) return [];
  const naoMarcadas = refs.filter(r => r !== jan && !(dia.ref[r.id] && dia.ref[r.id].ok));
  naoMarcadas.forEach(r => { dia.ref[r.id] = { ok: true }; });
  const t = BO.totalDia(dia, v.plano), m = v.meta;
  /* Proporção do jantar do plano: o item de proteína e o de carboidrato, por grama */
  const gr = i => +((/(\d+)\s*g/.exec(i.n || '') || [])[1]) || 0;
  const ip = jan.itens.find(i => i.p > 0 && gr(i)), ic = jan.itens.find(i => i.c > 0 && !(i.p > 0) && gr(i));
  if (!ip || !ic) return [];
  const kp = BO.kcal(ip) / gr(ip), pp = ip.p / gr(ip), kc = BO.kcal(ic) / gr(ic);
  const r10 = v => Math.max(0, Math.round(v / 10) * 10);
  const F = Math.min(400, r10((m.p - t.p) / pp)), A = Math.min(500, r10((m.kcal - t.kcal - F * kp) / kc));
  const nomeP = (ip.n.replace(/^\d+\s*g de\s*/, '') || 'proteína'), nomeC = (ic.n.replace(/^\d+\s*g de\s*/, '') || 'carboidrato');
  const linhas = [`Até agora: ${n0(t.kcal)} de ${n0(m.kcal)} kcal e ${n0(t.p)} de ${n0(m.p)} g de proteína.`];
  if (naoMarcadas.length) linhas[0] = `Contando ${lista(naoMarcadas.map(r => min(r.nome)))} como no plano (falta marcar): ${n0(t.kcal)} de ${n0(m.kcal)} kcal e ${n0(t.p)} de ${n0(m.p)} g de proteína.`;
  if (t.kcal > 1.1 * m.kcal) linhas.push('Já passou da meta de calorias. Jantar só com a proteína.');
  else linhas.push(`Pro dia fechar: ${F} g de ${nomeP}${A ? ` e ${A} g de ${nomeC}` : ', sem carboidrato'} no jantar.`);
  if (F >= 400 && t.p + F * pp < 0.9 * m.p) linhas.push('Completa a proteína com whey.');
  return [{ title: 'Jantar', body: linhas.join(' '), aba: 'hoje', tag: 'dieta' }];
}

/* 22h30, só com o dia aberto: o que falta e a sequência em jogo */
function noite(BO, s, hoje) {
  const v = vg(BO, s, hoje), dia = s.dias[hoje] || {}, m = v.meta, refs = v.plano.refeicoes || [];
  if (BO.fechado(dia, v.plano, m)) return [];
  const t = BO.totalDia(dia, v.plano), falta = [], linhas = [];
  const nm = refs.filter(r => !(dia.ref && dia.ref[r.id] && dia.ref[r.id].ok)).map(r => min(r.nome));
  if (nm.length) linhas.push('Falta marcar ' + lista(nm) + '.');
  if (t.kcal < 0.9 * m.kcal) falta.push(`${n0(0.9 * m.kcal - t.kcal)} kcal`);
  if (t.p < 0.9 * m.p) falta.push(`${n0(0.9 * m.p - t.p)} g de proteína`);
  if (falta.length) linhas.push('Pro mínimo do dia: mais ' + lista(falta) + '.');
  if (t.kcal > 1.1 * m.kcal) linhas.push(`Passou ${n0(t.kcal - 1.1 * m.kcal)} kcal do limite do dia.`);
  const seq = BO.sequencia(s.dias, s.plano, s.meta, hoje, s.hist), cq = cqDe(BO, s), ok = id => (cq.find(c => c.id === id) || {}).ok;
  const marco = [7, 30, 100].find(n => seq + 1 === n && !ok('seq' + n));
  if (marco) linhas.push(`Fechando hoje, sai o troféu de ${marco} dias seguidos.`);
  else linhas.push(seq ? `Sequência de ${seq} ${seq === 1 ? 'dia fechado' : 'dias fechados'} em jogo.` : 'Fechando hoje, começa uma sequência nova.');
  let ps = 0;
  const protDia = d => { const x = vg(BO, s, d); return BO.totalDia(s.dias[d], x.plano).p >= 0.9 * x.meta.p; };
  for (let d = BO.soma1(hoje, -1); s.dias[d] && protDia(d); d = BO.soma1(d, -1)) ps++;
  if (ps === 6 && t.p < 0.9 * m.p && !ok('prot7')) linhas.push('Batendo a proteína hoje, sai a Semana de proteína.');
  falta1(cq, /^(along|medit)\d+$/).filter(c => !(c.id.startsWith('along') ? dia.along : dia.medit)).slice(0, 1)
    .forEach(c => linhas.push(mais1(c)));
  return [{ title: 'Dia aberto', body: linhas.join(' '), aba: 'hoje', tag: 'noite' }];
}

/* Domingo 21h: a semana de segunda a hoje */
function semana(BO, s, hoje) {
  const seg = BO.segunda(hoje), ds = Array.from({ length: BO.entre(seg, hoje) + 1 }, (_, i) => BO.soma1(seg, i));
  const fech = ds.filter(d => BO.fechadoEm(s.dias, d, s.hist, s.plano, s.meta)).length;
  const tr = ds.reduce((a, d) => a + ((s.dias[d] || {}).treinos || []).length, 0);
  const al = ds.filter(d => (s.dias[d] || {}).along).length, me = ds.filter(d => (s.dias[d] || {}).medit).length;
  const linhas = [`${fech} de 7 dias fechados. ${tr} ${tr === 1 ? 'treino' : 'treinos'}, ${al} ${al === 1 ? 'alongamento' : 'alongamentos'} e ${me} ${me === 1 ? 'meditação' : 'meditações'}.`];
  const ser = BO.seriesMusc(s.treino, s.exs, seg, hoje);
  if (!Object.keys(ser).length) linhas.push('Sem musculação lançada.');
  else {
    const ab = BO.MUSC.filter(([k]) => (ser[k] || 0) < s.metas[k][0]).map(([, n]) => min(n));
    linhas.push(!ab.length ? 'Todos os músculos na faixa.' : ab.length > 5 ? `${ab.length} músculos abaixo da faixa.` : 'Abaixo da faixa: ' + lista(ab) + '.');
  }
  const cq = cqDe(BO, s), ganhos = cq.filter(c => c.ok && s.av.ganhos[c.id] && s.av.ganhos[c.id] >= seg).map(c => c.nome);
  if (ganhos.length) linhas.push((ganhos.length === 1 ? 'Troféu da semana: ' : 'Troféus da semana: ') + lista(ganhos) + '.');
  return [{ title: 'Resumo da semana', body: linhas.join(' '), aba: 'home', tag: 'semana' }];
}

const TIPOS = { manha, treino, dieta, noite, semana };

/* Monta os avisos do tipo e devolve o estado novo do robô (o que já foi enviado, pra não repetir) */
export function monta(BO, rows, tipo, agora = Date.now()) {
  const s = estado(BO, rows), hoje = hojeSP(new Date(agora)), env = s.av.env;
  let msgs = [];
  if (tipo === 'minuto') msgs = minuto(BO, s, hoje, agora);
  else if (TIPOS[tipo] && !env[tipo + ':' + hoje]) {
    msgs = TIPOS[tipo](BO, s, hoje);
    env[tipo + ':' + hoje] = hoje;
  }
  /* Limpa o que já passou de 30 dias, menos troféu e cintura (esses não podem repetir nunca) */
  const corte = BO.soma1(hoje, -30);
  Object.keys(env).forEach(k => { if (!/^(t|cint):/.test(k) && env[k] < corte) delete env[k]; });
  /* Grava só quando muda: cada gravação faz o app aberto recarregar */
  const est = o => JSON.stringify(o, (k, v) => v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.keys(v).sort().map(x => [x, v[x]])) : v);
  return { msgs, av: s.av, mudou: est(s.av) !== est(s.avisos), subs: s.subs, hoje };
}
