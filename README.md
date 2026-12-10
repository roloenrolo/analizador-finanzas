# Mis finanzas en orden

Analizador de finanzas personales que corre 100 % en el navegador. Subes tus cartolas y te muestra:

- **Salud financiera de 0 a 100** con 5 pilares: tasa de ahorro, colchón, deuda cara, orden y fugas.
- **Cuánto entra, cuánto sale y cuánto te queda** cada mes, con un diagrama de hacia dónde fluye la plata.
- **Presupuesto por categoría** (dale un trabajo a cada peso), sugerido a partir del gasto real y las fugas, con avance.
- **Cobros fijos detectados** y agenda de los próximos 30 días.
- **Informe en PDF** para imprimir o compartir.
- **Dónde se escapa la plata**: suscripciones que se pisan, delivery, intereses y comisiones, gasto hormiga, Uber teniendo auto, plata quieta en la cuenta corriente, cobros duplicados, cuotas vivas y pagos sin detalle.
- **Eventos futuros**: cada vez que abres la página te pregunta qué se viene (cumpleaños, viajes, permiso de circulación…) y calcula cuánto apartar al mes.
- **Gastos fuera de cartola**: calculadora de TAG con las tarifas oficiales 2026 y gastos manuales (efectivo, otras cuentas).

## Privacidad

Las cartolas se leen en tu navegador y no se suben a ningún servidor. Los datos quedan en el almacenamiento local del navegador (`localStorage`). Para pasarlos a otro computador usa **Cargar y ajustes → Descargar respaldo**.

Las librerías (pdf.js, tesseract.js para OCR y SheetJS) se descargan del CDN; tus archivos no.

## Formatos que lee

| Documento | Formato |
|---|---|
| Estado de cuenta de tarjeta de crédito (formato chileno estándar CMF) | PDF descargado del banco |
| Cartola de cuenta corriente | PDF descargado o **PDF escaneado** (OCR, ~5 s por página) |
| Cualquier banco | Excel o CSV con columnas de fecha, descripción y monto (o cargo/abono) |

Probado con cartolas de Scotiabank Chile. La cuenta corriente se valida línea por línea contra la columna de saldo, y la tarjeta contra el total facturado.

## Desarrollo

Sitio estático sin build: `index.html`, `css/` y `js/` (módulos ES). Para probarlo local:

```sh
python3 -m http.server 8790
```
