import { LoginForm } from "./login-form";
import { site } from "@/lib/site";
import { BrandMark } from "@/components/brand-mark";

// Rendered per request so SHOW_DEMO_LOGINS can be toggled without a rebuild.
export const dynamic = "force-dynamic";
export const metadata = { title: "Sign in" };

/** Sample answer shown beside the form: the same Harbor Dental example as the public site. */
function SamplePanel() {
  const rows: { source: string; text: string }[] = [
    { source: "Search Console", text: "Clicks 1,702, down 26%, impressions about the same." },
    { source: "Rankings", text: "“emergency dentist” fell from position 2 to 6 since Oct 12." },
    { source: "Google Ads", text: "Leads 118 vs 131. Cost per lead $50.76, up from $44.20." },
  ];
  return (
    <div className="relative hidden overflow-hidden bg-[#17191c] p-10 text-white lg:flex lg:flex-col lg:justify-between">
      <div aria-hidden className="pointer-events-none absolute -top-32 -right-32 h-96 w-96 rounded-full bg-[#e8792b] opacity-20 blur-3xl" />
      <div className="relative flex items-center gap-2 text-sm font-semibold"><BrandMark className="h-7 w-7" />{site.appName}</div>
      <div className="relative max-w-md">
        <p className="text-xs font-semibold tracking-widest text-[#f6b27f] uppercase">AI-powered marketing intelligence</p>
        <h2 className="mt-3 text-3xl leading-tight font-semibold tracking-tight">Don&rsquo;t just see your results. <span className="text-[#f6b27f]">Know how to grow them.</span></h2>
        <div className="mt-8 rounded-xl border border-white/10 bg-white/5 p-5 backdrop-blur">
          <p className="text-xs text-white/60">Harbor Dental · sample data</p>
          <p className="mt-1 font-medium">Why are new patient leads down this month?</p>
          <ul className="mt-4 space-y-3 text-sm">
            {rows.map((r) => (
              <li key={r.source} className="flex gap-3">
                <span className="mt-0.5 shrink-0 rounded border border-white/15 px-1.5 py-0.5 text-[11px] text-white/70">{r.source}</span>
                <span className="text-white/85">{r.text}</span>
              </li>
            ))}
          </ul>
          <p className="mt-4 border-t border-white/10 pt-4 text-sm"><span className="font-medium text-[#f6b27f]">Next:</span> bid on &ldquo;emergency dentist&rdquo; while organic recovers.</p>
        </div>
      </div>
      <p className="relative text-xs text-white/50">We only read your data. We never change your campaigns, ads or budgets.</p>
    </div>
  );
}

export default function LoginPage() {
  const showDemo = process.env.NODE_ENV !== "production" || process.env.SHOW_DEMO_LOGINS === "1";
  return (
    <main className="grid min-h-screen lg:grid-cols-2">
      <div className="flex items-center justify-center p-6 sm:p-10">
        <div className="w-full max-w-sm">
          <div className="flex items-center gap-2.5 lg:hidden"><BrandMark className="h-8 w-8" /><span className="text-lg font-semibold">{site.appName}</span></div>
          <h1 className="mt-8 text-2xl font-semibold tracking-tight lg:mt-0">Sign in to your workspace</h1>
          <p className="mt-1.5 text-sm text-text-2">Use the email your agency or Marketing Nexus invited.</p>
          <div className="mt-8">
            <LoginForm />
            <p className="mt-5 text-sm"><a href="/forgot-password" className="text-text-2 underline-offset-4 hover:text-text hover:underline">Forgot your password?</a></p>
          </div>
          {showDemo && (
            <div className="mt-8 rounded-lg border border-border bg-surface p-3 text-xs text-text-2">
              <p className="font-medium text-text">Demo logins (password: demo-password)</p>
              <ul className="mt-1 space-y-0.5">
                <li>admin@demo.test — agency administrator</li>
                <li>manager@demo.test — account manager (6 clients)</li>
                <li>client@demo.test — client user (ABC Plumbing, read-only)</li>
              </ul>
            </div>
          )}
        </div>
      </div>
      <SamplePanel />
    </main>
  );
}
