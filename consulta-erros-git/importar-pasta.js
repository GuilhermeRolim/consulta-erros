// Uso: node importar-pasta.js /caminho/da/pasta   (importa todos os PDFs e .txt, inclusive subpastas)
const fs = require("fs"), path = require("path");
const { importar } = require("./importador");
const raiz = process.argv[2];
if (!raiz || !fs.existsSync(raiz)) { console.error("Uso: node importar-pasta.js /caminho/da/pasta"); process.exit(1); }
function lista(d) {
  return fs.readdirSync(d, { withFileTypes: true }).flatMap(e => {
    const p = path.join(d, e.name);
    return e.isDirectory() ? lista(p) : /\.(pdf|txt)$/i.test(e.name) ? [p] : [];
  });
}
(async () => {
  const arqs = lista(raiz), tot = { novo: 0, duplicado: 0, "na-lixeira": 0, erro: 0, semTexto: 0 };
  console.log(arqs.length + " arquivos encontrados.");
  let n = 0;
  for (const a of arqs) {
    const r = await importar(a, path.relative(raiz, a).split(path.sep).join("/"));
    tot[r.estado] = (tot[r.estado] || 0) + 1;
    if (r.semTexto) tot.semTexto++;
    if (r.estado === "erro") console.log("ERRO:", r.nome, r.msg);
    if (++n % 25 === 0 || n === arqs.length) console.log(n + "/" + arqs.length);
  }
  console.log("Pronto:", JSON.stringify(tot));
})();
