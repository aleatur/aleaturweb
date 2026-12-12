# Administración de Aleatur

El panel está en [admin.aleaturperfumes.com.ar](https://admin.aleaturperfumes.com.ar). Cada persona ingresa con su propia cuenta de Vercel. Los roles y permisos existentes se conservan; no se administran desde la navegación del panel. Las sesiones vencen a las ocho horas y un cambio de permiso revoca las sesiones de esa persona.

## Trabajar con el catálogo

1. En **Catálogo**, buscá por marca, nombre o código. Cada fila muestra el estado del maestro y el estado de la ficha en la web. Para aplicar una diferencia preexistente elegí **Aplicar estado del maestro** para ese producto.
2. Editá la ficha o creá un producto. En **Fotos**, elegí el original o subilo a Drive, revisá su encuadre y confirmá que corresponde al código. Podés guardar un producto incompleto en el borrador. Su publicación requiere ficha y foto válidas.
3. En **Portada**, cambiá el texto, la visibilidad o el orden de las secciones. La tienda prioriza el stock de Movimientos y completa la selección con **PRINCIPAL** y **DESTACADO** de **Catálogo → PORTADA**. La vista previa muestra una selección de ejemplo. Si vas a volver a publicar una ficha, el panel puede cargar su foto aprobada desde la revisión desplegada. Una foto nueva del borrador tiene prioridad.
4. Guardá y revisá los cambios en **Publicaciones**. El borrador se comparte entre las personas autorizadas. Si alguien guardó otra versión, actualizá el panel y revisá las diferencias.
5. Un administrador confirma la publicación y sigue su avance en el historial. El proceso valida los recursos, actualiza Sheets, prepara el commit y comprueba el resultado en el dominio de Aleatur. El traslado del original desde pendientes se intenta después de verificar la web.

### Recuperar una publicación

En **Publicaciones → Historial**, identificá la etapa y la versión del cambio.

- Si la tienda y `main` muestran revisiones distintas antes de sincronizar, revisá el último despliegue. Esperá a que la tienda muestre el contenido correcto antes de reintentar.
- Si el proceso llegó a Sheets y se interrumpió durante la sincronización, el borrador queda protegido. Revisá la fila del maestro si hubo cambios externos y usá **Reintentar** en esa misma publicación.
- Si ya hay una versión en GitHub, revisá su estado en Vercel. Si el despliegue falló, resolvé la causa y volvé a desplegar esa versión. Una vez disponible en producción, usá **Reintentar verificación**. Este botón verifica la tienda sin crear otro commit ni repetir la escritura en Sheets.

Si otra publicación cambió el contenido, revisá el historial antes de continuar. **Deshacer esta publicación** requiere un borrador vacío y que la última publicación completa siga siendo la versión desplegada. La restauración crea una nueva publicación y conserva el historial.

## Configurar el entorno de producción

- **Vercel.** Ejecutá `node scripts/admin-setup-vercel.mjs` para revisar cuenta, equipo, proyecto y aplicación OIDC. Con `--apply` registra el callback y guarda el ID inmutable de la cuenta propietaria que verificó la CLI. El primer ingreso en producción vincula la identidad firmada de Vercel con esa cuenta. El destino es el proyecto `aleatur` del equipo `aleatur`. El callback público es `https://admin.aleaturperfumes.com.ar/api/admin/callback`.
- **PostgreSQL.** Vinculá una base privada dedicada a Production como `DATABASE_URL`. La función inicializa sus tablas con un bloqueo transaccional. La base conserva borradores, sesiones, roles e historial de publicación.
- **Google y GitHub.** Configurá un cliente OAuth de Google con acceso al maestro y a las carpetas de fotos, y una GitHub App instalada en `aleatur/aleaturweb`. Las credenciales del servidor y de Actions se configuran según las [instrucciones de conexión](admin-credentials.md). El panel conserva los IDs de Drive. La documentación de [Google](admin-google.md) describe las columnas, permisos y alcance de escritura. La [guía de publicación](admin-release.md) describe las etapas y la recuperación.
- **Activación.** Después de configurar las variables, desplegá de nuevo el commit de `main`. Abrí el panel en una ventana privada, ingresá como propietario y verificá que las fichas de Sheets y los originales de Drive carguen. Acordá un cambio concreto antes de probar su publicación en la tienda.

Las vistas previas de Vercel bloquean la API administrativa. Para desarrollo local, usá una base y copias separadas del maestro y ambas carpetas, con los IDs de prueba indicados en la guía de Google. `npm run dev` sirve la interfaz y la API. `npm run test:admin` prueba la identidad, las reglas editoriales, la integración con Google y el proceso de publicación. Definí `ADMIN_TEST_DATABASE_URL` con una base PostgreSQL local de pruebas para incluir las pruebas transaccionales.

### Publicar solo visibilidad

Desde **Catálogo**, una persona administradora puede marcar fichas individuales o seleccionar todas las elegibles del filtro, incluso de otras páginas. La revisión muestra qué fichas se van a publicar u ocultar y separa selecciones grandes en tandas de hasta 100. Confirmá cada tanda: la próxima se habilita cuando la anterior fue verificada en producción. La selección pendiente vive en esa pestaña; si se recarga, las tandas enviadas quedan en **Publicaciones** y podés volver a seleccionar las restantes.

Se usa la visibilidad guardada en el borrador si se editó ese campo; si no, se usa el estado del maestro. No se publican otros campos, fotos ni la configuración de portada. Ocultar una ficha destacada sí la quita de los destacados visibles. Para publicar el contenido editorial completo, usá **Publicar todo el borrador** en **Publicaciones**.

El historial distingue el estado de Sheets del de la web. Si una tanda falla, recuperá esa misma tanda desde el historial. Si cambió el maestro o el borrador antes de confirmar, actualizá y revisá la selección. Si una ficha necesita un alta, una foto o preparar otros datos para salir, resolvé eso en el flujo editorial completo.

### Actualizar las fichas desde Sheets

En **Publicaciones → Fichas desde Sheets**, elegí **Revisar cambios de Sheets**. El panel compara las fichas publicadas por ID con la pestaña **Catálogo**. Para perfumes revisa **ML**, **PÚBLICO**, **FAMILIA**, **REFERENCIA**, **NOTAS** y **CONCENTRACION**. Para body splash revisa **ML**, **PÚBLICO**, **REFERENCIA** y **NOTAS**. El set **ALE-0200** tiene reglas propias. También puede haber cambios de **COLOR** para la búsqueda. La revisión muestra los valores actuales, los propuestos y los campos que quedarán vacíos.

Marcá las fichas que querés actualizar. Podés pasar de página y seguir eligiendo. Con **Revisar fichas elegidas** vas a ver los productos por nombre, marca y código, los valores actuales y propuestos, cuántas fichas quedan pendientes y qué campos desaparecerán de la tienda al estar vacíos en Sheets. Usá **Volver a elegir** para corregir la selección o **Publicar 2 fichas** para confirmar una selección de dos.

La publicación actualiza las fichas elegidas en la tienda y conserva el borrador compartido. Sheets sigue siendo la fuente de esos datos. Si cambian los valores de una ficha elegida mientras se prepara la publicación, volvé a abrir la revisión. En el historial podés distinguir entre una publicación iniciada y otra que ya se verificó en la tienda.

### Trabajar con Dot

Podés pedirle a Dot que use el panel abierto en tu computadora. Por ejemplo:

- **«Mostrame qué cambió en las fichas de estos dos perfumes».** Dot abre **Publicaciones → Fichas desde Sheets**, revisa los cambios y te muestra el nombre, la marca, el código y los valores propuestos.
- **«Publicá esas dos y dejá Atlas Canyon pendiente».** Dot marca las dos fichas, comprueba el resumen y confirma esa selección. Si aparecen dos perfumes de nombre parecido o un campo que se va a quitar y que no habías visto, puede mostrarte la diferencia antes de confirmar. Al terminar, puede consultar el historial y abrir las fichas verificadas.
- **«Quiero que los clientes encuentren perfumes buscando Erba Pura».** Dot puede probar esa búsqueda en el catálogo público y mostrarte los resultados. Para un pedido que cambie cómo funciona la tienda, puede mostrarte una vista previa con un ejemplo antes de llevar el cambio a la web.

### Revisar el fondo de una foto

En **Fotos**, después de elegir un original, compará **Tarjeta en línea** y **Tarjeta propuesta**. Usan la tarjeta del catálogo para mostrar el encuadre y el fondo seleccionado antes de guardar. Las tres muestras inferiores conservan los fondos oscuro, gris y blanco para revisar bordes, letras y reflejos.

Si el encuadre es opaco, el panel avisa que puede aparecer un recuadro blanco y no permite marcarlo como transparencia. Elegí un PNG o WebP con transparencia real para que se vea el fondo oscuro. Si necesitás conservar la fotografía completa, elegí la excepción, explicá el motivo y confirmá que revisaste la tarjeta. Cambiar la foto, el producto, el encuadre o el fondo requiere volver a revisar.
