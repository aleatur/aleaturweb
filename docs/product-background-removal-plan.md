# Plan para quitar el fondo blanco de las fotos de Aleatur

**Resultado de la implementación.** Se revisaron los 288 productos y se recuperaron los 60 originales del proveedor. La galería usa 280 máscaras, 7 transparencias nativas y una excepción documentada para la marca de agua de Imperium. La receta, los archivos y los criterios para próximas altas están en la [guía de la galería](gallery-implementation.md#reviewed-product-cutouts). Las cifras de diagnóstico de este plan corresponden a la versión anterior al cambio.

**Decisión propuesta.** Procesar las fotos de producto por ID y mostrar los recortes aprobados sobre el carbón de la web. El objetivo es revisar el catálogo completo. Una foto de vidrio, un envase blanco o un set conserva su fondo fotográfico cuando separarlo quitaría parte del producto o cambiaría cómo se ve. La entrega registra cada excepción y su motivo.

## Qué se comprobó

Se revisó `b490868` el 5 de diciembre de 2026. La portada, los destacados, el catálogo, la ficha, la ampliación y la selección usan la misma galería. Los 288 productos tienen imagen. Los otros gráficos visibles son marcas e iconos vectoriales. La imagen para compartir una ficha usa el WebP canónico de 800 px.

Se decodificó el WebP de mayor tamaño de cada ID y se midió el perímetro. Los siguientes grupos son excluyentes y sirven para ordenar el trabajo.

| Señal en la galería publicada en esa revisión | Fotos | Uso en la revisión |
| --- | ---: | --- |
| Al menos el 80 % del perímetro es casi blanco | 127 | Primera cola para inspeccionar el contorno |
| Al menos el 80 % es claro y neutro, con menor proporción de blanco | 48 | Examinar grises, sombras y superficies reflectantes |
| Perímetro mixto | 112 | Inspeccionar igualmente. Un encuadre ajustado puede llevar el producto hasta el borde |
| Transparencia ya entregada | 1 | Usar ALE-0056 como control del archivo y del fondo de la interfaz |

Para repetir el conteo, recorrer `products` en el manifiesto de salidas de galería, elegir el último WebP de cada ID y reducirlo proporcionalmente con Sharp a un máximo de 96 × 96 px sin ampliarlo. Contar una vez cada píxel del borde exterior. Evaluar primero el indicador de alfa de la fuente. Para los opacos, el grupo casi blanco usa alfa ≥ 250, mínimo RGB ≥ 245 y diferencia máximo–mínimo ≤ 10. El grupo claro usa alfa ≥ 250, mínimo RGB ≥ 235 y diferencia ≤ 15. Aplicar el umbral del 80 % sobre todo el perímetro en ese orden. Una etiqueta, un reflejo o una caja pueden tener el mismo color que el fondo.

Se verificaron por SHA-256 los originales de galería de 225 registros de archivo y 3 fuentes verificadas. Otros 60 registros apuntan a JPEG de proveedor en la carpeta de Drive `Aleatur - Fotos de fragancias`. Sus derivados están disponibles. La búsqueda en el Drive conectado y la inspección de la biblioteca local no permitieron verificar esos 60 originales en esta revisión.

Siete originales locales tienen píxeles con transparencia dentro del encuadre aprobado: ALE-0056, ALE-0104, ALE-0146, ALE-0151, ALE-0231, ALE-0235 y ALE-0238. En una prueba en memoria a 144 px, ALE-0104 y ALE-0151 conservaron píxeles transparentes, semitransparentes y opacos en ambos formatos. ALE-0058, que también tiene canal alfa, dio 12.240 píxeles opacos de 12.240 en ambos. El canal por sí solo no determina la decisión.

La detección de blanco conectado al borde también tuvo resultados distintos según la foto. Sobre el recorte original de ALE-0200, la conectividad de cuatro vecinos con el umbral casi blanco alcanzó el 26,6 % de la superficie y dejó otro 2,2 % de blanco aislado. Para ALE-0001, con vidrio claro y fondo gris fotografiado, alcanzó menos del 0,1 %. Son mediciones de color, pendientes de revisión de silueta.

El componente pinta el fondo de `<picture>` y sus contenedores también pintan blanco. En la primera tarjeta, el navegador mostró `#efefef` en la foto y `#ffffff` en el contenedor. Hay que resolver ambas capas para que el recorte se vea como tal.

## 1. Preparar los originales y la lista de trabajo

- Tomar el commit y el despliegue vigentes como punto de retorno. Cruzar los IDs de catálogo con los dos inventarios de fuentes. Recalcular las colas si entraron fotos nuevas desde esta revisión.
- Recuperar los 60 JPEG por nombre desde la carpeta de proveedor o desde una copia de esos originales. Verificar todos los hashes y dimensiones contra `docs/images/gallery-sources.json`. Un archivo faltante o distinto queda pendiente por ID. Se puede ejecutar el piloto local mientras se recuperan. La generación completa necesita las tres colecciones verificadas.
- Registrar para cada ID el archivo y hash de origen, dimensiones orientadas, recorte actual, señal del borde, tratamiento, revisión y motivo. Clasificarlo como **alfa nativo**, **máscara revisada**, **conservar foto** o **pendiente de original**. Guardar un ejemplo de referencia del estado actual para comparar cada lote.
- Conservar la identidad y las sustituciones de fuente ya verificadas. Sheets sigue siendo el maestro de catálogo. Las decisiones de imagen viven en el inventario de galería. [Inventario de galería](images/gallery-sources.json) · [Procedimiento de fuentes históricas](image-optimization-plan.md)

## 2. Hacer un piloto que permita decidir

| Caso | IDs de partida | Qué decide el piloto |
| --- | --- | --- |
| Alfa nativo y control opaco | ALE-0056, ALE-0104, ALE-0151, ALE-0058 | Distinguir la transparencia útil del canal vacío. Mirar el borde sobre carbón |
| Contorno definido y resolución limitada | ALE-0175, ALE-0007 | Comparar una máscara exterior con la foto. Revisar a tamaño de tarjeta y al máximo zoom real |
| Vidrio, líquido pálido y reflejos | ALE-0001, la imagen principal de portada | Determinar si la silueta y el color siguen siendo fieles. Mantener el fondo si el vidrio adquiere un borde lechoso |
| Set y encuadre ajustado | ALE-0200, ALE-0238 | Conservar piezas separadas, huecos auténticos y todos los píxeles visibles de la tapa |
| Foto reciente del proveedor | ALE-0513, una vez verificado el JPEG | Revisar la sombra real, la etiqueta y el encuadre completo del lote nuevo |

Trabajar en el tamaño orientado del original. Primero inspeccionar su alfa si existe. Para un fondo plano, comenzar por una máscara del exterior conectado, proteger blancos internos y revisar manualmente las zonas donde producto y fondo se tocan. Para geometrías complejas, trazar y ajustar la máscara a resolución nativa. Conservar bordes semitransparentes y sombras solo donde la foto los sustente. Vidrio, líquido, cajas, letras y marcas de agua conservan su apariencia documental. Si el blanco ya está mezclado con el vidrio y una máscara deja una mancha, elegir **conservar foto**.

Comparar el original y el resultado sobre carbón `#151417`, blanco y gris medio, en miniatura, tarjeta y ampliación. Inspeccionar halos claros/oscuros, etiquetas blancas, brillo metálico, partes recortadas y desaparición de envases oscuros. Registrar por ID el tratamiento aceptado, el defecto de un candidato rechazado y el tiempo de preparación y revisión. Con la muestra, estimar los lotes por complejidad. El piloto termina con una muestra reproducible de cada tratamiento que se vaya a usar en producción.

## 3. Incorporar el tratamiento al generador

1. Conservar el original y su SHA-256 como referencia de identidad. Para cada recorte manual, guardar una máscara de alfa sin pérdida en la biblioteca del proyecto. Vincularla al ID, hash del original, dimensiones y orientación. Registrar su ruta relativa, SHA-256, herramienta/versión y revisión. Las máscaras deben poder recuperarse desde una copia estable para repetir la generación.
2. Extender el inventario y `renderGallery` para aplicar la máscara sobre el original orientado, antes del recorte y del redimensionado. Para alfa nativo, conservar el canal revisado. Para una foto opaca, seguir la receta fotográfica. Mantener el booleano de alfa que ya consume la interfaz y asociar a las salidas el hash de la máscara cuando corresponda.
3. Extender la verificación previa del generador para detectar origen o máscara modificados, rutas fuera de la colección, orientación o dimensiones incompatibles. Preparar el piloto en un directorio temporal del sistema con el renderizador de galería. La prueba en ese directorio permite revisar archivos antes de promoverlos.
4. Usar la versión bloqueada en el proyecto para la ejecución final. Los manifiestos de esta base registran Sharp 0.35.4 y el proyecto instala 0.35.5. El generador impide `--ids` si la receta o el encoder difieren. Con las tres colecciones verificadas, hacer **una corrida completa de galería**, dividida por el propio generador en lotes de hasta 50. Registrar las versiones efectivas y revisar también las excepciones reencodificadas.
5. Generar cada AVIF y WebP directamente desde la fuente y máscara aprobadas. Mantener el encuadre, los descriptores de ancho y los límites actuales de resolución, hasta 1200 px según la fuente. Entregar juntos `public/products/gallery/`, los inventarios de fuente/salida y `src/data/product-gallery.json`. Conservar los pares canónicos de 800 px y la familia cuadrada sobre blanco para fallback y vista previa de enlaces. [Generador](../scripts/generate-gallery-images.mjs) · [Renderizador](../scripts/lib/gallery-images.mjs) · [Contrato canónico](../scripts/lib/product-images.mjs)

## 4. Integrar el fondo en la web

- Usar el indicador de alfa por ID para que el `<picture>` y la superficie que lo contiene muestren el carbón de Aleatur en las imágenes aprobadas. Dar a las excepciones su fondo fotográfico revisado. Comprobar también relleno y márgenes alrededor del producto.
- Recorrer portada, destacados, catálogo con filtros y paginación, ficha, diálogo de ampliación y miniaturas de selección. Verificar el contraste de “Ampliar imagen”, los controles superpuestos y el foco por teclado en las dos superficies.
- Mantener dimensiones intrínsecas, `srcset`, carga diferida y prioridad de la imagen principal. Probar el fallback WebP en el navegador y la miniatura social canónica al compartir. Los logos de Aleatur y VNT son gráficos de marca independientes. [Componente de imagen](../src/components/ProductImage.jsx) · [Estilos base](../src/styles.css) · [Estilos de catálogo](../src/discovery.css) · [Estilos de ficha](../src/product-detail.css)

## 5. Validar y cerrar el inventario

- Revisar visualmente cada ID y registrar la decisión final. Un ID pendiente de original sigue visible en el inventario hasta recuperar la fuente o documentar una excepción acordada. Para cerrar el trabajo, la suma de aprobados y excepciones justificadas debe cubrir todos los IDs vigentes.
- Añadir regresiones específicas para alfa parcial, máscara desalineada o con hash incorrecto, máscara vacía, letras blancas dentro del objeto, set con varias piezas y fuente opaca con canal alfa. Decodificar ambos formatos y validar por separado que conservan transparencia efectiva y un producto visible. La compresión puede variar los valores de borde entre formatos.
- Ejecutar los comandos de aceptación desde la raíz con Node 22 y las dependencias bloqueadas:

  ```sh
  npm run validate:catalog
  npm run validate:images
  npm run validate:gallery
  npm run test:images
  npm run test:catalog
  npm run build
  npm run test:sites
  npm run test:metadata
  ```

- Repetir en navegador a 320, 390, 768 y 1440 px, con DPR 1 y 2. Comparar con la base los mismos primeros 24 productos, caché fría, bytes transferidos, imagen elegida y cambios de layout. Revisar ambos formatos, zoom diferido, retorno del foco, dos columnas móviles, cinco en escritorio ancho y controles de al menos 44 px. Investigar cualquier aumento relevante de peso o pérdida de contraste antes de la promoción. [Matriz y método de medición](gallery-implementation.md)

## 6. Publicar y poder volver atrás

Preparar una preview con código, estilos, manifiestos y derivados juntos. Revisar allí el piloto y una página mixta de recortes y excepciones. Si una generación se interrumpe durante la copia, volver a preparar el conjunto y validarlo completo antes del commit. Incluir en el cambio de implementación la regla editorial aceptada para futuras imágenes en `AGENTS.md`.

Integrar la versión revisada a `main` por el flujo habitual de GitHub y Vercel. Confirmar CI, CodeQL y el despliegue del mismo commit. En producción, abrir portada, catálogo, una ficha recortada, una excepción, la selección y el zoom. Comprobar URLs de AVIF/WebP, ausencia de errores de carga y la imagen social de una ficha. En altas futuras, repetir la clasificación y revisión antes de activar transparencia en ese ID.

Ante una regresión, recuperar el último despliegue verificado y revertir el cambio de implementación como unidad en Git. Verificar de nuevo rutas, hashes y manifiestos. Los originales y máscaras revisadas permiten corregir y repetir el lote afectado. [Flujo de publicación](../README.md#publicación-en-vercel)
