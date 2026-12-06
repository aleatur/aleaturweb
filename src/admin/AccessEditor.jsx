import { useEffect, useState } from "react";
import { adminRequest } from "./api.js";

export function AccessEditor({ csrf, currentUser }) {
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [form, setForm] = useState({ sub: "", name: "", role: "editor" });
  const [revoke, setRevoke] = useState(null);
  const load = async () => {
    setLoading(true); setError("");
    try { const response = await adminRequest("access"); setUsers(response.users); } catch (failure) { setError(failure.message); } finally { setLoading(false); }
  };
  useEffect(() => { load(); }, []);
  const save = async (access) => {
    setBusy(true); setError(""); setMessage("");
    try {
      await adminRequest("access", { body: access, csrf });
      setForm({ sub: "", name: "", role: "editor" }); setRevoke(null); await load(); setMessage(access.role ? "Acceso guardado." : "Acceso revocado.");
    } catch (failure) { setError(failure.message); } finally { setBusy(false); }
  };
  return <section className="admin-section" aria-labelledby="admin-access-title"><header className="admin-section-heading"><div><h1 id="admin-access-title">Accesos</h1><p>Cuentas de Vercel habilitadas para administrar Aleatur.</p></div><button className="button button-outline" onClick={load} disabled={loading}>Actualizar</button></header>
    <p className="admin-hint">Tu identificador de Vercel es <code>{currentUser.sub}</code>. Un editor prepara cambios y un administrador también publica y gestiona accesos.</p>
    <div className="admin-access-list" aria-busy={loading}>{users.map((user) => <div className="admin-access-row" key={user.sub}><div><strong>{user.name || user.sub}</strong><small>{user.sub}</small></div><span>{user.role === "admin" ? "Administrador" : "Editor"}</span><button type="button" className="text-button" disabled={busy || user.sub === currentUser.sub || user.isOwner} onClick={() => setRevoke(user)}>Revocar</button></div>)}</div>
    <form className="admin-panel admin-form" onSubmit={(event) => { event.preventDefault(); save({ ...form, sub: form.sub.trim(), name: form.name.trim() }); }}><h2>Habilitar cuenta</h2><div className="admin-fields"><label>Identificador de Vercel<input value={form.sub} onChange={(event) => setForm((current) => ({ ...current, sub: event.target.value }))} maxLength={160} required autoComplete="off" /></label><label>Nombre<input value={form.name} onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))} maxLength={120} required /></label><label>Permiso<select value={form.role} onChange={(event) => setForm((current) => ({ ...current, role: event.target.value }))}><option value="editor">Editor</option><option value="admin">Administrador</option></select></label></div><button className="button" disabled={busy}>{busy ? "Guardando…" : "Habilitar acceso"}</button></form>
    {revoke && <div className="admin-panel"><p>¿Revocar el acceso de <strong>{revoke.name || revoke.sub}</strong>? Sus sesiones se cerrarán.</p><div className="admin-inline-actions"><button className="button" onClick={() => save({ sub: revoke.sub, name: revoke.name, role: null })} disabled={busy}>Revocar acceso</button><button className="button button-outline" onClick={() => setRevoke(null)} disabled={busy}>Cancelar</button></div></div>}
    {error && <p className="admin-error" role="alert">{error}</p>}{message && <p className="admin-success" role="status">{message}</p>}
  </section>;
}
