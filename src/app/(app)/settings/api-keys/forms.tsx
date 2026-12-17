"use client";

import { useActionState, useEffect, useState } from "react";
import { createApiKey, revokeApiKey } from "./actions";
import { ClientMultiSelect } from "../team/client-multi-select";
import { useFormSubmit } from "@/components/use-form-submit";
import { Button } from "@/components/ui/button";
import { ConfirmForm } from "@/components/ui/confirm-dialog";
import { Input, Label, Select } from "@/components/ui/input";

interface ClientOpt {
  id: string;
  name: string;
}

function CopyButton({ text, label }: { text: string; label: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <Button type="button" variant="outline" size="sm" onClick={() => navigator.clipboard.writeText(text).then(() => setCopied(true))}>
      {copied ? "Copied" : label}
    </Button>
  );
}

function NewKey({ name, apiKey, baseUrl }: { name: string; apiKey: string; baseUrl: string }) {
  const curl = `curl -H "Authorization: Bearer ${apiKey}" ${baseUrl}/api/v1/clients`;
  return (
    <div className="flex flex-col gap-2 rounded-lg border border-warning-ink/40 bg-surface-2 p-4 text-sm" role="status">
      <p className="font-medium">Key created: {name}</p>
      <p className="text-warning-ink">Copy it now. You won&apos;t see it again.</p>
      <div className="flex flex-wrap items-center gap-2">
        <code className="max-w-full overflow-x-auto rounded bg-surface px-2 py-1 text-xs ring-1 ring-border">{apiKey}</code>
        <CopyButton text={apiKey} label="Copy key" />
      </div>
      <p className="text-xs text-text-2">Test it:</p>
      <div className="flex flex-wrap items-center gap-2">
        <code className="max-w-full overflow-x-auto rounded bg-surface px-2 py-1 text-xs ring-1 ring-border">{curl}</code>
        <CopyButton text={curl} label="Copy" />
      </div>
      <p className="text-xs text-text-3">Keep it in a server-side environment variable (for example MNX_API_KEY in Vercel), never in browser code.</p>
    </div>
  );
}

export function CreateApiKeyForm({ clients, baseUrl }: { clients: ClientOpt[]; baseUrl: string }) {
  const [state, action, pending] = useActionState(createApiKey, undefined);
  const form = useFormSubmit(action, state?.key);
  const [access, setAccess] = useState<"all" | "selected">("selected");
  const [resetKey, setResetKey] = useState(0);
  useEffect(() => {
    if (state?.key) setResetKey((k) => k + 1);
  }, [state]);
  return (
    <div className="flex flex-col gap-4">
      <form {...form} className="grid gap-3 sm:grid-cols-3">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="key-name">Name</Label>
          <Input id="key-name" name="name" placeholder="Board and Brew dashboard (Vercel)" required maxLength={120} />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="key-access">Client access</Label>
          <Select id="key-access" name="access" value={access} onChange={(e) => setAccess(e.target.value as "all" | "selected")}>
            <option value="selected">Only the clients I choose</option>
            <option value="all">All clients</option>
          </Select>
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="key-expiry">Expires</Label>
          <Select id="key-expiry" name="expiry" defaultValue="never">
            <option value="never">Never</option>
            <option value="90">In 90 days</option>
            <option value="365">In 1 year</option>
          </Select>
        </div>
        {access === "selected" && <ClientMultiSelect key={resetKey} name="clientIds" legend="Clients this key can read" clients={clients} />}
        <div className="flex flex-col gap-2 sm:col-span-3">
          <Button type="submit" disabled={pending} className="self-start">{pending ? "Creating…" : "Create key"}</Button>
          {state?.errors?.map((e) => <p key={e} className="text-sm text-critical-ink" role="alert">{e}</p>)}
        </div>
      </form>
      {state?.key && state.name && <NewKey name={state.name} apiKey={state.key} baseUrl={baseUrl} />}
    </div>
  );
}

export function RevokeApiKeyButton({ keyId, name }: { keyId: string; name: string }) {
  return (
    <ConfirmForm
      action={revokeApiKey.bind(null, keyId)}
      confirm={{ title: `Revoke "${name}"?`, message: "Anything using this key stops getting data right away. This can't be undone; create a new key if you need access again.", confirmLabel: "Revoke key", tone: "destructive" }}
    >
      <Button type="submit" variant="ghost" size="sm" className="text-critical-ink">Revoke</Button>
    </ConfirmForm>
  );
}
