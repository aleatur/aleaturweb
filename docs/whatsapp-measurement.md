# Medición opcional de consultas por WhatsApp

El identificador corresponde al flujo Web de Aleatur; vaciarlo desactiva la función en la siguiente publicación. No usar un ID de terceros ni confundirlo con una clave secreta. Antes de habilitar, verificar que la cuenta y propiedad estándar pertenezcan a Aleatur y que el flujo Web coincida con el dominio canónico.

1. En GA4 desactivar la medición mejorada en ese flujo, sobre todo enlaces salientes, vistas automáticas y búsqueda interna; desactivar señales publicitarias y enlaces a Ads. Confirmar que no haya otra etiqueta en el sitio. Dar de alta `source_surface` y `traffic_group` como dimensiones de evento.
2. Para QA, usar una vista previa local con el origen de prueba permitido. Interceptar la etiqueta de Analytics y los enlaces a WhatsApp en el navegador. Verificar que la etiqueta cargue en el primer clic, que un rechazo guardado desactive la medición y que cada consulta medida produzca un único `whatsapp_click`. Inspeccionar los parámetros con búsquedas, UTMs y un mensaje ficticio. El evento debe contener la sección, el grupo de procedencia y los metadatos fijos de la portada.
3. La procedencia usa grupos propios y una aproximación de sesión. Se separa el tráfico con marcadores publicitarios reconocidos y se excluyen los desconocidos al interpretar el grupo «buscador». La medición está activa por defecto y respeta los rechazos guardados, incluidos los de la versión con cartel.
4. Tras publicar, verificar `whatsapp_click` por sección con DebugView/Tiempo real y confirmar el control de medición en la página de privacidad en móvil y escritorio.
5. Publicar una sola vez y revisar a los 7 y 28 días por sección y grupo de tráfico. No presentar clics como mensajes enviados o compras.
