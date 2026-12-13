const fs = require("fs"), path = require("path"), crypto = require("crypto");

// Lê o arquivo .env (sem dependências extras)
try {
  for (const l of fs.readFileSync(path.join(__dirname, ".env"), "utf8").split(/\r?\n/)) {
    const m = l.match(/^\s*([A-Z_]+)\s*=\s*(.*?)\s*$/);
    if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
} catch (e) { /* sem .env */ }

const express = require("express"), multer = require("multer");
const D = require("./db"), { importar } = require("./importador"), B = require("./backup");

const PORT = +process.env.PORT || 3000, HOST = process.env.HOST || "127.0.0.1";
const USUARIO = process.env.USUARIO || "Equipe", SENHA = process.env.SENHA_EQUIPE;
if (!SENHA || SENHA === "defina-a-senha-aqui") { console.error("Defina SENHA_EQUIPE no arquivo .env"); process.exit(1); }

/* ---------- login ---------- */
const sal = crypto.randomBytes(16), h = s => crypto.scryptSync(String(s), sal, 32);
const U_H = h(USUARIO.toLowerCase()), S_H = h(SENHA);
const confere = (u, s) => {
  const a = crypto.timingSafeEqual(h(String(u).toLowerCase()), U_H);
  const b = crypto.timingSafeEqual(h(s), S_H);
  return a && b;
};
const sha = s => crypto.createHash("sha256").update(s).digest("hex"), DIAS = 30;
const criarSessao = () => {
  const t = crypto.randomBytes(32).toString("hex");
  D.db.prepare("INSERT INTO sessoes(token,expira) VALUES(?,?)").run(sha(t), Date.now() + DIAS * 864e5);
  return t;
};
const tokenDe = req => { const m = (req.headers.cookie || "").match(/(?:^|;\s*)sid=([a-f0-9]{64})/); return m ? m[1] : null; };
const autenticado = req => {
  const t = tokenDe(req); if (!t) return false;
  const r = D.db.prepare("SELECT expira FROM sessoes WHERE token=?").get(sha(t));
  return !!r && r.expira > Date.now();
};
setInterval(() => {
  D.db.prepare("DELETE FROM sessoes WHERE expira<?").run(Date.now());
  for (const [ip, f] of falhas) if (f.ate < Date.now() && Date.now() - f.ult > 36e5) falhas.delete(ip);
}, 36e5).unref();

// 5 erros seguidos bloqueiam aquele IP por 15 minutos; cada erro também demora 1 s.
const falhas = new Map();

/* ---------- app ---------- */
const app = express();
app.disable("x-powered-by");
// Quantos proxies existem na frente do servidor (Caddy, Fly.io, Railway...). Define o IP real usado no bloqueio de tentativas.
// CONFIAR_HTTPS=1: o HTTPS é feito por um túnel na frente (ex.: Tailscale Funnel) que só entrega ao servidor pelo próprio computador (HOST=127.0.0.1).
const seguro = req => req.secure || process.env.CONFIAR_HTTPS === "1";
app.set("trust proxy", Number.isNaN(+process.env.TRUST_PROXY) || process.env.TRUST_PROXY === undefined ? 1 : +process.env.TRUST_PROXY);
const j = express.json({ limit: "1mb" }), jg = express.json({ limit: "30mb" });
const PUB = path.join(__dirname, "public"), NM = path.join(__dirname, "node_modules");

app.use((req, res, next) => {
  if (process.env.EXIGIR_HTTPS === "1" && !seguro(req)) return res.status(403).send("Acesse por HTTPS.");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("Content-Security-Policy",
    "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self' blob:; connect-src 'self'; frame-ancestors 'none'");
  next();
});

app.get("/", (req, res) => res.sendFile(path.join(PUB, autenticado(req) ? "index.html" : "login.html")));
app.get("/app.js", (req, res) => res.sendFile(path.join(PUB, "app.js")));
app.get("/correcao.js", (req, res) => autenticado(req) ? res.sendFile(path.join(PUB, "correcao.js")) : res.status(401).send("Sessão expirada."));
app.get("/login.js", (req, res) => res.sendFile(path.join(PUB, "login.js")));
app.use("/ocr", (req, res, next) => autenticado(req) ? next() : res.status(401).send("Sessão expirada."), express.static(path.join(PUB, "ocr"), { index: false, setHeaders: r => r.setHeader("Cache-Control", "private, max-age=86400") }));
app.get("/vendor/pdf.min.js", (req, res) => res.sendFile(path.join(NM, "pdfjs-dist/build/pdf.min.js")));
app.get("/vendor/pdf.worker.min.js", (req, res) => res.sendFile(path.join(NM, "pdfjs-dist/build/pdf.worker.min.js")));
app.get("/vendor/jszip.min.js", (req, res) => res.sendFile(path.join(NM, "jszip/dist/jszip.min.js")));

app.post("/api/login", j, async (req, res) => {
  const ip = req.ip, f = falhas.get(ip);
  if (f && f.ate > Date.now()) return res.status(429).json({ erro: "Muitas tentativas. Tente de novo em " + Math.ceil((f.ate - Date.now()) / 60000) + " min." });
  const { usuario = "", senha = "" } = req.body || {};
  if (confere(usuario, senha)) {
    falhas.delete(ip);
    res.setHeader("Set-Cookie", `sid=${criarSessao()}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${DIAS * 86400}${seguro(req) ? "; Secure" : ""}`);
    return res.json({ ok: true });
  }
  const n = (f ? f.n : 0) + 1;
  falhas.set(ip, { n: n >= 5 ? 0 : n, ate: n >= 5 ? Date.now() + 15 * 60000 : 0, ult: Date.now() });
  await new Promise(r => setTimeout(r, 1000));
  res.status(401).json({ erro: "Usuário ou senha incorretos." });
});

app.use("/api", (req, res, next) => autenticado(req) ? next() : res.status(401).json({ erro: "Sessão expirada." }));

app.post("/api/logout", (req, res) => {
  const t = tokenDe(req); if (t) D.db.prepare("DELETE FROM sessoes WHERE token=?").run(sha(t));
  res.setHeader("Set-Cookie", "sid=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0");
  res.json({ ok: true });
});

app.get("/api/status", (req, res) => res.json(D.status()));

app.get("/api/buscar", (req, res) => {
  const q = String(req.query.q || ""), tipo = String(req.query.tipo || "todos");
  const limite = Math.min(100, Math.max(1, +req.query.limite || 50)), pos = Math.max(0, +req.query.pos || 0);
  res.json(D.buscar(q, tipo, limite, pos));
});

app.get("/api/doc/:id", (req, res) => {
  const d = D.doc(+req.params.id);
  d ? res.json(d) : res.status(404).json({ erro: "Documento não encontrado." });
});
app.get("/api/pdf/:id", (req, res) => {
  const id = +req.params.id, d = D.doc(id);
  if (!d || !d.pdf) return res.status(404).json({ erro: "PDF não encontrado." });
  res.setHeader("Cache-Control", "private, max-age=3600");
  res.type("application/pdf").sendFile(path.join(D.PDFS, id + ".pdf"));
});

/* envio de boletins (PDF) e arquivos .txt */
const up = multer({ dest: D.TMP, limits: { fileSize: 300 * 1024 * 1024, files: 30 } });
app.post("/api/enviar", up.array("arquivos", 30), async (req, res) => {
  let nomes = req.body.nomes || []; if (!Array.isArray(nomes)) nomes = [nomes];
  const out = [];
  for (let i = 0; i < req.files.length; i++) {
    const f = req.files[i], nome = nomes[i] || f.originalname;
    try { out.push(await importar(f.path, nome)); }
    catch (e) { out.push({ nome, estado: "erro", msg: String(e.message || e) }); }
    finally { fs.unlink(f.path, () => {}); }
  }
  res.json({ resultados: out });
});

/* lixeira */
const EXC = D.db.prepare("UPDATE docs SET excluido=? WHERE id=? AND tipo IN ('boletim','txt') AND excluido IS NULL");
app.post("/api/doc/:id/excluir", (req, res) => EXC.run(new Date().toISOString(), +req.params.id).changes ? res.json({ ok: true }) : res.status(404).json({ erro: "Documento não encontrado." }));
app.post("/api/doc/:id/restaurar", (req, res) => D.db.prepare("UPDATE docs SET excluido=NULL WHERE id=? AND excluido IS NOT NULL").run(+req.params.id).changes ? res.json({ ok: true }) : res.status(404).json({ erro: "Item não está na lixeira." }));
app.delete("/api/doc/:id", (req, res) => {
  const id = +req.params.id, d = D.db.prepare("SELECT excluido FROM docs WHERE id=?").get(id);
  if (!d || !d.excluido) return res.status(400).json({ erro: "Só é possível apagar de vez o que está na lixeira." });
  if (D.removerDefinitivo(id)) fs.rm(path.join(D.PDFS, id + ".pdf"), { force: true }, () => {});
  res.json({ ok: true });
});
app.get("/api/lixeira", (req, res) => res.json({ itens: D.lixeira() }));

/* base padrão (configurações) */
app.post("/api/padrao", jg, (req, res) => {
  const { docs, lista } = req.body || {};
  if (!Array.isArray(docs) || !docs.length) return res.status(400).json({ erro: "Nenhum arquivo de configuração recebido." });
  const ls = (Array.isArray(lista) ? lista : []).map(n => `${n.path}${n.size ? ` (${Math.max(1, Math.round(n.size / 1024))} KB)` : ""}`), pag = [];
  for (let i = 0; i < ls.length; i += 60) pag.push(ls.slice(i, i + 60).join("\n"));
  D.db.transaction(() => {
    D.removerTipo("config");
    for (const d of docs) if (typeof d.path === "string" && typeof d.texto === "string")
      D.inserirDoc({ tipo: "config", nome: d.path, caminho: d.path, paginas: [d.texto] });
    if (pag.length) D.inserirDoc({ tipo: "config", nome: "Estrutura da base padrão (lista de arquivos)", caminho: "_estrutura", paginas: pag });
  })();
  res.json({ ok: true, arquivos: docs.length, lista: ls.length });
});
app.get("/api/padrao/ini", (req, res) => res.json({ arquivos: D.configIni() }));

/* backup */
app.get("/api/backup", (req, res) => res.json(B.info()));
app.post("/api/backup/gerar", async (req, res) => {
  try { await B.gerar(); res.json(B.info()); } catch (e) { res.status(500).json({ erro: "Falha ao gerar o backup." }); }
});
app.get("/api/backup/baixar", (req, res) => {
  const i = B.info(); if (!i.existe) return res.status(404).json({ erro: "Ainda não há backup." });
  res.download(B.ZIP, "backup-consulta-" + i.data.slice(0, 10) + ".zip");
});

app.use((err, req, res, next) => {
  if (err && err.code === "LIMIT_FILE_SIZE") return res.status(413).json({ erro: "Arquivo grande demais (limite de 300 MB)." });
  console.error(err);
  res.status(500).json({ erro: "Erro interno." });
});

app.listen(PORT, HOST, () => { console.log(`Consulta em http://${HOST}:${PORT}`); B.agendar(); });
