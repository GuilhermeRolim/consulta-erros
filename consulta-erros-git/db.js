const Database = require("better-sqlite3"), fs = require("fs"), path = require("path");
const DADOS = process.env.DADOS || path.join(__dirname, "dados");
const PDFS = path.join(DADOS, "pdfs"), BACKUP = path.join(DADOS, "backup"), TMP = path.join(DADOS, "tmp");
for (const d of [DADOS, PDFS, BACKUP, TMP]) fs.mkdirSync(d, { recursive: true });

const db = new Database(path.join(DADOS, "consulta.db"));
db.pragma("journal_mode = WAL");
db.exec(`
CREATE TABLE IF NOT EXISTS docs(
  id INTEGER PRIMARY KEY, tipo TEXT NOT NULL, nome TEXT NOT NULL, caminho TEXT, hash TEXT,
  tamanho INTEGER DEFAULT 0, npag INTEGER DEFAULT 0, sem_texto INTEGER DEFAULT 0, tem_pdf INTEGER DEFAULT 0,
  criado TEXT NOT NULL, excluido TEXT);
CREATE INDEX IF NOT EXISTS docs_hash ON docs(hash);
CREATE TABLE IF NOT EXISTS paginas(id INTEGER PRIMARY KEY, doc_id INTEGER NOT NULL, pagina INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS pag_doc ON paginas(doc_id);
CREATE VIRTUAL TABLE IF NOT EXISTS fts USING fts5(texto, nome, tokenize='unicode61 remove_diacritics 2');
CREATE TABLE IF NOT EXISTS sessoes(token TEXT PRIMARY KEY, expira INTEGER NOT NULL);
`);

const STOP = new Set("de da do das dos o a os as e em no na nos nas um uma para por com que se ao ou".split(" "));
function tokens(q) {
  const t = (String(q).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().match(/[a-z0-9]+/g) || []);
  const u = [...new Set(t)];
  const bons = u.filter(x => !STOP.has(x) && x.length > 1);
  return bons.length ? bons : u;
}

const ins = {
  doc: db.prepare("INSERT INTO docs(tipo,nome,caminho,hash,tamanho,npag,sem_texto,tem_pdf,criado) VALUES(@tipo,@nome,@caminho,@hash,@tamanho,@npag,@semTexto,@temPdf,@criado)"),
  pag: db.prepare("INSERT INTO paginas(doc_id,pagina) VALUES(?,?)"),
  fts: db.prepare("INSERT INTO fts(rowid,texto,nome) VALUES(?,?,?)"),
};
const inserirDoc = db.transaction(d => {
  const id = Number(ins.doc.run({
    tipo: d.tipo, nome: d.nome, caminho: d.caminho || null, hash: d.hash || null, tamanho: d.tamanho || 0,
    npag: d.paginas.length, semTexto: d.semTexto ? 1 : 0, temPdf: d.temPdf ? 1 : 0, criado: new Date().toISOString(),
  }).lastInsertRowid);
  d.paginas.forEach((t, i) => {
    const pid = Number(ins.pag.run(id, i + 1).lastInsertRowid);
    ins.fts.run(pid, String(t).replace(/\u0000/g, ""), d.nome);
  });
  return id;
});

const removerDefinitivo = db.transaction(id => {
  const d = db.prepare("SELECT tem_pdf FROM docs WHERE id=?").get(id);
  db.prepare("DELETE FROM fts WHERE rowid IN (SELECT id FROM paginas WHERE doc_id=?)").run(id);
  db.prepare("DELETE FROM paginas WHERE doc_id=?").run(id);
  db.prepare("DELETE FROM docs WHERE id=?").run(id);
  return !!(d && d.tem_pdf);
});
const removerTipo = db.transaction(tipo => {
  db.prepare("SELECT id FROM docs WHERE tipo=?").all(tipo).forEach(x => removerDefinitivo(x.id));
});

function buscar(q, tipo, limite, pos) {
  const tk = tokens(q);
  if (!tk.length) return { tokens: [], total: 0, itens: [] };
  const p = { m: tk.map(t => `"${t}"*`).join(" ") };
  let f = "";
  if (tipo && tipo !== "todos") { f = " AND d.tipo=@tipo"; p.tipo = tipo; }
  const base = `FROM fts JOIN paginas p ON p.id=fts.rowid JOIN docs d ON d.id=p.doc_id WHERE fts MATCH @m AND d.excluido IS NULL${f}`;
  const total = db.prepare(`SELECT count(*) n ${base}`).get(p).n;
  const itens = db.prepare(
    `SELECT d.id doc, d.tipo, d.nome, d.caminho, p.pagina, snippet(fts,0,'','','…',48) trecho ${base}
     ORDER BY bm25(fts,1.0,3.0) LIMIT @limite OFFSET @pos`).all({ ...p, limite, pos });
  return { tokens: tk, total, itens };
}
function doc(id) {
  const d = db.prepare("SELECT * FROM docs WHERE id=? AND excluido IS NULL").get(id);
  if (!d) return null;
  const paginas = db.prepare("SELECT fts.texto t FROM paginas p JOIN fts ON fts.rowid=p.id WHERE p.doc_id=? ORDER BY p.pagina").all(id).map(x => x.t);
  return { id: d.id, tipo: d.tipo, nome: d.nome, caminho: d.caminho, paginas, pdf: !!d.tem_pdf };
}
const porHash = (hash, tipo) => db.prepare("SELECT id, excluido FROM docs WHERE hash=? AND tipo=?").get(hash, tipo);
function status() {
  const c = t => db.prepare("SELECT count(*) n FROM docs WHERE tipo=? AND excluido IS NULL AND IFNULL(caminho,'')<>'_estrutura'").get(t).n;
  return { boletim: c("boletim"), txt: c("txt"), config: c("config"), lixeira: db.prepare("SELECT count(*) n FROM docs WHERE excluido IS NOT NULL").get().n };
}
const lixeira = () => db.prepare("SELECT id,tipo,nome,excluido FROM docs WHERE excluido IS NOT NULL ORDER BY excluido DESC").all();
const configIni = () => db.prepare("SELECT d.caminho path, fts.texto texto FROM docs d JOIN paginas p ON p.doc_id=d.id JOIN fts ON fts.rowid=p.id WHERE d.tipo='config' AND d.excluido IS NULL AND d.caminho<>'_estrutura'")
  .all().filter(x => /\.(ini|cfg|conf)$/i.test(x.path));

module.exports = { db, DADOS, PDFS, BACKUP, TMP, tokens, inserirDoc, removerDefinitivo, removerTipo, buscar, doc, porHash, status, lixeira, configIni };
