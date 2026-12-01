/**
 * Translates internal Gemini error signals into clear, actionable messages for the client.
 *
 * IMPORTANT: this NEVER fabricates evaluation data. When Gemini can't be reached or fails,
 * the caller must surface an error to the user instead of inventing a transcript/score.
 *
 * This lives in its own file (separate from server.ts) specifically so it can be unit tested
 * without importing server.ts — importing server.ts directly starts a real Express server.
 */
/**
 * True when the failure happened at the network level (the request never got an HTTP answer from
 * Google): DNS hiccups, dropped/reset connections, timeouts. Node's fetch reports all of them as a
 * bare "fetch failed" with the real reason hidden in `err.cause`. These are almost always
 * temporary, so they are worth retrying — unlike a 400/401/404, which would fail again.
 */
export function isNetworkError(err: any): boolean {
  const msg = String(err?.message || err || "").toLowerCase();
  const code = String(err?.cause?.code || err?.code || "");
  return (
    msg.includes("fetch failed") ||
    msg.includes("terminated") ||
    msg.includes("socket hang up") ||
    msg.includes("network") ||
    /^(ECONNRESET|ECONNREFUSED|ETIMEDOUT|ENOTFOUND|EAI_AGAIN|EPIPE|UND_ERR_.*)$/.test(code)
  );
}

export function friendlyGeminiErrorMessage(err: any): string {
  const raw = err?.message || String(err || "Error desconocido");

  if (isNetworkError(err)) {
    const code = err?.cause?.code ? ` (${err.cause.code})` : "";
    return `No se pudo conectar con Gemini desde el servidor${code}. Suele ser una falla de red temporal: espera unos segundos y pulsa "Reintentar".`;
  }

  if (raw === "AUTH_NO_KEY") {
    return "No hay una clave de API de Gemini configurada en el servidor (GEMINI_API_KEY). Configúrala en las variables de entorno para poder auditar audios.";
  }
  if (raw === "AUTH_INVALID_KEY") {
    return "La clave de API de Gemini configurada en el servidor no es válida o fue rechazada. Verifica la variable GEMINI_API_KEY.";
  }
  if (raw.includes("RESOURCE_EXHAUSTED") || raw.includes("429")) {
    return "Se agotó la cuota disponible de Gemini para procesar este audio. Intenta de nuevo en unos minutos o revisa el plan de la API.";
  }
  if (raw.includes("UNAVAILABLE") || raw.includes("503") || raw.includes("overloaded") || raw.includes("high demand")) {
    return "Gemini está temporalmente saturado y no respondió tras varios reintentos. Intenta de nuevo en unos minutos.";
  }

  return `No se pudo completar el análisis con Gemini: ${raw}`;
}
