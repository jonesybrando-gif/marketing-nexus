"use client";

import { useActionState } from "react";
import { saveBranding } from "./actions";
import { useFormSubmit } from "@/components/use-form-submit";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { BrandingFields, type BrandingValues } from "./branding-fields";

export function SaveStatus({ state }: { state: { ok?: string; errors?: string[] } | undefined }) {
  return (
    <>
      {state?.ok && <p className="text-sm text-good-ink" role="status">{state.ok}</p>}
      {state?.errors?.map((e) => <p key={e} className="text-sm text-critical-ink" role="alert">{e}</p>)}
    </>
  );
}

/** Settings › Branding: the agency's white-label name, color, logo and report text. */
export function BrandingForm({ values }: { values: BrandingValues }) {
  const [state, action, pending] = useActionState(saveBranding, undefined);
  const form = useFormSubmit(action);
  return (
    <form {...form} className="flex flex-col gap-5">
      <Card>
        <CardHeader>
          <CardTitle>White-label branding</CardTitle>
          <CardDescription>Shown in the app, the client portal, shared report links and PDF reports.</CardDescription>
        </CardHeader>
        <CardContent>
          <BrandingFields values={values} />
        </CardContent>
      </Card>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={pending}>{pending ? "Saving…" : "Save branding"}</Button>
        <SaveStatus state={state} />
      </div>
    </form>
  );
}
