import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { EXPLORER_URL } from "@/lib/site";

export const metadata: Metadata = { title: "Receipt", robots: { index: false }, openGraph: { title: "Receipt" }, twitter: { title: "Receipt" } };

/** What a receipt in a text opens. A chat shows a card for a link, and this one says Receipt before it goes on to where the payment is. */
export default async function Receipt({ params }: { params: Promise<{ tx: string }> }) {
  const { tx } = await params;
  if (!/^[0-9a-f]{64}$/.test(tx)) notFound();
  const at = EXPLORER_URL + tx;
  return (
    <main className="grid min-h-dvh place-content-center">
      <meta httpEquiv="refresh" content={`0;url=${at}`} />
      <a href={at} className="press text-[17px] font-bold text-ink">Receipt</a>
    </main>
  );
}
