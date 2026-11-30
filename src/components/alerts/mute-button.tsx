"use client";

import { useTransition } from "react";
import { muteAlertType, unmuteAlertType } from "@/app/(app)/alerts/actions";
import { Button } from "@/components/ui/button";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { toast } from "@/components/ui/toast";

/** "Mute for this client" (with a confirm step) or "Unmute" for one alert type. */
export function MuteAlertTypeButton({ clientId, type, typeLabel, muted = false }: { clientId: string; type: string; typeLabel: string; muted?: boolean }) {
  const [pending, start] = useTransition();
  const { confirm, dialog } = useConfirm();
  return (
    <>
    <Button
      type="button"
      variant="ghost"
      size="sm"
      disabled={pending}
      onClick={() => {
        if (muted) return start(() => unmuteAlertType(clientId, type));
        void confirm({ title: `Stop “${typeLabel}” alerts for this client?`, message: "Open ones close, and no new ones (or emails) are sent until you unmute.", confirmLabel: "Mute" }).then((ok) => {
          if (ok) start(async () => {
            await muteAlertType(clientId, type);
            toast(`“${typeLabel}” alerts muted for this client`);
          });
        });
      }}
    >
      {pending ? "Saving…" : muted ? "Unmute" : "Mute for this client"}
    </Button>
    {dialog}
    </>
  );
}
