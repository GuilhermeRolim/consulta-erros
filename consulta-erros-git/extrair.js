const _w = console.warn, _l = console.log; console.warn = console.log = () => {};
const pdfjs = require("pdfjs-dist/legacy/build/pdf.js");
console.warn = _w; console.log = _l;

async function pdfPaginas(buf) {
  const doc = await pdfjs.getDocument({
    data: new Uint8Array(buf), useSystemFonts: true, disableFontFace: true, isEvalSupported: false, verbosity: 0,
  }).promise;
  const out = [];
  try {
    for (let i = 1; i <= doc.numPages; i++) {
      const pg = await doc.getPage(i), tc = await pg.getTextContent();
      out.push(tc.items.map(x => x.str + (x.hasEOL ? "\n" : " ")).join(""));
      pg.cleanup();
    }
  } finally { await doc.destroy(); }
  return out;
}
function decodificar(buf) {
  try { return new TextDecoder("utf-8", { fatal: true }).decode(buf); }
  catch (e) { return new TextDecoder("windows-1252").decode(buf); }
}
module.exports = { pdfPaginas, decodificar };
