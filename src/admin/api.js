export async function adminRequest(action, { body, csrf, signal } = {}) {
  const response = await fetch(`/api/admin?action=${encodeURIComponent(action)}`, {
    method: body === undefined ? "GET" : "POST",
    credentials: "same-origin",
    headers: body === undefined ? undefined : { "Content-Type": "application/json", "X-CSRF-Token": csrf ?? "" },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal,
    cache: "no-store",
  });
  const contentType = response.headers.get("content-type") ?? "";
  const data = contentType.includes("application/json") ? await response.json() : null;
  if (!response.ok) {
    const error = new Error(data?.error?.message ?? data?.error ?? data?.message ?? "No pudimos completar la operación. Intentá de nuevo.");
    error.status = response.status;
    error.details = data?.details ?? data?.conflicts;
    throw error;
  }
  if (!data) throw new Error("El servidor devolvió una respuesta que no podemos leer.");
  return data;
}
