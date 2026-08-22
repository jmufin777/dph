export function hostnameFromHeader(hostHeader: string | null | undefined) {
  return (hostHeader ?? "").split(",")[0].trim().split(":")[0].toLowerCase();
}

export function appHostname() {
  const raw = process.env.APP_URL || process.env.AUTH_URL || "https://dph.db3000.cz";
  try {
    return new URL(raw).hostname.toLowerCase();
  } catch {
    return "dph.db3000.cz";
  }
}

export function extraAuthHosts() {
  return (process.env.AUTH_HOSTS ?? "")
    .split(",")
    .map((h) => h.trim().toLowerCase())
    .filter(Boolean);
}

export function hostRequiresAuth(hostHeader: string | null | undefined) {
  const host = hostnameFromHeader(hostHeader);
  if (!host || host === "localhost" || host === "127.0.0.1" || host === "0.0.0.0") {
    return false;
  }
  if (host.endsWith(".local") || host.endsWith(".localhost")) return false;
  return host === appHostname() || extraAuthHosts().includes(host);
}

export function adminEmails() {
  return (process.env.AUTH_ADMIN_EMAILS ?? "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
}

export function isAdminEmail(email: string | null | undefined) {
  if (!email) return false;
  return adminEmails().includes(email.trim().toLowerCase());
}

export function devEmail() {
  return (process.env.DEV_EMAIL ?? "jmufin777@gmail.com").trim().toLowerCase();
}

export function magicSeconds() {
  const n = Number(process.env.MAGIC_VALID ?? 86400);
  return Number.isFinite(n) && n > 60 ? n : 86400;
}

export function appPublicUrl() {
  return (process.env.APP_URL || process.env.AUTH_URL || "https://dph.db3000.cz").replace(/\/$/, "");
}
