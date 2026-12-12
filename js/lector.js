// Lee archivos en el navegador: PDF con texto, PDF escaneado (OCR) y planillas.
// Las librerías se bajan del CDN; los archivos del usuario nunca se envían a ningún lado.
import { detectarTipo, parseTarjeta, parseCuenta, parseTabla } from './parsers.js?v=10';

const PDFJS = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.min.mjs';
const PDFJS_WORKER = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.worker.min.mjs';
const TESSERACT = 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js';
const TESSDATA = 'https://tessdata.projectnaptha.com/4.0.0_fast';
const XLSX_URL = 'https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js';

let pdfjs = null;
async function cargarPdfjs() {
  if (!pdfjs) {
    pdfjs = await import(PDFJS);
    pdfjs.GlobalWorkerOptions.workerSrc = PDFJS_WORKER;
  }
  return pdfjs;
}
const scripts = {};
function cargarScript(url) {
  return (scripts[url] ||= new Promise((ok, err) => {
    const s = document.createElement('script');
    s.src = url; s.onload = ok; s.onerror = () => err(new Error('No pude cargar ' + url));
    document.head.appendChild(s);
  }));
}

export class NecesitaClave extends Error {
  constructor(incorrecta) { super(incorrecta ? 'Clave incorrecta' : 'El PDF tiene clave'); this.incorrecta = incorrecta; }
}

/** Agrupa los fragmentos de texto de una página en líneas, por coordenada vertical. */
function lineasDePagina(items) {
  const filas = [];
  for (const it of items) {
    if (!it.str || !it.str.trim()) continue;
    const y = it.transform[5], x = it.transform[4];
    let f = filas.find((r) => Math.abs(r.y - y) < 2.5);
    if (!f) filas.push((f = { y, items: [] }));
    f.items.push({ x, str: it.str, w: it.width });
  }
  filas.sort((a, b) => b.y - a.y);
  return filas.map((f) => {
    f.items.sort((a, b) => a.x - b.x);
    let out = '', fin = null;
    for (const it of f.items) {
      if (fin != null) out += it.x - fin > 6 ? '   ' : (it.x - fin > 0.5 ? ' ' : '');
      out += it.str;
      fin = it.x + it.w;
    }
    return out;
  });
}

async function renderBN(pdf, p) {
  const page = await pdf.getPage(p);
  const vp = page.getViewport({ scale: 2.1 });
  const canvas = document.createElement('canvas');
  canvas.width = vp.width; canvas.height = vp.height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  await page.render({ canvasContext: ctx, viewport: vp }).promise;
  // blanco y negro para que el OCR lea mejor los números
  const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const g = 0.3 * d[i] + 0.59 * d[i + 1] + 0.11 * d[i + 2];
    const v = g > 170 ? 255 : g < 110 ? 0 : g;
    d[i] = d[i + 1] = d[i + 2] = v;
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

async function ocrPaginas(pdf, onProgress) {
  await cargarScript(TESSERACT);
  const T = window.Tesseract;
  const nWorkers = Math.max(1, Math.min(3, (navigator.hardwareConcurrency || 2) - 1, pdf.numPages));
  onProgress?.('Preparando el lector de documentos escaneados…', 0);
  const workers = await Promise.all(Array.from({ length: nWorkers }, async () => {
    const w = await T.createWorker('spa', 1, { langPath: TESSDATA });
    await w.setParameters({ tessedit_pageseg_mode: '6', preserve_interword_spaces: '1' });
    return w;
  }));
  const textos = new Array(pdf.numPages);
  let siguiente = 1, listas = 0;
  try {
    await Promise.all(workers.map(async (w) => {
      while (siguiente <= pdf.numPages) {
        const p = siguiente++;
        const canvas = await renderBN(pdf, p);
        const { data } = await w.recognize(canvas);
        textos[p - 1] = data.text;
        listas++;
        onProgress?.(`Leyendo documento escaneado (OCR): ${listas} de ${pdf.numPages} páginas…`, listas / pdf.numPages);
      }
    }));
  } finally {
    await Promise.all(workers.map((w) => w.terminate()));
  }
  return textos.join('\n').split('\n');
}

async function leerPdf(file, onProgress, clave) {
  const lib = await cargarPdfjs();
  const data = new Uint8Array(await file.arrayBuffer());
  let pdf;
  try {
    pdf = await lib.getDocument({ data, password: clave || undefined }).promise;
  } catch (e) {
    if (e?.name === 'PasswordException') throw new NecesitaClave(!!clave);
    throw e;
  }
  let lineas = [];
  let chars = 0;
  for (let p = 1; p <= pdf.numPages; p++) {
    onProgress?.(`Leyendo página ${p} de ${pdf.numPages}…`, (p - 1) / pdf.numPages);
    const page = await pdf.getPage(p);
    const tc = await page.getTextContent();
    const ls = lineasDePagina(tc.items);
    chars += ls.join('').length;
    lineas.push(...ls);
  }
  let ocr = false;
  if (chars < 80 * pdf.numPages) {
    ocr = true;
    lineas = await ocrPaginas(pdf, onProgress);
  }
  return { lineas, ocr };
}

async function leerPlanilla(file) {
  await cargarScript(XLSX_URL);
  const wb = window.XLSX.read(await file.arrayBuffer(), { type: 'array', cellDates: true, raw: false });
  const docs = [];
  for (const nombre of wb.SheetNames) {
    const rows = window.XLSX.utils.sheet_to_json(wb.Sheets[nombre], { header: 1, raw: true, defval: '' });
    const texto = rows.slice(0, 30).flat().join(' ');
    const tipo = detectarTipo(texto) || (/tarjeta|cuota|facturad/i.test(texto) ? 'tc' : 'cc');
    try { docs.push(parseTabla(rows, tipo)); } catch (e) { /* hoja sin movimientos */ }
  }
  if (!docs.length) throw new Error('No encontré columnas de fecha y monto en la planilla.');
  return docs;
}

/**
 * Devuelve [{ meta, tx, ocr }] — un documento por cartola encontrada en el archivo.
 */
export async function leerArchivo(file, { onProgress, clave } = {}) {
  const nombre = file.name.toLowerCase();
  if (/\.(xlsx|xls|csv|ods)$/.test(nombre)) return leerPlanilla(file);
  if (!/\.pdf$/.test(nombre) && file.type !== 'application/pdf') throw new Error('Formato no soportado. Usa PDF, Excel o CSV.');
  const { lineas, ocr } = await leerPdf(file, onProgress, clave);
  const texto = lineas.join('\n');
  const tipo = detectarTipo(texto);
  if (tipo === 'tc') {
    const d = parseTarjeta(lineas);
    return [{ ...d, ocr }];
  }
  const cartolas = parseCuenta(lineas);
  if (cartolas.length) {
    // el OCR a veces lee distinto el número de cuenta: dentro de un archivo, gana el más repetido
    const votos = {};
    cartolas.forEach((c) => c.meta.cuenta && (votos[c.meta.cuenta] = (votos[c.meta.cuenta] || 0) + 1));
    const cuenta = Object.entries(votos).sort((a, b) => b[1] - a[1])[0]?.[0];
    return cartolas.map((c) => ({ ...c, meta: { ...c.meta, cuenta: cuenta || c.meta.cuenta }, ocr }));
  }
  // último intento: quizás es tarjeta sin encabezado reconocible
  const d = parseTarjeta(lineas);
  if (d.tx.length) return [{ ...d, ocr }];
  throw new Error(ocr
    ? 'Leí el documento escaneado, pero no encontré movimientos. Prueba con el PDF descargado desde el banco (no escaneado) o con la cartola en Excel.'
    : 'No encontré movimientos en este PDF. ¿Es una cartola o estado de cuenta?');
}
