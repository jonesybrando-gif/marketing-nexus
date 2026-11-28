import Link from "next/link";
import { Eye, X } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";

/** Staff previewing a client's Report as the client sees it. Sticks to the top so the way out is always in reach. */
export function ClientPreviewBanner({ clientName, exitHref }: { clientName: string; exitHref: string }) {
  return (
    <div role="status" className="sticky top-12 z-30 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-info-ink/25 bg-info-bg px-4 py-2.5 text-sm text-info-ink md:top-2">
      <Eye className="h-4 w-4 shrink-0" aria-hidden />
      <p className="min-w-0 flex-1 basis-60">
        <span className="font-medium">Previewing as {clientName} sees it</span>
        <span className="max-sm:hidden"> · Same as their login and shared links. Nothing internal is shown.</span>
      </p>
      <Link href={exitHref} scroll={false} className={buttonVariants({ variant: "outline", size: "sm" })}>
        <X className="h-3.5 w-3.5" aria-hidden /> Exit preview
      </Link>
    </div>
  );
}
