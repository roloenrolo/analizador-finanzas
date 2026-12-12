import { leerArchivo, NecesitaClave } from './lector.js?v=10';
import { CATEGORIAS, categorizar, llave, destinatario } from './categorias.js?v=10';
import { analizar, fmt, mesesUntil, saludFinanciera, recurrentes, presupuestoSugerido, planAccion } from './analisis.js?v=10';

// ------------------------------------------------------------------
// Estado (solo en localStorage de este navegador)
// ------------------------------------------------------------------
const KEY = 'finanzas-personales.v1';
const vacio = () => ({
  version: 1, tx: [], docs: [], overrides: {}, eventos: [], manual: [], titulares: [], presupuesto: {}, cuotas: {}, restoCat: {},
  tag: { activo: true, ida: 8, vuelta: 0, punta: 50, tramosIda: ['avo_colon_kennedy', 'cn_p80', 'cn_sb'], tramosVuelta: ['cn_ep', 'cn_p83', 'avo_kennedy_sur'] },
  settings: { reduccionDelivery: 50, cancelar: {}, tasaInversion: 4.5, mesesColchon: 1.5, sueldoManual: '' },
});
let S = cargar();
function cargar() {
  try { return Object.assign(vacio(), JSON.parse(localStorage.getItem(KEY)) || {}); } catch { return vacio(); }
}
function guardar() { localStorage.setItem(KEY, JSON.stringify(S)); }

let vista = 'resumen';
let periodoSel = null;
let filtro = { q: '', cat: '', periodo: '', fuente: '' };

const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const MESES_L = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const nomMes = (p, largo) => { const [y, m] = p.split('-'); return `${(largo ? MESES_L : MESES)[+m - 1]} ${largo ? y : y.slice(2)}`; };
const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);
const uid = () => Math.random().toString(36).slice(2, 10);

// ------------------------------------------------------------------
// Carga de cartolas
// ------------------------------------------------------------------
const RE_AUTO_EMPRESA = /COPEC|SHELL|PETROBRAS|ARAMCO|ENEX|TERPEL|AUTOPISTA|COSTANERA|VESPUCIO|AUTOPASE|\bTAG\b/i;
function recategorizar() {
  for (const t of S.tx) {
    if (!t.catManual) t.cat = categorizar(t, S.titulares, S.overrides);
    if (S.settings.empresaPagaAuto && t.signo < 0 && RE_AUTO_EMPRESA.test(t.desc)) { t.excluido = true; t.exclEmpresa = true; }
    else if (t.exclEmpresa) { t.excluido = false; t.exclEmpresa = false; }
  }
}

function incorporar(doc, nombreArchivo) {
  const tipo = doc.meta.tipo;
  const cuenta = doc.meta.cuenta || (tipo === 'tc' ? 'tarjeta' : 'cuenta');
  const periodo = doc.meta.periodo || doc.tx[0]?.periodo;
  const key = `${tipo}:${cuenta}:${periodo}`;
  if (doc.meta.titular && !S.titulares.includes(doc.meta.titular)) S.titulares.push(doc.meta.titular);
  // si se carga de nuevo la misma cartola, se reemplaza
  S.tx = S.tx.filter((t) => t.doc !== key);
  S.docs = S.docs.filter((d) => d.key !== key);
  doc.tx.forEach((r, i) => {
    let signo = r.signo, monto = r.monto;
    if (tipo === 'tc' && signo == null) { signo = monto < 0 ? 1 : -1; monto = Math.abs(monto); }
    S.tx.push({
      id: `${key}#${i}`, doc: key, fuente: tipo, cuenta, fecha: r.fecha, periodo: tipo === 'tc' ? periodo : r.periodo,
      desc: r.desc, monto: Math.abs(monto), signo, saldo: r.saldo, cuota: r.cuota || null,
      cuotasRestantes: r.cuotasRestantes || 0, revisar: !!r.revisar, cat: 'otros',
    });
  });
  S.docs.push({
    key, tipo, cuenta, periodo, archivo: nombreArchivo, propio: true, n: doc.tx.length, ocr: !!doc.ocr,
    cuadra: doc.meta.cuadra, revisar: doc.tx.filter((t) => t.revisar).length,
    facturado: doc.meta.facturado, cupo: doc.meta.cupo, cupoUsado: doc.meta.cupoUsado,
  });
}

async function procesarArchivos(files) {
  const log = $('#log-carga');
  const respaldo = files.find((f) => /\.json$/i.test(f.name));
  if (respaldo) {
    try {
      const datos = JSON.parse(await respaldo.text());
      if (!Array.isArray(datos.tx)) throw new Error('no es un respaldo');
      S = Object.assign(vacio(), datos); guardar(); return ir('resumen');
    } catch { log.insertAdjacentHTML('afterbegin', `<div class="carga-fila error"><span class="carga-nombre">${esc(respaldo.name)}</span><span>No es un respaldo de esta app.</span></div>`); }
    files = files.filter((f) => f !== respaldo);
  }
  for (const file of files) {
    const fila = document.createElement('div');
    fila.className = 'carga-fila';
    fila.innerHTML = `<span class="carga-nombre">${esc(file.name)}</span><span class="carga-estado">Abriendo…</span><div class="barra"><i></i></div>`;
    log.prepend(fila);
    const estado = $('.carga-estado', fila), barra = $('.barra i', fila);
    let clave;
    for (;;) {
      try {
        const docs = await leerArchivo(file, {
          clave,
          onProgress: (msg, p) => { estado.textContent = msg; barra.style.width = `${Math.round(p * 100)}%`; },
        });
        docs.forEach((d) => incorporar(d, file.name));
        recategorizar();
        guardar();
        const n = docs.reduce((a, d) => a + d.tx.length, 0);
        const rev = docs.reduce((a, d) => a + d.tx.filter((t) => t.revisar).length, 0);
        const tipo = docs[0].meta.tipo === 'tc' ? 'tarjeta de crédito' : 'cuenta corriente';
        estado.innerHTML = `✅ ${docs.length > 1 ? docs.length + ' cartolas de ' : ''}${tipo}: ${n} movimientos` +
          (docs[0].ocr ? ' <span class="chip">leído con OCR</span>' : '') +
          (rev ? ` <span class="chip warn">${rev} por revisar</span>` : '');
        barra.style.width = '100%';
        break;
      } catch (e) {
        if (e instanceof NecesitaClave) {
          clave = await pedirClave(fila, e.incorrecta);
          if (clave == null) { estado.textContent = 'Cancelado'; break; }
          continue;
        }
        console.error(e);
        estado.innerHTML = `❌ ${esc(e.message || e)}`;
        fila.classList.add('error');
        break;
      }
    }
  }
  render();
}

function pedirClave(fila, incorrecta) {
  return new Promise((ok) => {
    const f = document.createElement('form');
    f.className = 'clave';
    f.innerHTML = `<label>${incorrecta ? 'Clave incorrecta. ' : ''}Este PDF tiene clave (en muchos bancos es tu RUT sin puntos ni guion):
      <input type="password" autocomplete="off" required></label><button>Abrir</button><button type="button" class="link">Cancelar</button>`;
    fila.appendChild(f);
    $('input', f).focus();
    f.onsubmit = (ev) => { ev.preventDefault(); const v = $('input', f).value; f.remove(); ok(v); };
    $('.link', f).onclick = () => { f.remove(); ok(null); };
  });
}

// ------------------------------------------------------------------
// Gráficos (SVG propio)
// ------------------------------------------------------------------
const tip = () => $('#tooltip');
function conTooltip(root) {
  root.querySelectorAll('[data-tip]').forEach((el) => {
    el.addEventListener('mousemove', (e) => {
      const t = tip();
      t.innerHTML = el.dataset.tip;
      t.hidden = false;
      const x = Math.min(e.clientX + 14, window.innerWidth - t.offsetWidth - 8);
      t.style.left = x + 'px';
      t.style.top = e.clientY + 14 + 'px';
    });
    el.addEventListener('mouseleave', () => (tip().hidden = true));
  });
}

function graficoCategorias(a) {
  const cats = a.categorias.filter((c) => c.monto > 0);
  if (!cats.length) return '<p class="muted">Sin gastos en este período.</p>';
  const max = cats[0].monto;
  const fugaCats = new Set(a.fugas.filter((f) => f.recuperable > 0).map((f) => f.id));
  const marcaFuga = { delivery: 'delivery', suscripciones: 'suscripciones', comisiones: 'comisiones', transporte: 'transporte' };
  return `<div class="barras">${cats.map((c) => {
    const w = Math.max(0.6, (c.monto / max) * 100);
    const esFuga = fugaCats.has(marcaFuga[c.cat]);
    const base = a.ingreso || a.gasto;
    return `<div class="barra-fila" data-tip="<b>${esc(c.nombre)}</b><br>${fmt(c.monto)} al mes · ${fmt(c.monto * 12)} al año<br>${pct(c.monto, base)}% de lo que ${a.ingreso ? 'entra' : 'sale'}">
      <span class="barra-label">${c.icono} ${esc(c.nombre)}${esFuga ? ' <span class="tag-fuga">fuga</span>' : ''}</span>
      <span class="barra-track"><i style="width:${w}%"></i></span>
      <span class="barra-valor">${fmt(c.monto)} <small>${pct(c.monto, base)}%</small></span>
    </div>`;
  }).join('')}</div>`;
}

function graficoMeses(a) {
  const serie = a.serie;
  if (serie.length < 2) return '<p class="muted">Carga más de un mes para ver la evolución.</p>';
  const W = 720, H = 240, pl = 8, pr = 8, pt = 22, pb = 28;
  const max = Math.max(...serie.flatMap((s) => [s.ingreso, s.gasto]), 1);
  const gw = (W - pl - pr) / serie.length;
  const bw = Math.min(24, (gw - 16) / 2);
  const y = (v) => pt + (H - pt - pb) * (1 - Math.max(0, v) / max);
  const k = (v) => (v >= 1e6 ? (v / 1e6).toFixed(1).replace('.', ',') + 'M' : Math.round(v / 1e3) + 'k');
  const tc = new Set(S.docs.filter((d) => d.tipo === 'tc').map((d) => d.periodo));
  const hayTc = tc.size > 0;
  let g = '';
  serie.forEach((s, i) => {
    const x0 = pl + i * gw + (gw - 2 * bw - 6) / 2;
    const sinTc = hayTc && !tc.has(s.periodo);
    g += `<g class="mes" data-tip="<b>${nomMes(s.periodo, true)}</b><br>Entró ${fmt(s.ingreso)}<br>Salió ${fmt(s.gasto)}<br>${s.ingreso - s.gasto >= 0 ? 'Quedó' : 'Faltó'} ${fmt(Math.abs(s.ingreso - s.gasto))}${sinTc ? '<br><i>Sin cartola de tarjeta este mes</i>' : ''}">
      <rect x="${pl + i * gw}" y="0" width="${gw}" height="${H}" fill="transparent"/>
      <path d="${barPath(x0, y(s.ingreso), bw, H - pb)}" fill="var(--s1)"/>
      <path d="${barPath(x0 + bw + 6, y(s.gasto), bw, H - pb)}" fill="var(--s2)"/>
      <text x="${x0 + bw / 2}" y="${y(s.ingreso) - 5}" class="v">${k(s.ingreso)}</text>
      <text x="${x0 + bw * 1.5 + 6}" y="${y(s.gasto) - 5}" class="v">${k(s.gasto)}</text>
      <text x="${pl + i * gw + gw / 2}" y="${H - 8}" class="eje">${MESES[+s.periodo.slice(5) - 1]}${sinTc ? '*' : ''}</text>
    </g>`;
  });
  return `<div class="leyenda"><span><i style="background:var(--s1)"></i>Entró</span><span><i style="background:var(--s2)"></i>Salió</span></div>
    <svg viewBox="0 0 ${W} ${H}" class="svg-meses" role="img" aria-label="Ingresos y gastos por mes">
      <line x1="${pl}" x2="${W - pr}" y1="${H - pb}" y2="${H - pb}" class="base"/>${g}
    </svg>
    ${hayTc && serie.some((s) => !tc.has(s.periodo)) ? '<p class="nota">* Meses sin cartola de tarjeta: el gasto con tarjeta de ese mes no aparece (en la cuenta corriente solo se ve el pago total de la tarjeta, que se excluye para no contarlo dos veces).</p>' : ''}`;
}
function barPath(x, y, w, base) {
  const h = base - y;
  if (h <= 0) return '';
  const r = Math.min(4, h, w / 2);
  return `M${x},${base} V${y + r} Q${x},${y} ${x + r},${y} H${x + w - r} Q${x + w},${y} ${x + w},${y + r} V${base} Z`;
}

function graficoDistribucion(a) {
  if (!a.ingreso) return '';
  const fijo = a.fijo, variable = a.variable, ahorro = Math.max(0, a.ahorro);
  const tot = Math.max(a.ingreso, fijo + variable);
  const seg = [
    { n: 'Gastos fijos', v: fijo, c: 'var(--s1)', ref: 50 },
    { n: 'Gastos variables', v: variable, c: 'var(--s2)', ref: 30 },
    { n: 'Ahorro', v: ahorro, c: 'var(--s3)', ref: 20 },
  ];
  return `<div class="dist">${seg.map((s) => `<i style="flex:${Math.max(s.v, 0.0001)};background:${s.c}" data-tip="<b>${s.n}</b><br>${fmt(s.v)} · ${pct(s.v, tot)}%<br>Referencia sana: ${s.ref}%"></i>`).join('')}</div>
    <div class="dist-leyenda">${seg.map((s) => `<div><i style="background:${s.c}"></i><b>${s.n}</b> ${pct(s.v, tot)}% <span class="muted">(ideal ~${s.ref}%)</span></div>`).join('')}</div>`;
}

// ------------------------------------------------------------------
// Vistas
// ------------------------------------------------------------------
function vistaVacia() {
  return `<section class="hero-vacio">
    <h2>Ordena tu plata en 3 pasos</h2>
    <ol class="pasos">
      <li><b>Sube tus cartolas.</b> Estado de cuenta de la tarjeta de crédito y cartola de la cuenta corriente, en PDF (aunque sea escaneado), Excel o CSV.</li>
      <li><b>Revisa en qué se va.</b> La app ordena cada movimiento por categoría y busca dónde se escapa la plata.</li>
      <li><b>Provisiona lo que viene.</b> Cumpleaños, viajes, permiso de circulación: te dice cuánto apartar cada mes.</li>
    </ol>
    ${zonaCarga()}
    <p class="privacidad">🔒 Todo se procesa en este navegador. Tus cartolas no se suben a ningún servidor.</p>
  </section>`;
}

function zonaCarga() {
  return `<label class="drop" id="drop">
      <input type="file" id="archivos" multiple accept=".pdf,.xlsx,.xls,.csv,.json">
      <span class="drop-icono">📄</span>
      <b>Arrastra tus cartolas aquí</b> o haz clic para elegirlas
      <small>Puedes subir varias a la vez: tarjeta + cuenta corriente, varios meses. ¿Te mandaron un respaldo (.json)? Arrástralo aquí y verás tus números al tiro.</small>
    </label>
    <div id="log-carga"></div>`;
}

function selectorPeriodo(a) {
  const periodos = [...new Set(S.tx.map((t) => t.periodo))].sort().reverse();
  return `<select id="periodo-sel" class="periodo">
    <option value="">Promedio mensual (todo lo cargado)</option>
    ${periodos.map((p) => `<option value="${p}" ${p === periodoSel ? 'selected' : ''}>${nomMes(p, true)}</option>`).join('')}
  </select>`;
}

function cobertura(a) {
  const partes = Object.entries(a.mesesPorFuente).map(([k, meses]) => {
    const [fuente, cuenta] = k.split(':');
    const nombre = fuente === 'tc' ? `Tarjeta ${cuenta}` : fuente === 'cc' ? `Cuenta ${cuenta}` : 'Manual';
    return `${nombre}: ${meses.length} ${meses.length === 1 ? 'mes' : 'meses'} (${nomMes(meses[0])}${meses.length > 1 ? '–' + nomMes(meses[meses.length - 1]) : ''})`;
  });
  return partes.length ? `<p class="cobertura">Datos: ${partes.join(' · ')}. Cada fuente se promedia por sus propios meses.</p>` : '';
}

function htmlSalud(a) {
  const sf = saludFinanciera(S, a);
  const icono = { good: '✓', warning: '!', serious: '⚠', critical: '⚠' }[sf.estado];
  return `<section class="card salud">
    <div class="salud-hero estado-${sf.estado}">
      <div class="salud-num"><b>${sf.total}</b><span>/100</span></div>
      <div><small>Salud financiera</small><strong>${icono} ${sf.nivel}</strong></div>
    </div>
    <div class="pilares">${sf.pilares.map((p) => {
      const est = p.puntos >= 16 ? 'good' : p.puntos >= 10 ? 'warning' : p.puntos >= 5 ? 'serious' : 'critical';
      return `<div class="pilar" data-tip="<b>${esc(p.nombre)}: ${p.puntos}/20</b><br>Hoy: ${esc(p.valor)}<br>Meta: ${esc(p.meta)}">
        <div class="pilar-top"><span>${esc(p.nombre)}</span><b>${p.puntos}<small>/20</small></b></div>
        <div class="medidor"><i class="estado-${est}" style="width:${(p.puntos / 20) * 100}%"></i></div>
        <small>${esc(p.valor)}</small></div>`;
    }).join('')}</div>
  </section>`;
}

function graficoFlujo(a) {
  if (!a.ingreso && !a.gasto) return '';
  const top = a.categorias.filter((c) => c.monto > 0).slice(0, 8);
  const resto = a.categorias.slice(8).reduce((s, c) => s + Math.max(0, c.monto), 0);
  const nodos = top.map((c) => ({ n: `${c.icono} ${c.nombre}`, v: c.monto, tipo: 'gasto' }));
  if (resto > 0) nodos.push({ n: '• Resto', v: resto, tipo: 'gasto' });
  if (a.ahorro > 0) nodos.push({ n: '💚 Ahorro', v: a.ahorro, tipo: 'ahorro' });
  const totalDer = nodos.reduce((s, x) => s + x.v, 0);
  const izq = [{ n: 'Ingresos', v: a.ingreso }];
  if (a.gasto > a.ingreso) izq.push({ n: 'Déficit', v: a.gasto - a.ingreso });
  const W = 920, gap = 6, H = Math.max(280, nodos.length * 30), x1 = 130, x2 = 470, nw = 12;
  const esc1 = (H - gap * (nodos.length - 1)) / totalDer;
  let yR = 0, yL = 0, links = '', nodosHtml = '';
  const izqY = [];
  let acc = 0;
  for (const n of izq) { izqY.push(acc); nodosHtml += `<rect x="${x1 - nw}" y="${acc}" width="${nw}" height="${n.v * esc1}" rx="3" class="${n.n === 'Déficit' ? 'nodo-deficit' : 'nodo-ing'}"/><text x="${x1 - nw - 8}" y="${acc + (n.v * esc1) / 2}" class="lbl-izq">${n.n}</text><text x="${x1 - nw - 8}" y="${acc + (n.v * esc1) / 2 + 15}" class="lbl-izq monto">${fmt(n.v)}</text>`; acc += n.v * esc1; }
  for (const n of nodos) {
    const h = n.v * esc1;
    const y0 = yL, y1 = yL + h, t0 = yR, t1 = yR + h, mx = (x1 + x2) / 2;
    links += `<path d="M${x1},${y0} C${mx},${y0} ${mx},${t0} ${x2},${t0} L${x2},${t1} C${mx},${t1} ${mx},${y1} ${x1},${y1} Z" class="link ${n.tipo}" data-tip="<b>${esc(n.n)}</b><br>${fmt(n.v)} al mes<br>${pct(n.v, a.ingreso || a.gasto)}% de lo que entra"/>`;
    nodosHtml += `<rect x="${x2}" y="${t0}" width="${nw}" height="${Math.max(1, h)}" rx="3" class="nodo-${n.tipo}"/>
      <text x="${x2 + nw + 8}" y="${t0 + Math.max(h, 20) / 2 + 4}" class="lbl-der">${esc(n.n)} <tspan class="monto">${fmt(n.v)} · ${pct(n.v, a.ingreso || a.gasto)}%</tspan></text>`;
    yL += h; yR += Math.max(h, 20) + gap;
  }
  return `<svg viewBox="-10 -6 ${W} ${yR + 12}" class="svg-flujo" role="img" aria-label="Flujo de la plata: ingresos hacia categorías de gasto y ahorro">${links}${nodosHtml}</svg>`;
}

function vistaResumen() {
  const a = analizar(S, periodoSel);
  const tasa = a.ingreso ? pct(a.ahorro, a.ingreso) : 0;
  const potencial = a.ahorro + a.recuperable - a.provision;
  const acciones = a.fugas.filter((f) => f.recuperable > 0).sort((x, y) => y.recuperable - x.recuperable).slice(0, 3);
  const sinIngreso = !a.ingreso;
  return `
  <div class="toolbar">${selectorPeriodo(a)}<button class="btn-sec solo-pantalla" id="imprimir">🖨️ Informe en PDF</button>${cobertura(a)}</div>
  <div class="solo-print print-titulo"><h2>Informe de finanzas personales</h2><p>${periodoSel ? nomMes(periodoSel, true) : 'Promedio mensual'} · generado el ${new Date().toLocaleDateString('es-CL')}</p></div>
  ${htmlSalud(a)}
  <section class="kpis">
    <div class="kpi"><span>Entra al mes</span><b>${fmt(a.ingreso)}</b>${sinIngreso ? '<small class="warn-txt">No detecté ingresos. <a href="#" data-ir="cargar">Ingresa tu sueldo</a></small>' : '<small>sueldo y otros abonos</small>'}</div>
    <div class="kpi"><span>Sale al mes</span><b>${fmt(a.gasto)}</b><small>${fmt(a.fijo)} fijo · ${fmt(a.variable)} variable</small></div>
    ${sinIngreso ? `<div class="kpi"><span>Te queda al mes</span><b>—</b><small>Falta el ingreso para calcularlo</small></div>` :
      `<div class="kpi ${a.ahorro < 0 ? 'mal' : 'bien'}"><span>${a.ahorro < 0 ? 'Te falta al mes' : 'Te queda al mes'}</span><b>${fmt(Math.abs(a.ahorro))}</b><small>${a.ahorro < 0 ? '⚠ gastas más de lo que entra' : `✓ ahorras ${tasa}% de lo que entra`}</small></div>`}
    <div class="kpi fuga"><span>Se escapa por desorden</span><b>${fmt(a.recuperable)}</b><small>${fmt(a.recuperable * 12)} al año que podrías recuperar</small></div>
  </section>

  <section class="card plan">
    <h3>Tu plan de ahorro mensual</h3>
    ${sinIngreso ? `<p>Para armar el plan necesito saber cuánto entra al mes. Carga la cartola de la cuenta donde llega el sueldo o <a href="#" data-ir="cargar">escríbelo en Ajustes</a>. Mientras tanto: cerrando las fugas liberas <b class="verde">${fmt(a.recuperable)}</b> al mes y tus eventos piden apartar <b>${fmt(a.provision)}</b>.</p>` : `
    <div class="ecuacion">
      <div><small>Hoy te queda</small><b>${fmt(a.ahorro)}</b></div><span>+</span>
      <div><small>Fugas que puedes cerrar</small><b class="verde">${fmt(a.recuperable)}</b></div><span>−</span>
      <div><small>Provisión de eventos</small><b>${fmt(a.provision)}</b><a href="#" data-ir="eventos">${a.eventos.length} eventos</a></div><span>=</span>
      <div class="total ${potencial < 0 ? 'neg' : ''}"><small>Podrías ahorrar</small><b>${fmt(potencial)}</b><small>${fmt(potencial * 12)} al año</small></div>
    </div>`}
  </section>

  ${acciones.length ? `<section class="card">
    <h3>Las ${acciones.length} acciones que más plata liberan</h3>
    <ol class="acciones">${acciones.map((f) => `<li><span>${f.icono}</span><div><b>${esc(f.titulo)}</b><p>${esc(f.detalle)}</p></div><strong>+${fmt(f.recuperable)}<small>/mes</small></strong></li>`).join('')}</ol>
    <a href="#" data-ir="fugas" class="btn-sec">Ver todas las fugas →</a>
  </section>` : ''}

  ${a.fuentesIngreso.length > 1 ? `<section class="card">
    <h3>¿De dónde viene la plata? <small>promedio mensual · marca qué es ingreso de verdad</small></h3>
    <p class="nota">Una transferencia que recibes no siempre es ingreso: puede ser un reembolso (alguien te devuelve lo que pagaste por él) o plata tuya desde otra cuenta. Clasifícalas para que el ingreso y el ahorro sean reales.</p>
    <table class="mini"><tr><th>Viene de</th><th>Veces</th><th>Al mes</th><th>¿Qué es?</th></tr>
    ${a.fuentesIngreso.slice(0, 10).map((f) => `<tr><td>${esc(f.nombre)}</td><td>${f.veces}</td><td>${fmt(f.mes)}</td><td><select data-etiquetar="${esc(f.llave)}">
      ${[['sueldo', 'Sueldo / remuneración'], ['ingresos', 'Otro ingreso (honorarios, negocio)'], ['devolucion', 'Reembolso (resta gasto)'], ['traspaso', 'Plata mía de otra cuenta']].map(([k, n]) => `<option value="${k}" ${k === f.cat ? 'selected' : ''}>${n}</option>`).join('')}
    </select></td></tr>`).join('')}</table>
  </section>` : ''}

  ${a.destinosPropios.length ? `<section class="card">
    <h3>¿Y la plata que mandas a tus otras cuentas? <small>promedio mensual · transferencias a tu propio nombre</small></h3>
    <p class="nota">${a.destinosPropios.some((d) => d.cat === 'traspaso') ? '<b>⚠ Hoy no cuentan como gasto:</b> el análisis supone que esa plata quedó ahorrada. ' : ''}Si desde esa cuenta pagas un crédito o gastos del día a día, márcalo para que el gasto y el ahorro sean reales.</p>
    <table class="mini"><tr><th>Va a</th><th>Veces</th><th>Al mes</th><th>¿Para qué es?</th></tr>
    ${a.destinosPropios.slice(0, 8).map((f) => `<tr><td>${esc(f.nombre)}</td><td>${f.veces}</td><td>${fmt(f.mes)}</td><td><select data-etiquetar="${esc(f.llave)}">
      ${[['traspaso', 'Ahorro o inversión (no es gasto)'], ['creditos', 'Paga un crédito (consumo, hipotecario)'], ['otracuenta', 'Gastos que pago desde esa cuenta']].map(([k, n]) => `<option value="${k}" ${k === f.cat ? 'selected' : ''}>${n}</option>`).join('')}
    </select>${f.cat === 'creditos' ? `<label class="cuota-credito">Cuota mensual del crédito <input type="number" min="0" step="1" data-cuota="${esc(f.llave)}" value="${S.cuotas?.[f.llave] || ''}" placeholder="todo es cuota"></label>${S.cuotas?.[f.llave] && f.mes > S.cuotas[f.llave] ? `<label class="cuota-credito">El resto (${fmt(f.mes - S.cuotas[f.llave])}) se va en <select data-resto="${esc(f.llave)}">${Object.entries(CATEGORIAS).filter(([k, c]) => !c.ingreso && !c.neutro && k !== 'devolucion' && k !== 'creditos').map(([k, c]) => `<option value="${k}" ${k === (S.restoCat?.[f.llave] || 'otracuenta') ? 'selected' : ''}>${c.icono} ${esc(c.nombre)}</option>`).join('')}</select></label>` : ''}` : ''}</td></tr>`).join('')}</table>
  </section>` : ''}

  <section class="card"><h3>¿Hacia dónde fluye la plata? <small>promedio mensual · pasa el mouse por cada flujo</small></h3>${graficoFlujo(a)}</section>

  <div class="grid2">
    <section class="card"><h3>¿En qué se va la plata? <small>promedio mensual</small></h3>${graficoCategorias(a)}</section>
    <section class="card"><h3>Fijos, variables y ahorro</h3>${graficoDistribucion(a) || '<p class="muted">Necesito el ingreso para calcular la distribución.</p>'}
      <p class="nota">Referencia 50/30/20: la mitad para lo fijo, 30% para lo variable y al menos 20% para ahorro.</p></section>
  </div>
  ${periodoSel ? '' : `<section class="card"><h3>Mes a mes</h3>${graficoMeses(a)}</section>`}`;
}

function htmlPlan(a) {
  const p = planAccion(a);
  if (!p.acciones.length) return '';
  const xmin = Math.min(0, p.inicio), xmax = Math.max(p.final, 0), span = xmax - xmin || 1;
  const X = (v) => ((v - xmin) / span) * 100;
  const rojo = p.inicio < 0;
  const meta10 = p.metas[1], meta20 = p.metas[2];
  return `<section class="card plan">
    <h3>${rojo ? 'Tu plan para salir del rojo y empezar a ahorrar' : 'Tu plan para ahorrar más'} <small>de mayor a menor impacto · promedio mensual</small></h3>
    <div class="plan-resumen">
      <div><small>Hoy</small><b class="${rojo ? 'neg' : ''}">${fmt(p.inicio)}</b><span>${rojo ? 'te falta cada mes' : 'te queda cada mes'}</span></div>
      <div class="flecha">→</div>
      <div class="meta"><small>Con todo el plan</small><b>${fmt(p.final)}</b><span>${a.ingreso ? pct(Math.max(0, p.final), a.ingreso) + '% de lo que entra · ' + fmt(p.final * 12) + ' al año' : ''}</span></div>
    </div>
    <p class="nota">Cada paso suma al anterior. Las fugas usan lo que detecté en tus cartolas; las palancas (⚙) proponen un recorte razonable sobre categorías grandes y las puedes ajustar en Presupuesto.</p>
    <ol class="escalera">
      ${p.acciones.map((x, i) => {
        const l = Math.min(X(x.desde), X(x.hasta)), w = Math.max(0.6, Math.abs(X(x.hasta) - X(x.desde)));
        return `<li class="${x.meta ? 'hito' : ''}">
          <span class="paso">${i + 1}</span>
          <div class="accion"><b>${x.icono} ${esc(x.titulo)}${x.tipo === 'palanca' ? ' <span class="chip">⚙ palanca</span>' : ''}</b><p>${esc(x.como)}</p></div>
          <div class="impacto"><strong>+${fmt(x.monto)}</strong><small>quedas en ${fmt(x.hasta)}</small></div>
          <div class="pista" aria-hidden="true"><i class="cero" style="left:${X(0)}%"></i><i class="tramo ${x.hasta <= 0 ? 'bajo' : ''}" style="left:${l}%;width:${w}%"></i></div>
          ${x.meta ? `<div class="hito-txt">✓ ${esc(x.meta)}</div>` : ''}
        </li>`;
      }).join('')}
    </ol>
    <div class="plan-pie">
      <p><b>Para que no vuelva a pasar:</b> con el primer excedente arma un colchón de un mes de gasto en una cuenta aparte, y pide al banco bajar el cupo de la línea de crédito. Así una mala semana no termina en intereses.</p>
      ${!meta20.logra ? `<p class="nota">Con todo el plan llegas a ${pct(Math.max(0, p.final), a.ingreso)}% de ahorro${meta10.logra ? '' : ' (bajo el 10%)'}. Para el 20% hay que revisar los gastos fijos grandes: vivienda, créditos y seguros.</p>` : ''}
    </div>
  </section>`;
}

function vistaFugas() {
  const a = analizar(S, periodoSel);
  if (!a.fugas.length) return '<p class="muted">No encontré fugas con los datos cargados.</p>';
  const cats = Object.entries(CATEGORIAS).filter(([, c]) => !c.ingreso && !c.neutro && c.nombre);
  return `<div class="toolbar">${selectorPeriodo(a)}</div>
  <p class="intro">Encontré <b>${fmt(a.recuperable)} al mes</b> (${fmt(a.recuperable * 12)} al año) que se puede recuperar ordenando estos puntos. Los marcados como <span class="chip">orden</span> no son plata perdida, pero sin etiquetar no se pueden controlar.</p>
  ${htmlPlan(a)}
  <h3 class="sub-fugas">El detalle de cada fuga</h3>
  <div class="fugas">${a.fugas.map((f) => `
    <article class="fuga-card nivel-${f.nivel} ${f.personas ? 'ancha' : ''}">
      <header><span class="ico">${f.icono}</span><div><h3>${esc(f.titulo)}</h3>
        <p>${f.mes ? `${fmt(f.mes)} al mes` : ''}${f.desorden ? ' <span class="chip">orden</span>' : ''}</p></div>
        ${f.recuperable ? `<div class="rec">+${fmt(f.recuperable)}<small>/mes recuperable</small></div>` : ''}</header>
      <p>${esc(f.detalle)}</p>
      ${f.servicios ? `<table class="mini"><tr><th>Servicio</th><th>Al mes</th><th>Cancelar</th></tr>${f.servicios.map((s) => `
        <tr><td>${esc(s.nombre)}${s.grupo ? ` <span class="muted">· ${s.grupo}</span>` : ''}${s.enApps && s.cobros >= 2 ? ` <span class="muted">· ${Math.round(s.cobros)} cobros</span>` : ''}</td><td>${fmt(s.mes)}</td>
        <td><input type="checkbox" data-cancelar="${esc(s.nombre)}" ${s.cancelar ? 'checked' : ''}></td></tr>`).join('')}</table>` : ''}
      ${f.id === 'delivery' ? `<label class="slider">Reducir delivery en <input type="range" min="0" max="100" step="10" value="${f.reduccion}" data-setting="reduccionDelivery"> <b>${f.reduccion}%</b></label>` : ''}
      ${f.id === 'saldo' ? `<div class="inline-inputs"><label>Tasa anual % <input type="number" step="0.1" value="${S.settings.tasaInversion}" data-setting="tasaInversion"></label><label>Meses de colchón <input type="number" step="0.5" value="${S.settings.mesesColchon}" data-setting="mesesColchon"></label></div>` : ''}
      ${f.personas ? `<table class="mini"><tr><th>A quién</th><th>Veces</th><th>Al mes</th><th>¿Qué es?</th></tr>${f.personas.map((p) => `
        <tr><td>${esc(p.nombre)}</td><td>${p.veces}</td><td>${fmt(p.mes)}</td><td><select data-etiquetar="${esc(llave(p.desc))}"><option value="">Elegir…</option>${cats.map(([k, c]) => `<option value="${k}">${c.nombre}</option>`).join('')}<option value="traspaso">Es mía (traspaso)</option></select></td></tr>`).join('')}</table>` : ''}
      ${f.id === 'sindetalle' ? '<a href="#" data-ir="movimientos" data-filtro-cat="mercadopago" class="btn-sec">Revisar en Movimientos →</a>' : ''}
    </article>`).join('')}</div>`;
}

function vistaMovimientos() {
  const periodos = [...new Set(S.tx.map((t) => t.periodo))].sort().reverse();
  const q = filtro.q.toUpperCase();
  const lista = S.tx.filter((t) =>
    (!filtro.cat || t.cat === filtro.cat) && (!filtro.periodo || t.periodo === filtro.periodo) &&
    (!filtro.fuente || t.fuente === filtro.fuente || (filtro.fuente === 'revisar' && t.revisar)) &&
    (!q || t.desc.toUpperCase().includes(q)))
    .sort((a, b) => b.fecha.localeCompare(a.fecha));
  const opts = (sel) => Object.entries(CATEGORIAS).map(([k, c]) => `<option value="${k}" ${k === sel ? 'selected' : ''}>${c.icono} ${c.nombre}</option>`).join('');
  const total = lista.reduce((a, t) => a + (t.signo < 0 ? t.monto : 0), 0);
  return `<div class="toolbar filtros">
    <input type="search" id="f-q" placeholder="Buscar comercio o persona…" value="${esc(filtro.q)}">
    <select id="f-cat"><option value="">Todas las categorías</option>${opts(filtro.cat)}</select>
    <select id="f-periodo"><option value="">Todos los meses</option>${periodos.map((p) => `<option value="${p}" ${p === filtro.periodo ? 'selected' : ''}>${nomMes(p, true)}</option>`).join('')}</select>
    <select id="f-fuente"><option value="">Tarjeta y cuenta</option><option value="tc" ${filtro.fuente === 'tc' ? 'selected' : ''}>Solo tarjeta</option><option value="cc" ${filtro.fuente === 'cc' ? 'selected' : ''}>Solo cuenta</option><option value="revisar" ${filtro.fuente === 'revisar' ? 'selected' : ''}>⚠ Por revisar</option></select>
  </div>
  <p class="muted">${lista.length} movimientos · cargos ${fmt(total)}. Cambia la categoría y la app recuerda la regla para todos los movimientos iguales.</p>
  <div class="tabla-wrap"><table class="mov">
    <thead><tr><th>Fecha</th><th>Descripción</th><th>Fuente</th><th class="num">Monto</th><th>Categoría</th><th title="Excluir del análisis">Excl.</th></tr></thead>
    <tbody>${lista.slice(0, 600).map((t) => `<tr class="${t.excluido ? 'excl' : ''} ${t.revisar ? 'rev' : ''}">
      <td>${t.fecha.split('-').reverse().join('/')}</td>
      <td>${esc(t.desc)}${t.cuota ? ` <span class="chip">cuota ${t.cuota}</span>` : ''}${t.revisar ? ' <span class="chip warn" title="El monto no cuadró con el saldo: revísalo contra la cartola">revisar</span>' : ''}</td>
      <td>${t.fuente === 'tc' ? '💳' : '🏦'} ${esc(t.cuenta)}</td>
      <td class="num ${t.signo > 0 ? 'abono' : ''}">${t.revisar ? `<input class="monto-edit" type="number" value="${t.monto}" data-monto="${esc(t.id)}">` : (t.signo > 0 ? '+' : '−') + fmt(t.monto).slice(1)}</td>
      <td><select data-cat="${esc(t.id)}">${opts(t.cat)}</select></td>
      <td><input type="checkbox" data-excluir="${esc(t.id)}" ${t.excluido ? 'checked' : ''}></td>
    </tr>`).join('')}</tbody></table>
    ${lista.length > 600 ? '<p class="muted">Mostrando 600. Usa los filtros para acotar.</p>' : ''}</div>`;
}

// ---------------- Presupuesto + recurrentes ----------------
function vistaPresupuesto() {
  const a = analizar(S, periodoSel);
  const sug = presupuestoSugerido(analizar(S, null), S);
  const P = S.presupuesto || {};
  const hayP = Object.keys(P).length > 0;
  const cats = [...new Set([...a.categorias.map((c) => c.cat), ...Object.keys(P)])]
    .filter((k) => CATEGORIAS[k] && !CATEGORIAS[k].ingreso && !CATEGORIAS[k].neutro)
    .sort((x, y) => (P[y] ?? sug[y] ?? 0) - (P[x] ?? sug[x] ?? 0));
  const real = Object.fromEntries(a.categorias.map((c) => [c.cat, c.monto]));
  const totalP = cats.reduce((s, k) => s + (+(hayP ? P[k] : sug[k]) || 0), 0);
  const libre = a.ingreso - totalP - a.provision;
  const filas = cats.map((k) => {
    const c = CATEGORIAS[k], r = real[k] || 0, p = P[k];
    const tiene = p != null && p !== '';
    const ratio = tiene && +p > 0 ? r / +p : (tiene ? (r > 0 ? 9 : 0) : null);
    const est = ratio == null ? '' : ratio <= 1 ? 'good' : ratio <= 1.15 ? 'warning' : 'critical';
    const txt = ratio == null ? '<span class="muted">sin presupuesto</span>' : ratio <= 1 ? `✓ queda ${fmt(+p - r)}` : `⚠ ${fmt(r - +p)} sobre`;
    return `<tr>
      <td>${c.icono} ${esc(c.nombre)}</td>
      <td class="num">${fmt(r)}</td>
      <td class="num"><input type="number" min="0" step="1" class="input-ppto" data-ppto="${k}" value="${tiene ? p : ''}" placeholder="${fmt(sug[k] || 0)}"></td>
      <td class="avance">${ratio == null ? '' : `<div class="medidor"><i class="estado-${est}" style="width:${Math.min(100, ratio * 100)}%"></i></div>`}<small>${txt}</small></td>
    </tr>`;
  }).join('');
  const rec = recurrentes(S);
  const totalRec = rec.reduce((s, r) => s + r.mensual, 0);
  const hoy = new Date();
  const proximos = rec.filter((r) => r.frecuencia === 'mensual').map((r) => {
    let d = new Date(hoy.getFullYear(), hoy.getMonth(), Math.min(r.dia, 28));
    if (d < new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate())) d = new Date(hoy.getFullYear(), hoy.getMonth() + 1, Math.min(r.dia, 28));
    return { ...r, prox: d };
  }).sort((x, y) => x.prox - y.prox).filter((r) => (r.prox - hoy) / 864e5 <= 31);
  return `<div class="toolbar">${selectorPeriodo(a)}<span class="muted">Comparando el presupuesto contra ${periodoSel ? nomMes(periodoSel, true) : 'tu promedio mensual'}.</span></div>
  <section class="card">
    <h3>Dale un trabajo a cada peso</h3>
    <p>Decide de antemano cuánto va a cada categoría. Lo que no asignas a gasto ni a eventos queda libre para ahorrar o invertir. El sugerido parte de tu gasto real y aplica los recortes de «Dónde se escapa».</p>
    <div class="ecuacion">
      <div><small>Entra al mes</small><b>${fmt(a.ingreso)}</b></div><span>−</span>
      <div><small>${hayP ? 'Presupuesto de gastos' : 'Presupuesto sugerido'}</small><b>${fmt(totalP)}</b></div><span>−</span>
      <div><small>Provisión de eventos</small><b>${fmt(a.provision)}</b></div><span>=</span>
      <div class="total ${libre < 0 ? 'neg' : ''}"><small>${libre < 0 ? 'Te faltaría' : 'Libre para ahorrar e invertir'}</small><b>${fmt(Math.abs(libre))}</b><small>${a.ingreso ? pct(Math.max(0, libre), a.ingreso) + '% de lo que entra' : ''}</small></div>
    </div>
    <div class="botones">
      <button class="btn-pri" id="ppto-sugerido">${hayP ? 'Volver al presupuesto sugerido' : 'Usar presupuesto sugerido'}</button>
      ${hayP ? '<button class="btn-sec" id="ppto-limpiar">Vaciar presupuesto</button>' : ''}
    </div>
    <div class="tabla-wrap plano"><table class="mini ppto">
      <tr><th>Categoría</th><th class="num">Real</th><th class="num">Presupuesto</th><th>Avance</th></tr>${filas}
      <tr class="total"><td>Total</td><td class="num"><b>${fmt(a.gasto)}</b></td><td class="num"><b>${fmt(totalP)}</b></td><td></td></tr>
    </table></div>
  </section>
  <section class="card">
    <h3>Cobros fijos detectados <small>se repiten 3 meses o más con un monto parecido</small></h3>
    <p>Suman <b>${fmt(totalRec)}</b> al mes, el ${pct(totalRec, a.ingreso)}% de lo que entra, antes de gastar un peso en el día a día. Revisa si todos siguen valiendo la pena.</p>
    <div class="grid2">
      <div><table class="mini">
        <tr><th>Qué</th><th>Frecuencia</th><th>Día</th><th class="num">Al mes</th></tr>
        ${rec.slice(0, 18).map((r) => `<tr><td>${CATEGORIAS[r.cat]?.icono || ''} ${esc(r.nombre)}</td><td>${r.frecuencia}</td><td>${r.frecuencia === 'mensual' ? 'día ' + r.dia : '—'}</td><td class="num">${fmt(r.mensual)}</td></tr>`).join('')}
      </table></div>
      <div><h4>Próximos 30 días: ${fmt(proximos.reduce((s2, r) => s2 + r.monto, 0))} en cobros fijos</h4>
        ${proximos.length ? `<ul class="agenda">${proximos.slice(0, 12).map((r) => `<li><span class="fecha-chip">${r.prox.getDate()} ${MESES[r.prox.getMonth()]}</span><span>${esc(r.nombre)}</span><b>${fmt(r.monto)}</b></li>`).join('')}</ul>` : '<p class="muted">Sin cobros mensuales detectados.</p>'}
        <p class="nota">Asegúrate de tener esa plata en la cuenta antes de cada fecha: así no se activa la línea de crédito.</p>
      </div>
    </div>
  </section>`;
}

// ---------------- Eventos futuros ----------------
const SUGERENCIAS = [
  { n: 'Cumpleaños', i: '🎂', m: null, monto: 60000 },
  { n: 'Navidad', i: '🎄', m: 12, monto: 300000 },
  { n: 'Vacaciones de verano', i: '🏖️', m: 2, monto: 1500000 },
  { n: 'Viaje', i: '✈️', m: null, monto: 1200000 },
  { n: 'Fiestas Patrias', i: '🇨🇱', m: 9, monto: 150000 },
  { n: 'Permiso de circulación', i: '🚗', m: 3, monto: 250000, auto: true },
  { n: 'SOAP', i: '📄', m: 3, monto: 12000, auto: true },
  { n: 'Mantención del auto', i: '🔧', m: null, monto: 200000, auto: true },
  { n: 'Revisión técnica', i: '🔍', m: null, monto: 30000, auto: true },
  { n: 'Contribuciones', i: '🏠', m: 4, monto: 200000 },
  { n: 'Matrícula y útiles', i: '🎒', m: 3, monto: 400000 },
  { n: 'Matrimonio o evento', i: '💍', m: null, monto: 300000 },
  { n: 'Aniversario', i: '🎁', m: null, monto: 100000 },
  { n: 'Dentista / salud', i: '🦷', m: null, monto: 150000 },
];
function proximoMes(m) {
  const hoy = new Date();
  let y = hoy.getFullYear();
  if (m == null) { const d = new Date(hoy.getFullYear(), hoy.getMonth() + 2, 1); return d.toISOString().slice(0, 7); }
  if (m <= hoy.getMonth() + 1) y++;
  return `${y}-${String(m).padStart(2, '0')}`;
}

function htmlEventos(compacto) {
  const hoyP = new Date().toISOString().slice(0, 7);
  const ev = [...S.eventos].sort((a, b) => a.fecha.localeCompare(b.fecha));
  const total = ev.filter((e) => e.fecha >= hoyP).reduce((a, e) => a + e.monto / mesesUntil(e.fecha + '-01'), 0);
  const tieneAuto = S.tx.some((t) => t.cat === 'auto') || S.manual.some((m) => m.cat === 'auto');
  return `
  <div class="chips-sug">${SUGERENCIAS.map((s, i) => `<button type="button" class="chip-btn ${s.auto && tieneAuto ? 'destacado' : ''}" data-sug="${i}">${s.i} ${s.n}</button>`).join('')}</div>
  ${tieneAuto ? '<p class="nota">🚗 Detecté gastos de auto: si es tu primer año con él, no olvides permiso de circulación y SOAP (se pagan en marzo), mantención y revisión técnica.</p>' : ''}
  <form id="form-evento" class="form-evento">
    <input name="nombre" placeholder="¿Qué evento? (ej: cumpleaños de mamá)" required>
    <input name="fecha" type="month" required min="${hoyP}">
    <input name="monto" type="number" placeholder="¿Cuánto costará?" required min="1" step="1">
    <button>Agregar</button>
  </form>
  ${ev.length ? `<table class="mini eventos">
    <tr><th>Evento</th><th>Cuándo</th><th>Costo</th><th>Apartar al mes</th><th></th></tr>
    ${ev.map((e) => {
      const pasado = e.fecha < hoyP;
      const meses = mesesUntil(e.fecha + '-01');
      return `<tr class="${pasado ? 'excl' : ''}"><td>${esc(e.nombre)}</td><td>${nomMes(e.fecha, true)}${pasado ? '' : ` <span class="muted">· en ${meses} ${meses === 1 ? 'mes' : 'meses'}</span>`}</td><td>${fmt(e.monto)}</td><td><b>${pasado ? '—' : fmt(e.monto / meses)}</b></td><td><button class="link" data-borrar-evento="${e.id}" aria-label="Borrar">✕</button></td></tr>`;
    }).join('')}
    <tr class="total"><td colspan="3">Provisión mensual total</td><td colspan="2"><b>${fmt(total)}</b></td></tr>
  </table>` : `<p class="muted">${compacto ? 'Aún no hay eventos.' : 'Aún no agregas eventos. Usa las sugerencias de arriba o escribe el tuyo.'}</p>`}`;
}

function vistaEventos() {
  return `<section class="card"><h3>Eventos futuros que hay que provisionar</h3>
    <p>Un gasto que se sabe que viene no debería pillarte desprevenido. Divide el costo por los meses que faltan y aparta esa cuota cada mes, idealmente en una cuenta aparte.</p>
    <div id="eventos-box">${htmlEventos()}</div></section>`;
}

function abrirPreguntaEventos() {
  const dlg = $('#dlg-eventos');
  $('#dlg-eventos-titulo').textContent = S.eventos.length ? '¿Se viene algo nuevo?' : 'Antes de ver los números: ¿qué se viene?';
  $('#dlg-eventos-cuerpo').innerHTML = `<p>${S.eventos.length ? 'Estos son los eventos que tienes provisionados. ¿Hay alguno nuevo en los próximos 12 meses?' : 'Cumpleaños, viajes, permisos, matrimonios… cuéntame qué gastos vienen en los próximos 12 meses y calculo cuánto apartar cada mes.'}</p><div id="eventos-box">${htmlEventos(true)}</div>`;
  dlg.showModal();
}

// ---------------- Gastos fuera de cartola + TAG ----------------
// Tarifas oficiales 2026, categoría 1 (autos). Fuentes: avo.cl (tarifas AVO 2026) y MOP (Costanera Norte 2026).
const TRAMOS = {
  avo_colon_kennedy: { n: 'Vespucio Oriente: Colón → salida Kennedy Poniente (P102→P106)', tbfp: 549, tbp: 1099 },
  avo_bilbao_kennedy: { n: 'Vespucio Oriente: Bilbao → salida Kennedy Poniente (P101→P106)', tbfp: 841, tbp: 1682 },
  avo_kennedy_sur: { n: 'Vespucio Oriente: Kennedy → hacia el sur (P107→P103 Los Militares)', tbfp: 510, tbp: 1020 },
  cn_p80: { n: 'Costanera Norte, eje Kennedy: Las Tranqueras → Costanera (P8.0)', tbfp: 584, tbp: 1124, ts: 1702 },
  cn_sb: { n: 'Costanera Norte: Salida Bellavista / Purísima (SB)', tbfp: 234, tbp: 450, ts: 682 },
  cn_ep: { n: 'Costanera Norte: Entrada Purísima (EP)', tbfp: 226, tbp: 435, ts: 658 },
  cn_p83: { n: 'Costanera Norte, eje Kennedy: Costanera → Las Tranqueras (P8.3)', tbfp: 584, tbp: 1124, ts: 1702 },
};
function costoViaje(ids, punta) {
  return ids.reduce((a, id) => { const t = TRAMOS[id]; return t ? a + t.tbfp * (1 - punta / 100) + t.tbp * (punta / 100) : a; }, 0);
}
function calcTag() {
  const t = S.tag;
  const ida = costoViaje(t.tramosIda, t.punta), vuelta = costoViaje(t.tramosVuelta, t.punta);
  return { ida, vuelta, mes: ida * (+t.ida || 0) + vuelta * (+t.vuelta || 0) };
}
function syncTag() {
  const c = calcTag();
  const i = S.manual.findIndex((m) => m.id === 'tag');
  const item = { id: 'tag', nombre: 'TAG autopistas (estimado)', monto: Math.round(c.mes), cat: 'auto' };
  if (S.tag.activo) { if (i >= 0) S.manual[i] = item; else S.manual.push(item); }
  else if (i >= 0) S.manual.splice(i, 1);
}

function vistaManual() {
  const c = calcTag();
  const tramosHtml = (lado) => Object.entries(TRAMOS).map(([id, t]) => `<label class="tramo"><input type="checkbox" data-tramo="${lado}" value="${id}" ${S.tag[lado].includes(id) ? 'checked' : ''}> ${t.n} <span class="muted">${fmt(t.tbfp)} / ${fmt(t.tbp)}</span></label>`).join('');
  const opts = Object.entries(CATEGORIAS).filter(([, x]) => !x.ingreso && !x.neutro).map(([k, x]) => `<option value="${k}">${x.nombre}</option>`).join('');
  return `
  <section class="card">
    <h3>🏢 Gastos que paga tu empresa</h3>
    <label class="toggle"><input type="checkbox" data-empresa-auto ${S.settings.empresaPagaAuto ? 'checked' : ''}> La bencina y el TAG los paga mi empresa: no los cuentes como gasto mío</label>
    <p class="nota">Se aplica también a las cartolas que cargues después (Copec, Shell, Aramco, Enex, Terpel, autopistas y TAG). Los estacionamientos siguen contando.</p>
  </section>
  <section class="card">
    <h3>🛣️ Calculadora de TAG</h3>
    <p>El TAG no aparece en la cartola si se paga aparte (boleta de la autopista). Lo estimo con las tarifas oficiales 2026 para autos: cada autopista cobra por pórtico, con tarifa normal (fuera de punta) o punta.</p>
    <div class="tag-grid">
      <div><h4>Ida</h4>${tramosHtml('tramosIda')}
        <label class="inline">Viajes de ida al mes <input type="number" min="0" value="${S.tag.ida}" data-tag="ida"></label>
        <p class="muted">Costo por viaje: <b>${fmt(c.ida)}</b></p></div>
      <div><h4>Vuelta</h4>${tramosHtml('tramosVuelta')}
        <label class="inline">Viajes de vuelta al mes <input type="number" min="0" value="${S.tag.vuelta}" data-tag="vuelta"></label>
        <p class="muted">Costo por viaje: <b>${fmt(c.vuelta)}</b></p></div>
    </div>
    <label class="slider">Viajes en hora punta (7:30–9:30 y 17:30–19:30) <input type="range" min="0" max="100" step="10" value="${S.tag.punta}" data-tag="punta"> <b>${S.tag.punta}%</b></label>
    <div class="tag-total"><div>TAG estimado: <b>${fmt(c.mes)}</b> al mes · ${fmt(c.mes * 12)} al año</div>
      <label class="toggle"><input type="checkbox" data-tag-activo ${S.tag.activo ? 'checked' : ''}> Sumarlo al análisis</label></div>
    <p class="nota">Tarifas 2026 de <a href="https://www.avo.cl/descargas/tarifas_avo1_2026.pdf" target="_blank" rel="noopener">Vespucio Oriente</a> y <a href="https://concesiones.mop.gob.cl/uploads/sites/4/2026/07/COSTANERA-NORTE.pdf" target="_blank" rel="noopener">Costanera Norte (MOP)</a>. No incluye la tarifa de saturación de Costanera Norte (hasta ~50% más en horas muy cargadas). Confírmalo con la primera boleta.</p>
  </section>
  <section class="card">
    <h3>Otros gastos que no salen en la cartola</h3>
    <p>Efectivo, arriendo pagado por transferencia desde otra cuenta, la cuota del colegio, lo que pagas con otra tarjeta… Si es mensual y no está en las cartolas, agrégalo aquí.</p>
    <form id="form-manual" class="form-evento">
      <input name="nombre" placeholder="¿Qué gasto? (ej: feria en efectivo)" required>
      <input name="monto" type="number" placeholder="Monto mensual" required min="1" step="1">
      <select name="cat">${opts}</select>
      <button>Agregar</button>
    </form>
    ${S.manual.length ? `<table class="mini"><tr><th>Gasto</th><th>Categoría</th><th>Al mes</th><th></th></tr>${S.manual.map((m) => `<tr><td>${esc(m.nombre)}</td><td>${CATEGORIAS[m.cat]?.nombre || m.cat}</td><td>${fmt(m.monto)}</td><td>${m.id === 'tag' ? '<span class="muted">calculadora</span>' : `<button class="link" data-borrar-manual="${m.id}">✕</button>`}</td></tr>`).join('')}</table>` : ''}
  </section>`;
}

function vistaCargar() {
  return `<section class="card"><h3>Subir cartolas</h3>${zonaCarga()}
    <p class="nota">Funciona con el estado de cuenta de tarjeta de crédito (formato chileno estándar) y la cartola de cuenta corriente, en PDF descargado, PDF escaneado (lo lee con OCR, tarda ~5 segundos por página) o Excel/CSV del banco. Si subes de nuevo la misma cartola, se reemplaza.</p></section>
  ${S.docs.length ? `<section class="card"><h3>Cartolas cargadas</h3><table class="mini">
    <tr><th>Cartola</th><th>Período</th><th>Movimientos</th><th>¿Cuadra?</th><th></th></tr>
    ${[...S.docs].sort((a, b) => b.periodo.localeCompare(a.periodo)).map((d) => `<tr>
      <td>${d.tipo === 'tc' ? '💳 Tarjeta' : '🏦 Cuenta'} ${esc(d.cuenta)} <span class="muted">· ${esc(d.archivo)}</span>${d.ocr ? ' <span class="chip">OCR</span>' : ''}</td>
      <td>${nomMes(d.periodo, true)}</td><td>${d.n}</td>
      <td>${d.cuadra ? '<span title="La suma de los movimientos coincide con los totales de la cartola">✅ sí</span>' : d.cuadra === false ? `<span class="warn-txt" title="Hay diferencias con los totales de la cartola">⚠ revisar${d.revisar ? ` (${d.revisar})` : ''}</span>` : '—'}</td>
      <td><button class="link" data-borrar-doc="${esc(d.key)}">Quitar</button></td></tr>`).join('')}
  </table></section>` : ''}
  <section class="card"><h3>Ajustes</h3>
    <div class="inline-inputs">
      <label>Sueldo líquido mensual (si no aparece en la cartola) <input type="number" step="1000" value="${S.settings.sueldoManual || ''}" data-setting="sueldoManual" placeholder="Usar lo detectado"></label>
    </div>
    ${Object.keys(S.overrides).length ? `<h4>Reglas de categoría que has creado</h4>
    <p class="nota">Cada vez que cambias una categoría, la app crea una regla para todos los movimientos iguales.</p>
    <table class="mini"><tr><th>Cuando dice</th><th>Va a</th><th></th></tr>
    ${Object.entries(S.overrides).map(([k, v]) => `<tr><td>${esc(k)}</td><td>${CATEGORIAS[v]?.icono || ''} ${esc(CATEGORIAS[v]?.nombre || v)}</td><td><button class="link" data-borrar-regla="${esc(k)}">✕ quitar</button></td></tr>`).join('')}
    </table>` : ''}
    <p class="nota">Titulares detectados (sus transferencias entre cuentas propias no cuentan como gasto): ${S.titulares.map(esc).join(', ') || '—'}</p>
    <div class="botones">
      <button class="btn-sec" id="exportar">Descargar respaldo (.json)</button>
      <label class="btn-sec">Restaurar respaldo<input type="file" id="importar" accept=".json" hidden></label>
      <button class="btn-peligro" id="borrar-todo">Borrar todos mis datos</button>
    </div>
    <p class="privacidad">🔒 Los datos viven solo en este navegador (almacenamiento local). Para usarlos en otro computador, descarga el respaldo y restáuralo allá.</p>
  </section>`;
}

// ------------------------------------------------------------------
// Render + eventos de la UI
// ------------------------------------------------------------------
const VISTAS = { resumen: vistaResumen, fugas: vistaFugas, presupuesto: vistaPresupuesto, movimientos: vistaMovimientos, eventos: vistaEventos, manual: vistaManual, cargar: vistaCargar };

function render() {
  const main = $('#main');
  const hayDatos = S.tx.length > 0;
  document.body.classList.toggle('sin-datos', !hayDatos);
  if (!hayDatos && !['eventos', 'manual', 'cargar'].includes(vista)) main.innerHTML = vistaVacia();
  else main.innerHTML = VISTAS[vista]();
  document.querySelectorAll('nav [data-vista]').forEach((b) => b.classList.toggle('activo', b.dataset.vista === vista));
  conTooltip(main);
}

function ir(v) { vista = v; render(); window.scrollTo({ top: 0 }); }

document.addEventListener('click', (e) => {
  const t = e.target.closest('[data-vista],[data-ir],[data-sug],[data-borrar-evento],[data-borrar-manual],[data-borrar-doc],[data-borrar-regla],#exportar,#borrar-todo,#dlg-cerrar,#imprimir,#ppto-sugerido,#ppto-limpiar');
  if (!t) return;
  if (t.dataset.vista) return ir(t.dataset.vista);
  if (t.dataset.ir) { e.preventDefault(); if (t.dataset.filtroCat) filtro = { ...filtro, cat: t.dataset.filtroCat }; return ir(t.dataset.ir); }
  if (t.dataset.sug != null) {
    const s = SUGERENCIAS[+t.dataset.sug];
    const f = $('#form-evento');
    f.nombre.value = s.n === 'Cumpleaños' ? 'Cumpleaños de ' : s.n;
    f.fecha.value = proximoMes(s.m);
    f.monto.value = s.monto;
    f.nombre.focus();
    f.nombre.setSelectionRange(f.nombre.value.length, f.nombre.value.length);
    return;
  }
  if (t.dataset.borrarEvento) { S.eventos = S.eventos.filter((x) => x.id !== t.dataset.borrarEvento); guardar(); return refrescarEventos(); }
  if (t.dataset.borrarManual) { S.manual = S.manual.filter((x) => x.id !== t.dataset.borrarManual); guardar(); return render(); }
  if (t.dataset.borrarDoc) { S.tx = S.tx.filter((x) => x.doc !== t.dataset.borrarDoc); S.docs = S.docs.filter((d) => d.key !== t.dataset.borrarDoc); guardar(); return render(); }
  if (t.dataset.borrarRegla) { delete S.overrides[t.dataset.borrarRegla]; for (const x of S.tx) delete x.catManual; recategorizar(); guardar(); return render(); }
  if (t.id === 'imprimir') return window.print();
  if (t.id === 'ppto-sugerido') { S.presupuesto = presupuestoSugerido(analizar(S, null), S); guardar(); return render(); }
  if (t.id === 'ppto-limpiar') { S.presupuesto = {}; guardar(); return render(); }
  if (t.id === 'exportar') {
    const blob = new Blob([JSON.stringify(S)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = `mis-finanzas-${new Date().toISOString().slice(0, 10)}.json`; a.click();
    return;
  }
  if (t.id === 'borrar-todo') {
    if (t.dataset.confirmar) { S = vacio(); guardar(); periodoSel = null; return ir('resumen'); }
    t.dataset.confirmar = '1'; t.textContent = '¿Seguro? Clic de nuevo para borrar todo'; return;
  }
  if (t.id === 'dlg-cerrar') { $('#dlg-eventos').close(); render(); }
});

function refrescarEventos() {
  document.querySelectorAll('#eventos-box').forEach((b) => (b.innerHTML = htmlEventos(!!b.closest('dialog'))));
  if (!$('#dlg-eventos').open) render();
}

document.addEventListener('submit', (e) => {
  const f = e.target;
  if (f.id === 'form-evento') {
    e.preventDefault();
    S.eventos.push({ id: uid(), nombre: f.nombre.value.trim(), fecha: f.fecha.value, monto: +f.monto.value });
    guardar();
    refrescarEventos();
    $('#form-evento')?.nombre.focus();
  } else if (f.id === 'form-manual') {
    e.preventDefault();
    S.manual.push({ id: uid(), nombre: f.nombre.value.trim(), monto: +f.monto.value, cat: f.cat.value });
    guardar(); render();
  }
});

document.addEventListener('change', (e) => {
  const t = e.target;
  if (t.id === 'archivos') return procesarArchivos([...t.files]);
  if (t.id === 'importar') {
    t.files[0].text().then((txt) => { S = Object.assign(vacio(), JSON.parse(txt)); guardar(); ir('resumen'); });
    return;
  }
  if (t.id === 'periodo-sel') { periodoSel = t.value || null; return render(); }
  if (t.dataset.cat) {
    const tx = S.tx.find((x) => x.id === t.dataset.cat);
    S.overrides[llave(tx.desc)] = t.value;
    recategorizar(); guardar(); return render();
  }
  if (t.dataset.etiquetar) { if (!t.value) return; S.overrides[t.dataset.etiquetar] = t.value; recategorizar(); guardar(); return render(); }
  if (t.dataset.resto) { S.restoCat = { ...S.restoCat, [t.dataset.resto]: t.value }; guardar(); return render(); }
  if (t.dataset.cuota) { S.cuotas = { ...S.cuotas }; if (!+t.value) delete S.cuotas[t.dataset.cuota]; else S.cuotas[t.dataset.cuota] = Math.abs(+t.value); guardar(); return render(); }
  if (t.dataset.ppto) { S.presupuesto = { ...S.presupuesto }; if (t.value === '') delete S.presupuesto[t.dataset.ppto]; else S.presupuesto[t.dataset.ppto] = Math.max(0, +t.value); guardar(); return render(); }
  if (t.dataset.excluir) { const tx = S.tx.find((x) => x.id === t.dataset.excluir); tx.excluido = t.checked; guardar(); return render(); }
  if (t.dataset.monto) { const tx = S.tx.find((x) => x.id === t.dataset.monto); tx.monto = Math.abs(+t.value); tx.revisar = false; guardar(); return render(); }
  if (t.dataset.cancelar != null) { S.settings.cancelar = { ...S.settings.cancelar, [t.dataset.cancelar]: t.checked }; guardar(); return render(); }
  if (t.dataset.setting) { S.settings[t.dataset.setting] = t.value === '' ? '' : +t.value; guardar(); return render(); }
  if (t.dataset.tramo) {
    const lado = t.dataset.tramo;
    S.tag[lado] = t.checked ? [...S.tag[lado], t.value] : S.tag[lado].filter((x) => x !== t.value);
    syncTag(); guardar(); return render();
  }
  if (t.dataset.tag) { S.tag[t.dataset.tag] = +t.value; syncTag(); guardar(); return render(); }
  if (t.dataset.empresaAuto != null) { S.settings.empresaPagaAuto = t.checked; if (t.checked) { S.tag.activo = false; syncTag(); } recategorizar(); guardar(); return render(); }
  if (t.dataset.tagActivo != null) { S.tag.activo = t.checked; syncTag(); guardar(); return render(); }
  if (['f-cat', 'f-periodo', 'f-fuente'].includes(t.id)) { filtro[t.id.slice(2)] = t.value; return render(); }
});

document.addEventListener('input', (e) => {
  const t = e.target;
  if (t.id === 'f-q') {
    filtro.q = t.value;
    clearTimeout(t._d);
    t._d = setTimeout(() => { render(); const q = $('#f-q'); q.focus(); q.setSelectionRange(q.value.length, q.value.length); }, 250);
  }
  if (t.type === 'range') { const b = t.parentElement.querySelector('b'); if (b) b.textContent = t.value + '%'; }
});

// arrastrar y soltar
document.addEventListener('dragover', (e) => { if ($('#drop')) { e.preventDefault(); $('#drop').classList.add('sobre'); } });
document.addEventListener('dragleave', (e) => { if (e.target.id === 'drop') e.target.classList.remove('sobre'); });
document.addEventListener('drop', (e) => {
  if (!$('#drop')) return;
  e.preventDefault();
  $('#drop').classList.remove('sobre');
  procesarArchivos([...e.dataTransfer.files]);
});

// Link con datos precargados (?d=código): trae los movimientos publicados y conserva lo que la persona editó acá
const codigo = new URLSearchParams(location.search).get('d');
if (codigo && /^[a-z0-9]{16,}$/.test(codigo)) {
  try {
    const r = await fetch(`datos/${codigo}.json?cb=${Date.now()}`);
    if (r.ok) {
      const rem = await r.json();
      if (S.remoto?.codigo !== codigo || S.remoto?.actualizado !== rem.actualizado) {
        const local = S;
        const mismo = local.remoto?.codigo === codigo;
        // las cartolas que la persona cargó en su navegador mandan sobre las publicadas del mismo mes
        const propiosDocs = mismo ? local.docs.filter((d) => d.propio) : [];
        const clavesPropias = new Set(propiosDocs.map((d) => d.key));
        const propiosTx = local.tx.filter((t) => clavesPropias.has(t.doc));
        S = Object.assign(vacio(), rem, mismo ? {
          eventos: local.eventos, manual: local.manual, presupuesto: local.presupuesto, settings: local.settings, tag: rem.tag || local.tag,
          overrides: { ...rem.overrides, ...local.overrides }, cuotas: { ...rem.cuotas, ...local.cuotas }, restoCat: { ...rem.restoCat, ...local.restoCat },
        } : {});
        S.tx = [...S.tx.filter((t) => !clavesPropias.has(t.doc)), ...propiosTx];
        S.docs = [...S.docs.filter((d) => !clavesPropias.has(d.key)), ...propiosDocs];
        S.settings = { ...vacio().settings, ...(rem.settings || {}), ...(mismo ? local.settings : {}) };
        S.remoto = { codigo, actualizado: rem.actualizado };
        recategorizar();
      }
    }
  } catch { /* sin conexión: sigue con lo guardado */ }
}

syncTag();
guardar();
render();
// Pregunta SIEMPRE por los eventos futuros al abrir
abrirPreguntaEventos();
