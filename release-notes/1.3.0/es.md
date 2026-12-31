## Soma 1.3.0

Esta versión cierra los últimos huecos del recorrido del usuario antes del lanzamiento general: puntos y recarga, anuncios, diseño de la entrada y control de costes de la pasarela de modelos.

### Novedades

- Cuando faltan puntos, Soma abre la recarga automáticamente una vez por cuenta. La ejecución se detiene, los mensajes en cola se pausan, el aviso muestra los puntos necesarios y disponibles, y puedes reenviar después de recargar.
- Los anuncios aparecen de uno en uno, guardan su estado cerrado, se actualizan al recuperar el foco y no interfieren con los diálogos de inicio de sesión, cuenta, actividad, guía y código de canje.
- Los puntos de prueba aparecen en la barra lateral y el menú de cuenta con el saldo restante y la fecha de caducidad.
- El campo de entrada crece con el texto multilínea. La ventana inicial se ajusta al área útil de la pantalla y los controles inferiores siguen accesibles en 1366×768 y otras resoluciones habituales.
- La pasarela de modelos estima los tokens de entrada con un tokenizador y un presupuesto acotado para imágenes, y aplica el límite de salida del modelo gestionado antes de reservar puntos. Las solicitudes cortas ya no reservan de más, mientras que las solicitudes grandes con muchas herramientas siguen cubiertas.
- La compilación del instalador verifica el cliente Prisma generado para evitar fallos de inicio por falta de `readOnly`. Se añaden regresiones de extremo a extremo para tareas programadas y diálogos de proyecto.

### Instalación

- Descargue el instalador de Windows y `SHA256SUMS.txt` desde la [página oficial de descargas](https://soma.restin.top/download.html).
- El instalador no está firmado; Windows puede mostrar un aviso de editor desconocido. Verifique el valor SHA-256 antes de instalar.
