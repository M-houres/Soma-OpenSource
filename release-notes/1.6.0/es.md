## Soma 1.6.0

Soma 1.6.0 se centra en un instalador más pequeño, catálogos exactos y una cadena de publicación auditable de principio a fin.

### Novedades principales

- El instalador de Windows baja de unos 424 MiB a unos 275 MiB, y la instalación de unos 1,16 GiB a unos 0,95 GiB. El entorno de Python predeterminado ahora se descarga al usar Notebook por primera vez, con progreso, reanudación y verificación SHA-256; R y otras versiones de Python siguen bajo demanda.
- El catálogo del producto contiene 1.052 capacidades indexadas: 578 habilidades oficiales de Soma (25 preinstaladas y 553 disponibles mediante 19 paquetes de instalación) y 474 habilidades de Soma Cloud en 28 áreas de investigación. 1.048 son visibles en la biblioteca de habilidades. Tres habilidades de oficina propiedad de Anthropic están en cuarentena porque su licencia de origen prohíbe su redistribución.
- La biblioteca de especialistas contiene 38 especialistas: 3 preinstalados y 35 instalables bajo demanda.
- La biblioteca de recursos contiene 248 fuentes de datos accesibles mediante 37 conectores.
- Los catálogos generados, las cifras del sitio y los metadatos de publicación se verifican contra los datos de origen. Se corrigieron las pruebas de permisos, objetivo de sesión e inventario de herramientas; el árbol de publicación pasa TypeScript y ESLint.

### Actualización

- Los proyectos y el historial de investigación existentes se conservan.
- El instalador sigue sin firmar. Descárguelo del sitio oficial y verifique el SHA-256 antes de instalar.
