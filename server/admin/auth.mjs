import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { createRemoteJWKSet, jwtVerify } from "jose";
import * as store from "./store.mjs";

const issuer = "https://vercel.com";
const authorizationEndpoint = `${issuer}/oauth/authorize`;
const tokenEndpoint = "https://api.vercel.com/login/oauth/token";
const keySet = createRemoteJWKSet(new URL(`${issuer}/.well-known/jwks`));
const oauthLifetime = 10 * 60;
const sessionLifetime = 8 * 60 * 60;

function authError(message, status = 401) {
  return Object.assign(new Error(message), { status });
}

export function adminOrigin() {
  let url;
  try { url = new URL(process.env.ADMIN_ORIGIN); } catch { throw authError("Falta configurar el dominio del panel.", 503); }
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if ((url.protocol !== "https:" && !(local && url.protocol === "http:")) || url.username || url.password || url.search || url.hash || url.pathname !== "/") {
    throw authError("El dominio del panel es inválido.", 503);
  }
  return url.origin;
}

export function assertAdminHost(req) {
  const host = req.headers?.host;
  const local = typeof host === "string" && /^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/i.test(host);
  if (local && !process.env.ADMIN_ORIGIN && !["production", "preview"].includes(process.env.VERCEL_ENV)) return;
  if (typeof host !== "string" || host.toLowerCase() !== new URL(adminOrigin()).host) {
    throw authError("Página no encontrada.", 404);
  }
}

function configuration() {
  const origin = adminOrigin();
  const clientId = process.env.VERCEL_APP_CLIENT_ID;
  const clientSecret = process.env.VERCEL_APP_CLIENT_SECRET;
  if (!clientId || !clientSecret) throw authError("Falta configurar el ingreso con Vercel.", 503);
  store.ownerSubject();
  return { origin, clientId, clientSecret, callback: `${origin}/api/admin/callback` };
}

function cookieName(kind) {
  return `${adminOrigin().startsWith("https:") ? "__Host-" : ""}aleatur-${kind}`;
}

function setCookie(res, kind, value, maxAge) {
  const secure = adminOrigin().startsWith("https:");
  const cookie = `${cookieName(kind)}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure ? "; Secure" : ""}`;
  const previous = res.getHeader?.("Set-Cookie");
  const cookies = previous ? [].concat(previous) : [];
  res.setHeader("Set-Cookie", [...cookies, cookie]);
}

export function readCookie(req, kind) {
  const cookies = String(req.headers?.cookie ?? "").split(";").map((part) => part.trim());
  if (!cookies.some((part) => part.startsWith(`aleatur-${kind}=`) || part.startsWith(`__Host-aleatur-${kind}=`))) return null;
  const name = cookieName(kind);
  const matches = cookies.filter((part) => part.startsWith(`${name}=`));
  if (matches.length !== 1) return null;
  const token = matches[0].slice(name.length + 1);
  return /^[A-Za-z0-9_-]{43}$/.test(token) ? token : null;
}

export function safeEqual(left, right) {
  if (typeof left !== "string" || typeof right !== "string" || !left || !right) return false;
  const a = Buffer.from(left), b = Buffer.from(right);
  return a.length === b.length && timingSafeEqual(a, b);
}

const hash = (value) => createHash("sha256").update(value).digest("hex");
const random = () => randomBytes(32).toString("base64url");

function noStore(res) {
  res.setHeader("Cache-Control", "private, no-store");
  res.setHeader("Vary", "Cookie");
  res.setHeader("Referrer-Policy", "no-referrer");
}

function json(res, body) {
  noStore(res);
  res.statusCode = 200;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.end(JSON.stringify(body));
}

function redirect(res, location) {
  noStore(res);
  res.statusCode = 303;
  res.setHeader("Location", location);
  res.end();
}

function checkMethod(req, method) {
  if (req.method !== method) throw authError("Método no permitido.", 405);
}

export async function requireActor(req) {
  const token = readCookie(req, "admin");
  if (!token) throw authError("Iniciá sesión con Vercel para continuar.");
  const actor = await store.findSession(hash(token));
  if (!actor) throw authError("La sesión venció o el acceso fue revocado.");
  return actor;
}

export function assertMutation(req, actor) {
  if (!actor || !["admin", "editor"].includes(actor.role)) throw authError("No tenés permiso para editar.", 403);
  if (req.headers?.origin !== adminOrigin() || !safeEqual(req.headers?.["x-csrf-token"], actor.csrf)) {
    throw authError("La solicitud venció. Actualizá el panel y volvé a intentar.", 403);
  }
  const fetchSite = req.headers?.["sec-fetch-site"];
  if (fetchSite && fetchSite !== "same-origin") throw authError("La solicitud debe originarse en el panel.", 403);
}

export async function verifyIdentity(idToken, { clientId, nonce, keys = keySet }) {
  const { payload } = await jwtVerify(idToken, keys, {
    issuer,
    audience: clientId,
    algorithms: ["RS256"],
    requiredClaims: ["iss", "sub", "aud", "exp", "iat", "nonce"],
    maxTokenAge: "10m",
    clockTolerance: 5,
  });
  if (!safeEqual(payload.nonce, nonce) || typeof payload.sub !== "string" || !payload.sub || payload.sub.length > 200) {
    throw authError("Vercel no pudo validar esta sesión.");
  }
  return { sub: payload.sub, name: String(payload.name || payload.preferred_username || "Cuenta de Vercel").slice(0, 160) };
}

export async function bootstrapOwner(identity, accessToken, { fetchUser = fetch, bind = store.bindOwnerSubject } = {}) {
  const accountId = store.ownerAccountId();
  if (!accountId || process.env.ALEATUR_ADMIN_OWNER_SUB?.trim()) return false;
  if (identity.sub === accountId) {
    await bind(identity.sub, accountId);
    return true;
  }
  if (typeof accessToken !== "string" || !accessToken) return false;
  const response = await fetchUser("https://api.vercel.com/v2/user", {
    headers: { Authorization: `Bearer ${accessToken}` }, signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) return false;
  const account = await response.json();
  if (account?.user?.id !== accountId) return false;
  await bind(identity.sub, accountId);
  return true;
}

async function login(req, res) {
  checkMethod(req, "GET");
  const config = configuration();
  const state = random(), nonce = random(), verifier = random();
  await store.saveOAuth({ tokenHash: hash(state), nonce, verifier, expiresAt: new Date(Date.now() + oauthLifetime * 1000) });
  setCookie(res, "oauth", state, oauthLifetime);
  const parameters = new URLSearchParams({
    client_id: config.clientId,
    redirect_uri: config.callback,
    response_type: "code",
    scope: "openid profile",
    state,
    nonce,
    code_challenge: createHash("sha256").update(verifier).digest("base64url"),
    code_challenge_method: "S256",
  });
  redirect(res, `${authorizationEndpoint}?${parameters}`);
}

async function callback(req, res) {
  checkMethod(req, "GET");
  const config = configuration();
  const query = new URL(req.url, config.origin).searchParams;
  const cookieState = readCookie(req, "oauth");
  setCookie(res, "oauth", "", 0);
  if (!safeEqual(query.get("state"), cookieState)) throw authError("La solicitud de ingreso venció. Volvé a iniciar sesión.");
  const state = await store.consumeOAuth(hash(cookieState));
  if (!state || query.has("error") || !query.get("code") || query.getAll("code").length !== 1 || query.getAll("state").length !== 1) {
    throw authError("No se completó el ingreso con Vercel.");
  }
  if (query.has("iss") && query.get("iss") !== issuer) throw authError("El proveedor de identidad es inválido.");
  const response = await fetch(tokenEndpoint, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "authorization_code", client_id: config.clientId, client_secret: config.clientSecret,
      code: query.get("code"), code_verifier: state.verifier, redirect_uri: config.callback,
    }),
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) throw authError("Vercel no pudo completar el ingreso. Volvé a intentar.");
  const tokens = await response.json();
  const identity = await verifyIdentity(tokens.id_token, { clientId: config.clientId, nonce: state.nonce });
  await bootstrapOwner(identity, tokens.access_token);
  const role = await store.getRole(identity.sub);
  if (!role) throw Object.assign(authError("Esta cuenta de Vercel todavía no tiene acceso a Aleatur.", 403), { verifiedSubject: identity.sub });
  const oldSession = readCookie(req, "admin");
  if (oldSession) await store.revokeSession(hash(oldSession));
  const token = random(), csrf = random();
  await store.saveSession({ tokenHash: hash(token), subject: identity.sub, name: identity.name, csrf, expiresAt: new Date(Date.now() + sessionLifetime * 1000) });
  setCookie(res, "admin", token, sessionLifetime);
  redirect(res, `${config.origin}/admin`);
}

export async function handleAuth(action, req, res) {
  if (!["login", "callback", "logout", "session"].includes(action)) return false;
  noStore(res);
  if (action === "login") await login(req, res);
  if (action === "callback") {
    try { await callback(req, res); }
    catch (error) {
      if (error.status === 503) throw error;
      const subjectFragment = error.status === 403 && typeof error.verifiedSubject === "string" ? `#sub=${encodeURIComponent(error.verifiedSubject)}` : "";
      redirect(res, `${adminOrigin()}/admin?auth_error=${error.status === 403 ? "access_denied" : "authentication_failed"}${subjectFragment}`);
    }
  }
  if (action === "session") {
    checkMethod(req, "GET");
    if (!readCookie(req, "admin")) json(res, { user: null, csrf: null });
    else {
      let actor;
      try { actor = await requireActor(req); }
      catch (error) { if (error.status !== 401) throw error; }
      if (!actor) setCookie(res, "admin", "", 0);
      json(res, { user: actor ? { sub: actor.sub, name: actor.name, role: actor.role } : null, csrf: actor?.csrf ?? null });
    }
  }
  if (action === "logout") {
    checkMethod(req, "POST");
    const actor = await requireActor(req);
    assertMutation(req, actor);
    await store.revokeSession(hash(readCookie(req, "admin")));
    setCookie(res, "admin", "", 0);
    json(res, { user: null, csrf: null });
  }
  return true;
}
