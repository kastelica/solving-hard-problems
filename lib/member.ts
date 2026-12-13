export type MemberRole = "member" | "admin";

export type Viewer = {
  id: string;
  email: string;
  displayName: string;
  handle: string | null;
  bio: string | null;
  city: string | null;
  skills: string | null;
  website: string | null;
  role: MemberRole;
};

export function safeNext(value: string | null | undefined, fallback: string) {
  if (!value || !value.startsWith("/") || value.startsWith("//") || value.includes("://") || value.includes("\\")) return fallback;
  return value;
}

export function firstName(displayName: string, email = "") {
  const trimmed = displayName.trim();
  const source = trimmed && !trimmed.includes("@") ? trimmed : email;
  const token = source.split("@")[0]?.split(/\s+/)[0]?.replace(/[._-]+/g, " ").trim();
  if (!token) return "";
  return token.charAt(0).toUpperCase() + token.slice(1);
}

export function initials(displayName: string, email = "") {
  const name = displayName.trim();
  if (name && !name.includes("@")) {
    const parts = name.split(/\s+/).slice(0, 2);
    return parts.map((part) => part.charAt(0).toUpperCase()).join("") || "•";
  }
  return (email.charAt(0) || "•").toUpperCase();
}

export function normalizeHandle(value: string) {
  return value.trim().toLowerCase().replace(/^@/, "").replace(/[^a-z0-9-]/g, "");
}

export function validHandle(value: string) {
  return /^[a-z0-9][a-z0-9-]{1,30}$/.test(value);
}
