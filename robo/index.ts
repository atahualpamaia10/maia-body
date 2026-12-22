/* The Journey: robô dos avisos (função habits-avisos no Supabase).
   Chamado pelo agendador do banco com ?tipo= (minuto, manha, treino, dieta, noite, semana).
   As contas vêm do logica.js publicado no site, as mesmas da tela. */
import webpush from 'npm:web-push@3.6.7';
import { createClient } from 'npm:@supabase/supabase-js@2';
import { monta } from './avisos.mjs';

const U = '6dc7d87a-b508-49f9-b722-805a38a39b73';
const SITE = 'https://atahualpamaia10.github.io/maia-body/';
const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });

/* Chaves dos avisos e senha do agendador: no cofre do banco, lidas uma vez por instância */
let sec: Record<string, string> | null = null;
async function segredos() {
  if (!sec) {
    const { data, error } = await db.rpc('habits_segredos');
    if (error) throw error;
    sec = data;
    webpush.setVapidDetails(SITE, sec!.habits_vapid_public, sec!.habits_vapid_private);
  }
  return sec!;
}

async function logica() {
  const src = await (await fetch(SITE + 'logica.js', { cache: 'no-store' })).text();
  const module = { exports: {} as Record<string, unknown> };
  new Function('module', src)(module);
  return module.exports;
}

Deno.serve(async req => {
  if (req.headers.get('x-aviso') !== (await segredos()).habits_aviso_token) return new Response('não', { status: 401 });
  const tipo = new URL(req.url).searchParams.get('tipo') || 'minuto';
  const corpo = await req.json().catch(() => ({}));
  const [BO, { data: rows, error }] = await Promise.all([
    logica(),
    db.from('body_docs').select('colecao,id,data').eq('user_id', U).not('colecao', 'in', '(frases,alimentos,trocas)')
  ]);
  if (error) return new Response(error.message, { status: 500 });

  /* teste: um aviso simples pros aparelhos (ou pra uma inscrição mandada no corpo, pra conferir o envio) */
  const r = tipo === 'teste'
    ? { msgs: [{ title: 'The Journey', body: 'Avisos ligados.', aba: 'home', tag: 'teste' }], mudou: false, av: null,
        subs: corpo.sub ? [{ id: 'teste', sub: corpo.sub }] : rows!.filter(x => x.colecao === 'push').map(x => ({ id: x.id, ...x.data })) }
    : monta(BO, rows, tipo);

  /* grava antes de enviar, pra próxima passada não repetir */
  if (r.mudou) await db.from('body_docs').upsert({ user_id: U, colecao: 'config', id: 'avisos', data: r.av, updated_at: new Date().toISOString() });

  const res: unknown[] = [];
  for (const m of r.msgs) for (const s of r.subs) {
    try {
      const x = await webpush.sendNotification(s.sub, JSON.stringify(m), { TTL: 6 * 3600, urgency: 'high' });
      res.push({ id: s.id, status: x.statusCode });
    } catch (e) {
      const code = (e as { statusCode?: number }).statusCode;
      res.push({ id: s.id, status: code || String(e) });
      /* aparelho desinstalou ou tirou a permissão: apaga a inscrição */
      if ((code === 404 || code === 410) && s.id !== 'teste') await db.from('body_docs').delete().eq('user_id', U).eq('colecao', 'push').eq('id', s.id);
    }
  }
  return Response.json({ tipo, msgs: r.msgs.map(m => m.title), res });
});
