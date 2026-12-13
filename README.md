# Aleatur web

Sitio web de Aleatur, construido a partir del material disponible en la biblioteca documental del proyecto.

## Estado actual

- Interfaz responsive minimalista, con identidad oscura y tipografía sans serif.
- Catálogo con búsqueda, categorías, marcas, orden y páginas de 24 productos en grillas de dos o cuatro columnas y 25 en la de cinco.
- Fichas compartibles y selección guardada en el navegador.
- Consultas individuales o conjuntas por WhatsApp.
- [Panel de Aleatur](https://admin.aleaturperfumes.com.ar) con ingreso mediante Vercel para gestionar perfumes, fotos y portada.
- [Tienda de Aleatur](https://www.aleaturperfumes.com.ar) con la última publicación estática y previews de los pull requests en Vercel.

## Desarrollo local

Requiere Node.js 22.

```bash
npm ci
npm run dev
```

La aplicación queda disponible en la URL informada por Vite.

## Verificación

```bash
npm audit --audit-level=high
npm run validate:catalog
npm run test:catalog
npm run test:admin
npm run validate:images
npm run test:images
npm run validate:gallery
npm run test:deployment
npm run build:vercel
npm run test:sites
npm run test:metadata
```

## Estructura principal

- `src/pages/`: portada, catálogo, fichas, selección y página inexistente.
- `src/components/`: componentes compartidos de producto, contacto y layout.
- `src/styles.css` y `src/discovery.css`: identidad visual y superficies de exploración.
- `src/data/catalog.generated.json`: instantánea desplegable con los campos públicos del maestro.
- `src/data/products.js`: productos publicados, categorías, destacados y rutas de imágenes.
- `public/products/`: pares AVIF/WebP identificados por el ID de catálogo.
- `worker/`, `scripts/` y `tests/`: soporte del starter para hosting estático.

El número y los mensajes de WhatsApp están centralizados en `src/site.js`.

## Administración

Consultá la [guía del panel](docs/admin.md) para conectar las cuentas, asignar accesos y verificar una publicación.

## Actualización del catálogo

La hoja maestra de Google Sheets, `Imágenes optimizadas para web` y `Fotos pendientes de integrar` se encuentran en `Catálogo y web`. En la cuenta de Aleatur, `Imágenes del catálogo` es la carpeta privada que reúne `Originales de producto`, `Biblioteca de fotos del panel` y `Configuración del panel`. También contiene un acceso directo a `Imágenes optimizadas para web`, que no cambia sus permisos. Para reorganizar las fuentes, mové las carpetas completas sin cambiar los IDs, y conservá el nombre y el contenido del documento de configuración que usa el selector.

Para actualizar la instantánea desplegable desde la hoja maestra:

1. Preferir el admin para publicar. Para una importación técnica, incluir `ID`, `MARCA`, `PRODUCTO`, `PUBLICAR`, `IMAGEN`, `CATEGORIA_TIENDA` y los campos públicos opcionales que se deban conservar. El CSV reemplaza la instantánea completa. Omitir un campo como `COLOR`, `NOTAS` o `REFERENCIA` elimina ese dato de la nueva versión. No exportar columnas operativas ni guardar el CSV en el repositorio.
2. Ejecutar `npm run sync:catalog -- <archivo.csv>`. Para revisar primero el resultado por separado, añadir la ruta de un archivo JSON temporal como segundo argumento.
3. Revisar el diff generado.
4. Ejecutar las verificaciones indicadas arriba.

El importador valida encabezados, IDs, publicación, categorías, campos opcionales y pares de imágenes. Toma el nombre de `PRODUCTO` e ignora `NOMBRE_WEB`, `PRIORIDAD_WEB` y `PORTADA`.

Un CSV sin productos se rechaza y conserva la instantánea anterior. Una hoja con productos marcados como `PUBLICAR=NO` es válida; si ninguno está publicado, la portada muestra un estado vacío con acceso al contacto.

El catálogo y las fichas cambian al publicar una nueva instantánea. La portada consulta la visibilidad, `PORTADA` y el stock de Movimientos para rotar los productos ya publicados. CI ejecuta las verificaciones anteriores en pushes y pull requests a `main`.

## Publicación en Vercel

`vercel.json` fija el preset de Vite y sirve `dist/client` con URLs limpias. Compilar la tienda estática requiere Node.js 22. El panel y la rotación en vivo usan las [conexiones del servidor](docs/admin.md).

`npm run build:vercel` prepara el paquete desde la instantánea publicada. Conserva el par AVIF/WebP de 800 px de cada ficha y todas las variantes de galería que usa la tienda. Si el recorte tiene un par mayor que 1056 px y de hasta 1200 px, ese par cubre también el tamaño de 1056 px. Si falta una variante necesaria, el build falla. Los productos sin galería conservan sus variantes cuadradas. Las fotos de productos ocultos y los originales de referencia que tienen miniatura quedan fuera de ese paquete. Las fuentes y los manifiestos se conservan para volver a publicar o restaurar. Para generar la entrega completa de Sites, usá `npm run build`.

Los pull requests generan vistas previas y `main` alimenta producción. Antes de entregar el paquete, Vercel valida el catálogo y ejecuta `node scripts/check-vercel-build.mjs` sobre la compilación. CI conserva las pruebas con PostgreSQL y el control completo de imágenes.

El registro de `build:vercel` muestra el tamaño y la cantidad de archivos de `dist/client` después del filtrado. CI advierte si 90 copias del paquete estático (tres diarias durante 30 días) alcanzarían 8 GB. La proyección es orientativa y permite seguir publicando.

Para decidir si hace falta intervenir, consultá el [consumo real de Aleatur](https://vercel.com/aleatur/~/usage/deployments-storage). A partir de 8 GB, revisá las versiones retenidas, las vistas previas y la [política de retención](https://vercel.com/aleatur/aleatur/settings/build-and-deployment#deployment-retention-policy). Conservá una versión de producción verificada para volver atrás. Agrupá cambios relacionados en un solo push y usá la publicación por lotes del panel para los cambios compatibles.

El [paso de exclusión de Vercel](https://vercel.com/docs/project-configuration/project-settings#ignored-build-step) compara la última revisión exitosa de la rama con la revisión actual. Omite la compilación si solo cambiaron documentos permitidos, pruebas o workflows. Ante cualquier duda se compila, incluidos los cambios en los manifiestos de imágenes. Una cancelación sigue contando para los límites de despliegues y concurrencia. Para forzar un redespliegue manual, desmarcá **Use project's Ignore Build Step** al redesplegar en Vercel.

La arquitectura de navegación, los campos editoriales opcionales y los recorridos de verificación están documentados en [Catalog experience](docs/catalog-experience.md).

El diagnóstico y las próximas etapas para las fotografías están en [Image optimization plan](docs/image-optimization-plan.md).

La galería muestra los productos recortados sobre carbón. La [guía de la galería](docs/gallery-implementation.md#reviewed-product-cutouts) explica cómo reproducir los recortes, revisar una foto nueva y consultar la excepción fotográfica.
