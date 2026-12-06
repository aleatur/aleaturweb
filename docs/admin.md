# Administración de Aleatur

El panel está en [admin.aleaturperfumes.com.ar](https://admin.aleaturperfumes.com.ar). Cada persona ingresa con su propia cuenta de Vercel. La cuenta propietaria habilita editores y administradores desde **Accesos**. Usá el identificador de la cuenta que devuelve el proveedor. Las sesiones vencen a las ocho horas y un cambio de permiso revoca las sesiones de esa persona.

## Trabajar con el catálogo

1. En **Catálogo**, buscá por marca, nombre o código. Cada fila muestra el estado del maestro y el estado de la ficha en la web. Para aplicar una diferencia preexistente elegí **Aplicar estado del maestro** para ese producto.
2. Editá la ficha o creá un producto. En **Fotos**, elegí el original o subilo a Drive, revisá su encuadre y confirmá que corresponde al código. Podés guardar un producto incompleto en el borrador. Su publicación requiere ficha y foto válidas.
3. En **Portada**, cambiá el texto, la visibilidad u orden de las secciones y elegí los destacados. La prioridad más alta en la selección, con el menor valor de `PRIORIDAD_WEB`, ocupa la portada principal.
4. Guardá y revisá los cambios en **Publicaciones**. El borrador se comparte entre las personas autorizadas. Si alguien guardó otra versión, actualizá el panel y revisá las diferencias.
5. Un administrador confirma la publicación y sigue su avance en el historial. El proceso valida los recursos, actualiza Sheets, prepara el commit y comprueba el resultado en el dominio de Aleatur. El traslado del original desde pendientes se intenta después de verificar la web.

Ante una falla, leé el motivo en el historial. Si la sincronización del maestro pudo haber empezado, recuperá esa publicación con **Reintentar**. Si una verificación detectó cambios externos, revisá la ficha correspondiente en el maestro antes de seguir. Se puede deshacer la última publicación vigente con el borrador vacío. La restauración crea una nueva publicación y conserva el historial.

## Configurar el entorno de producción

- **Vercel.** Ejecutá `node scripts/admin-setup-vercel.mjs` para revisar cuenta, equipo, proyecto y aplicación OIDC. Con `--apply` registra el callback y guarda el ID inmutable de la cuenta propietaria que verificó la CLI. El primer ingreso en producción vincula la identidad firmada de Vercel con esa cuenta. El destino es el proyecto `aleatur` del equipo `aleatur`. El callback público es `https://admin.aleaturperfumes.com.ar/api/admin/callback`.
- **PostgreSQL.** Vinculá una base privada dedicada a Production como `DATABASE_URL`. La función inicializa sus tablas con un bloqueo transaccional. La base conserva borradores, sesiones, roles e historial de publicación.
- **Google y GitHub.** Configurá un cliente OAuth de Google con acceso al maestro y a las carpetas de fotos, y una GitHub App instalada en `aleatur/aleaturweb`. Las credenciales del servidor y de Actions se configuran según las [instrucciones de conexión](admin-credentials.md). El panel conserva los IDs de Drive. La documentación de [Google](admin-google.md) describe las columnas, permisos y alcance de escritura. La [guía de publicación](admin-release.md) describe las etapas y la recuperación.
- **Activación.** Después de configurar las variables, desplegá de nuevo el commit de `main`. Abrí el panel en una ventana privada, ingresá como propietario y verificá que las fichas de Sheets y los originales de Drive carguen. Acordá un cambio concreto antes de probar su publicación en la tienda.

Las vistas previas de Vercel bloquean la API administrativa. Para desarrollo local, usá una base y copias separadas del maestro y ambas carpetas, con los IDs de prueba indicados en la guía de Google. `npm run dev` sirve la interfaz y la API. `npm run test:admin` prueba la identidad, las reglas editoriales, la integración con Google y el proceso de publicación. Definí `ADMIN_TEST_DATABASE_URL` con una base PostgreSQL local de pruebas para incluir las pruebas transaccionales.
