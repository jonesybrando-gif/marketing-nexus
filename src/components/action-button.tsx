"use client";

import { Button } from "@/components/ui/button";
import { ConfirmForm, splitQuestion } from "@/components/ui/confirm-dialog";

/** A one-button form for a bound server action, with an optional confirmation (the shared dialog; the question is its title). */
export function ActionButton({ action, label, confirm, variant = "outline", disabled, title }: { action: () => Promise<void>; label: string; confirm?: string; variant?: "outline" | "ghost" | "default" | "destructive"; disabled?: boolean; title?: string }) {
  const button = <Button type="submit" variant={variant} size="sm" disabled={disabled} title={title}>{label}</Button>;
  if (!confirm) return <form action={action}>{button}</form>;
  return <ConfirmForm action={action} confirm={{ ...splitQuestion(confirm), confirmLabel: label, tone: /delete|remove/i.test(label) ? "destructive" : "default" }}>{button}</ConfirmForm>;
}
