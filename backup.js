const fs = require("fs"), path = require("path"), archiver = require("archiver");
const D = require("./db");
const ZIP = path.join(D.BACKUP, "backup.zip");
let rodando = null;

function info() {
  try { const s = fs.statSync(ZIP); return { existe: true, data: s.mtime.toISOString(), tamanho: s.size }; }
  catch (e) { return { existe: false }; }
}
// Gera UM arquivo de backup (banco + PDFs) que substitui o anterior.
function gerar() {
  if (rodando) return rodando;
  rodando = (async () => {
    const tmpDb = path.join(D.BACKUP, "consulta.db.tmp"), tmpZip = path.join(D.BACKUP, "backup.tmp.zip");
    try {
      await D.db.backup(tmpDb);
      await new Promise((ok, no) => {
        const out = fs.createWriteStream(tmpZip), ar = archiver("zip", { zlib: { level: 1 } });
        out.on("close", ok); out.on("error", no); ar.on("error", no);
        ar.pipe(out);
        ar.file(tmpDb, { name: "consulta.db" });
        ar.directory(D.PDFS, "pdfs");
        ar.finalize();
      });
      fs.renameSync(tmpZip, ZIP);
    } finally {
      fs.rm(tmpDb, { force: true }, () => {});
      fs.rm(tmpZip, { force: true }, () => {});
    }
  })().finally(() => { rodando = null; });
  return rodando;
}
function agendar() {
  const agora = new Date(), prox = new Date(agora);
  prox.setHours(3, 0, 0, 0);
  if (prox <= agora) prox.setDate(prox.getDate() + 1);
  setTimeout(async () => {
    try { await gerar(); console.log("Backup diário concluído."); } catch (e) { console.error("Falha no backup:", e); }
    agendar();
  }, prox - agora).unref?.();
}
module.exports = { info, gerar, agendar, ZIP };
