## Soma 1.4

Soma 1.4 es la primera versión pública: una instalación más pequeña y rápida, con una facturación que se puede explicar y conciliar desde el libro mayor.

### Novedades

- Los puntos y la facturación ahora se pueden auditar de extremo a extremo: los precios mantienen un historial de versiones solo de adición, cada cargo registra la versión de precio utilizada y operaciones puede conciliar saldos, uso, recargas y reembolsos en un solo informe.
- La admisión con saldo bajo sigue el umbral de confianza de 20 yuanes. Por encima, Soma solo exige un saldo positivo; en el umbral o por debajo, la solicitud reserva una estimación antes de ejecutarse.
- Las llamadas entregadas se liquidan según el uso real. Si el uso supera el saldo restante, la cuenta puede quedar negativa; las nuevas llamadas devuelven 402 hasta que una recarga la restablezca.
- El instalador ocupa unos 424 MiB y la instalación unos 1,139 MiB. El entorno de Python predeterminado se incluye en el instalador, por lo que una primera instalación puede crear su entorno de análisis sin conexión; R y otras versiones de Python se siguen descargando cuando se necesitan.
- Incluye 16 expertos de investigación (3 preinstalados y 13 bajo demanda). Están disponibles en el selector de expertos desde la primera instalación, sin acceder al mercado en línea.
- Las tareas programadas y el modo objetivo no forman parte de 1.4 de forma intencionada. Los datos locales existentes se conservan, pero ninguna de las dos funciones se muestra ni se ejecuta.

### Instalación

- Descargue el instalador de Windows y `SHA256SUMS.txt` desde la [página oficial de descargas](https://soma.restin.top/download.html).
- Es posible que esta compilación no esté firmada. Si Windows muestra un editor desconocido, verifique el SHA-256 antes de instalar.

