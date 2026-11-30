import type { FormState } from "@/lib/actions";

export function Message({ state }: { state: FormState }) {
  if (state?.error) return <p className="rounded-lg bg-red-50 p-2 text-sm text-red-700">{state.error}</p>;
  if (state?.ok) return <p className="rounded-lg bg-green-50 p-2 text-sm text-green-800">{state.ok}</p>;
  return null;
}
