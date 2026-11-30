"use client";

import { Button } from "@/components/ui/button";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { toast } from "@/components/ui/toast";

/** /dev/design: the shared confirmation dialog and success toast. */
export function InteractionDemo() {
  const { confirm, dialog } = useConfirm();
  return (
    <div className="flex flex-wrap items-center gap-3">
      <Button
        type="button"
        variant="outline"
        onClick={() => void confirm({ title: "Delete this budget?", message: "It and its revision history are deleted. This cannot be undone.", confirmLabel: "Delete", tone: "destructive" }).then((ok) => ok && toast("Budget deleted (demo)"))}
      >
        Confirmation dialog
      </Button>
      <Button type="button" variant="outline" onClick={() => toast("Saved (demo)")}>Success toast</Button>
      {dialog}
    </div>
  );
}
