"use client";

import { disconnectConnection } from "./actions";
import { Button } from "@/components/ui/button";
import { ConfirmForm } from "@/components/ui/confirm-dialog";

export function DisconnectButton({ connectionId }: { connectionId: string }) {
  return (
    <ConfirmForm
      action={disconnectConnection.bind(null, connectionId)}
      confirm={{ title: "Disconnect this login?", message: "Syncing stops for every account linked through it. Existing data is kept. Other connections made with the same Google, Meta or Microsoft login keep working.", confirmLabel: "Disconnect", tone: "destructive" }}
    >
      <Button type="submit" variant="ghost" size="sm" className="text-critical-ink">Disconnect</Button>
    </ConfirmForm>
  );
}
