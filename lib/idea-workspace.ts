export const STARTER_STEPS = ["Find a partner organization", "Pick a pilot location", "Estimate cost"] as const;

export const SUPPORT_ROLES = ["supporter", "helper", "lead"] as const;

export type SupportRole = (typeof SUPPORT_ROLES)[number];

export const SUPPORT_LABELS: Record<SupportRole, string> = {
  supporter: "Just supporting",
  helper: "Can help",
  lead: "Willing to lead",
};

export type IdeaStep = {
  id: number;
  postId: number;
  label: string;
  done: boolean;
  position: number;
  suggested: boolean;
};

export type MindNote = {
  text: string;
  at: string;
};

const CLIENT_KEY = /^[A-Za-z0-9_-]{8,80}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function validClientKey(value: unknown) {
  return typeof value === "string" && CLIENT_KEY.test(value);
}

export function wholeId(value: unknown, max = 2_147_483_647) {
  const number = typeof value === "number" ? value : typeof value === "string" && /^-?\d+$/.test(value) ? Number(value) : Number.NaN;
  if (!Number.isSafeInteger(number) || number < 0 || number > max) return null;
  return number;
}

export function cleanUserId(value: string | null | undefined) {
  if (!value || !UUID.test(value)) return null;
  return value;
}

export function supportRole(value: unknown): SupportRole | null {
  if (value === "supporter" || value === "helper" || value === "lead") return value;
  return null;
}

export function cleanStepLabel(value: unknown): { ok: true; label: string } | { ok: false; error: string } {
  if (typeof value !== "string") return { ok: false, error: "Add a short step." };
  const label = value.replace(/\s+/g, " ").trim();
  if (!label) return { ok: false, error: "Add a short step." };
  if ([...label].length > 140) return { ok: false, error: "Keep the step under 140 characters." };
  return { ok: true, label };
}

export function starterSteps(doneLabel?: string): IdeaStep[] {
  return STARTER_STEPS.map((label, index) => ({
    id: -(index + 1),
    postId: 0,
    label,
    done: label === doneLabel,
    position: index,
    suggested: true,
  }));
}

export function stepsProgress(done: number, total: number) {
  if (total <= 0) return "Nothing on the list yet";
  return `${done} of ${total} done`;
}

export function peopleInLabel(count: number) {
  if (count <= 0) return "No one is in yet";
  if (count === 1) return "1 person in";
  return `${count} people in`;
}

export function meetingTitleForIdea(title: string) {
  const name = title.replace(/\s+/g, " ").trim() || "this idea";
  const prefix = "Talk through: ";
  const max = 140;
  if (prefix.length + [...name].length <= max) return prefix + name;
  const room = max - prefix.length - 1;
  let cut = "";
  for (const char of name) {
    if ([...cut].length >= room) break;
    cut += char;
  }
  return `${prefix}${cut.trim()}…`;
}

export function agendaFromSteps(labels: string[]) {
  const lines = labels.map((label) => label.replace(/\s+/g, " ").trim()).filter(Boolean).slice(0, 12);
  if (!lines.length) return "";
  return lines.map((line) => `• ${line}`).join("\n");
}

export function combineLocal(day: string, time: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !/^\d{2}:\d{2}$/.test(time)) return null;
  const [year, month, date] = day.split("-").map(Number);
  const [hour, minute] = time.split(":").map(Number);
  if (month < 1 || month > 12 || date < 1 || date > 31 || hour > 23 || minute > 59) return null;
  const when = new Date(year, month - 1, date, hour, minute, 0, 0);
  if (when.getFullYear() !== year || when.getMonth() !== month - 1 || when.getDate() !== date) return null;
  return when;
}

export type IdeaMeeting = {
  title: string;
  startsAt: string;
  online: boolean;
  joinUrl: string | null;
  agenda: string | null;
};

export function validateIdeaMeeting(
  input: { title: unknown; startsAt: unknown; online: unknown; joinUrl: unknown; agenda: unknown },
  now = Date.now(),
): { ok: true; meeting: IdeaMeeting } | { ok: false; error: string } {
  if (typeof input.title !== "string") return { ok: false, error: "Add a meeting name." };
  const title = input.title.replace(/\s+/g, " ").trim();
  if (!title) return { ok: false, error: "Add a meeting name." };
  if ([...title].length > 140) return { ok: false, error: "Keep the meeting name under 140 characters." };

  if (typeof input.startsAt !== "string" || !input.startsAt.trim()) return { ok: false, error: "Choose a date and time." };
  const when = new Date(input.startsAt);
  if (Number.isNaN(when.getTime())) return { ok: false, error: "Choose a date and time." };
  if (when.getTime() <= now) return { ok: false, error: "Choose a time that hasn't happened yet." };
  if (when.getTime() > now + 1000 * 60 * 60 * 24 * 366 * 2) return { ok: false, error: "Pick a time within the next two years." };

  const online = input.online === true || input.online === "true" || input.online === 1 || input.online === "1";
  let joinUrl: string | null = null;
  if (typeof input.joinUrl === "string" && input.joinUrl.trim()) {
    try {
      const url = new URL(input.joinUrl.trim());
      if (url.protocol !== "https:" && url.protocol !== "http:") return { ok: false, error: "Use an http or https link." };
      joinUrl = url.toString();
    } catch {
      return { ok: false, error: "That link doesn't look right." };
    }
  }

  let agenda: string | null = null;
  if (typeof input.agenda === "string" && input.agenda.trim()) {
    agenda = input.agenda.trim();
    if ([...agenda].length > 2000) return { ok: false, error: "Keep the agenda shorter." };
  }

  return { ok: true, meeting: { title, startsAt: when.toISOString(), online, joinUrl, agenda } };
}

export function missingRelation(message: string | undefined, name: string) {
  if (!message) return false;
  const text = message.toLowerCase();
  return text.includes(name.toLowerCase()) && (text.includes("does not exist") || text.includes("schema cache") || text.includes("could not find"));
}
