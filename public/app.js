/* FB Cycling — front-end. Baseado no painel original; os dados agora vêm da API (Neon). */
let S = { pf: [], pj: [], sp: [], rc: [], tr: [] }, ME = null, CH = [];
let sc = localStorage.getItem('fb_sc') || 'pf', sb = localStorage.getItem('fb_sb') || 'fin';

const $ = (s) => document.querySelector(s);
const R = (n) => n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const N = (n, d = 1) => n.toLocaleString('pt-BR', { maximumFractionDigits: d });
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = (n) => String(n).padStart(2, '0'), ymd = (x) => x.getFullYear() + '-' + pad(x.getMonth() + 1) + '-' + pad(x.getDate());
const today = ymd(new Date());
const dt = (d) => d.split('-').reverse().join('/');
const MONTHS = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];

let toastT;
function toast(m) { const t = $('#t'); t.textContent = m; t.style.display = 'block'; clearTimeout(toastT); toastT = setTimeout(() => (t.style.display = 'none'), 3200); }
function wk(d) { const x = new Date(d + 'T00:00'); x.setDate(x.getDate() - (x.getDay() + 6) % 7); return ymd(x); }
function chart(id, cfg) { const c = document.getElementById(id); if (!c || !window.Chart) return; CH.push(new Chart(c, cfg)); }
function go(a, b) { if (a) sc = a; if (b) sb = b; localStorage.setItem('fb_sc', sc); localStorage.setItem('fb_sb', sb); draw(); window.scrollTo({ top: 0 }); }

/* ---------- API ---------- */
async function api(method, path, body) {
  const headers = { 'X-Requested-With': 'fetch' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  let r;
  try {
    r = await fetch(path, { method, headers, credentials: 'same-origin', body: body !== undefined ? JSON.stringify(body) : undefined });
  } catch { throw new Error('Sem conexão com o servidor.'); }
  if (r.status === 401 && path !== '/api/login') { ME = null; showLogin(); throw new Error('Sessão expirada. Entre novamente.'); }
  if (r.status === 204) return null;
  const j = await r.json().catch(() => ({}));
  if (r.status === 403 && j.trocarSenha) { showSenha(true); throw new Error(j.erro); }
  if (!r.ok) throw new Error(j.erro || (r.status === 413 ? 'Arquivo grande demais.' : 'Falha na comunicação com o servidor.'));
  return j;
}
// Executa uma ação desabilitando o botão e mostrando erros no toast
async function run(btn, fn) {
  if (btn) btn.disabled = true;
  try { await fn(); } catch (e) { toast(e.message); } finally { if (btn && btn.isConnected) btn.disabled = false; }
}

/* ---------- LOGIN ---------- */
function showLogin() {
  ['#hd'].forEach((s) => ($(s).hidden = true));
  ['#sc', '#sb', '#ex', '#ft'].forEach((s) => ($(s).innerHTML = ''));
  document.body.dataset.sc = 'pf';
  $('#m').innerHTML = `<form class="card login" onsubmit="event.preventDefault();login(this)">
   <div class="lg"></div><h1>FB Cycling</h1><p class="mu">Painel do atleta Felipe Baldonete</p>
   <div class="g"><div><label for="l_e">E-mail</label><input id="l_e" type="email" autocomplete="username" required></div>
   <div><label for="l_s">Senha</label><input id="l_s" type="password" autocomplete="current-password" required></div>
   <button class="btn" type="submit">Entrar</button>
   <button class="btn s" type="button" onclick="showEsqueci()">Esqueci minha senha</button></div></form>`;
  setTimeout(() => $('#l_e')?.focus(), 50);
}

/* ---------- ESQUECI MINHA SENHA ---------- */
function telaPublica(html) {
  $('#hd').hidden = true;
  ['#sc', '#sb', '#ex', '#ft'].forEach((s) => ($(s).innerHTML = ''));
  document.body.dataset.sc = 'pf';
  $('#m').innerHTML = html;
}
function showEsqueci() {
  const email = $('#l_e')?.value || '';
  telaPublica(`<form class="card login" onsubmit="event.preventDefault();esqueci(this)">
   <div class="lg"></div><h1>Esqueci minha senha</h1><p class="mu">Digite seu e-mail. Vamos enviar um link para você criar uma nova senha.</p>
   <div class="g"><div><label for="e_e">E-mail</label><input id="e_e" type="email" autocomplete="username" required value="${esc(email)}"></div>
   <button class="btn" type="submit">Enviar link</button>
   <button class="btn s" type="button" onclick="showLogin()">Voltar ao login</button></div></form>`);
  setTimeout(() => $('#e_e')?.focus(), 50);
}
function esqueci(form) {
  run(form.querySelector('button[type=submit]'), async () => {
    const r = await api('POST', '/api/esqueci', { email: $('#e_e').value });
    telaPublica(`<div class="card login"><div class="lg"></div><h1>Confira seu e-mail</h1><p class="mu">${esc(r.mensagem)}</p>
     <div class="g"><button class="btn s" onclick="showLogin()">Voltar ao login</button></div></div>`);
  });
}
function showRedefinir(token) {
  telaPublica(`<form class="card login" onsubmit="event.preventDefault();redefinir(this)">
   <div class="lg"></div><h1>Criar nova senha</h1><p class="mu">Use pelo menos 8 caracteres.</p>
   <div class="g"><div><label for="r_n1">Nova senha</label><input id="r_n1" type="password" autocomplete="new-password" minlength="8" required></div>
   <div><label for="r_n2">Repita a nova senha</label><input id="r_n2" type="password" autocomplete="new-password" minlength="8" required></div>
   <button class="btn" type="submit">Salvar e entrar</button>
   <button class="btn s" type="button" onclick="history.replaceState(null,'',location.pathname);showLogin()">Cancelar</button></div></form>`);
  $('#m form').dataset.token = token;
  setTimeout(() => $('#r_n1')?.focus(), 50);
}
function redefinir(form) {
  const nova = $('#r_n1').value;
  if (nova.length < 8) return toast('A nova senha precisa ter pelo menos 8 caracteres.');
  if (nova !== $('#r_n2').value) return toast('As duas senhas não são iguais.');
  run(form.querySelector('button[type=submit]'), async () => {
    const r = await api('POST', '/api/redefinir', { token: form.dataset.token, nova });
    history.replaceState(null, '', location.pathname);
    ME = r.nome; toast('Senha criada. Bem-vindo!');
    await load();
  });
}
function login(form) {
  run(form.querySelector('button'), async () => {
    const r = await api('POST', '/api/login', { email: $('#l_e').value, senha: $('#l_s').value });
    ME = r.nome;
    if (r.trocarSenha) showSenha(true); else await load();
  });
}

/* ---------- TROCAR SENHA ---------- */
// obrigatoria = primeiro acesso: não deixa voltar ao painel sem trocar
function showSenha(obrigatoria) {
  CH.forEach((c) => c.destroy()); CH = [];
  $('#hd').hidden = false;
  document.body.dataset.sc = 'pj';
  $('#hn').textContent = 'FB Cycling';
  $('#hs').textContent = 'Conta';
  $('#hu').textContent = ME ? 'Olá, ' + ME : '';
  ['#sc', '#sb', '#ex', '#ft'].forEach((s) => ($(s).innerHTML = ''));
  $('#m').innerHTML = `<form class="card login" onsubmit="event.preventDefault();trocarSenha(this)">
   <h1>${obrigatoria ? 'Crie sua senha' : 'Trocar senha'}</h1>
   <p class="mu">${obrigatoria ? 'Primeiro acesso: troque a senha que você recebeu por uma só sua.' : 'Use pelo menos 8 caracteres.'}</p>
   <div class="g">
   <div><label for="p_a">${obrigatoria ? 'Senha recebida' : 'Senha atual'}</label><input id="p_a" type="password" autocomplete="current-password" required></div>
   <div><label for="p_n">Nova senha (mín. 8 caracteres)</label><input id="p_n" type="password" autocomplete="new-password" minlength="8" required></div>
   <div><label for="p_c">Repita a nova senha</label><input id="p_c" type="password" autocomplete="new-password" minlength="8" required></div>
   <button class="btn" type="submit">Salvar nova senha</button>
   ${obrigatoria ? '' : '<button class="btn s" type="button" onclick="load()">Cancelar</button>'}</div></form>`;
  setTimeout(() => $('#p_a')?.focus(), 50);
}
function trocarSenha(form) {
  const atual = $('#p_a').value, nova = $('#p_n').value;
  if (nova.length < 8) return toast('A nova senha precisa ter pelo menos 8 caracteres.');
  if (nova !== $('#p_c').value) return toast('As duas senhas novas não são iguais.');
  run(form.querySelector('button[type=submit]'), async () => {
    await api('POST', '/api/senha', { atual, nova });
    toast('Senha alterada.');
    await load();
  });
}
function logout() { run(null, async () => { await api('POST', '/api/logout'); ME = null; S = { pf: [], pj: [], sp: [], rc: [], tr: [] }; showLogin(); }); }
async function load() { S = await api('GET', '/api/dados'); $('#hd').hidden = false; draw(); }

/* ---------- LAYOUT ---------- */
function draw() {
  document.body.dataset.sc = sc;
  $('#hn').textContent = sc == 'pf' ? 'Felipe Baldonete' : 'FB Cycling';
  $('#hs').textContent = sc == 'pf' ? 'Pessoa Física' : 'Pessoa Jurídica';
  $('#hu').textContent = ME ? 'Olá, ' + ME : '';
  CH.forEach((c) => c.destroy()); CH = [];
  if (window.Chart) {
    const cs = getComputedStyle(document.documentElement);
    Chart.defaults.color = cs.getPropertyValue('--mu');
    Chart.defaults.borderColor = cs.getPropertyValue('--bd');
  }
  $('#sc').innerHTML = [['pf', 'Pessoa Física'], ['pj', 'Pessoa Jurídica']].map(([k, l]) => `<button data-k="${k}" class="${sc == k ? 'on' : ''}" onclick="go('${k}')">${l}</button>`).join('');
  const T = [['fin', 'Financeiro'], ['sp', 'Patrocinadores'], ['rc', 'Provas'], ['tr', 'Treinos'], ['rel', 'Relatório semanal']];
  $('#sb').innerHTML = sc == 'pj' ? T.map(([k, l]) => `<button class="${sb == k ? 'on' : ''}" onclick="go(null,'${k}')">${l}</button>`).join('') : '';
  $('#m').innerHTML = sc == 'pf' ? fin('pf') : ({ fin: () => fin('pj'), sp, rc, tr, rel }[sb] || (() => fin('pj')))();
  $('#ex').innerHTML = '<span class="mu">Exportar para WhatsApp:</span>' + WAC.map((c, i) => `<button class="btn s" onclick="expWA(${i})">${c[0]}</button>`).join('');
  $('#ft').innerHTML = `<button class="btn s sm" onclick="abrirImport()">Importar dados do HTML antigo</button>`;
  after();
}

/* ---------- FINANCEIRO ---------- */
const CATS = { in: ['Salário', 'Patrocínio', 'Premiação', 'Outros'], out: ['Moradia', 'Alimentação', 'Equipamento', 'Viagem', 'Inscrição', 'Saúde', 'Impostos', 'Outros'] };
function fin(s) {
  const L = S[s], mk = today.slice(0, 7), sum = (t, m) => L.filter((x) => x.type == t && (!m || x.date.startsWith(m))).reduce((a, x) => a + x.val, 0);
  const pat = s == 'pj' ? S.sp.reduce((a, x) => a + x.monthly, 0) : 0;
  const sorted = [...L].sort((a, b) => b.date.localeCompare(a.date));
  return `<div class="kp"><div><small>Entradas (mês)</small><b class="in">${R(sum('in', mk))}</b></div><div><small>Saídas (mês)</small><b class="out">${R(sum('out', mk))}</b></div><div><small>Saldo (mês)</small><b>${R(sum('in', mk) - sum('out', mk))}</b></div><div><small>Saldo acumulado</small><b>${R(sum('in') - sum('out'))}</b></div>${s == 'pj' ? `<div><small>Patrocínio mensal contratado</small><b>${R(pat)}</b></div>` : ''}</div>
 <div class="card"><h2>Novo lançamento ${s == 'pf' ? '(Pessoa Física)' : '(Pessoa Jurídica)'}</h2><div class="g">
 <div><label for="f_d">Data</label><input type="date" id="f_d" value="${today}"></div>
 <div><label for="f_t">Tipo</label><select id="f_t" onchange="catOpts()"><option value="in">Entrada</option><option value="out">Saída</option></select></div>
 <div><label for="f_c">Categoria</label><select id="f_c"></select></div>
 <div><label for="f_ds">Descrição</label><input id="f_ds" maxlength="200"></div>
 <div class="full"><label for="f_v">Valor (R$)</label><input type="number" inputmode="decimal" step="0.01" min="0" id="f_v"></div>
 <button class="btn" onclick="addFin('${s}',this)">Adicionar</button></div></div>
 <div class="card"><h2>Entradas x Saídas (6 meses)</h2><div class="cv"><canvas id="cf"></canvas></div></div>
 <div class="card"><h2>Lançamentos</h2>${sorted.map((x) => `<div class="row"><div>${esc(x.desc) || esc(x.cat)}<div class="mu">${dt(x.date)} · ${esc(x.cat)}</div></div><div><b class="${x.type}">${x.type == 'in' ? '+' : '-'}${R(x.val)}</b><button class="btn d" aria-label="Excluir" onclick="del('${s}','${x.id}',this)">✕</button></div></div>`).join('') || '<div class="mu">Nenhum lançamento ainda.</div>'}</div>`;
}
function catOpts() { const t = $('#f_t').value; $('#f_c').innerHTML = CATS[t].map((c) => `<option>${c}</option>`).join(''); }
function addFin(s, btn) {
  const v = parseFloat($('#f_v').value);
  if (!(v > 0) || !$('#f_d').value) return toast('Informe data e valor.');
  run(btn, async () => {
    const x = await api('POST', '/api/lancamentos', { escopo: s, date: $('#f_d').value, type: $('#f_t').value, cat: $('#f_c').value, desc: $('#f_ds').value, val: v });
    S[s].push(x); draw(); toast('Lançamento salvo.');
  });
}
function del(k, id, btn) {
  if (!confirm('Excluir este lançamento?')) return;
  run(btn, async () => { await api('DELETE', '/api/lancamentos/' + id); S[k] = S[k].filter((x) => x.id != id); draw(); });
}
function finChart() {
  const s = sc, ms = [];
  for (let i = 5; i >= 0; i--) { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - i); ms.push(ymd(d).slice(0, 7)); }
  const f = (t) => ms.map((m) => S[s].filter((x) => x.type == t && x.date.startsWith(m)).reduce((a, x) => a + x.val, 0));
  chart('cf', { type: 'bar', data: { labels: ms.map((m) => MONTHS[+m.slice(5) - 1].slice(0, 3) + '/' + m.slice(2, 4)), datasets: [{ label: 'Entradas', data: f('in'), backgroundColor: '#0b9a72' }, { label: 'Saídas', data: f('out'), backgroundColor: '#d9534f' }] }, options: { maintainAspectRatio: false } });
}

/* ---------- PATROCINADORES ---------- */
const fileUrl = (id, k) => `/api/patrocinadores/${id}/arquivos/${k}`;
function sp() {
  const tot = S.sp.reduce((a, x) => a + x.monthly, 0);
  return `<div class="kp"><div><small>Patrocinadores</small><b>${S.sp.length}</b></div><div><small>Total mensal</small><b class="in">${R(tot)}</b></div><div><small>Projeção anual</small><b>${R(tot * 12)}</b></div></div>
 <div class="card"><h2>Novo patrocinador</h2><div class="g"><div class="full"><label for="s_n">Nome</label><input id="s_n" maxlength="200"></div><div><label for="s_w">WhatsApp (com DDD)</label><input id="s_w" inputmode="tel" placeholder="11999998888"></div><div><label for="s_v">Valor mensal (R$)</label><input type="number" inputmode="decimal" step="0.01" min="0" id="s_v"></div><button class="btn" onclick="addSp(this)">Cadastrar</button></div></div>
 ${S.sp.map((x) => `<div class="card"><div class="row" style="border:0;padding:0"><div><b>${esc(x.name)}</b><div class="mu">${esc(x.whats || 'sem WhatsApp')}</div></div><div><b class="in">${R(x.monthly)}</b>/mês <button class="btn d" aria-label="Excluir" onclick="delSp('${x.id}',this)">✕</button></div></div>
 <div class="g" style="margin-top:10px"><div class="full"><label>📄 Contrato ${x.contract ? '<span class="tag">' + esc(x.contract.name) + '</span>' : ''}</label><input type="file" accept=".pdf,.doc,.docx,image/*" onchange="att('${x.id}','contract',this)"></div>
 <div class="full"><label>📎 Proposta de patrocínio (PDF) ${x.proposal ? '<span class="tag">' + esc(x.proposal.name) + '</span>' : ''}</label><input type="file" accept="application/pdf" onchange="att('${x.id}','proposal',this)"></div></div>
 <div class="acts">${x.contract ? `<a class="btn s" href="${fileUrl(x.id, 'contract')}" download>Baixar contrato</a>` : ''}${x.proposal ? `<a class="btn s" href="${fileUrl(x.id, 'proposal')}" download>Baixar proposta</a>` : ''}<button class="btn" onclick="wa('${x.id}')">Enviar proposta no WhatsApp</button></div></div>`).join('') || '<div class="mu">Nenhum patrocinador cadastrado.</div>'}`;
}
function addSp(btn) {
  const n = $('#s_n').value.trim(), v = parseFloat($('#s_v').value);
  if (!n || !(v >= 0)) return toast('Informe nome e valor mensal.');
  run(btn, async () => { const x = await api('POST', '/api/patrocinadores', { name: n, whats: $('#s_w').value, monthly: v }); S.sp.push(x); draw(); toast('Patrocinador cadastrado.'); });
}
function delSp(id, btn) {
  const x = S.sp.find((y) => y.id == id);
  if (!confirm(`Excluir o patrocinador ${x?.name || ''} e seus arquivos?`)) return;
  run(btn, async () => { await api('DELETE', '/api/patrocinadores/' + id); S.sp = S.sp.filter((x) => x.id != id); draw(); });
}
const MIME_EXT = { pdf: 'application/pdf', doc: 'application/msword', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', heic: 'image/heic' };
const readB64 = (f) => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1] || ''); r.onerror = () => no(new Error('Não foi possível ler o arquivo.')); r.readAsDataURL(f); });
async function enviarArquivo(id, k, name, mime, data) {
  const r = await api('PUT', fileUrl(id, k), { name, mime, data });
  const x = S.sp.find((y) => y.id == id); if (x) x[k] = r;
}
function att(id, k, inp) {
  const f = inp.files[0]; if (!f) return;
  if (f.size > 3 * 1024 * 1024) { inp.value = ''; return toast('Arquivo acima de 3 MB.'); }
  const mime = f.type || MIME_EXT[(f.name.split('.').pop() || '').toLowerCase()] || '';
  toast('Enviando arquivo…');
  run(inp, async () => { await enviarArquivo(id, k, f.name, mime, await readB64(f)); draw(); toast('Arquivo salvo.'); });
}
function wa(id) {
  const x = S.sp.find((y) => y.id == id);
  if (!x.whats) return toast('Cadastre o WhatsApp do patrocinador.');
  const m = `Olá, ${x.name}! Aqui é da FB Cycling, equipe do atleta Felipe Baldonete. Segue a proposta de patrocínio${x.proposal ? ' (' + x.proposal.name + ')' : ''}. Fico à disposição para conversarmos.`;
  window.open('https://wa.me/55' + x.whats.replace(/^55/, '') + '?text=' + encodeURIComponent(m), '_blank', 'noopener');
  toast('WhatsApp aberto. Anexe o PDF baixado à conversa.');
}

/* ---------- PROVAS ---------- */
function rc() {
  const y = String(new Date().getFullYear()), L = [...S.rc].sort((a, b) => a.date.localeCompare(b.date));
  const nx = L.find((r) => r.date >= today && r.status != 'Concluída');
  const temProva = L.some((r) => r.date.startsWith(y));
  return `<div class="kp"><div><small>Provas no ano</small><b>${L.filter((r) => r.date.startsWith(y)).length}</b></div><div><small>Concluídas</small><b>${L.filter((r) => r.status == 'Concluída').length}</b></div><div><small>Próxima prova</small><b style="font-size:15px">${nx ? esc(nx.name) + ' · ' + dt(nx.date) : '—'}</b></div></div>
 <div class="card"><h2>Nova prova</h2><div class="g"><div><label for="r_d">Data</label><input type="date" id="r_d" value="${today}"></div><div><label for="r_n">Prova</label><input id="r_n" maxlength="200"></div><div><label for="r_c">Cidade</label><input id="r_c" maxlength="200"></div>
 <div><label for="r_m">Modalidade</label><select id="r_m"><option>Estrada</option><option>MTB</option><option>Contrarrelógio</option><option>Gran Fondo</option><option>Outra</option></select></div>
 <div class="full"><label for="r_s">Status</label><select id="r_s"><option>Planejada</option><option>Inscrito</option><option>Concluída</option></select></div><button class="btn" onclick="addRc(this)">Adicionar</button></div></div>
 <h2>Calendário ${y}</h2><div class="mg">${MONTHS.map((m, i) => { const k = y + '-' + pad(i + 1), l = L.filter((r) => r.date.startsWith(k)); return `<div class="card${l.length || !temProva ? '' : ' vz'}"><h3>${m}</h3>${l.map((r) => `<div class="row" style="padding:5px 0"><div><b>${r.date.slice(8)}</b> ${esc(r.name)}<div class="mu">${esc(r.city)} · ${esc(r.mod)} · <span class="tag">${esc(r.status)}</span></div></div><button class="btn d" aria-label="Excluir" onclick="delK('rc','${r.id}',this)">✕</button></div>`).join('') || '<div class="mu">—</div>'}</div>`; }).join('')}</div>`;
}
function addRc(btn) {
  if (!$('#r_n').value.trim() || !$('#r_d').value) return toast('Informe data e nome.');
  run(btn, async () => {
    const x = await api('POST', '/api/provas', { date: $('#r_d').value, name: $('#r_n').value.trim(), city: $('#r_c').value, mod: $('#r_m').value, status: $('#r_s').value });
    S.rc.push(x); draw(); toast('Prova salva.');
  });
}
const ROTA = { rc: 'provas', tr: 'treinos' };
function delK(k, id, btn) {
  if (!confirm(k == 'rc' ? 'Excluir esta prova?' : 'Excluir este treino?')) return;
  run(btn, async () => { await api('DELETE', `/api/${ROTA[k]}/${id}`); S[k] = S[k].filter((x) => x.id != id); draw(); });
}

/* ---------- TREINOS ---------- */
const TT = ['Endurance/Base', 'Intervalado', 'Limiar', 'Força', 'Recuperação', 'Prova'];
function tr() {
  const L = [...S.tr].sort((a, b) => b.date.localeCompare(a.date)), w = wk(today), cur = S.tr.filter((x) => wk(x.date) == w);
  return `<div class="kp"><div><small>Treinos na semana</small><b>${cur.length}</b></div><div><small>Horas na semana</small><b>${N(cur.reduce((a, x) => a + x.min, 0) / 60)} h</b></div><div><small>Km na semana</small><b>${N(cur.reduce((a, x) => a + x.km, 0))} km</b></div></div>
 <div class="card"><h2>Novo treino</h2><div class="g"><div><label for="t_d">Data</label><input type="date" id="t_d" value="${today}"></div>
 <div><label for="t_t">Tipo de treino</label><select id="t_t">${TT.map((t) => `<option>${t}</option>`).join('')}</select></div>
 <div><label for="t_m">Duração (min)</label><input type="number" inputmode="numeric" min="1" id="t_m"></div><div><label for="t_k">Distância (km)</label><input type="number" inputmode="decimal" step="0.1" min="0" id="t_k"></div>
 <div class="full"><label for="t_r">Esforço (1–10)</label><input type="number" inputmode="numeric" min="1" max="10" id="t_r" value="6"></div><button class="btn" onclick="addTr(this)">Registrar</button></div></div>
 <div class="card"><h2>Histórico</h2>${L.map((x) => `<div class="row"><div>${dt(x.date)} · <b>${esc(x.type)}</b><div class="mu">${x.min} min · ${N(x.km)} km · esforço ${x.rpe}/10</div></div><button class="btn d" aria-label="Excluir" onclick="delK('tr','${x.id}',this)">✕</button></div>`).join('') || '<div class="mu">Nenhum treino registrado.</div>'}</div>`;
}
function addTr(btn) {
  const m = +$('#t_m').value;
  if (!(m > 0) || !$('#t_d').value) return toast('Informe data e duração.');
  run(btn, async () => {
    const x = await api('POST', '/api/treinos', { date: $('#t_d').value, type: $('#t_t').value, min: m, km: +$('#t_k').value || 0, rpe: +$('#t_r').value || 0 });
    S.tr.push(x); draw(); toast('Treino registrado.');
  });
}

/* ---------- RELATÓRIO SEMANAL ---------- */
function weeks() {
  const o = [], d = new Date(wk(today) + 'T00:00');
  for (let i = 7; i >= 0; i--) {
    const x = new Date(d); x.setDate(x.getDate() - 7 * i);
    const k = ymd(x), l = S.tr.filter((t) => wk(t.date) == k);
    o.push({ k, n: l.length, h: l.reduce((a, t) => a + t.min, 0) / 60, km: l.reduce((a, t) => a + t.km, 0), rpe: l.length ? l.reduce((a, t) => a + t.rpe, 0) / l.length : 0 });
  }
  return o;
}
function rel() {
  const W = weeks();
  return `<div class="card"><h2>Volume semanal (km e horas)</h2><div class="cv"><canvas id="c1"></canvas></div></div>
 <div class="card"><h2>Esforço médio e nº de treinos</h2><div class="cv"><canvas id="c2"></canvas></div></div>
 <div class="card"><h2>Distribuição por tipo de treino (min)</h2><div class="cv"><canvas id="c3"></canvas></div></div>
 <div class="card"><h2>Evolução semana a semana</h2><div class="ov"><table><tr><th>Semana</th><th>Treinos</th><th>Horas</th><th>Km</th><th>Esforço</th><th>Δ Km</th></tr>
 ${W.map((w, i) => { const p = i ? W[i - 1].km : 0, d = i && p ? ((w.km - p) / p) * 100 : null; return `<tr><td>${dt(w.k).slice(0, 5)}</td><td>${w.n}</td><td>${N(w.h)}</td><td>${N(w.km)}</td><td>${w.rpe ? N(w.rpe) : '—'}</td><td class="${d > 0 ? 'in' : d < 0 ? 'out' : ''}">${d == null ? '—' : (d > 0 ? '+' : '') + N(d, 0) + '%'}</td></tr>`; }).join('')}</table></div></div>`;
}
function relCharts() {
  const W = weeks(), lb = W.map((w) => dt(w.k).slice(0, 5));
  chart('c1', { data: { labels: lb, datasets: [{ type: 'bar', label: 'Km', data: W.map((w) => w.km), backgroundColor: '#2f6fdb', yAxisID: 'y' }, { type: 'line', label: 'Horas', data: W.map((w) => w.h), borderColor: '#e69f00', backgroundColor: '#e69f00', yAxisID: 'y1' }] }, options: { maintainAspectRatio: false, scales: { y1: { position: 'right', grid: { drawOnChartArea: false } } } } });
  chart('c2', { data: { labels: lb, datasets: [{ type: 'line', label: 'Esforço médio', data: W.map((w) => w.rpe), borderColor: '#d9534f', backgroundColor: '#d9534f', yAxisID: 'y' }, { type: 'bar', label: 'Treinos', data: W.map((w) => w.n), backgroundColor: '#8a94a0', yAxisID: 'y1' }] }, options: { maintainAspectRatio: false, scales: { y: { min: 0, max: 10 }, y1: { position: 'right', grid: { drawOnChartArea: false } } } } });
  const by = {}; S.tr.forEach((t) => (by[t.type] = (by[t.type] || 0) + t.min));
  chart('c3', { type: 'doughnut', data: { labels: Object.keys(by), datasets: [{ data: Object.values(by), backgroundColor: ['#0b9a72', '#2f6fdb', '#e69f00', '#d9534f', '#8a94a0', '#7b5cd6'] }] }, options: { maintainAspectRatio: false } });
}

/* ---------- EXPORTAR WHATSAPP ---------- */
const WAC = [['Vaner', '5546991150927'], ['Felipe', '5546999006756']];
function sumTxt() {
  const mk = today.slice(0, 7), who = sc == 'pf' ? 'Felipe Baldonete (Pessoa Física)' : 'FB Cycling (Pessoa Jurídica)';
  let t = `*${who}*\n${dt(today)}\n\n`;
  if (sc == 'pf' || sb == 'fin') {
    const L = S[sc], s = (ty, m) => L.filter((x) => x.type == ty && (!m || x.date.startsWith(m))).reduce((a, x) => a + x.val, 0);
    t += `*Financeiro – ${MONTHS[+mk.slice(5) - 1]}*\nEntradas: ${R(s('in', mk))}\nSaídas: ${R(s('out', mk))}\nSaldo do mês: ${R(s('in', mk) - s('out', mk))}\nSaldo acumulado: ${R(s('in') - s('out'))}`;
    if (sc == 'pj') t += `\nPatrocínio mensal contratado: ${R(S.sp.reduce((a, x) => a + x.monthly, 0))}`;
    const l = [...L].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 5);
    if (l.length) t += '\n\n*Últimos lançamentos*\n' + l.map((x) => `${dt(x.date)} ${x.type == 'in' ? '+' : '-'}${R(x.val)} ${x.desc || x.cat}`).join('\n');
  } else if (sb == 'sp') {
    t += `*Patrocinadores*\n` + (S.sp.map((x) => `• ${x.name}: ${R(x.monthly)}/mês`).join('\n') || 'Nenhum cadastrado') + `\n\nTotal mensal: ${R(S.sp.reduce((a, x) => a + x.monthly, 0))}`;
  } else if (sb == 'rc') {
    const l = [...S.rc].sort((a, b) => a.date.localeCompare(b.date)).filter((r) => r.date >= today);
    t += `*Próximas provas*\n` + (l.map((r) => `• ${dt(r.date)} ${r.name} (${r.city || '—'}) – ${r.status}`).join('\n') || 'Nenhuma prova futura cadastrada');
  } else if (sb == 'tr') {
    const l = [...S.tr].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 7);
    t += `*Últimos treinos*\n` + (l.map((x) => `• ${dt(x.date)} ${x.type}: ${x.min} min, ${N(x.km)} km, esforço ${x.rpe}/10`).join('\n') || 'Nenhum treino registrado');
  } else {
    t += `*Relatório semanal*\n` + weeks().slice(-4).map((w) => `Sem ${dt(w.k).slice(0, 5)}: ${w.n} treinos, ${N(w.h)} h, ${N(w.km)} km, esforço ${w.rpe ? N(w.rpe) : '—'}`).join('\n');
  }
  return t;
}
function expWA(i) { window.open('https://wa.me/' + WAC[i][1] + '?text=' + encodeURIComponent(sumTxt()), '_blank', 'noopener'); toast('Abrindo WhatsApp de ' + WAC[i][0]); }

/* ---------- IMPORTAR DO HTML ANTIGO ---------- */
function abrirImport() { $('#imp_t').value = ''; $('#imp').showModal(); }
function importar(btn) {
  let d;
  try { d = JSON.parse($('#imp_t').value.trim()); } catch { return toast('Texto inválido: cole exatamente o que foi copiado.'); }
  if (!d || typeof d !== 'object') return toast('Texto inválido.');
  const tot = ['pf', 'pj', 'sp', 'rc', 'tr'].reduce((a, k) => a + (Array.isArray(d[k]) ? d[k].length : 0), 0);
  if (!tot) return toast('Nenhum dado encontrado no texto colado.');
  if (!confirm(`Importar ${tot} registros? Se você já importou antes, eles vão ficar duplicados.`)) return;
  run(btn, async () => {
    const r = await api('POST', '/api/importar', { pf: d.pf, pj: d.pj, rc: d.rc, tr: d.tr });
    let nsp = 0, falhas = r.ignorados;
    for (const x of Array.isArray(d.sp) ? d.sp : []) {
      try {
        const n = await api('POST', '/api/patrocinadores', { name: x.name, whats: x.whats, monthly: x.monthly });
        S.sp.push(n); nsp++;
        for (const k of ['contract', 'proposal']) {
          const m = x[k]?.data && /^data:([^;]*);base64,(.+)$/s.exec(x[k].data);
          if (m) await enviarArquivo(n.id, k, x[k].name, m[1] || MIME_EXT[(x[k].name.split('.').pop() || '').toLowerCase()], m[2]).catch(() => falhas++);
        }
      } catch { falhas++; }
    }
    $('#imp').close();
    await load();
    toast(`Importado: ${r.pf + r.pj} lançamentos, ${nsp} patrocinadores, ${r.rc} provas, ${r.tr} treinos${falhas ? ` (${falhas} ignorados)` : ''}.`);
  });
}

function after() {
  if (document.getElementById('f_t')) catOpts();
  if (document.getElementById('cf')) finChart();
  if (document.getElementById('c1')) relCharts();
}

/* ---------- INÍCIO ---------- */
window.addEventListener('hashchange', () => { const m = /^#redefinir=([\w-]+)$/.exec(location.hash); if (m) showRedefinir(m[1]); });
(async function boot() {
  const red = /^#redefinir=([\w-]+)$/.exec(location.hash);
  if (red) return showRedefinir(red[1]);
  try {
    const r = await fetch('/api/me', { credentials: 'same-origin' });
    if (r.status === 401) return showLogin();
    if (!r.ok) throw new Error();
    const me = await r.json();
    ME = me.nome;
    if (me.trocarSenha) showSenha(true); else await load();
  } catch (e) {
    $('#m').innerHTML = `<div class="card loading"><b>Não foi possível conectar ao servidor.</b><div class="mu" style="margin:6px 0 12px">${esc(e.message || '')}</div><button class="btn" onclick="location.reload()">Tentar novamente</button></div>`;
  }
})();
