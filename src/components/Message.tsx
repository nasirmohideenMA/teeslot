import type { FormState } from "@/lib/actions";

export function Message({ state }: { state: FormState }) {
  if (state?.error) return <p role="alert" className="note-error">{state.error}</p>;
  if (state?.ok) return <p role="status" className="note-ok">{state.ok}</p>;
  return null;
}
