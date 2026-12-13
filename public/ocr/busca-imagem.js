/* Busca por imagem (OCR no navegador, com Tesseract.js). O print nunca sai do computador. */
(() => {
"use strict";
const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const strip = s => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const STOP = new Set("de da do das dos o a os as e em no na nos nas um uma para por com que se ao ou".split(" "));
const tokensDe = q => { const u = [...new Set(strip(q).match(/[a-z0-9]+/g) || [])], b = u.filter(x => !STOP.has(x) && x.length > 1); return b.length ? b : u; };

/* ---------- extração dos termos de busca (sem acesso à página) ---------- */
const FORTE = /\b(error|erro|erros|cannot|invalid|invalido|invalida|corrupt|corrupted|unknown|failed|failure|falha|falhou|exception|excecao|violation|denied|negado|not found|nao encontrad[oa]|nao foi possivel|nao e possivel|closed dataset|overflow|permission|locked|bloquead[oa]|travad[oa]|ja foi|duplicate|duplicad[oa]|impossivel|typecast)\b/;
const FRACA = /\b(index|indice|table|tabela|dataset|filename|aviso|warning)\b/;
const RUIDO = /[ÃÂ�]|â€/;
const SO_NUM = /^[\d.,:\/\-]+$|^(kb|mb|gb)$/i;
function limpar(t) {
  return t.replace(/[^\p{L}\p{N} .,:;_'"()\\\/\-#]/gu, " ").split(/\s+/).filter(w => w && !RUIDO.test(w)).join(" ")
    .replace(/\b([A-Z][a-z]{1,2})[,.]\s+([A-Z][a-z]+[A-Z][A-Za-z]*)/g, "$1_$2").trim();      // "Tb, UsuaSis" -> "Tb_UsuaSis" (erro comum do OCR)
}
const ehId = w => {
  const x = w.replace(/^[^A-Za-z_]+|[^A-Za-z0-9]+$/g, "");
  if (x.length < 5 || /^(filename|linenumber|tablename|aliasname)$/i.test(x)) return "";
  if (/^[A-Za-z_][A-Za-z0-9_]*(\.[A-Za-z0-9_]+)+$/.test(x) && /[A-Za-z]{2}/.test(x) && !/^\d+(\.\d+)+$/.test(x)) return x;
  if (/^[A-Za-z]{1,6}_[A-Za-z0-9_]{2,}$/.test(x)) return x;
  if (/^(?:[A-Z][a-z0-9]+){2,}$/.test(x) && x.length >= 7) return x;
  return "";
};
function aparar(txt) {                                    // tira sobras do OCR nas pontas: "A", "lor)", "87 KB"
  let w = txt.split(/\s+/).filter(Boolean);
  while (w.length && (w[0].replace(/[^\p{L}\p{N}]/gu, "").length < 2 || /[()]/.test(w[0]))) w.shift();
  while (w.length && (SO_NUM.test(w[w.length - 1]) || w[w.length - 1].replace(/[^\p{L}\p{N}]/gu, "").length < 2)) w.pop();
  return w.join(" ");
}
function candidatos(linhas) {
  const L = linhas.map(l => ({ t: limpar(l.text || "").replace(/\b\d[\d.,]*\s?(kb|mb|gb)\b/gi, " ").replace(/\s+/g, " ").trim(), c: l.confidence == null ? 80 : l.confidence }))
    .filter(l => l.t.replace(/[^\p{L}\p{N}]/gu, "").length >= 4 && l.c >= 45);
  const fortes = L.filter(l => FORTE.test(strip(l.t))), fracas = L.filter(l => !FORTE.test(strip(l.t)) && FRACA.test(strip(l.t)));
  const fontes = fortes.length ? fortes : fracas;
  const frases = [], ids = [], vistos = new Set();
  const add = (lista, texto) => {
    texto = aparar(texto.replace(/^[\s.,:;'"()-]+|[\s.,:;'"()-]+$/g, "")).replace(/[.,:;'"()-]+$/, "");
    const tk = tokensDe(texto), k = tk.slice().sort().join(" ");
    if (!tk.length || texto.length < 3 || texto.length > 90 || vistos.has(k)) return;
    vistos.add(k); lista.push(texto);
  };
  const extrairIds = l => {
    const sem = [];
    for (const w of l.t.split(" ")) {
      if ((/^[A-Za-z]:[\\\/]/.test(w) || w.includes("\\")) && w.length > 5) {                    // caminho: guarda só o nome do arquivo
        const id = ehId(w.replace(/[.,;:'")]+$/, "").split(/[\\\/]/).pop()); if (id) add(ids, id);
        continue;
      }
      const id = ehId(w); if (id) add(ids, id);
      sem.push(w);
    }
    return sem.join(" ");
  };
  for (const l of fontes) {
    extrairIds(l).split(/[.!?;:]\s+|[.!?;:]$/).forEach(s => {
      const n = aparar(s).split(/\s+/).filter(Boolean).length, k = strip(s);
      if (n >= 2 && n <= 12 && (FORTE.test(k) || (!fortes.length && FRACA.test(k)))) add(frases, s);
    });
  }
  if (fortes.length) fracas.filter(l => /[\\\/]|\.\w{2,3}\b/.test(l.t)).forEach(l => extrairIds(l));   // "Table: C:\...\Arquivo.DB"
  const sobra = ids.filter((x, i) => !ids.some((y, j) => j !== i && y.length > x.length && y.toLowerCase().includes(x.toLowerCase())));
  return frases.slice(0, 4).map(t => ({ texto: t, tipo: "frase" })).concat(sobra.slice(0, 4).map(t => ({ texto: t, tipo: "nome" })));
}

/* ---------- leitura da imagem ---------- */
let worker = null, ocioso = 0, ocupado = false, carregando = null;
function carregarLib() {
  if (window.Tesseract) return Promise.resolve();
  return carregando || (carregando = new Promise((ok, no) => {
    const s = document.createElement("script"); s.src = "/ocr/tesseract.min.js";
    s.onload = ok; s.onerror = () => { carregando = null; no(new Error("Não foi possível carregar o leitor de imagem.")); };
    document.head.appendChild(s);
  }));
}
async function obterWorker(prog) {
  clearTimeout(ocioso);
  if (worker) return worker;
  await carregarLib();
  worker = await Tesseract.createWorker(["por", "eng"], 1, {
    workerPath: "/ocr/worker.min.js", corePath: "/ocr/core", langPath: "/ocr/lang", workerBlobURL: false,
    logger: m => prog && prog(m)
  });
  return worker;
}
function agendarFim() { clearTimeout(ocioso); ocioso = setTimeout(() => { if (worker) { worker.terminate(); worker = null; } }, 180000); }
async function preparar(blob) {
  const bmp = await createImageBitmap(blob);
  const e = bmp.width >= 1600 ? 1 : Math.min(3, 1600 / bmp.width);
  const c = document.createElement("canvas"); c.width = Math.round(bmp.width * e); c.height = Math.round(bmp.height * e);
  const x = c.getContext("2d", { willReadFrequently: true }); x.imageSmoothingQuality = "high"; x.drawImage(bmp, 0, 0, c.width, c.height);
  const im = x.getImageData(0, 0, c.width, c.height), d = im.data, n = d.length / 4, h = new Uint32Array(256);
  for (let i = 0; i < d.length; i += 4) { const g = (d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114) | 0; d[i] = g; h[g]++; }
  let a = 0, s = 0, lo = 0, hi = 255; for (let g = 0; g < 256; g++) s += g * h[g];
  const media = s / n; for (lo = 0; lo < 255 && a < n * 0.01; lo++) a += h[lo]; a = 0; for (hi = 255; hi > 0 && a < n * 0.01; hi--) a += h[hi];
  const inv = media < 110, f = 255 / Math.max(1, hi - lo);
  for (let i = 0; i < d.length; i += 4) { let g = Math.max(0, Math.min(255, (d[i] - lo) * f)); if (inv) g = 255 - g; d[i] = d[i + 1] = d[i + 2] = g; }
  x.putImageData(im, 0, 0);
  return c;
}

/* ---------- tela ---------- */
const painel = () => $("#ocrPanel");
const msg = t => { $("#ocrMsg").textContent = t; };
async function contar(q) {
  try { const r = await fetch("/api/buscar?" + new URLSearchParams({ q, tipo: "todos", pos: 0, limite: 1 })); if (r.status === 401) { location.href = "/"; return 0; } return (await r.json()).total || 0; }
  catch (e) { return 0; }
}
function pesquisar(q) { const i = $("#q"); i.value = q; i.dispatchEvent(new Event("input", { bubbles: true })); }
async function lerImagem(arq) {
  if (ocupado) return; if (!arq || !/^image\//.test(arq.type)) { msg("Escolha um arquivo de imagem (PNG, JPG…)."); return; }
  ocupado = true; const p = painel(); p.hidden = false; $("#ocrChips").innerHTML = ""; $("#ocrTxt").value = ""; $("#ocrTxt").hidden = true; $("#ocrAjuda").hidden = true;
  const url = URL.createObjectURL(arq); $("#ocrImg").src = url; $("#ocrImg").hidden = false;
  const barra = $("#ocrBar"); barra.hidden = false; barra.removeAttribute("value");
  try {
    msg("Preparando o leitor de imagem… (na primeira vez pode levar alguns segundos)");
    const w = await obterWorker(m => { if (m.status === "recognizing text") { barra.value = m.progress; barra.max = 1; msg("Lendo o texto da imagem… " + Math.round(m.progress * 100) + "%"); } else if (/loading|initializ/.test(m.status)) { msg("Preparando o leitor de imagem… (" + m.status + ")"); } });
    barra.removeAttribute("value"); msg("Lendo o texto da imagem…");
    const { data } = await w.recognize(await preparar(arq));
    const linhas = (data.lines || []).map(l => ({ text: l.text, confidence: l.confidence }));
    const cands = candidatos(linhas);
    $("#ocrTxt").value = linhas.map(l => limpar(l.text)).filter(Boolean).join("\n"); $("#ocrTxt").hidden = false; $("#ocrAjuda").hidden = false;
    if (!cands.length) { msg("Não consegui identificar uma mensagem de erro nessa imagem. Veja o texto lido abaixo, corrija se precisar e clique em Pesquisar."); return; }
    msg("Verificando o que existe na base…");
    const cont = await Promise.all(cands.map(c => contar(c.texto))); cands.forEach((c, i) => { c.n = cont[i]; });
    $("#ocrChips").innerHTML = cands.map((c, i) => '<button type="button" class="chip-o' + (c.n ? "" : " zero") + '" data-i="' + i + '" title="' + (c.tipo === "nome" ? "Nome de arquivo ou campo" : "Trecho da mensagem") + '"><b>' + esc(c.texto) + "</b><small>" + (c.n ? c.n + (c.n === 1 ? " trecho" : " trechos") : "nada") + "</small></button>").join("");
    $("#ocrChips").onclick = ev => { const b = ev.target.closest("button[data-i]"); if (b) pesquisar(cands[+b.dataset.i].texto); };
    const melhor = cands.find(c => c.n);
    if (melhor) { msg("Pesquisando por “" + melhor.texto + "”. Se não for isso, clique em outra opção abaixo."); pesquisar(melhor.texto); }
    else msg("Nada encontrado na base para os termos lidos. Corrija o texto abaixo ou tente outra opção.");
  } catch (e) { msg("Não foi possível ler a imagem. " + e.message); worker = null; }
  finally { ocupado = false; barra.hidden = true; agendarFim(); }
}

function iniciar() {
  const entrada = $("#ocrIn"); if (!entrada) return;
  $("#ocrBtn").onclick = () => entrada.click();
  entrada.onchange = () => { const f = entrada.files[0]; entrada.value = ""; if (f) lerImagem(f); };
  $("#ocrX").onclick = () => { painel().hidden = true; $("#ocrImg").src = ""; };
  $("#ocrGo").onclick = () => { const t = $("#ocrTxt").value.replace(/\s+/g, " ").trim(); if (t) pesquisar(t); };
  document.addEventListener("paste", ev => {
    if ($("#vCons").hidden) return;
    const it = [...(ev.clipboardData ? ev.clipboardData.items : [])].find(i => i.kind === "file" && /^image\//.test(i.type));
    if (it) { ev.preventDefault(); lerImagem(it.getAsFile()); }
  });
  ["dragover", "drop"].forEach(n => document.addEventListener(n, ev => {
    if ($("#vCons").hidden || !ev.dataTransfer || ![...ev.dataTransfer.items].some(i => /^image\//.test(i.type))) return;
    ev.preventDefault(); if (n === "drop") lerImagem([...ev.dataTransfer.files].find(f => /^image\//.test(f.type)));
  }));
}
window.__ocrTeste = { candidatos, limpar };
iniciar();
})();
