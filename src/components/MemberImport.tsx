"use client";

import { useActionState } from "react";
import { importMembers } from "@/lib/actions";
import { Message } from "./Message";

export default function MemberImport({ slug }: { slug: string }) {
  const [state, action, pending] = useActionState(importMembers.bind(null, slug), undefined);
  return (
    <form action={action} className="space-y-2">
      <label className="label" htmlFor="list">Paste from Excel, one per line</label>
      <textarea
        id="list"
        name="list"
        rows={5}
        className="input font-mono text-sm"
        placeholder={"Name, Mobile, Category, Role, Family of, Joined\nRavi Shetty, 9845012345, Life Member\nMeera Shetty, 9845012346, Life Member, member, 9845012345, 01/06/2015\nDesk Staff, 9845000000, Staff, staff"}
      />
      <p className="text-xs text-neutral-500">
        Columns: name, mobile, category, then optional role (staff/admin), family head&apos;s mobile, joining date. Existing
        numbers are updated; nobody is removed.
      </p>
      <Message state={state} />
      <button className="btn w-full sm:w-auto" disabled={pending}>{pending ? "Saving…" : "Save members"}</button>
    </form>
  );
}
