const TURNSTILE_VERIFY_URL =
  "https://challenges.cloudflare.com/turnstile/v0/siteverify";

/**
 * Returns true if Cloudflare Turnstile verification is configured on the server.
 */
export function isTurnstileEnabled() {
  return Boolean(String(process.env.TURNSTILE_SECRET_KEY || "").trim());
}

/**
 * Verify a Cloudflare Turnstile token against Cloudflare's siteverify API.
 * Throws an Error with HTTP `.status` on invalid/missing token when enabled.
 */
export async function verifyTurnstileToken({ token, remoteIp } = {}) {
  const secret = String(process.env.TURNSTILE_SECRET_KEY || "").trim();

  if (!secret) {
    if (process.env.NODE_ENV !== "production") {
      console.warn(
        "[turnstile] TURNSTILE_SECRET_KEY is not set; skipping verification in development.",
      );
    }
    return { ok: true, skipped: true };
  }

  const responseToken = String(token || "").trim();
  if (!responseToken) {
    const err = new Error("Please complete the \"I am not a robot\" check.");
    err.status = 400;
    throw err;
  }

  const formData = new URLSearchParams();
  formData.set("secret", secret);
  formData.set("response", responseToken);
  if (remoteIp && remoteIp !== "unknown") {
    formData.set("remoteip", String(remoteIp));
  }

  let data;
  try {
    const res = await fetch(TURNSTILE_VERIFY_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: formData.toString(),
    });
    data = await res.json();
  } catch {
    const err = new Error("Could not verify security check. Please try again.");
    err.status = 502;
    throw err;
  }

  if (!data?.success) {
    const err = new Error(
      "Security check failed or expired. Please verify again.",
    );
    err.status = 403;
    throw err;
  }

  return { ok: true, skipped: false, hostname: data.hostname || null };
}
