// Membership applications: settings, document checks and sponsor matching. Pure functions only.

export type MembershipSettings = {
  open: boolean; // the public apply page takes applications
  requiredDocs: string[]; // documents every applicant must upload
  intro: string; // shown at the top of the apply page
};

export const DEFAULT_MEMBERSHIP: MembershipSettings = {
  open: true,
  requiredDocs: ["Passport size photo", "Photo ID (Aadhaar, PAN or passport)", "Address proof"],
  intro: "",
};

export function normalizeMembership(raw: unknown): MembershipSettings {
  const m = (raw && typeof raw === "object" ? raw : {}) as Partial<MembershipSettings>;
  return {
    ...DEFAULT_MEMBERSHIP,
    ...m,
    requiredDocs: Array.isArray(m.requiredDocs) ? m.requiredDocs.map(String).filter(Boolean) : DEFAULT_MEMBERSHIP.requiredDocs,
  };
}

export const MAX_DOC_BYTES = 2 * 1024 * 1024;

/** What a file really is, from its first bytes (never trust the browser's file type). */
export function sniffType(bytes: Uint8Array): "application/pdf" | "image/jpeg" | "image/png" | null {
  if (bytes.length >= 5 && String.fromCharCode(...bytes.slice(0, 5)) === "%PDF-") return "application/pdf";
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (bytes.length >= 8 && [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((b, i) => bytes[i] === b)) return "image/png";
  return null;
}

export function checkDocument(label: string, size: number, bytes: Uint8Array): string | null {
  if (!size) return `Please upload: ${label}.`;
  if (size > MAX_DOC_BYTES) return `${label} is too big. Each file can be up to 2 MB.`;
  if (!sniffType(bytes)) return `${label} must be a PDF, JPG or PNG file.`;
  return null;
}

const words = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 2);

/** The name the applicant typed fits the member's name: at least one whole word in common. */
export function namesMatch(typed: string, actual: string): boolean {
  const a = new Set(words(actual));
  return words(typed).some((w) => a.has(w));
}

export type AppStatus = "sponsors" | "committee" | "approved" | "declined";

export function statusText(a: { status: AppStatus; proposer_status: string; seconder_status: string }): string {
  if (a.status === "approved") return "Approved";
  if (a.status === "declined") return "Not approved";
  if (a.status === "committee") return "With the committee";
  const waiting = [a.proposer_status === "pending" && "proposer", a.seconder_status === "pending" && "seconder"].filter(Boolean);
  return waiting.length ? `Waiting for your ${waiting.join(" and ")}` : "With the committee";
}

/** After a sponsor answers: who still has to act. */
export function nextStatus(proposer: string, seconder: string): AppStatus {
  if (proposer === "declined" || seconder === "declined") return "declined";
  if (proposer === "approved" && seconder === "approved") return "committee";
  return "sponsors";
}
