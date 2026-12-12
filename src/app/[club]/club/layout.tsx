import { Toaster } from "@/components/extras/forms";

/** Club extras pages share one message area for list buttons (cancel, remove…). */
export default function ClubExtrasLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      {children}
      <Toaster />
    </>
  );
}
