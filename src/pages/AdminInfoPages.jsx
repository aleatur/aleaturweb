import { enabled as whatsappMeasurementEnabled } from "../data/whatsapp-measurement.js";
const contact = "perfumeria.aleatur@gmail.com";

export function AdminOverviewPage() {
  return (
    <article className="info-page shell" aria-labelledby="admin-overview-title">
      <header className="info-cover">
        <div className="info-cover-copy">
          <h1 id="admin-overview-title">Aleatur Admin</h1>
          <p className="info-lead">El espacio de trabajo de la perfumería para editar las fichas, elegir sus fotos y decidir qué se muestra en la portada.</p>
          <div className="info-actions">
            <a className="info-link" href="/privacidad">Política de privacidad</a>
          </div>
        </div>
        <div className="info-cover-emblem" aria-hidden="true" />
      </header>

      <section className="info-spread" aria-labelledby="editorial-work">
        <h2 id="editorial-work">Cómo trabaja el equipo</h2>
        <div className="info-rows">
          <div><h3>Catálogo</h3><p>El equipo consulta la hoja maestra de Google Sheets, corrige nombres y características de los perfumes y elige qué fichas salen en la web.</p></div>
          <div><h3>Fotografías</h3><p>Desde el panel se pueden subir originales a la carpeta de fotos pendientes de Google Drive, asociarlos a un perfume y revisar el encuadre antes de publicar.</p></div>
          <div><h3>Portada y publicación</h3><p>El equipo prepara los textos y los productos destacados en un borrador. Una persona con permiso de administración revisa la vista previa y decide cuándo publicar.</p></div>
        </div>
      </section>

      <section className="info-spread" aria-labelledby="admin-access">
        <h2 id="admin-access">Quién tiene acceso</h2>
        <div className="info-prose">
          <p>El personal autorizado ingresa con su cuenta de Vercel. La cuenta de Google de la perfumería conecta la hoja maestra y las dos carpetas de fotos. Cada visitante puede <a href="/catalogo">recorrer el catálogo público</a> sin iniciar sesión.</p>
          <p>Para consultas sobre el panel o el uso de datos, escribinos a <a href={`mailto:${contact}`}>{contact}</a>.</p>
        </div>
      </section>
    </article>
  );
}

const privacySections = [
  {
    id: "datos-de-google",
    title: "Datos de Google",
    body: <>
      <p>Cuando la perfumería conecta su cuenta, comprobamos su dirección de correo. Aleatur Admin solicita a Google permisos de lectura y escritura en Drive y Hojas de cálculo. El panel usa esa autorización para trabajar con la hoja maestra del catálogo y las carpetas «Aleatur - Fotos de fragancias» y «Fotos pendientes de integrar».</p>
      <p>De la hoja leemos las fichas de productos, incluidas sus marcas, nombres, categorías, descripciones, referencias de imagen y decisiones de publicación. De Drive leemos las fotos y los datos necesarios para identificarlas y comprobar su integridad, como nombre, identificador, formato, tamaño y huella digital. Estos permisos permiten guardar cambios en la hoja, cargar originales y archivar las fotos después de publicarlas.</p>
    </>,
  },
  {
    id: "uso-y-publicacion",
    title: "Uso y publicación",
    body: <>
      <p>Usamos los datos de Google exclusivamente para administrar, previsualizar, publicar y recuperar el catálogo de Aleatur. Cuando una persona autorizada publica, las fichas, las fotos preparadas para la web y el contenido de portada que elige pasan a estar disponibles en el sitio y en su repositorio público de GitHub.</p>
      <p>El uso y la transferencia de información obtenida de Google se rigen por la <a href="https://developers.google.com/terms/api-services-user-data-policy">Política de Datos de Usuario de los Servicios de API de Google</a>, incluidos sus requisitos de uso limitado.</p>
    </>,
  },
  {
    id: "acceso-y-almacenamiento",
    title: "Acceso y almacenamiento",
    body: <>
      <p>Google aloja la hoja y los originales. Vercel aloja el sitio, verifica la identidad del equipo y ejecuta el panel. Neon aloja la base privada donde guardamos el identificador y el nombre de la persona que ingresa, su rol, sus sesiones, los borradores y el historial de cambios. GitHub procesa las publicaciones y conserva las versiones del sitio.</p>
      <p>El panel usa una cookie de sesión segura con una vigencia de ocho horas. Las credenciales de Google se guardan como secretos en Vercel y GitHub Actions y en una copia cifrada en la computadora de administración. Los proveedores pueden procesar datos técnicos de conexión para prestar y proteger el servicio.</p>
    </>,
  },
  {
    id: "conservacion",
    title: "Conservación y revocación",
    body: <>
      <p>Conservamos los originales mientras forman parte de la biblioteca de la perfumería. Los borradores y el historial se conservan para revisar cambios y recuperar publicaciones anteriores. Retirar una ficha de la web puede dejar versiones anteriores en el historial del repositorio y copias en manos de quienes ya las descargaron.</p>
      <p>La persona titular de la cuenta puede retirar el acceso de Aleatur Admin desde las <a href="https://myaccount.google.com/connections">conexiones de su cuenta de Google</a>. Esto detiene el acceso futuro. Para pedir también la eliminación de datos ya guardados por Aleatur, escribinos al correo que figura más abajo.</p>
    </>,
  },
  {
    id: "catalogo-publico",
    title: "Al visitar el catálogo",
    body: <>
      <p>Podés recorrer la web sin registrarte. Si guardás perfumes en «Mi selección», tu navegador conserva sus códigos en el dispositivo. Podés quitarlos de la selección o borrar los datos del sitio desde tu navegador.</p>
      <p>Si elegís consultar por WhatsApp, se abre un mensaje con los productos seleccionados para que puedas revisarlo y enviarlo. Cuando abrís WhatsApp o Instagram desde la web, se aplican las políticas de esos servicios.</p>
      {whatsappMeasurementEnabled && <p>Usamos Google Analytics para contar los clics a WhatsApp por sección y tipo de procedencia general. Google puede procesar datos técnicos del navegador y usar cookies de medición. No enviamos el enlace a WhatsApp, el contenido del mensaje ni las búsquedas que escribís. Podés desactivar la medición desde esta página y seguir usando el catálogo.</p>}
    </>,
  },
  {
    id: "contacto-privacidad",
    title: "Tus derechos y contacto",
    body: <>
      <p>Podés pedir acceso a tus datos personales, su corrección, actualización o eliminación. Escribí a Aleatur Perfumería indicando qué dato querés consultar o sobre qué publicación querés actuar. Si hace falta, te pediremos la información necesaria para verificar tu identidad antes de responder.</p>
      <p><a href={`mailto:${contact}`}>{contact}</a></p>
      <p>En Argentina también podés dirigirte a la <a href="https://www.argentina.gob.ar/aaip/datospersonales">Agencia de Acceso a la Información Pública</a>.</p>
    </>,
  },
];

export function PrivacyPage({ measurement }) {
  return (
    <article className="info-page shell" aria-labelledby="privacy-title">
      <header className="privacy-heading">
        <h1 id="privacy-title">Política de privacidad</h1>
        <p className="info-lead">Aleatur Perfumería es responsable del uso de los datos en este sitio y en Aleatur Admin, el panel de su equipo.</p>
        <p className="info-date">Vigente desde el <time dateTime="2026-12-06">6 de diciembre de 2026</time></p>
      </header>
      <div className="privacy-layout">
        <nav className="privacy-index" aria-labelledby="privacy-index-title">
          <h2 id="privacy-index-title">Contenido</h2>
          <ul>{privacySections.map(({ id, title }) => <li key={id}><a href={`#${id}`}>{title}</a></li>)}</ul>
        </nav>
        <div className="privacy-copy">
          {privacySections.map(({ id, title, body }) => (
            <section key={id} aria-labelledby={id}>
              <h2 id={id}>{title}</h2>
              <div className="info-prose">
                {body}
                {id === "catalogo-publico" && measurement && (
                  <p id="preferencias-medicion">
                    <button className="button button-outline" type="button" onClick={() => measurement.choose(!measurement.allowed)}>
                      {measurement.allowed ? "Desactivar medición de clics" : "Activar medición de clics"}
                    </button>
                  </p>
                )}
              </div>
            </section>
          ))}
        </div>
      </div>
    </article>
  );
}
