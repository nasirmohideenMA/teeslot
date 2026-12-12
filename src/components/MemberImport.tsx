"use client";

import { useActionState } from "react";
import { importMembers } from "@/lib/actions";
import { Message } from "./Message";

export default function MemberImport({ slug }: { slug: string }) {
  const [state, action, pending] = useActionState(importMembers.bind(null, slug), undefined);
  return (
    <form action={action} className="card mt-3 space-y-2 p-4">
      <label className="label" htmlFor="list">Add or update members</label>
      <textarea
        id="list"
        name="list"
        rows={5}
        className="input font-mono text-sm"
        placeholder={"Name, Mobile, Category, Role, Family of, Joined\nRavi Shetty, 9845012345, Life Member\nMeera Shetty, 9845012346, Life Member, member, 9845012345, 01/06/2015\nDesk Staff, 9845000000, Staff, staff"}
      />
      <p className="text-xs text-neutral-500">
        Paste from Excel or type one per line. Optional columns: role (&quot;staff&quot; or &quot;admin&quot; for desk staff and
        the secretary), the family head&apos;s mobile for a spouse or child (they share one bill), and the joining date.
        Existing numbers are updated; nobody is removed.
      </p>
      <Message state={state} />
      <button className="btn" disabled={pending}>{pending ? "Saving…" : "Save members"}</button>
    </form>
  );
}
