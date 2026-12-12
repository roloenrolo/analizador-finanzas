// Categorías y reglas para comercios chilenos. El orden importa: gana la primera que calza.

export const CATEGORIAS = {
  vivienda:      { nombre: 'Vivienda y créditos',      fijo: true,  icono: '🏠' },
  servicios:     { nombre: 'Cuentas y servicios',      fijo: true,  icono: '💡' },
  seguros:       { nombre: 'Seguros',                  fijo: true,  icono: '🛡️' },
  suscripciones: { nombre: 'Suscripciones y apps',     fijo: true,  icono: '📺' },
  educacion:     { nombre: 'Educación',                fijo: true,  icono: '🎓' },
  impuestos:     { nombre: 'Impuestos y previsión',    fijo: true,  icono: '🧾' },
  supermercado:  { nombre: 'Supermercado',             fijo: false, icono: '🛒' },
  delivery:      { nombre: 'Delivery',                 fijo: false, icono: '🛵' },
  restaurantes:  { nombre: 'Restaurantes y salidas',   fijo: false, icono: '🍽️' },
  auto:          { nombre: 'Auto (bencina, TAG, estac.)', fijo: false, icono: '🚗' },
  transporte:    { nombre: 'Uber y taxis',             fijo: false, icono: '🚕' },
  salud:         { nombre: 'Salud y farmacia',         fijo: false, icono: '💊' },
  compras:       { nombre: 'Compras y tiendas',        fijo: false, icono: '🛍️' },
  mercadopago:   { nombre: 'Mercado Pago (sin detalle)', fijo: false, icono: '❓' },
  entretencion:  { nombre: 'Entretención',             fijo: false, icono: '🎟️' },
  personas:      { nombre: 'Transferencias a personas', fijo: false, icono: '👤' },
  efectivo:      { nombre: 'Retiros en efectivo',      fijo: false, icono: '💵' },
  internacional: { nombre: 'Compras internacionales',  fijo: false, icono: '🌎' },
  comisiones:    { nombre: 'Intereses y comisiones',   fijo: false, icono: '🏦' },
  creditos:      { nombre: 'Pago de créditos',         fijo: true,  icono: '💳' },
  otracuenta:    { nombre: 'Gastos desde otra cuenta', fijo: false, icono: '🏧' },
  otros:         { nombre: 'Otros',                    fijo: false, icono: '•' },
  // no son gasto
  sueldo:        { nombre: 'Sueldo',                   ingreso: true, icono: '💰' },
  ingresos:      { nombre: 'Otros ingresos',           ingreso: true, icono: '➕' },
  traspaso:      { nombre: 'Traspaso propio / pago tarjeta', neutro: true, icono: '🔁' },
  devolucion:    { nombre: 'Canjes y devoluciones',    icono: '↩️' },
};

const R = [
  ['comisiones',    /INTERES|COMISION|SERVICIO DE ACTIVIDAD|IVA POR COMISION|IMPUESTO DECRETO|MANTENCION PLAN|CARGO POR MORA|GASTO DE COBRANZA|DESGRAVAMEN/],
  ['internacional', /TRASPASO DEUDA INTERNAC|DEUDA INTERNACIONAL/],
  ['delivery',      /UBER ?EATS|RAPPI|PEDIDOS ?YA|PEDIDOSYA|JUSTO\b|DIDI ?FOOD|CORNERSHOP|IFOOD/],
  ['transporte',    /UBER|CABIFY|DIDI|BEAT\b|TAXI|INDRIVE/],
  ['suscripciones', /NETFLIX|DISNEY|SPOTIFY|TIDAL|YOUTUBE|GOOGLE PLAY|GOOGLE \*|APPLE\.COM|APPLE COM|ITUNES|PARAMOUNT|HBO|\bMAX\b|PRIME ?VIDEO|AMAZON PRIME|STAR ?PLUS|CRUNCHYROLL|DEEZER|CHATGPT|OPENAI|ICLOUD|MICROSOFT|XBOX|PLAYSTATION|ADOBE|CANVA|DROPBOX|SMART ?FIT|GIMNASIO|ENERGY|PACIFIC FIT/],
  ['servicios',     /PAGO POR WE\w DE SERVICIOS|ENEL|CGE\b|AGUAS ANDINAS|AGUAS |METROGAS|LIPIGAS|ABASTIBLE|GASCO|MOVISTAR|ENTEL|CLARO|\bWOM\b|\bVTR\b|MUNDO PACIFICO|\bGTD\b|GASTOS COMUNES|EDIFICIO|COMUNIDAD|PAGO DE SERVICIOS|SERVIPAG|SENCILLITO/],
  ['seguros',       /SEGURO|BICE VIDA|METLIFE|CONSORCIO|\bSURA\b|ZURICH|MAPFRE|\bHDI\b|CHILENA CONSOLIDADA|BCI SEGUROS|SOAP/],
  ['impuestos',     /PREVIRED|COTIZ|AFP |FALMED|COLEGIO MEDICO|IMPTO|IMPUESTO|\bSII\b|TESORERIA|CONTRIBUCION/],
  ['vivienda',      /ARRIENDO|DIVIDENDO|HIPOTECARIO|MENSUALIDAD|CREDITO CONSUMO|CUOTA CREDITO/],
  ['auto',          /COPEC|SHELL|ARAMCO|PETROBRAS|ENEX|ESMAX|TERPEL|ESTACIONAMIENTO|\bSABA\b|PARKING|AUTOPISTA|COSTANERA|VESPUCIO|AUTOPASE|\bTAG\b|REVISION TECNICA|PERMISO CIRC|MOVILIDAD URBANA|LUBRI|NEUMATIC|AUTOMOTRIZ|LAVADO/],
  ['salud',         /FARMACIA|SALCOBRAND|^SB \d|CRUZ VERDE|C\. VERDE|AHUMADA|DR SIMI|CLINICA|ISAPRE|MEDIC|DENTAL|LABORATORIO|OPTICA|FONASA|INTEGRAMEDICA|REDSALUD|KINE/],
  ['supermercado',  /JUMBO|LIDER|WALMART|UNIMARC|TOTTUS|SANTA ISABEL|ACUENTA|EKONO|MAYORISTA|\bALVI\b|OK MARKET|OXXO|PRONTO|PESCADERIA|CARNICERIA|VERDULERIA|EL VECINO|MINIMARKET|BOTILLERIA/],
  ['restaurantes',  /RESTAURANT|\bBAR\b|NASTY|CABRERA|MC ?DONALDS|BURGER|STARBUCKS|JUAN MAESTRO|DOMINO|PIZZA|SUSHI|CAFE|COFFEE|FUENTE|TOTEM|BANDEJEROS|FUDO|ARCTIC|SANGUCH|EMPANAD|VENDOMATICA|HELAD|PANADERIA|PASTELERIA|DOGGIS|TELEPIZZA|KFC|WENDYS|SUBWAY|TIP ?Y ?TAP/],
  ['entretencion',  /CINE|CINEMARK|HOYTS|TICKET|PASSLINE|ESCAPE|STEAM|NINTENDO|CASINO|ENJOY|DREAMS|BOWLING|TEATRO|MUSEO/],
  ['educacion',     /COLEGIO|UNIVERSIDAD|INSTITUTO|JARDIN INFANTIL|MATRICULA|CURSO|UDEMY|COURSERA|PREUNIVERSITARIO|LIBRERIA/],
  ['efectivo',      /GIRO|CAJERO|REDBANC|AVANCE EN EFECTIVO/],
  ['mercadopago',   /MERPAGO|MERCADO ?PAGO/],
  ['compras',       /MERCADO ?LIBRE|FALABELLA|\bPARIS\b|RIPLEY|LA POLAR|HITES|ABCDIN|SODIMAC|\bEASY\b|IKEA|H&M|ZARA|AMAZON|ALIEXPRESS|SHEIN|TEMU|GLAM|MALL|DECATHLON|NIKE|ADIDAS|CASAIDEAS|DAISO/],
];

export const sinTildes = (s) => String(s || '').toUpperCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

/** Llave para recordar recategorizaciones: quita números y RUT. */
export function llave(desc) {
  let s = sinTildes(desc);
  const tef = s.match(/^TEF\s*[\dK.-]{6,}\s+(.+)$/);
  if (tef) return 'TEF ' + tef[1].replace(/\s+/g, ' ').trim();
  return s.replace(/\*/g, ' ').replace(/\b[\dK-]{3,}\b/g, ' ').replace(/\s+/g, ' ').trim();
}

/** Nombre del destinatario en una TEF ("TEF 12345678-9 Ana Perez" -> "Ana Perez") */
export function destinatario(desc) {
  const m = String(desc).match(/^TEF\s*[\dKk.-]{6,}\s+(.+)$/i);
  return m ? m[1].trim() : null;
}

function esPropio(desc, titulares) {
  const d = sinTildes(desc);
  return titulares.some((t) => {
    const p = sinTildes(t).split(/\s+/).filter((x) => x.length > 2);
    if (p.length < 2) return false;
    // "Juan Perez So" o "PEREZ SOTO JUAN": nombre + primer apellido
    return p.filter((x) => d.includes(x)).length >= 2;
  });
}

/**
 * Clasifica un movimiento normalizado { desc, monto, signo, fuente }.
 * signo: -1 sale plata, +1 entra plata. Devuelve categoría.
 */
export function categorizar(t, titulares = [], overrides = {}) {
  const k = llave(t.desc);
  if (overrides[k]) return overrides[k];
  const d = sinTildes(t.desc);

  if (t.fuente === 'tc') {
    if (t.signo > 0 && /^PAGO|PAGO EN EFECTIVO|PAGO TARJ|ABONO/.test(d)) return 'traspaso';
    if (t.signo > 0) return 'devolucion';
  } else {
    if (/PAGO ?TARJ|PAGO TC\b|PAGO VISA|PAGO MASTERCARD|LINEA (DE )?CREDITO|INVERSION|DEPOSITO A PLAZO|FONDO MUTUO|RESCATE/.test(d)) return 'traspaso';
    if (/^TEF|TRASPASO|TRANSF/.test(d) && esPropio(d, titulares)) return 'traspaso';
    if (t.signo > 0) {
      if (/REMUNERA|SUELDO|NOMINA|LIQUIDACION/.test(d)) return 'sueldo';
      if (/DEVOLUCI|REVERSA|ANULACI/.test(d)) return 'devolucion';
      return 'ingresos';
    }
  }
  for (const [cat, re] of R) if (re.test(d)) return cat;
  if (/^TEF|TRANSF/.test(d)) return 'personas';
  return 'otros';
}

// Grupos para detectar suscripciones que se pisan
export const GRUPOS_SUSCRIPCION = {
  'Música': /SPOTIFY|TIDAL|DEEZER|APPLE MUSIC|YOUTUBE MUSIC/,
  'Series y películas': /NETFLIX|DISNEY|PARAMOUNT|HBO|\bMAX\b|PRIME ?VIDEO|STAR ?PLUS|CRUNCHYROLL/,
};
export const COMPRAS_EN_APPS = /GOOGLE PLAY|DL\*GOOGLE|APPLE\.COM\/BILL|ITUNES/;

export function nombreServicio(desc) {
  const d = sinTildes(desc);
  const nombres = ['NETFLIX', 'DISNEY', 'SPOTIFY', 'TIDAL', 'PARAMOUNT', 'HBO', 'MAX', 'PRIME VIDEO', 'STAR PLUS', 'CRUNCHYROLL', 'DEEZER', 'CHATGPT', 'OPENAI', 'ICLOUD', 'MICROSOFT', 'ADOBE', 'CANVA', 'DROPBOX', 'SMART FIT'];
  for (const n of nombres) if (d.includes(n)) return n.charAt(0) + n.slice(1).toLowerCase();
  if (/GOOGLE PLAY|GOOGLE YOUTUBE|DL\*GOOGLE/.test(d)) return 'Google Play / YouTube';
  if (/APPLE/.test(d)) return 'Apple';
  if (/YOUTUBE/.test(d)) return 'YouTube';
  return desc.slice(0, 24);
}
