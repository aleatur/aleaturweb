import { readFile } from "node:fs/promises";
import postgres from "postgres";

let database;
let schemaPromise;

function configurationError(message) {
  return Object.assign(new Error(message), { status: 503 });
}

export function ownerSubject() {
  // The configured account ID is resolved to an OIDC subject after verified sign-in.
  const subject = process.env.ALEATUR_ADMIN_OWNER_SUB?.trim() || ownerAccountId();
  if (!subject) throw configurationError("Falta configurar la cuenta administradora de Aleatur.");
  return subject;
}

export function ownerAccountId() {
  return process.env.ALEATUR_ADMIN_OWNER_ACCOUNT_ID?.trim() || null;
}

export function getSql() {
  if (!process.env.DATABASE_URL) {
    throw configurationError("Falta configurar el almacenamiento privado de Aleatur.");
  }
  database ??= postgres(process.env.DATABASE_URL, {
    max: 3,
    idle_timeout: 20,
    connect_timeout: 10,
    prepare: false,
  });
  return database;
}

export async function ensureAuthSchema() {
  schemaPromise ??= (async () => {
    const schema = await readFile(new URL("./schema.sql", import.meta.url), "utf8");
    await getSql().begin(async (sql) => {
      // Serialize first-run migrations across concurrent function instances.
      await sql`SELECT pg_advisory_xact_lock(1679870441)`;
      for (const statement of schema.split(";").filter((part) => part.trim())) {
        await sql.unsafe(statement);
      }
    });
  })().catch((error) => {
    schemaPromise = undefined;
    throw error;
  });
  return schemaPromise;
}

async function resolvedOwnerSubject() {
  const configured = ownerSubject();
  if (process.env.ALEATUR_ADMIN_OWNER_SUB?.trim()) return configured;
  await ensureAuthSchema();
  const [binding] = await getSql()`SELECT subject FROM aleatur_admin_owner_binding WHERE account_id = ${configured}`;
  return binding?.subject ?? configured;
}

export async function bindOwnerSubject(subject, accountId) {
  validateAccess(subject, "admin");
  if (!accountId || accountId !== ownerAccountId() || process.env.ALEATUR_ADMIN_OWNER_SUB?.trim()) {
    throw Object.assign(new Error("La identidad no coincide con el propietario configurado."), { status: 403 });
  }
  await ensureAuthSchema();
  await getSql().begin(async (sql) => {
    await sql`SELECT pg_advisory_xact_lock(1679870442)`;
    const [previous] = await sql`SELECT subject FROM aleatur_admin_owner_binding WHERE account_id = ${accountId}`;
    if (previous && previous.subject !== subject) {
      await sql`DELETE FROM aleatur_admin_sessions WHERE subject = ${previous.subject}`;
    }
    await sql`
      INSERT INTO aleatur_admin_owner_binding (account_id, subject) VALUES (${accountId}, ${subject})
      ON CONFLICT (account_id) DO UPDATE SET subject = excluded.subject, verified_at = now()
    `;
  });
}

export async function getRole(subject) {
  if (subject === await resolvedOwnerSubject()) return "admin";
  await ensureAuthSchema();
  const [access] = await getSql()`SELECT role FROM aleatur_admin_access WHERE subject = ${subject}`;
  return access?.role ?? null;
}

export async function listAccess() {
  const owner = await resolvedOwnerSubject();
  await ensureAuthSchema();
  const rows = await getSql()`SELECT subject AS sub, role, name FROM aleatur_admin_access ORDER BY updated_at, subject`;
  const entries = rows.filter((row) => row.sub !== owner).map((row) => ({ ...row, isOwner: false }));
  return [{ sub: owner, name: "Cuenta propietaria", role: "admin", isOwner: true }, ...entries];
}

export function validateAccess(subject, role, name = "") {
  if (typeof subject !== "string" || !/^[A-Za-z0-9:_-]{3,200}$/.test(subject)) {
    throw Object.assign(new Error("El ID de la cuenta de Vercel es inválido."), { status: 400 });
  }
  if (!["editor", "admin", null].includes(role)) {
    throw Object.assign(new Error("El permiso solicitado es inválido."), { status: 400 });
  }
  if (typeof name !== "string" || name.length > 160) {
    throw Object.assign(new Error("El nombre del acceso supera los 160 caracteres."), { status: 400 });
  }
}

export async function setAccess(subject, role, name = "") {
  validateAccess(subject, role, name);
  if (subject === ownerSubject() || subject === await resolvedOwnerSubject()) {
    throw Object.assign(new Error("La cuenta propietaria se configura desde Vercel."), { status: 400 });
  }
  await ensureAuthSchema();
  await getSql().begin(async (sql) => {
    // Revoke existing sessions for every permission change, including re-grants.
    await sql`DELETE FROM aleatur_admin_sessions WHERE subject = ${subject}`;
    if (role === null) {
      await sql`DELETE FROM aleatur_admin_access WHERE subject = ${subject}`;
    } else {
      await sql`
        INSERT INTO aleatur_admin_access (subject, role, name) VALUES (${subject}, ${role}, ${name.trim()})
        ON CONFLICT (subject) DO UPDATE SET role = excluded.role, name = excluded.name, updated_at = now()
      `;
    }
  });
  return listAccess();
}

export async function saveOAuth({ tokenHash, nonce, verifier, expiresAt }) {
  await ensureAuthSchema();
  await getSql().begin(async (sql) => {
    await sql`DELETE FROM aleatur_admin_oauth WHERE expires_at <= now()`;
    await sql`
      INSERT INTO aleatur_admin_oauth (token_hash, nonce, verifier, expires_at)
      VALUES (${tokenHash}, ${nonce}, ${verifier}, ${expiresAt})
    `;
  });
}

export async function consumeOAuth(tokenHash) {
  await ensureAuthSchema();
  const [state] = await getSql()`
    DELETE FROM aleatur_admin_oauth WHERE token_hash = ${tokenHash} AND expires_at > now()
    RETURNING nonce, verifier
  `;
  return state ?? null;
}

export async function saveSession({ tokenHash, subject, name, csrf, expiresAt }) {
  await ensureAuthSchema();
  await getSql().begin(async (sql) => {
    await sql`DELETE FROM aleatur_admin_sessions WHERE expires_at <= now()`;
    await sql`
      INSERT INTO aleatur_admin_sessions (token_hash, subject, name, csrf_token, expires_at)
      VALUES (${tokenHash}, ${subject}, ${name}, ${csrf}, ${expiresAt})
    `;
  });
}

export async function findSession(tokenHash) {
  const owner = await resolvedOwnerSubject();
  await ensureAuthSchema();
  const [session] = await getSql()`
    SELECT sessions.subject AS sub, sessions.name, sessions.csrf_token AS csrf,
      CASE WHEN sessions.subject = ${owner} THEN 'admin' ELSE access.role END AS role
    FROM aleatur_admin_sessions AS sessions
    LEFT JOIN aleatur_admin_access AS access ON access.subject = sessions.subject
    WHERE sessions.token_hash = ${tokenHash} AND sessions.expires_at > now()
      AND (sessions.subject = ${owner} OR access.role IS NOT NULL)
  `;
  return session ?? null;
}

export async function revokeSession(tokenHash) {
  await ensureAuthSchema();
  await getSql()`DELETE FROM aleatur_admin_sessions WHERE token_hash = ${tokenHash}`;
}
