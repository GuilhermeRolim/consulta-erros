const fs = require("fs"), path = require("path"), crypto = require("crypto");
const D = require("./db"), { pdfPaginas, decodificar } = require("./extrair");

// Importa um PDF ou .txt. "nomeRel" é o nome/caminho original do arquivo.
async function importar(arquivo, nomeRel) {
  const ext = path.extname(nomeRel).toLowerCase();
  const tipo = ext === ".pdf" ? "boletim" : ext === ".txt" ? "txt" : null;
  if (!tipo) return { nome: nomeRel, estado: "ignorado" };
  const buf = fs.readFileSync(arquivo);
  const hash = crypto.createHash("sha256").update(buf).digest("hex");
  const ex = D.porHash(hash, tipo);
  if (ex) return { nome: nomeRel, estado: ex.excluido ? "na-lixeira" : "duplicado" };
  let paginas;
  try { paginas = tipo === "boletim" ? await pdfPaginas(buf) : [decodificar(buf)]; }
  catch (e) { return { nome: nomeRel, estado: "erro", msg: String(e.message || e) }; }
  const semTexto = paginas.every(t => !t.trim());
  const id = D.inserirDoc({ tipo, nome: path.basename(nomeRel, path.extname(nomeRel)), caminho: nomeRel, hash, tamanho: buf.length, paginas, semTexto, temPdf: tipo === "boletim" });
  if (tipo === "boletim") fs.writeFileSync(path.join(D.PDFS, id + ".pdf"), buf);
  return { nome: nomeRel, estado: "novo", semTexto, paginas: paginas.length };
}
module.exports = { importar };
