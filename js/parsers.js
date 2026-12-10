// Lectores de cartolas. Funciones puras: reciben líneas de texto (o filas de
// tabla) y devuelven movimientos. Nada de esto sale del navegador.

/** "1,075,000.00" | "1.075.000" | "$-6.138.081" | "12,918,535.00" -> entero */
export function parseMonto(raw) {
  if (raw == null) return NaN;
  if (typeof raw === 'number') return Math.round(raw);
  let s = String(raw).replace(/\$|\s|CLP/gi, '');
  let neg = false;
  if (s.startsWith('-') || s.startsWith('(')) neg = true;
  if (s.endsWith('-')) neg = true;
  s = s.replace(/^[+(-]+|[)-]+$/g, '');
  if (!/\d/.test(s)) return NaN;
  // decimales (2 dígitos al final tras punto o coma) -> se descartan
  if (/[.,]\d{1,2}$/.test(s)) s = s.replace(/[.,]\d{1,2}$/, '');
  s = s.replace(/[.,]/g, '');
  if (!/^\d+$/.test(s)) return NaN;
  const n = parseInt(s, 10);
  return neg ? -n : n;
}

const pad = (n) => String(n).padStart(2, '0');
export const isoDate = (y, m, d) => `${y}-${pad(m)}-${pad(d)}`;

function fechaLarga(s) {
  const m = String(s).match(/(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{2,4})/);
  if (!m) return null;
  let y = +m[3];
  if (y < 100) y += 2000;
  return { d: +m[1], m: +m[2], y, iso: isoDate(y, +m[2], +m[1]) };
}

// ------------------------------------------------------------------
// Detección del tipo de documento
// ------------------------------------------------------------------
export function detectarTipo(texto) {
  const t = texto.toUpperCase();
  if (/TARJETA DE CR[EÉ]DITO|CUPO TOTAL|PER[IÍ]ODO FACTURADO|MONTO TOTAL FACTURADO/.test(t)) return 'tc';
  if (/ESTADO DE CUENTA|SALDO ANTERIOR|CARGO ?\/ ?GIROS|DEP[OÓ]SITOS ?\/ ?ABONOS|CARTOLA/.test(t)) return 'cc';
  return null;
}

// ------------------------------------------------------------------
// Tarjeta de crédito (formato Scotiabank / estándar CMF chileno)
// ------------------------------------------------------------------
const RE_TC = /(\d{2})\/(\d{2})\s+(\d{4})\s+(\d{6,})\s*(.*?)\s*\$\s?(-?[\d.]+)\s+(-?[\d.]+)\s+(\d{1,2})\/(\d{1,2})\s+\$\s?(-?[\d.]+)/;

export function parseTarjeta(lines) {
  const meta = { tipo: 'tc' };
  const full = lines.join('\n');
  let m;
  if ((m = full.match(/N[°º]?\s*de\s*Tarjeta[^\n]*?(\d{4})\s*$/im))) meta.cuenta = m[1];
  if (!meta.cuenta && (m = full.match(/X{4}-X{4}-X{4}-(\d{4})/))) meta.cuenta = m[1];
  if ((m = full.match(/Nombre del Titular\s+(.+)/i))) meta.titular = m[1].trim();
  if ((m = full.match(/Per[ií]odo Facturado\s+(\d{2}\/\d{2}\/\d{4})\s+(\d{2}\/\d{2}\/\d{4})/i))) {
    meta.desde = fechaLarga(m[1]).iso;
    meta.hasta = fechaLarga(m[2]).iso;
  }
  if (!meta.hasta && (m = full.match(/Fecha Estado de Cuenta\s+(\d{2}\/\d{2}\/\d{4})/i))) meta.hasta = fechaLarga(m[1]).iso;
  if ((m = full.match(/Monto Total Facturado a Pagar\s+\$?\s?([\d.]+)/i))) meta.facturado = parseMonto(m[1]);
  if ((m = full.match(/Cupo Total\s+\$\s?([\d.]+)\s+\$\s?([\d.]+)/i))) { meta.cupo = parseMonto(m[1]); meta.cupoUsado = parseMonto(m[2]); }
  if ((m = full.match(/Tasa Inter[eé]s Vigente\s+([\d,]+)%/i))) meta.tasaRotativo = parseFloat(m[1].replace(',', '.'));
  if ((m = full.match(/Saldo Adeudado Final Periodo Anterior\s+\$\s?(-?[\d.]+)/i))) meta.saldoAnteriorImpago = parseMonto(m[1]);

  const hasta = meta.hasta ? new Date(meta.hasta + 'T12:00:00') : new Date();
  const finY = hasta.getFullYear();
  meta.periodo = meta.hasta ? meta.hasta.slice(0, 7) : null;

  const tx = [];
  let seccion = 'compras';
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (/CARGOS,\s*COMISIONES|3\.\s*CARGOS/i.test(line)) seccion = 'cargos';
    else if (/PRODUCTOS O SERVICIOS VOLUNTARIAMENTE/i.test(line)) seccion = 'voluntarios';
    else if (/INFORMACI[OÓ]N DE PAGO/i.test(line)) break;
    const r = line.match(RE_TC);
    if (!r) continue;
    let desc = r[5].trim();
    if (!desc) {
      // descripción partida en dos líneas (arriba y abajo de la fila)
      const prev = (lines[i - 1] || '').trim();
      const next = (lines[i + 1] || '').trim();
      desc = prev;
      if (next && next.length < 14 && !RE_TC.test(next)) desc += ' ' + next;
    }
    const dd = +r[1], mm = +r[2];
    let y = finY;
    if (new Date(y, mm - 1, dd) > new Date(hasta.getTime() + 6 * 864e5)) y -= 1;
    const montoOp = parseMonto(r[6]);
    const cuotaN = +r[8], cuotaM = +r[9];
    const valorCuota = parseMonto(r[10]);
    tx.push({
      fecha: isoDate(y, mm, dd),
      desc: desc.replace(/\s+/g, ' '),
      monto: valorCuota,            // lo que pesa en ESTE mes
      montoOperacion: montoOp,
      cuota: cuotaM > 1 ? `${cuotaN}/${cuotaM}` : null,
      cuotasRestantes: cuotaM > 1 ? cuotaM - cuotaN : 0,
      seccion,
      periodo: meta.periodo,
    });
  }
  // cuadratura: la suma de cargos del mes debe dar el total facturado
  if (meta.facturado != null) {
    const suma = tx.filter((t) => !/^PAGO/i.test(t.desc) || t.monto > 0).reduce((a, t) => a + t.monto, 0);
    const dif = meta.facturado - suma;
    meta.sumaCargos = suma;
    meta.cuadra = Math.abs(dif) <= 2;
    if (!meta.cuadra && Math.abs(dif) < meta.facturado * 0.15) {
      tx.push({
        fecha: meta.hasta, desc: 'CARGO SIN DETALLE LEGIBLE (diferencia con el total facturado)',
        monto: dif, montoOperacion: dif, cuota: null, cuotasRestantes: 0, seccion: 'compras',
        periodo: meta.periodo, revisar: true,
      });
    }
  }
  return { meta, tx };
}

// ------------------------------------------------------------------
// Cuenta corriente / cuenta vista (líneas: fecha · descripción · monto · saldo)
// Sirve tanto para PDF con texto como para texto salido del OCR.
// ------------------------------------------------------------------
const NUM_TOKEN = /^[+-]?\$?\d[\d.,]*-?$/;

export function parseCuenta(lines) {
  const cartolas = []; // una por "Saldo Anterior" encontrado
  let actual = null;
  let titular = null;
  const nueva = () => {
    actual = { meta: { tipo: 'cc', titular }, tx: [] };
    cartolas.push(actual);
  };
  let prevSaldo = null;
  for (let raw of lines) {
    const line = raw
      .replace(/[|¦]/g, ' ')
      .replace(/\s[—–-]+\s/g, ' ')                       // guiones sueltos del OCR
      .replace(/(\d{1,3}(?:,\d{3})+) (\d{2})(?=\s|$)/g, '$1.$2') // "12,725,328 00" -> "12,725,328.00"
      .replace(/(\d{1,3}(?:\.\d{3})+) (\d{2})(?=\s|$)/g, '$1,$2')
      .replace(/\s+/g, ' ')
      .trim();
    if (!line) continue;
    let m;
    if ((m = line.match(/Saldo Anterior\s*[:.]?\s*([+-])?\s*\$?\s*([\d.,]+)/i))) {
      nueva();
      prevSaldo = parseMonto(m[2]) * (m[1] === '-' ? -1 : 1);
      actual.meta.saldoAnterior = prevSaldo;
      continue;
    }
    if (!actual && /^\d{2}[\/.-]\d{2}[\/.-]\d{4}/.test(line)) nueva();
    if (!actual) {
      if ((m = line.match(/Cliente\s+([A-ZÁÉÍÓÚÑ ]{6,})/))) titular = m[1].trim();
      continue;
    }
    if ((m = line.match(/N[uú]mero de Cuenta\s*[:.]?\s*(\d{5,})/i))) actual.meta.cuenta = m[1].slice(-4);
    if ((m = line.match(/Desde\s*[:.]?\s*(\d{2}\/\d{2}\/\d{4})/i))) actual.meta.desde = fechaLarga(m[1]).iso;
    if ((m = line.match(/Hasta\s*[:.]?\s*(\d{2}\/\d{2}\/\d{4})/i))) actual.meta.hasta = fechaLarga(m[1]).iso;
    if ((m = line.match(/Cargo\s*\/\s*Giros\W*\s*([\d][\d.,]+)/i))) actual.meta.totalCargos = parseMonto(m[1]);
    if ((m = line.match(/Dep[oó]sitos\s*\/\s*Abonos\W*\s*([\d][\d.,]+(?: \d{2})?)/i))) actual.meta.totalAbonos = parseMonto(m[1]);
    if ((m = line.match(/Saldo Actual\W*?([+-])?\s*([\d][\d.,]+)/i))) actual.meta.saldoFinal = parseMonto(m[2]) * (m[1] === '-' ? -1 : 1);
    if ((m = line.match(/Cliente\s+([A-ZÁÉÍÓÚÑ ]{6,})/))) actual.meta.titular = m[1].trim();

    const f = line.match(/^(\d{2})[\/.-](\d{2})[\/.-](\d{4})\s+(.+)$/);
    if (!f) continue;
    const toks = f[4].split(' ');
    const nums = [];
    while (toks.length && NUM_TOKEN.test(toks[toks.length - 1]) && nums.length < 2) nums.unshift(toks.pop());
    if (nums.length < 2) continue; // líneas de resumen (un solo número) se ignoran
    let desc = toks.join(' ').replace(/\s\d{1,2}$/, '').trim();
    const monto = Math.abs(parseMonto(nums[0]));
    const saldo = parseMonto(nums[1]);
    let signo = 0, revisar = false;
    if (prevSaldo != null && !isNaN(saldo)) {
      const delta = saldo - prevSaldo;
      if (Math.abs(Math.abs(delta) - monto) <= 1) signo = Math.sign(delta);
      else {
        revisar = true;
        signo = Math.sign(delta) || 0;
      }
    }
    if (!signo) {
      signo = /REMUNERA|ABONO|DEP[OÓ]SITO|PROVEEDOR|DEVOLUCI/i.test(desc) ? 1 : -1;
      revisar = true;
    }
    if (!isNaN(saldo)) prevSaldo = saldo;
    actual.tx.push({
      fecha: isoDate(+f[3], +f[2], +f[1]),
      desc,
      monto: isNaN(monto) ? 0 : monto,
      signo, // +1 abono, -1 cargo
      saldo,
      revisar,
      periodo: `${f[3]}-${f[2]}`,
    });
  }
  // cuadratura contra los totales del encabezado
  for (const c of cartolas) {
    const cargos = c.tx.filter((t) => t.signo < 0).reduce((a, t) => a + t.monto, 0);
    const abonos = c.tx.filter((t) => t.signo > 0).reduce((a, t) => a + t.monto, 0);
    c.meta.sumaCargos = cargos;
    c.meta.sumaAbonos = abonos;
    const okTotales = c.meta.totalCargos != null && Math.abs(cargos - c.meta.totalCargos) <= 2;
    const okSaldo = c.meta.saldoFinal != null && c.meta.saldoAnterior != null &&
      Math.abs(c.meta.saldoAnterior + abonos - cargos - c.meta.saldoFinal) <= 2;
    c.meta.cuadra = okTotales || okSaldo;
    if (!c.meta.hasta && c.tx.length) c.meta.hasta = c.tx[c.tx.length - 1].fecha;
    c.meta.periodo = (c.meta.hasta || '').slice(0, 7);
  }
  return cartolas.filter((c) => c.tx.length);
}

// ------------------------------------------------------------------
// Planillas (CSV / Excel) de cualquier banco: detección de columnas
// ------------------------------------------------------------------
export function parseTabla(rows, tipoForzado) {
  const norm = (v) => String(v ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();
  let h = -1, cols = {};
  for (let i = 0; i < Math.min(rows.length, 40); i++) {
    const r = rows[i].map(norm);
    const fecha = r.findIndex((c) => /^fecha/.test(c));
    if (fecha < 0) continue;
    const idx = (re) => r.findIndex((c) => re.test(c));
    cols = {
      fecha,
      desc: idx(/descrip|detalle|glosa|concepto|movimiento|comercio|operaci/),
      cargo: idx(/cargo|debito|giro/),
      abono: idx(/abono|credito|deposito/),
      monto: idx(/^monto|importe|^valor|total/),
      saldo: idx(/saldo/),
      cuota: idx(/cuota/),
    };
    if (cols.cargo >= 0 || cols.abono >= 0 || cols.monto >= 0) { h = i; break; }
  }
  if (h < 0) throw new Error('No encontré las columnas de fecha y monto en la planilla.');
  const tipo = tipoForzado || 'cc';
  const tx = [];
  for (const r of rows.slice(h + 1)) {
    const fv = r[cols.fecha];
    let fecha = null;
    if (typeof fv === 'number' && fv > 20000) {
      const d = new Date(Math.round((fv - 25569) * 864e5));
      fecha = isoDate(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
    } else if (fv instanceof Date) {
      fecha = isoDate(fv.getFullYear(), fv.getMonth() + 1, fv.getDate());
    } else {
      const fl = fechaLarga(fv);
      if (fl) fecha = fl.iso;
    }
    if (!fecha) continue;
    const desc = String(r[cols.desc] ?? '').trim();
    let monto = NaN, signo = -1;
    const cargo = cols.cargo >= 0 ? parseMonto(r[cols.cargo]) : NaN;
    const abono = cols.abono >= 0 ? parseMonto(r[cols.abono]) : NaN;
    if (cargo && !isNaN(cargo)) { monto = Math.abs(cargo); signo = -1; }
    else if (abono && !isNaN(abono)) { monto = Math.abs(abono); signo = 1; }
    else if (cols.monto >= 0) {
      const v = parseMonto(r[cols.monto]);
      if (isNaN(v) || v === 0) continue;
      monto = Math.abs(v);
      // en tarjeta, positivo = compra; en cuenta, negativo = cargo
      signo = tipo === 'tc' ? (v > 0 ? -1 : 1) : (v < 0 ? -1 : 1);
    }
    if (isNaN(monto) || !monto) continue;
    tx.push({ fecha, desc, monto, signo, periodo: fecha.slice(0, 7), cuota: cols.cuota >= 0 ? String(r[cols.cuota] || '') || null : null });
  }
  return { meta: { tipo }, tx };
}
