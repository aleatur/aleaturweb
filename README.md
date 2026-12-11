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
npm install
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

La hoja maestra de Google Sheets, `Imágenes optimizadas para web` y `Fotos pendientes de integrar` se encuentran en `Catálogo y web`. En la cuenta de Aleatur, la carpeta privada `Imágenes del catálogo` reúne accesos directos a los originales de producto y a las imágenes optimizadas. Los originales se conservan en su ubicación privada y los accesos directos no cambian sus permisos. Para actualizar la instantánea desplegable desde la hoja maestra:

1. Preferir el admin para publicar. Para uso técnico, preparar un CSV solo con las columnas públicas permitidas de `Catálogo` (`ID`, `MARCA`, `PRODUCTO`, `PUBLICAR`, `PORTADA` opcional, `IMAGEN`, `CATEGORIA_TIENDA` y `NOMBRE_WEB` opcional), sin exportar datos operativos.
2. Ejecutar `npm run sync:catalog -- <archivo.csv>`.
3. Revisar el diff generado.
4. Ejecutar las verificaciones indicadas arriba.

El importador valida encabezados, IDs, publicación, prioridades, categorías y pares de imágenes antes de reemplazar la instantánea.

Un CSV sin productos se rechaza y conserva la instantánea anterior. Una hoja con productos marcados como `PUBLICAR=NO` es válida; si ninguno está publicado, la portada muestra un estado vacío con acceso al contacto.

La actualización es manual: editar Google Sheets no modifica por sí solo el sitio publicado. CI ejecuta las verificaciones anteriores en pushes y pull requests a `main`.

## Publicación en Vercel

`vercel.json` fija el preset de Vite y sirve `dist/client` con URLs limpias. El proyecto usa Node.js 22 y no requiere variables de entorno en esta etapa.

`npm run build:vercel` omite en `dist/client` las variantes cuadradas de `products/responsive/` cuando el producto tiene galería. Conserva los pares canónicos de 800 px y los tamaños de la galería. Para generar la entrega completa de Sites, usá `npm run build`.

El repositorio está conectado a Vercel: los pull requests generan previews y los cambios publicados en `main` activan el despliegue de producción.

La arquitectura de navegación, los campos editoriales opcionales y los recorridos de verificación están documentados en [Catalog experience](docs/catalog-experience.md).

El diagnóstico y las próximas etapas para las fotografías están en [Image optimization plan](docs/image-optimization-plan.md).

La galería muestra los productos recortados sobre carbón. La [guía de la galería](docs/gallery-implementation.md#reviewed-product-cutouts) explica cómo reproducir los recortes, revisar una foto nueva y consultar la excepción fotográfica.
