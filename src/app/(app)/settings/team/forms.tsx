"use client";

import { useActionState, useEffect, useId, useState, useTransition } from "react";
import { cancelInvitation, inviteUser, sendAccessLink, setUserActive, updateUser, type TeamState } from "./actions";
import { ClientMultiSelect } from "./client-multi-select";
import { useFormSubmit } from "@/components/use-form-submit";
import { Button } from "@/components/ui/button";
import { useConfirm, type ConfirmOptions } from "@/components/ui/confirm-dialog";
import { Input, Label, Select } from "@/components/ui/input";
import { ROLE_LABEL } from "@/lib/team-policy";
import type { Role } from "@/lib/access";

interface ClientOpt {
  id: string;
  name: string;
}

function Result({ state }: { state: TeamState }) {
  const [copied, setCopied] = useState(false);
  if (!state) return null;
  return (
    <div className="flex flex-col gap-1 text-sm" role="status">
      {state.ok && <p className="text-good-ink">{state.ok}</p>}
      {state.link && (
        <div className="flex flex-wrap items-center gap-2">
          <code className="max-w-full overflow-x-auto rounded bg-surface-2 px-2 py-1 text-xs ring-1 ring-border">{state.link}</code>
          <Button type="button" variant="outline" size="sm" onClick={() => navigator.clipboard.writeText(state.link!).then(() => setCopied(true))}>
            {copied ? "Copied" : "Copy link"}
          </Button>
        </div>
      )}
      {state.errors?.map((e) => <p key={e} className="text-critical-ink" role="alert">{e}</p>)}
    </div>
  );
}

function RoleFields({ role, setRole, clients, clientId, assigned }: { role: Role; setRole: (r: Role) => void; clients: ClientOpt[]; clientId?: string | null; assigned?: string[] }) {
  const id = useId();
  return (
    <>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`${id}-role`}>Role</Label>
        <Select id={`${id}-role`} name="role" value={role} onChange={(e) => setRole(e.target.value as Role)}>
          {(Object.keys(ROLE_LABEL) as Role[]).map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
        </Select>
      </div>
      {role === "CLIENT_USER" && (
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`${id}-client`}>Client they can view</Label>
          <Select id={`${id}-client`} name="clientId" defaultValue={clientId ?? ""} required>
            <option value="" disabled>Choose…</option>
            {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </Select>
        </div>
      )}
      {role === "ACCOUNT_MANAGER" && <ClientMultiSelect name="clientIds" legend="Assigned clients" clients={clients} defaultSelected={assigned} />}
      {role === "AGENCY_ADMIN" && <p className="text-xs text-text-3 sm:col-span-2">Administrators see every client and manage integrations, budgets, settings and the team.</p>}
    </>
  );
}

export function InviteForm({ clients }: { clients: ClientOpt[] }) {
  const [state, action, pending] = useActionState(inviteUser, undefined);
  const form = useFormSubmit(action, state?.ok && state);
  const [role, setRole] = useState<Role>("ACCOUNT_MANAGER");
  // The client picker keeps its selection in state, so remount it after a successful invite.
  const [resetKey, setResetKey] = useState(0);
  useEffect(() => {
    if (state?.ok && !state.errors?.length) setResetKey((k) => k + 1);
  }, [state]);
  return (
    <form {...form} className="grid gap-3 sm:grid-cols-4">
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="inv-name">Name</Label>
        <Input id="inv-name" name="name" required />
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="inv-email">Email</Label>
        <Input id="inv-email" name="email" type="email" required />
      </div>
      <RoleFields key={resetKey} role={role} setRole={setRole} clients={clients} />
      <div className="flex flex-col gap-2 sm:col-span-4">
        <Button type="submit" disabled={pending} className="self-start">{pending ? "Inviting…" : "Send invitation"}</Button>
        <Result state={state} />
      </div>
    </form>
  );
}

export function EditUserForm({ user, clients }: { user: { id: string; role: Role; clientId: string | null; assigned: string[] }; clients: ClientOpt[] }) {
  const [state, action, pending] = useActionState(updateUser, undefined);
  const form = useFormSubmit(action);
  const [role, setRole] = useState<Role>(user.role);
  return (
    <form {...form} className="grid gap-3 sm:grid-cols-2">
      <input type="hidden" name="userId" value={user.id} />
      <RoleFields role={role} setRole={setRole} clients={clients} clientId={user.clientId} assigned={user.assigned} />
      <div className="flex flex-col gap-2 sm:col-span-2">
        <Button type="submit" size="sm" disabled={pending} className="self-start">{pending ? "Saving…" : "Save access"}</Button>
        <Result state={state} />
      </div>
    </form>
  );
}

export function UserActions({ userId, active, invited, cancelable = false, isSelf }: { userId: string; active: boolean; invited: boolean; cancelable?: boolean; isSelf: boolean }) {
  const [state, setState] = useState<TeamState>(undefined);
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<TeamState>) => start(async () => setState(await fn()));
  const { confirm, dialog } = useConfirm();
  const ask = (opts: ConfirmOptions, fn: () => Promise<TeamState>) => void confirm(opts).then((ok) => ok && run(fn));
  return (
    <div className="flex flex-col gap-2">
      {dialog}
      <div className="flex flex-wrap gap-2">
        {active && (
          <Button type="button" variant="outline" size="sm" disabled={pending} onClick={() => run(() => sendAccessLink(userId))}>
            {invited ? "Resend invitation" : "Send password reset"}
          </Button>
        )}
        {cancelable && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="text-critical-ink"
            disabled={pending}
            onClick={() => ask({ title: "Cancel this invitation?", message: "Their invite link stops working and they are removed from the team.", confirmLabel: "Cancel invitation", tone: "destructive" }, () => cancelInvitation(userId))}
          >
            Cancel invitation
          </Button>
        )}
        {!isSelf &&
          !cancelable &&
          (active ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="text-critical-ink"
              disabled={pending}
              onClick={() => ask({ title: "Deactivate this user?", message: "They are signed out immediately and can't sign in until reactivated.", confirmLabel: "Deactivate", tone: "destructive" }, () => setUserActive(userId, false))}
            >
              Deactivate
            </Button>
          ) : (
            <Button type="button" variant="outline" size="sm" disabled={pending} onClick={() => run(() => setUserActive(userId, true))}>Reactivate</Button>
          ))}
      </div>
      <Result state={state} />
    </div>
  );
}
