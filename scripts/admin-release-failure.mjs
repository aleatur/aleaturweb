const id = process.env.ALEATUR_RELEASE_ID;
const origin = process.env.ADMIN_ORIGIN;
const secret = process.env.ALEATUR_JOB_SECRET;

if (/^[a-f0-9-]{36}$/i.test(id ?? "") && origin && secret) {
  try {
    const url = new URL(`/api/admin?action=job&id=${encodeURIComponent(id)}`, origin);
    if (url.protocol !== "https:") throw new Error("Invalid administration origin");
    const response = await fetch(url, {
      method: "POST",
      headers: { Authorization: `Bearer ${secret}`, "Content-Type": "application/json" },
      body: JSON.stringify({ status: "failed", error: "La tarea de publicación se interrumpió. Podés reintentar desde el panel." }),
      signal: AbortSignal.timeout(20000),
    });
    if (!response.ok) throw new Error("Callback unavailable");
  } catch {
    console.error("The panel could not be notified. The publication remains recoverable from its history.");
    process.exitCode = 1;
  }
}
