"use client";

import { startTransition, useEffect, useRef, type FormEvent } from "react";
import type { FormState } from "@/lib/actions";

/**
 * Submit a form to a useActionState action without React clearing every field afterwards,
 * so a member who gets "please check your mobile number" does not have to fill it all in again.
 * The form is cleared only after a successful save.
 */
export function useKeptForm(state: FormState, action: (form: FormData) => void) {
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state?.ok) ref.current?.reset();
  }, [state]);
  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const submitter = (e.nativeEvent as SubmitEvent).submitter as HTMLElement | null;
    const form = new FormData(e.currentTarget, submitter);
    startTransition(() => action(form));
  };
  return { ref, onSubmit };
}
