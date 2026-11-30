import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { BrandMark } from "@/components/brand-mark";

export const metadata = { title: "Page not found" };

/** Any unknown address, and pages someone isn't allowed to see (they 404 so as not to reveal what exists). */
export default function NotFound() {
  return (
    <main className="flex min-h-[70vh] items-center justify-center p-4">
      <div className="w-full max-w-md text-center">
        <BrandMark className="mx-auto h-10 w-10" />
        <p className="mt-6 text-sm font-semibold tracking-widest text-brand-text uppercase">404</p>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight">We couldn&apos;t find that page</h1>
        <p className="mt-3 text-sm text-text-2">
          The address may be mistyped, the page may have moved, or your account may not have access to it. If someone sent you this link, ask them to check it.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <Link href="/clients" className={buttonVariants()}>Go to start page</Link>
          <Link href="/login" className={buttonVariants({ variant: "outline" })}>Sign in</Link>
        </div>
      </div>
    </main>
  );
}
