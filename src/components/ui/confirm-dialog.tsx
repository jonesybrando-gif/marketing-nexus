"use client";

import { useCallback, useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { AlertTriangle } from "lucide-react";
import { Button } from "./button";
import { useDialog } from "./use-dialog";
import { cn } from "./cn";

export interface ConfirmOptions {
  /** A short question: "Delete this budget?" (1 to 6 words). */
  title: string;
  /** What happens, in one or two sentences. */
  message?: ReactNode;
  /** The confirm button: a verb ("Delete", "Disconnect", "Send"). Defaults to "Confirm". */
  confirmLabel?: string;
  /** "destructive" for actions that delete, disconnect or can't be undone. */
  tone?: "default" | "destructive";
}

/**
 * The app's one confirmation dialog (replaces the browser's confirm()).
 * A modal alertdialog: focus moves to Cancel (the safe choice), Tab is trapped,
 * Escape or Cancel closes it, and focus returns to the button that opened it.
 * Buttons follow the standard order: Cancel (secondary) then the action, right-aligned.
 * Usually reached through useConfirm() or <ConfirmForm>, not rendered directly.
 */
export function ConfirmDialog({ open, title, message, confirmLabel = "Confirm", tone = "default", onConfirm, onCancel }: ConfirmOptions & { open: boolean; onConfirm: () => void; onCancel: () => void }) {
  const panel = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const bodyId = useId();
  useDialog(open, panel, onCancel);
  if (!open || typeof document === "undefined") return null;
  return createPortal(
    <div className="fixed inset-0 z-[60] flex items-end justify-center bg-black/40 p-4 sm:items-center" onMouseDown={(e) => e.target === e.currentTarget && onCancel()}>
      <div ref={panel} role="alertdialog" aria-modal="true" aria-labelledby={titleId} aria-describedby={message ? bodyId : undefined} className="card-frame w-full max-w-md p-5 shadow-lg">
        <div className="flex items-start gap-3">
          {tone === "destructive" && <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-critical-ink" aria-hidden />}
          <div className="min-w-0">
            <h2 id={titleId} className="type-card-title text-text">{title}</h2>
            {message && <div id={bodyId} className="mt-1.5 type-body text-text-2">{message}</div>}
          </div>
        </div>
        <div className="mt-5 flex flex-wrap justify-end gap-2">
          {/* First in the DOM, so it gets focus: cancelling is the safe default. */}
          <Button type="button" variant="outline" onClick={onCancel} className="max-sm:min-h-11 max-sm:flex-1">Cancel</Button>
          <Button type="button" variant={tone === "destructive" ? "destructive" : "default"} onClick={onConfirm} className={cn("max-sm:min-h-11 max-sm:flex-1")}>{confirmLabel}</Button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

/**
 * `const { confirm, dialog } = useConfirm();` then `if (await confirm({ title, message })) …`
 * and render `{dialog}` once in the component.
 */
export function useConfirm() {
  const [state, setState] = useState<(ConfirmOptions & { resolve: (ok: boolean) => void }) | null>(null);
  const confirm = useCallback((opts: ConfirmOptions) => new Promise<boolean>((resolve) => setState({ ...opts, resolve })), []);
  const settle = (ok: boolean) => {
    state?.resolve(ok);
    setState(null);
  };
  const dialog = state ? <ConfirmDialog open {...state} onConfirm={() => settle(true)} onCancel={() => settle(false)} /> : null;
  return { confirm, dialog };
}

/**
 * Confirms a form submission first. Returns an onSubmit handler for the form (it
 * calls `next` after confirming, e.g. useFormSubmit's handler) and the dialog to render.
 * `options` may return null to submit without asking (e.g. nothing to send).
 * After "Confirm" the form is submitted again with the same submit button, so server actions run unchanged.
 */
export function useConfirmedSubmit(options: (form: HTMLFormElement) => ConfirmOptions | null, next?: (e: FormEvent<HTMLFormElement>) => void) {
  const { confirm, dialog } = useConfirm();
  const pass = useRef(false);
  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    if (pass.current) {
      pass.current = false;
      next?.(e);
      return;
    }
    const form = e.currentTarget;
    const opts = options(form);
    if (!opts) {
      next?.(e);
      return;
    }
    e.preventDefault();
    const submitter = (e.nativeEvent as SubmitEvent).submitter as HTMLElement | null;
    void confirm(opts).then((ok) => {
      if (!ok || !form.isConnected) return;
      pass.current = true;
      form.requestSubmit(submitter instanceof HTMLButtonElement || submitter instanceof HTMLInputElement ? submitter : undefined);
    });
  };
  return { onSubmit, dialog };
}

/** A <form> (usually with a server action) that asks first, with the shared dialog. */
export function ConfirmForm({ confirm, children, ...props }: Omit<React.FormHTMLAttributes<HTMLFormElement>, "onSubmit"> & { confirm: ConfirmOptions | ((form: HTMLFormElement) => ConfirmOptions | null) }) {
  const { onSubmit, dialog } = useConfirmedSubmit(typeof confirm === "function" ? confirm : () => confirm);
  return (
    <form {...props} onSubmit={onSubmit}>
      {children}
      {dialog}
    </form>
  );
}

/** "Delete this note? It can't be undone." → title "Delete this note?", message "It can't be undone." (for the older one-string confirmations). */
export function splitQuestion(text: string): { title: string; message?: string } {
  const i = text.indexOf("?");
  if (i < 0 || i === text.length - 1) return { title: text.trim() };
  return { title: text.slice(0, i + 1).trim(), message: text.slice(i + 1).trim() || undefined };
}
