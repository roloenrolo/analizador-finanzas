import { categorizar, CATEGORIAS, GRUPOS_SUSCRIPCION, COMPRAS_EN_APPS, nombreServicio, destinatario, sinTildes, llave } from './categorias.js?v=10';

const esGasto = (t) => t.signo < 0 && !CATEGORIAS[t.cat]?.neutro && !CATEGORIAS[t.cat]?.ingreso;
const esIngreso = (t) => t.signo > 0 && CATEGORIAS[t.cat]?.ingreso;
const fuenteDe = (t) => `${t.fuente}:${t.cuenta || ''}`;

export const mesesUntil = (iso, hoy = new Date()) => {
  const d = new Date(iso + 'T12:00:00');
  return Math.max(1, (d.getFullYear() - hoy.getFullYear()) * 12 + (d.getMonth() - hoy.getMonth()));
};

/**
 * Promedia por fuente: una cartola de tarjeta de 1 mes y 11 cartolas de cuenta
 * se promedian cada una por sus propios meses, para no diluir ni duplicar.
 */
export function analizar(state, periodo = null) {
  const tx = state.tx.filter((t) => !t.excluido && (!periodo || t.periodo === periodo));
  const mesesPorFuente = {};
  for (const t of tx) (mesesPorFuente[fuenteDe(t)] ||= new Set()).add(t.periodo);
  const nMeses = (t) => mesesPorFuente[fuenteDe(t)]?.size || 1;
  const pm = (t) => t.monto / nMeses(t); // aporte mensual promedio

  const porCat = {};
  let gasto = 0, ingreso = 0, devol = 0;
  for (const t of tx) {
    if (esGasto(t)) { porCat[t.cat] = (porCat[t.cat] || 0) + pm(t); gasto += pm(t); }
    else if (esIngreso(t)) ingreso += pm(t);
    else if (t.cat === 'devolucion') devol += pm(t);
  }
  // gastos fuera de cartola (TAG, efectivo, etc.): ya son mensuales
  for (const g of state.manual || []) {
    if (!g.monto) continue;
    porCat[g.cat] = (porCat[g.cat] || 0) + g.monto;
    gasto += g.monto;
  }
  gasto -= devol;
  // si se conoce la cuota de un crédito pagado desde otra cuenta, lo que sobra son gastos desde esa cuenta
  const porLlaveCred = {};
  for (const t of tx) if (esGasto(t) && t.cat === 'creditos') porLlaveCred[llave(t.desc)] = (porLlaveCred[llave(t.desc)] || 0) + pm(t);
  for (const [k, mes] of Object.entries(porLlaveCred)) {
    const cuota = +(state.cuotas || {})[k];
    if (!cuota || mes <= cuota) continue;
    porCat.creditos -= mes - cuota;
    const resto = (state.restoCat || {})[k] || 'otracuenta';
    porCat[resto] = (porCat[resto] || 0) + mes - cuota;
  }
  if (state.settings?.sueldoManual) ingreso = +state.settings.sueldoManual;

  const categorias = Object.entries(porCat)
    .map(([cat, monto]) => ({ cat, monto, ...CATEGORIAS[cat] }))
    .sort((a, b) => b.monto - a.monto);
  const fijo = categorias.filter((c) => c.fijo).reduce((a, c) => a + c.monto, 0);

  const eventos = (state.eventos || []).filter((e) => e.fecha >= new Date().toISOString().slice(0, 7));
  const provision = eventos.reduce((a, e) => a + (+e.monto || 0) / mesesUntil(e.fecha + '-01'), 0);

  const fugas = detectarFugas(tx, nMeses, state);
  const recuperable = fugas.reduce((a, f) => a + (f.recuperable || 0), 0);

  // serie mensual (todas las fuentes, sin promediar)
  const serie = {};
  for (const t of state.tx.filter((x) => !x.excluido)) {
    const s = (serie[t.periodo] ||= { periodo: t.periodo, ingreso: 0, gasto: 0, fuentes: new Set() });
    s.fuentes.add(t.fuente);
    if (esGasto(t)) s.gasto += t.monto;
    else if (esIngreso(t)) s.ingreso += t.monto;
    else if (t.cat === 'devolucion') s.gasto -= t.monto;
  }

  // de dónde viene la plata (para que el usuario marque qué es ingreso real)
  const porFuente = {};
  for (const t of tx) {
    if (t.signo < 0 || !['sueldo', 'ingresos', 'devolucion'].includes(t.cat) || t.fuente === 'tc') continue;
    const k = llave(t.desc);
    const f = (porFuente[k] ||= { llave: k, nombre: destinatario(t.desc) || t.desc, mes: 0, veces: 0, cat: t.cat });
    f.mes += pm(t);
    f.veces++;
  }
  const fuentesIngreso = Object.values(porFuente).sort((x, y) => y.mes - x.mes);

  // plata que sale a cuentas propias: sin preguntar se asume ahorro, pero puede pagar un crédito o gastos
  const porDestino = {};
  for (const t of tx) {
    if (t.signo > 0 || t.fuente === 'tc' || !/^TEF|TRASPASO|TRANSF/.test(sinTildes(t.desc))) continue;
    if (categorizar(t, state.titulares || [], {}) !== 'traspaso') continue;
    const k = llave(t.desc);
    const f = (porDestino[k] ||= { llave: k, nombre: destinatario(t.desc) || t.desc, mes: 0, veces: 0, cat: t.cat });
    f.mes += pm(t);
    f.veces++;
  }
  const destinosPropios = Object.values(porDestino).sort((x, y) => y.mes - x.mes);

  return {
    periodo, ingreso, gasto, fuentesIngreso, destinosPropios, ahorro: ingreso - gasto, fijo, variable: gasto - fijo,
    categorias, fugas, recuperable, provision, eventos,
    serie: Object.values(serie).sort((a, b) => a.periodo.localeCompare(b.periodo)),
    mesesPorFuente: Object.fromEntries(Object.entries(mesesPorFuente).map(([k, v]) => [k, [...v].sort()])),
    nTx: tx.length,
  };
}

function detectarFugas(tx, nMeses, state) {
  const s = state.settings || {};
  const fugas = [];
  const gastos = tx.filter(esGasto);
  const sumPM = (arr) => arr.reduce((a, t) => a + t.monto / nMeses(t), 0);

  // 1. Suscripciones que se pisan + compras dentro de apps
  const subs = gastos.filter((t) => t.cat === 'suscripciones');
  if (subs.length) {
    const servicios = {};
    for (const t of subs) {
      const n = nombreServicio(t.desc);
      const sv = (servicios[n] ||= { nombre: n, mes: 0, cobros: 0, enApps: COMPRAS_EN_APPS.test(sinTildes(t.desc)), grupo: null });
      sv.mes += t.monto / nMeses(t);
      sv.cobros += 1 / nMeses(t);
    }
    const lista = Object.values(servicios);
    for (const sv of lista) for (const [g, re] of Object.entries(GRUPOS_SUSCRIPCION)) if (re.test(sinTildes(sv.nombre))) sv.grupo = g;
    // sugerencia por defecto: en cada grupo se queda el más caro; compras en apps se cortan
    const sugeridas = new Set();
    for (const g of Object.keys(GRUPOS_SUSCRIPCION)) {
      const delGrupo = lista.filter((x) => x.grupo === g).sort((a, b) => b.mes - a.mes);
      delGrupo.slice(1).forEach((x) => sugeridas.add(x.nombre));
    }
    lista.filter((x) => x.enApps && x.cobros >= 2).forEach((x) => sugeridas.add(x.nombre));
    const elegidas = s.cancelar || {};
    for (const sv of lista) sv.cancelar = sv.nombre in elegidas ? elegidas[sv.nombre] : sugeridas.has(sv.nombre);
    const total = lista.reduce((a, x) => a + x.mes, 0);
    const rec = lista.filter((x) => x.cancelar).reduce((a, x) => a + x.mes, 0);
    const pisadas = Object.keys(GRUPOS_SUSCRIPCION).filter((g) => lista.filter((x) => x.grupo === g).length > 1);
    fugas.push({
      id: 'suscripciones', icono: '📺', nivel: rec > 15000 ? 'alto' : 'medio',
      titulo: `${lista.length} suscripciones y apps`,
      mes: total, recuperable: rec,
      detalle: (pisadas.length ? `Pagas más de un servicio de ${pisadas.join(' y de ').toLowerCase()}. ` : '') +
        (lista.some((x) => x.enApps && x.cobros >= 2) ? 'Hay compras repetidas dentro de apps (Google Play / Apple) que no son una suscripción fija. ' : '') +
        'Marca las que cancelarías y el ahorro se recalcula.',
      servicios: lista.sort((a, b) => b.mes - a.mes),
    });
  }

  // 2. Delivery
  const deli = gastos.filter((t) => t.cat === 'delivery');
  if (deli.length) {
    const mes = sumPM(deli), pedidos = Math.max(1, deli.filter((t) => t.monto >= 2000).reduce((a, t) => a + 1 / nMeses(t), 0));
    const red = s.reduccionDelivery ?? 50;
    fugas.push({
      id: 'delivery', icono: '🛵', nivel: mes > 100000 ? 'alto' : 'medio',
      titulo: `Delivery: ${Math.round(pedidos)} pedidos al mes`,
      mes, recuperable: mes * red / 100, reduccion: red,
      detalle: `Ticket promedio ${fmt(mes / pedidos)}. Bajar los pedidos un ${red}% (por ejemplo, solo fines de semana) libera esta plata.`,
    });
  }

  // 3. Intereses y comisiones
  const com = gastos.filter((t) => t.cat === 'comisiones');
  if (com.length) {
    const mes = sumPM(com);
    const interes = sumPM(com.filter((t) => /INTERES/i.test(t.desc)));
    fugas.push({
      id: 'comisiones', icono: '🏦', nivel: 'alto',
      titulo: 'Intereses y comisiones del banco', mes, recuperable: mes,
      detalle: (interes ? `${fmt(interes)} son intereses: aparecen cuando no se paga el total facturado. Activa el pago automático (PAT) por el monto total. ` : '') +
        'Las comisiones de mantención se pueden negociar o eliminar cambiando de plan. Es plata que no compra nada.',
    });
  }

  // 4. Gasto hormiga
  const hormiga = gastos.filter((t) => t.monto <= 5000 && !['suscripciones', 'comisiones', 'vivienda', 'seguros', 'servicios'].includes(t.cat));
  if (hormiga.length >= 5) {
    const mes = sumPM(hormiga), n = hormiga.reduce((a, t) => a + 1 / nMeses(t), 0);
    fugas.push({
      id: 'hormiga', icono: '🐜', nivel: 'medio',
      titulo: `Gasto hormiga: ${Math.round(n)} compras chicas al mes`, mes, recuperable: mes * 0.5,
      detalle: 'Compras de menos de $5.000 (snacks, estacionamientos, cafés). Ninguna duele por separado; juntas sí.',
    });
  }

  // 5. Uber / taxis teniendo auto
  const uber = gastos.filter((t) => t.cat === 'transporte');
  if (uber.length >= 3) {
    const mes = sumPM(uber), n = uber.reduce((a, t) => a + 1 / nMeses(t), 0);
    const tieneAuto = gastos.some((t) => t.cat === 'auto') || (state.manual || []).some((g) => g.cat === 'auto');
    fugas.push({
      id: 'transporte', icono: '🚕', nivel: 'medio',
      titulo: `Uber y taxis: ${Math.round(n)} viajes al mes`, mes, recuperable: mes * 0.3,
      detalle: tieneAuto ? 'Además pagas bencina y autopistas: estás pagando dos formas de moverte.' : 'Revisa qué viajes podrías planificar o agrupar.',
    });
  }

  // 6. Plata quieta en la cuenta corriente (costo de oportunidad)
  const saldos = tx.filter((t) => t.fuente === 'cc' && Number.isFinite(t.saldo)).map((t) => t.saldo);
  if (saldos.length > 5) {
    const prom = saldos.reduce((a, b) => a + b, 0) / saldos.length;
    const gastoMes = sumPM(gastos);
    const colchon = gastoMes * (s.mesesColchon ?? 1.5);
    const tasa = s.tasaInversion ?? 4.5;
    const excedente = Math.max(0, prom - colchon);
    if (excedente > 500000) {
      fugas.push({
        id: 'saldo', icono: '💤', nivel: excedente > 3000000 ? 'alto' : 'medio',
        titulo: 'Plata quieta en la cuenta corriente', mes: 0, recuperable: excedente * tasa / 100 / 12,
        detalle: `Saldo promedio ${fmt(prom)}. Dejando ${s.mesesColchon ?? 1.5} meses de gasto como colchón (${fmt(colchon)}), quedan ${fmt(excedente)} sin rentar nada. A un ${String(tasa).replace('.', ',')}% anual (supuesto editable: depósito a plazo o fondo money market) eso rinde lo indicado cada mes.`,
      });
    }
  }

  // 6b. Línea de crédito: plata prestada por el banco (con intereses)
  const linea = tx.filter((t) => t.fuente === 'cc' && t.signo > 0 && /LINEA (DE )?CREDITO/i.test(t.desc));
  if (linea.length) {
    const total = linea.reduce((a, t) => a + t.monto, 0);
    fugas.push({
      id: 'linea', icono: '🧯', nivel: 'alto',
      titulo: `Usaste la línea de crédito ${linea.length} ${linea.length === 1 ? 'vez' : 'veces'}`, mes: 0, recuperable: 0,
      detalle: `El banco te prestó ${fmt(total)} en el período porque la cuenta quedó corta. La línea cobra intereses altos (sobre 30% anual): con un colchón de un mes de gasto en la cuenta no se activa.`,
    });
  }
  const efectivo = gastos.filter((t) => t.cat === 'efectivo');
  if (efectivo.length) {
    fugas.push({
      id: 'efectivo', icono: '💵', nivel: 'info', desorden: true,
      titulo: `${efectivo.length} retiros en efectivo`, mes: sumPM(efectivo), recuperable: 0,
      detalle: 'El efectivo no deja rastro. Si es para algo fijo (feria, nana, propinas), regístralo en «Fuera de cartola» para que entre al análisis.',
    });
  }

  // 7. Desorden: plata que sale sin saber a qué
  const personas = gastos.filter((t) => t.cat === 'personas');
  if (personas.length) {
    const quien = {};
    for (const t of personas) {
      const n = destinatario(t.desc) || t.desc;
      const q = (quien[n] ||= { nombre: n, mes: 0, veces: 0, desc: t.desc });
      q.mes += t.monto / nMeses(t);
      q.veces += 1;
    }
    const lista = Object.values(quien).sort((a, b) => b.mes - a.mes);
    fugas.push({
      id: 'personas', icono: '👤', nivel: 'info', desorden: true,
      titulo: `Transferencias a ${lista.length} personas sin etiquetar`, mes: sumPM(personas), recuperable: 0,
      detalle: 'No es necesariamente plata perdida, pero sin nombre no se puede controlar. Etiqueta las recurrentes (nana, arriendo, familia, profesor) para que entren a su categoría.',
      personas: lista.slice(0, 12),
    });
  }
  const mp = gastos.filter((t) => t.cat === 'mercadopago' || t.cat === 'otros');
  if (mp.length) {
    fugas.push({
      id: 'sindetalle', icono: '❓', nivel: 'info', desorden: true,
      titulo: 'Pagos sin detalle (Mercado Pago y otros)', mes: sumPM(mp), recuperable: 0,
      detalle: 'Pagos con QR o a comercios que la cartola no identifica. Revísalos en Movimientos y asígnales categoría: la app recuerda la regla para los próximos meses.',
    });
  }
  const intl = gastos.filter((t) => t.cat === 'internacional');
  if (intl.length) {
    fugas.push({
      id: 'internacional', icono: '🌎', nivel: 'info', desorden: true,
      titulo: 'Compras internacionales sin detalle', mes: sumPM(intl), recuperable: 0,
      detalle: 'La cartola nacional solo muestra el traspaso de la deuda en dólares. Carga el estado de cuenta internacional de la tarjeta para ver en qué se fue.',
    });
  }

  // 8. Cobros duplicados (mismo día, mismo comercio, mismo monto)
  const vistos = {};
  const dup = [];
  for (const t of gastos) {
    const k = `${t.fuente}|${t.fecha}|${t.desc}|${t.monto}`;
    if (vistos[k]) dup.push(t); else vistos[k] = true;
  }
  if (dup.length) {
    fugas.push({
      id: 'duplicados', icono: '⚠️', nivel: 'medio',
      titulo: dup.length === 1 ? '1 posible cobro duplicado' : `${dup.length} posibles cobros duplicados`, mes: sumPM(dup), recuperable: 0,
      detalle: 'Mismo comercio, mismo monto y mismo día. Si alguno no lo reconoces, recláma al banco.',
      items: dup.slice(0, 8),
    });
  }

  // 9. Cuotas que siguen corriendo
  const cuotas = tx.filter((t) => t.cuota && t.cuotasRestantes > 0);
  if (cuotas.length) {
    const comprometido = cuotas.reduce((a, t) => a + t.monto * t.cuotasRestantes, 0);
    fugas.push({
      id: 'cuotas', icono: '📆', nivel: 'info',
      titulo: `${cuotas.length} compras en cuotas vivas`, mes: cuotas.reduce((a, t) => a + t.monto, 0), recuperable: 0,
      detalle: `Quedan ${fmt(comprometido)} comprometidos en cuotas futuras. Antes de comprar en cuotas otra vez, mira cuánto del sueldo ya está tomado.`,
    });
  }

  const orden = { alto: 0, medio: 1, info: 2 };
  return fugas.sort((a, b) => orden[a.nivel] - orden[b.nivel] || b.recuperable - a.recuperable);
}

export const fmt = (n) => (n < 0 ? '-' : '') + '$' + Math.round(Math.abs(n)).toLocaleString('es-CL');

// ------------------------------------------------------------------
// Salud financiera (0-100): 5 pilares de 20 puntos, cada uno explicable
// ------------------------------------------------------------------
export function saludFinanciera(state, a) {
  const clamp = (v) => Math.max(0, Math.min(20, v));
  const pilares = [];
  const ing = a.ingreso || 0;

  const tasa = ing ? a.ahorro / ing : 0;
  pilares.push({
    id: 'ahorro', nombre: 'Tasa de ahorro', puntos: clamp((tasa / 0.2) * 20),
    valor: ing ? `${Math.round(tasa * 100)}%` : '—',
    meta: 'Ahorrar al menos 20% de lo que entra',
  });

  const cc = state.tx.filter((t) => t.fuente === 'cc' && Number.isFinite(t.saldo)).sort((x, y) => x.fecha.localeCompare(y.fecha));
  const ultimos = cc.slice(-30).map((t) => t.saldo);
  const saldoProm = ultimos.length ? ultimos.reduce((s, v) => s + v, 0) / ultimos.length : 0;
  const meses = a.gasto ? saldoProm / a.gasto : 0;
  pilares.push({
    id: 'colchon', nombre: 'Colchón', puntos: clamp((meses / 3) * 20),
    valor: `${meses.toFixed(1).replace('.', ',')} meses`,
    meta: 'Tener 3 meses de gasto disponibles (fondo de emergencia)',
  });

  const deuda = (a.categorias.find((c) => c.cat === 'comisiones')?.monto || 0);
  const linea = a.fugas.find((f) => f.id === 'linea');
  const creditos = (a.categorias.find((c) => c.cat === 'creditos')?.monto || 0);
  const pctDeuda = ing ? deuda / ing : 0;
  const pctCred = ing ? creditos / ing : 0;
  pilares.push({
    id: 'deuda', nombre: 'Deuda', puntos: clamp(20 - pctDeuda * 100 * 8 - (linea ? 6 : 0) - pctCred * 100 * 0.5),
    valor: `${fmt(deuda)}/mes en intereses${linea ? ' + línea de crédito' : ''}${creditos ? ` + ${fmt(creditos)}/mes en créditos` : ''}`,
    meta: 'Cero intereses en tarjeta y línea, y cuotas de créditos bajo 10% de lo que entra',
  });

  const sinOrden = a.categorias.filter((c) => ['personas', 'mercadopago', 'otros', 'internacional', 'efectivo'].includes(c.cat)).reduce((s, c) => s + c.monto, 0);
  const pctOrden = a.gasto ? 1 - sinOrden / a.gasto : 0;
  pilares.push({
    id: 'orden', nombre: 'Orden', puntos: clamp(((pctOrden - 0.5) / 0.45) * 20),
    valor: `${Math.round(pctOrden * 100)}% identificado`,
    meta: 'Saber a qué va al menos 95% de lo que sale',
  });

  const pctFuga = ing ? a.recuperable / ing : 0;
  pilares.push({
    id: 'fugas', nombre: 'Fugas', puntos: clamp(20 - (pctFuga / 0.12) * 20),
    valor: `${fmt(a.recuperable)}/mes`,
    meta: 'Que lo recuperable sea menos de 2% de lo que entra',
  });

  const total = Math.round(pilares.reduce((s, p) => s + p.puntos, 0));
  const nivel = total >= 80 ? 'Sólida' : total >= 60 ? 'Bien, con ajustes' : total >= 40 ? 'Frágil' : 'En riesgo';
  const estado = total >= 80 ? 'good' : total >= 60 ? 'warning' : total >= 40 ? 'serious' : 'critical';
  return { total, nivel, estado, pilares: pilares.map((p) => ({ ...p, puntos: Math.round(p.puntos) })) };
}

// ------------------------------------------------------------------
// Cobros recurrentes: mismo comercio/persona en 3+ meses, monto parecido
// ------------------------------------------------------------------
export function recurrentes(state) {
  const grupos = {};
  for (const t of state.tx) {
    if (t.excluido || !esGasto(t)) continue;
    const k = llave(t.desc);
    (grupos[k] ||= []).push(t);
  }
  const mesesCC = new Set(state.tx.filter((t) => t.fuente === 'cc').map((t) => t.periodo)).size || 1;
  const out = [];
  for (const [k, txs] of Object.entries(grupos)) {
    const meses = new Set(txs.map((t) => t.periodo));
    const esSub = txs[0].cat === 'suscripciones';
    if (meses.size < 3 && !(esSub && txs.every((t) => t.fuente === 'tc'))) continue;
    const montos = txs.map((t) => t.monto).sort((x, y) => x - y);
    const mediana = montos[Math.floor(montos.length / 2)];
    const estable = montos.filter((m) => Math.abs(m - mediana) <= mediana * 0.3).length / montos.length;
    if (estable < 0.6) continue;
    const porMes = txs.length / meses.size;
    const dias = txs.map((t) => +t.fecha.slice(8, 10)).sort((x, y) => x - y);
    const dia = dias[Math.floor(dias.length / 2)];
    const fuente = txs[0].fuente;
    const base = fuente === 'cc' ? mesesCC : meses.size;
    out.push({
      llave: k, nombre: destinatario(txs[0].desc) || txs[0].desc, cat: txs[0].cat,
      monto: mediana, vecesMes: porMes, mensual: txs.reduce((s, t) => s + t.monto, 0) / Math.max(base, meses.size),
      dia, frecuencia: porMes >= 3.5 ? 'semanal' : porMes >= 1.8 ? 'quincenal' : 'mensual',
      meses: meses.size, fuente,
    });
  }
  return out.sort((x, y) => y.mensual - x.mensual);
}

// ------------------------------------------------------------------
// Presupuesto sugerido: lo real, menos lo que proponen las fugas
// ------------------------------------------------------------------
export function presupuestoSugerido(a, state) {
  const s = state.settings || {};
  const red = (s.reduccionDelivery ?? 50) / 100;
  const subs = a.fugas.find((f) => f.id === 'suscripciones');
  const recorteSubs = subs ? subs.recuperable : 0;
  const factor = { delivery: 1 - red, transporte: 0.7, restaurantes: 0.85, comisiones: 0, compras: 0.8, entretencion: 0.85, efectivo: 0.5 };
  const redondear = (v) => Math.ceil(v / 5000) * 5000;
  const out = {};
  for (const c of a.categorias) {
    let v = c.monto;
    if (c.cat === 'suscripciones') v = c.monto - recorteSubs;
    else if (factor[c.cat] != null) v = c.monto * factor[c.cat];
    out[c.cat] = redondear(Math.max(0, v));
  }
  return out;
}

// ------------------------------------------------------------------
// Plan de acción: de mayor a menor impacto, desde el resultado de hoy hasta el ahorro
// ------------------------------------------------------------------
const COMO = {
  delivery: 'Define días fijos de delivery (por ejemplo, solo viernes y sábado) y deja la app fuera de la pantalla de inicio. Cocinar en tanda el domingo cubre la semana.',
  suscripciones: 'Cancela hoy las marcadas en la tarjeta de suscripciones: deja un solo servicio de música y uno de series. Revisa las compras dentro de apps en Google Play y Apple.',
  comisiones: 'Activa el pago automático (PAT) por el total facturado de la tarjeta y pide al ejecutivo bajar o eliminar la comisión de mantención del plan.',
  transporte: 'Agrupa trayectos y usa el auto o transporte público en los viajes repetidos; deja Uber para la noche o lo urgente.',
  hormiga: 'Fija un monto semanal para gastos chicos (cafés, snacks, kioscos) y págalos con una sola tarjeta para verlos sumar.',
};
const PALANCAS = [
  { cat: 'mercadopago', pct: 15, titulo: 'Identificar y recortar los pagos por Mercado Pago', como: 'Revisa en la app de Mercado Pago a qué corresponde cada cobro y etiquétalo aquí. Lo que no reconozcas o no necesites, córtalo.' },
  { cat: 'personas', pct: 10, titulo: 'Ordenar las transferencias a personas', como: 'Etiqueta en «Dónde se escapa» a quién le transfieres y por qué. Las recurrentes que no son obligación, ponles un tope mensual.' },
  { cat: 'internacional', pct: 20, titulo: 'Tope a las compras internacionales', como: 'Revisa qué son (apps, tiendas online, viajes). Define un monto mensual y desactiva las compras en un clic de las tiendas que más usas.' },
  { cat: 'seguros', pct: 15, titulo: 'Cotizar los seguros', como: 'Pide cotización de los mismos seguros en 2 o 3 compañías o con un corredor. Revisa que no haya coberturas repetidas entre el auto, la tarjeta y el crédito.' },
  { cat: 'otros', pct: 15, titulo: 'Revisar los cargos sin categoría', como: 'Abre Movimientos, filtra «Otros» y clasifica. Lo que no reconozcas puede ser un cobro que se puede cortar.' },
  { cat: 'restaurantes', pct: 20, titulo: 'Presupuesto para salir a comer', como: 'Define cuántas salidas al mes y un monto. Cuando se acaba, se acaba hasta el mes siguiente.' },
  { cat: 'entretencion', pct: 20, titulo: 'Tope a la entretención', como: 'Define un monto mensual y prioriza lo que más disfrutas.' },
];

export function planAccion(a) {
  const acciones = [];
  for (const f of a.fugas) {
    if (!(f.recuperable > 0)) continue;
    acciones.push({ id: f.id, icono: f.icono, titulo: f.titulo, como: COMO[f.id] || f.detalle, monto: f.recuperable, tipo: 'fuga' });
  }
  for (const p of PALANCAS) {
    const c = a.categorias.find((x) => x.cat === p.cat);
    const monto = c ? Math.round(c.monto * p.pct / 100) : 0;
    if (monto < 10000) continue;
    acciones.push({ id: p.cat, icono: c.icono, titulo: `${p.titulo} (${p.pct}%)`, como: p.como, monto, tipo: 'palanca' });
  }
  acciones.sort((x, y) => y.monto - x.monto);
  const metas = [
    { v: 0, nombre: 'Sales del rojo' },
    { v: a.ingreso * 0.1, nombre: 'Ahorras 10% de lo que entra' },
    { v: a.ingreso * 0.2, nombre: 'Ahorras 20% de lo que entra' },
  ];
  let saldo = a.ahorro;
  for (const x of acciones) {
    x.desde = saldo; saldo += x.monto; x.hasta = saldo;
    x.meta = metas.filter((m) => x.desde < m.v && x.hasta >= m.v).map((m) => m.nombre).pop() || null;
  }
  return { inicio: a.ahorro, final: saldo, acciones, metas: metas.map((m) => ({ ...m, logra: saldo >= m.v })) };
}
