const $ = s => document.querySelector(s);
const strip = s => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
function hl(t, toks) {
  if (!toks.length) return esc(t);
  const n = strip(t), re = new RegExp(toks.map(x => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|"), "g");
  let o = "", i = 0, m;
  while ((m = re.exec(n))) { o += esc(t.slice(i, m.index)) + "<mark>" + esc(t.slice(m.index, m.index + m[0].length)) + "</mark>"; i = m.index + m[0].length; }
  return o + esc(t.slice(i));
}
const E_CFG = /\.(ini|cfg|conf)$/i, E_ANY = /\.(ini|cfg|conf|txt|xml)$/i;
const okCfg = (n, s) => /\.(ini|cfg|conf)$/i.test(n) ? s <= 1e6 : /\.txt$/i.test(n) ? s <= 3e5 : s <= 4e4;
const norm = p => p.toLowerCase().replace(/\\/g, "/");
const dec = b => { try { return new TextDecoder("utf-8", { fatal: true }).decode(b); } catch (e) { return new TextDecoder("windows-1252").decode(b); } };
const mb = n => (n / 1048576).toFixed(n > 1e8 ? 0 : 1) + " MB";
let CL = null, ask = false, pend = false, obs = null, curDoc = null, tt, timer, reqId = 0, docAtual = null;
let S = { q: "", tipo: "todos", itens: [], total: 0, tokens: [], loc: [] };
const status = m => { $("#status").textContent = m; };
function toast(m) { const t = $("#toast"); t.textContent = m; t.classList.add("show"); clearTimeout(tt); tt = setTimeout(() => t.classList.remove("show"), 3600); }
async function api(url, opt) {
  const r = await fetch(url, opt);
  if (r.status === 401 && !url.startsWith("/api/login")) { location.href = "/"; throw new Error("Sessão expirada."); }
  let j = null; try { j = await r.json(); } catch (e) { /* sem corpo */ }
  if (!r.ok) throw new Error((j && j.erro) || "Erro " + r.status);
  return j;
}

/* ---------- status e backup ---------- */
async function atualizarStatus() {
  const s = await api("/api/status");
  $("#sB").textContent = s.boletim; $("#sT").textContent = s.txt; $("#sC").textContent = s.config;
  $("#bLix").textContent = "Lixeira (" + s.lixeira + ")";
  status("Base: " + s.boletim + " boletins, " + s.txt + " arquivos .txt e " + s.config + " da base padrão.");
}
async function backupInfo() {
  const b = await api("/api/backup");
  $("#bkInfo").textContent = b.existe
    ? "Último backup: " + new Date(b.data).toLocaleString("pt-BR") + " (" + mb(b.tamanho) + "). O backup novo substitui o anterior."
    : "Ainda não há backup. O primeiro é gerado de madrugada, ou clique em Gerar agora.";
  $("#bkBaixar").hidden = !b.existe;
}

/* ---------- busca ---------- */
function snippet(t, toks) {
  const n = strip(t); let i = toks.length ? n.indexOf(toks[0]) : 0; if (i < 0) i = 0;
  const a = Math.max(0, i - 100);
  return (a ? "…" : "") + t.slice(a, a + 320).trim() + (a + 320 < t.length ? "…" : "");
}
function localMatch(toks) {
  const r = []; if (!CL) return r;
  CL.docs.forEach(d => d.pages.forEach((t, i) => {
    if (toks.every(k => strip(t + " " + d.nome).includes(k)))
      r.push({ doc: "L:" + d.path, tipo: "cliente", nome: d.nome, caminho: d.path, pagina: i + 1, trecho: snippet(t, toks) });
  }));
  return r;
}
function card(x, toks) {
  const c = { boletim: "--boletim", txt: "--txt", config: "--config", cliente: "--accent" }[x.tipo];
  const num = (x.nome.match(/\d+/) || [""])[0].slice(0, 6);
  const big = x.tipo === "boletim" ? (num || "PDF") : x.tipo === "txt" ? ".txt" : x.tipo === "cliente" ? "Cliente" : "Padrão";
  const cap = x.tipo === "boletim" ? "Boletim" : x.tipo === "txt" ? "Consulta" : x.tipo === "cliente" ? "Base do cliente" : "Configuração";
  const cam = x.caminho === "_estrutura" ? "lista de arquivos" : (x.caminho || "");
  const chips = (cam ? '<span class="chip">' + esc(cam) + "</span>" : "") + (x.tipo === "boletim" ? '<span class="chip">Página ' + x.pagina + "</span>" : "");
  const code = x.tipo === "config" || x.tipo === "cliente";
  const body = code ? '<pre class="code">' + hl(x.trecho, toks) + "</pre>" : "<p>" + hl(x.trecho, toks) + "</p>";
  const act = x.tipo === "boletim" ? "Ver boletim, página " + x.pagina : "Ver texto completo";
  return '<article class="tag" style="--c:var(' + c + ')"><div class="stub"><span class="big">' + esc(big) + "</span><small>" + cap + '</small></div><div class="body"><h3>' + hl(x.nome, toks) + '</h3><div class="chips">' + chips + "</div>" + body +
    '<button class="btn" type="button" data-doc="' + esc(x.doc) + '" data-p="' + x.pagina + '">' + act + "</button></div></article>";
}
const msg = t => { $("#list").innerHTML = '<div class="empty">' + t + "</div>"; };
function desenhar(toks) {
  const loc = S.tipo === "todos" || S.tipo === "config" ? S.loc : [], total = S.total + loc.length;
  $("#count").innerHTML = total + (total === 1 ? " trecho" : " trechos") + " para “" + esc(S.q) + "”";
  if (!total) return msg("Nada encontrado para “" + esc(S.q) + "”. Tente outro termo ou troque o filtro.");
  const tk = S.tokens.length ? S.tokens : toks;
  $("#list").innerHTML = loc.map(x => card(x, toks)).join("") + S.itens.map(x => card(x, tk)).join("") +
    (S.itens.length < S.total ? '<button class="btn" id="more" type="button">Mostrar mais</button>' : "");
}
async function run(reset = true) {
  const q = $("#q").value.trim(), tipo = document.querySelector("input[name=tipo]:checked").value;
  const toks = strip(q).split(/\s+/).filter(Boolean);
  if (!toks.length) { S = { q: "", tipo, itens: [], total: 0, tokens: [], loc: [] }; $("#count").textContent = ""; return msg("Digite um termo para buscar. Exemplo: um erro, um nome de tela ou uma configuração."); }
  const my = ++reqId;
  if (reset) S = { q, tipo, itens: [], total: 0, tokens: [], loc: localMatch(toks) };
  try {
    const r = await api("/api/buscar?" + new URLSearchParams({ q: S.q, tipo: S.tipo, pos: S.itens.length, limite: 50 }));
    if (my !== reqId) return;
    S.itens = S.itens.concat(r.itens); S.total = r.total; S.tokens = r.tokens;
  } catch (e) { if (my === reqId) return msg("Não foi possível buscar agora. " + esc(e.message)); return; }
  desenhar(toks);
}

/* ---------- tela de leitura (texto e imagens) ---------- */
async function abrirDoc(id, p) {
  try {
    let d;
    if (id.startsWith("L:")) {
      const x = CL && CL.docs.find(z => z.path === id.slice(2)); if (!x) return;
      d = { id, tipo: "cliente", nome: x.nome, caminho: x.path, paginas: x.pages, pdf: false };
    } else d = await api("/api/doc/" + encodeURIComponent(id));
    verTexto(d, p);
  } catch (e) { toast("Não foi possível abrir: " + e.message); }
}
async function verTexto(d, p) {
  const bol = d.tipo === "boletim", box = $("#dt"); docAtual = d;
  $("#dh").textContent = d.caminho === "_estrutura" ? d.nome : bol ? d.nome + " (PDF)" : (d.caminho || d.nome);
  let doc = null, aviso = "";
  if (bol && d.pdf) {
    try {
      const r = await fetch("/api/pdf/" + d.id); if (!r.ok) throw new Error("pdf");
      doc = await pdfjsLib.getDocument({ data: await r.arrayBuffer(), isEvalSupported: false }).promise;
    } catch (e) { doc = null; aviso = "Não foi possível carregar as imagens deste boletim. O texto está abaixo."; }
  }
  if (obs) obs.disconnect();
  if (curDoc) { curDoc.destroy(); curDoc = null; }
  curDoc = doc;
  box.className = doc ? "m-img" : "m-txt";
  box.innerHTML = (aviso ? '<div class="aviso">' + aviso + "</div>" : "") + d.paginas.map((t, i) =>
    '<div class="pgb" id="pg' + (i + 1) + '">' + (bol || d.paginas.length > 1 ? '<span class="pgh">' + (bol ? "Página " : "Parte ") + (i + 1) + "</span>" : "") +
    (doc ? '<div class="pimg" data-p="' + (i + 1) + '">Carregando página…</div>' : "") + '<div class="ptxt">' + esc(t) + "</div></div>").join("");
  $("#vModo").hidden = !doc; $("#vModo").textContent = "Ver texto";
  $("#dDel").hidden = !(d.tipo === "boletim" || d.tipo === "txt");
  if (doc) { try { const v = (await doc.getPage(1)).getViewport({ scale: 1 }); box.style.setProperty("--ar", v.width + " / " + v.height); } catch (e) { /* segue */ } }
  $("#dlg").showModal();
  const el = p ? box.querySelector("#pg" + p) : null;
  box.scrollTop = el ? el.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop - 10 : 0;
  if (doc) observar(box, doc);
}
function observar(box, doc) {
  const o = new IntersectionObserver(es => es.forEach(async en => {
    if (!en.isIntersecting) return;
    const el = en.target; o.unobserve(el);
    try {
      const pg = await doc.getPage(+el.dataset.p), v0 = pg.getViewport({ scale: 1 }), w = Math.max(300, el.clientWidth),
        v = pg.getViewport({ scale: w / v0.width * Math.min(window.devicePixelRatio || 1, 2) }), c = document.createElement("canvas");
      c.width = v.width; c.height = v.height;
      await pg.render({ canvasContext: c.getContext("2d"), viewport: v }).promise;
      el.style.aspectRatio = v0.width + " / " + v0.height; el.textContent = ""; el.appendChild(c);
    } catch (e) { el.textContent = "Não foi possível desenhar esta página."; }
  }), { root: box, rootMargin: "400px" });
  obs = o; box.querySelectorAll(".pimg").forEach(x => o.observe(x));
}

/* ---------- envio de boletins e .txt ---------- */
async function enviar(lista) {
  const fs = [...lista].filter(f => /\.(pdf|txt)$/i.test(f.name));
  if (!fs.length) return toast("Nenhum PDF ou .txt encontrado.");
  const lotes = []; let cur = [], sz = 0;
  for (const f of fs) { if (cur.length && (cur.length >= 10 || sz + f.size > 40e6)) { lotes.push(cur); cur = []; sz = 0; } cur.push(f); sz += f.size; }
  if (cur.length) lotes.push(cur);
  $("#pg").hidden = false; $("#pg").max = fs.length; $("#pg").value = 0; $("#envio").hidden = true;
  const tot = { novo: 0, duplicado: 0, "na-lixeira": 0, erro: 0, semTexto: 0 }; let feitos = 0;
  for (const l of lotes) {
    const fd = new FormData();
    l.forEach(f => fd.append("nomes", f.webkitRelativePath || f.name));
    l.forEach(f => fd.append("arquivos", f, f.name));
    try {
      const r = await api("/api/enviar", { method: "POST", body: fd });
      r.resultados.forEach(x => { tot[x.estado] = (tot[x.estado] || 0) + 1; if (x.semTexto) tot.semTexto++; });
    } catch (e) { tot.erro += l.length; }
    feitos += l.length; $("#pg").value = feitos; status("Enviando " + feitos + " de " + fs.length + "…");
  }
  $("#pg").hidden = true; $("#envio").hidden = false;
  $("#envio").textContent = tot.novo + " novos, " + tot.duplicado + " já existiam" + (tot["na-lixeira"] ? ", " + tot["na-lixeira"] + " estão na lixeira" : "") +
    (tot.erro ? ", " + tot.erro + " com erro" : "") + "." + (tot.semTexto ? " " + tot.semTexto + " sem texto (provavelmente imagem escaneada)." : "");
  await atualizarStatus(); run();
}

/* ---------- base padrão (vai para o servidor) ---------- */
async function padraoZip(f) {
  if (+$("#sC").textContent > 0 && !confirm("Substituir a base padrão atual por este zip? Isso vale para toda a equipe.")) return;
  try {
    status("Lendo " + f.name + "…");
    const z = await JSZip.loadAsync(f), docs = [], lista = [];
    for (const e of Object.values(z.files)) {
      if (e.dir) continue;
      lista.push({ path: e.name, size: (e._data && e._data.uncompressedSize) || 0 });
      if (!E_ANY.test(e.name)) continue;
      const b = await e.async("arraybuffer");
      if (okCfg(e.name, b.byteLength)) docs.push({ path: e.name, texto: dec(b) });
    }
    if (!docs.length) return status("Nenhum arquivo de configuração dentro do zip.");
    status("Enviando a base padrão…");
    await api("/api/padrao", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ docs, lista }) });
    await atualizarStatus(); run();
    toast("Base padrão guardada no servidor: " + docs.length + " arquivos de configuração e a lista de " + lista.length + " arquivos.");
  } catch (e) { status("Não foi possível enviar a base padrão: " + e.message); }
}

/* ---------- zip de cliente (só na memória) ---------- */
const dialogo = (id, wire) => new Promise(ok => { const d = $(id), fim = v => { d.close(); ok(v); }; wire(fim); d.oncancel = e => { e.preventDefault(); fim(false); }; d.showModal(); });
const perguntarZip = nome => dialogo("#dzip", fim => { $("#zname").textContent = nome; $("#zpad").onclick = () => fim("padrao"); $("#zyes").onclick = () => fim("cliente"); $("#zno").onclick = () => fim(null); });
const perguntar = () => dialogo("#dask", fim => { $("#aname").textContent = CL.nome; $("#akeep").onclick = () => fim(false); $("#aforget").onclick = () => fim(true); });
function esquecer() { CL = null; ask = false; $("#cbar").hidden = true; run(); toast("Base do cliente esquecida. Os boletins continuam disponíveis."); }
async function receberZip(f, tipo) {
  if (!/\.zip$/i.test(f.name)) return toast("Envie um arquivo .zip.");
  tipo = tipo || await perguntarZip(f.name);
  if (!tipo) return toast("Zip ignorado.");
  if (tipo === "padrao") return padraoZip(f);
  try {
    const z = await JSZip.loadAsync(f), docs = []; let ign = 0;
    for (const e of Object.values(z.files)) {
      if (e.dir) continue;
      if (!E_ANY.test(e.name)) { ign++; continue; }
      const b = await e.async("arraybuffer"); if (!okCfg(e.name, b.byteLength)) { ign++; continue; }
      docs.push({ id: "cli:" + e.name, tipo: "cliente", path: e.name, nome: e.name, pages: [dec(b)] });
    }
    if (!docs.length) return toast("Nenhum arquivo de configuração ou .txt dentro do zip.");
    CL = { nome: f.name.replace(/\.zip$/i, ""), docs }; ask = false;
    $("#cname").textContent = "Base do cliente ativa: " + CL.nome + " (" + docs.length + " arquivos). As buscas incluem os boletins e esta base.";
    $("#cbar").hidden = false; run();
    toast(docs.length + " arquivos lidos" + (ign ? "; " + ign + " ignorados (tabelas de dados e outros)." : "."));
  } catch (e) { toast("Não foi possível ler o zip."); }
}
function ini(t) {
  const o = {}; let s = "";
  for (const l of t.split(/\r?\n/)) {
    const m = l.trim(); if (!m || m[0] === ";" || m[0] === "#") continue;
    const g = m.match(/^\[(.+)\]$/); if (g) { s = g[1]; continue; }
    const i = m.indexOf("="); if (i > 0) o[s + "\u0001" + m.slice(0, i).trim()] = m.slice(i + 1).trim();
  }
  return o;
}
const TL = { dif: "Valor diferente", aus: "Ausente no cliente", so: "Só no cliente" };
function showDiff(nome, rows) {
  const arq = new Set(rows.map(d => d.f)).size;
  $("#diffT").textContent = "Comparação: " + nome + " e a base padrão";
  $("#diffS").textContent = rows.length ? rows.length + (rows.length === 1 ? " diferença em " : " diferenças em ") + arq + (arq === 1 ? " arquivo." : " arquivos.") + " Itens iguais ao padrão não aparecem." : "Nenhuma diferença encontrada nos arquivos de configuração.";
  const v = x => x === null ? "<em>não existe</em>" : "<code>" + esc(x) + "</code>";
  $("#diffL").innerHTML = rows.map(d => '<div class="dr"><div class="dk"><b>' + esc(d.k) + "</b><span>" + esc(d.f) + ", seção " + esc(d.s) + '</span></div><div class="dv"><small>Padrão</small>' + v(d.p) + '</div><div class="dv"><small>Cliente</small>' + v(d.c) + '</div><span class="chip t-' + d.t + '">' + TL[d.t] + "</span></div>").join("");
  $("#diff").hidden = false; $("#diff").scrollIntoView({ block: "nearest" });
}
async function comparar() {
  const base = new Map();
  try { (await api("/api/padrao/ini")).arquivos.forEach(x => base.set(norm(x.path), ini(x.texto))); } catch (e) { return toast("Não foi possível ler a base padrão."); }
  if (!base.size) return toast("Envie primeiro a base padrão.");
  const achar = p => {
    const n = norm(p); if (base.has(n)) return base.get(n);
    const b = n.split("/").pop(), c = [...base.keys()].filter(k => k.split("/").pop() === b);
    return c.length === 1 ? base.get(c[0]) : {};
  };
  const rows = [];
  for (const d of CL.docs.filter(d => E_CFG.test(d.path))) {
    const nm = d.path.split("/").pop(), b = achar(d.path), c = ini(d.pages[0]);
    for (const k of new Set([...Object.keys(b), ...Object.keys(c)])) {
      const p = b[k], v = c[k]; if (p === v) continue;
      const [s, key] = k.split("\u0001");
      rows.push({ f: nm, s, k: key, p: p === undefined ? null : p, c: v === undefined ? null : v, t: p === undefined ? "so" : v === undefined ? "aus" : "dif" });
    }
  }
  showDiff(CL.nome, rows);
}

/* ---------- lixeira ---------- */
async function abrirLixeira() {
  try {
    const r = await api("/api/lixeira");
    $("#lixL").innerHTML = r.itens.length ? r.itens.map(x => '<div class="lx"><div><b>' + esc(x.nome) + "</b><span>" + (x.tipo === "boletim" ? "Boletim" : "Arquivo .txt") + ", excluído em " + new Date(x.excluido).toLocaleString("pt-BR") +
      '</span></div><div class="act"><button class="btn" type="button" data-r="' + x.id + '">Restaurar</button><button class="btn" type="button" data-x="' + x.id + '">Apagar de vez</button></div></div>').join("") : "<p>A lixeira está vazia.</p>";
    if (!$("#dlix").open) $("#dlix").showModal();
  } catch (e) { toast("Não foi possível abrir a lixeira."); }
}

/* ---------- eventos ---------- */
$("#q").addEventListener("input", () => {
  if (!$("#q").value.trim()) { ask = !!CL; return run(); }
  if (CL && ask) { if (pend) return; pend = true; return perguntar().then(esq => { if (esq) esquecer(); ask = false; pend = false; run(); }); }
  clearTimeout(timer); timer = setTimeout(() => run(), 220);
});
$("#q").addEventListener("blur", () => { if (CL && $("#q").value.trim()) ask = true; });
document.querySelectorAll("input[name=tipo]").forEach(i => i.addEventListener("change", () => run()));
$("#list").addEventListener("click", e => {
  if (e.target.id === "more") { e.target.disabled = true; return run(false); }
  const b = e.target.closest("button[data-doc]"); if (b) abrirDoc(b.dataset.doc, +b.dataset.p);
});
$("#dx").addEventListener("click", () => $("#dlg").close());
$("#dlg").addEventListener("close", () => { if (obs) obs.disconnect(); if (curDoc) { curDoc.destroy(); curDoc = null; } });
$("#vModo").addEventListener("click", () => { const b = $("#dt"), img = !b.classList.contains("m-img"); b.className = img ? "m-img" : "m-txt"; $("#vModo").textContent = img ? "Ver texto" : "Ver imagens"; });
$("#dDel").addEventListener("click", async () => {
  if (!docAtual || !confirm("Enviar “" + docAtual.nome + "” para a lixeira?")) return;
  try { await api("/api/doc/" + docAtual.id + "/excluir", { method: "POST" }); $("#dlg").close(); toast("Enviado para a lixeira."); await atualizarStatus(); run(); }
  catch (e) { toast("Não foi possível excluir: " + e.message); }
});
$("#bEnv").addEventListener("click", () => $("#filesIn").click());
$("#bDir").addEventListener("click", () => $("#dirIn").click());
$("#filesIn").addEventListener("change", e => { const f = [...e.target.files]; e.target.value = ""; if (f.length) enviar(f); });
$("#dirIn").addEventListener("change", e => { const f = [...e.target.files]; e.target.value = ""; if (f.length) enviar(f); });
$("#bPad").addEventListener("click", () => $("#padIn").click());
$("#padIn").addEventListener("change", e => { const f = e.target.files[0]; e.target.value = ""; if (f) receberZip(f, "padrao"); });
$("#bZip").addEventListener("click", () => $("#zipIn").click());
$("#zipIn").addEventListener("change", e => { const f = e.target.files[0]; e.target.value = ""; if (f) receberZip(f); });
addEventListener("dragover", e => e.preventDefault());
addEventListener("drop", e => {
  e.preventDefault(); const fs = [...e.dataTransfer.files]; if (!fs.length) return;
  const z = fs.find(f => /\.zip$/i.test(f.name)); z ? receberZip(z) : enviar(fs);
});
$("#cforget").addEventListener("click", esquecer);
$("#cdiff").addEventListener("click", comparar);
$("#diffX").addEventListener("click", () => { $("#diff").hidden = true; });
$("#bLix").addEventListener("click", abrirLixeira);
$("#lixX").addEventListener("click", () => $("#dlix").close());
$("#lixL").addEventListener("click", async e => {
  const r = e.target.closest("button[data-r]"), x = e.target.closest("button[data-x]");
  try {
    if (r) { await api("/api/doc/" + r.dataset.r + "/restaurar", { method: "POST" }); toast("Restaurado."); }
    else if (x) { if (!confirm("Apagar de vez? Isso não pode ser desfeito.")) return; await api("/api/doc/" + x.dataset.x, { method: "DELETE" }); toast("Apagado definitivamente."); }
    else return;
    await atualizarStatus(); abrirLixeira(); run();
  } catch (err) { toast("Não foi possível concluir: " + err.message); }
});
$("#bkGerar").addEventListener("click", async () => {
  $("#bkGerar").disabled = true; $("#bkInfo").textContent = "Gerando o backup…";
  try { await api("/api/backup/gerar", { method: "POST" }); } catch (e) { toast("Falha ao gerar o backup."); }
  $("#bkGerar").disabled = false; backupInfo();
});
$("#bSair").addEventListener("click", async () => { try { await api("/api/logout", { method: "POST" }); } catch (e) { /* sai mesmo assim */ } location.href = "/"; });

(async () => {
  pdfjsLib.GlobalWorkerOptions.workerSrc = "/vendor/pdf.worker.min.js";
  try { await atualizarStatus(); await backupInfo(); } catch (e) { status("Não foi possível carregar o status: " + e.message); }
  run();
})();
