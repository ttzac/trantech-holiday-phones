"use client";

import { Building2, Ban, Ellipsis, FileText, Link2, RotateCcw } from "lucide-react";
import { useState } from "react";
import { cancelAction, reopenAction } from "@/app/app/requests/actions";
import { IconButton } from "@/components/ui/icon-button";
import { Menu, MenuItem, MenuSeparator, MenuTrigger } from "@/components/ui/menu";
import { ConfirmActionDialog } from "./confirm-action-dialog";
import { useToast } from "./shared";
import { useRunAction } from "./use-run-action";

/** Everything occasional: copy, jump to the client, and the admin operations (cancel, reopen) — never permanent forms. */
export function RequestOverflowMenu({
  requestId,
  clientId,
  brief,
  canOperate,
  isClosed,
  canCancel,
}: {
  requestId: string;
  clientId: string;
  brief: string;
  canOperate: boolean;
  isClosed: boolean;
  canCancel: boolean;
}) {
  const toast = useToast();
  const { run } = useRunAction();
  const [dialog, setDialog] = useState<"cancel" | "reopen" | null>(null);

  async function copy(text: string, what: string) {
    try {
      await navigator.clipboard.writeText(text);
      toast.show("success", `${what} copied.`);
    } catch {
      toast.show("error", "Couldn't copy. Select the text and copy it by hand.");
    }
  }

  return (
    <>
      <MenuTrigger>
        <IconButton variant="secondary" size="sm" aria-label="More actions">
          <Ellipsis />
        </IconButton>
        <Menu
          onAction={(key) => {
            if (key === "link") void copy(window.location.origin + `/app/requests/${requestId}`, "Link");
            else if (key === "brief") void copy(brief, "Setup brief");
            else if (key === "cancel") setDialog("cancel");
            else if (key === "reopen") setDialog("reopen");
          }}
        >
          <MenuItem id="link" icon={<Link2 />}>
            Copy link to request
          </MenuItem>
          {brief ? (
            <MenuItem id="brief" icon={<FileText />}>
              Copy setup brief
            </MenuItem>
          ) : null}
          <MenuItem id="client" href={`/app/clients/${clientId}`} icon={<Building2 />} textValue="Open client record">
            Open client record
          </MenuItem>
          {canOperate && (isClosed || canCancel) ? <MenuSeparator /> : null}
          {canOperate && isClosed ? (
            <MenuItem id="reopen" icon={<RotateCcw />}>
              Reopen request
            </MenuItem>
          ) : null}
          {canOperate && !isClosed && canCancel ? (
            <MenuItem id="cancel" icon={<Ban />} danger>
              Cancel request
            </MenuItem>
          ) : null}
        </Menu>
      </MenuTrigger>

      <ConfirmActionDialog
        isOpen={dialog === "cancel"}
        onOpenChange={(o) => !o && setDialog(null)}
        title="Cancel this request?"
        description="It stays in history and can be reopened later."
        confirmLabel="Cancel request"
        tone="danger"
        reason={{ label: "Reason (optional, recorded in history)" }}
        onConfirm={async (reason) => (await run("cancel", cancelAction, { id: requestId, reason }))?.error ?? null}
      />
      <ConfirmActionDialog
        isOpen={dialog === "reopen"}
        onOpenChange={(o) => !o && setDialog(null)}
        title="Reopen this request?"
        description="It goes back into the workflow. Say why so the history makes sense."
        confirmLabel="Reopen request"
        reason={{ label: "Reason for reopening", required: true, placeholder: "e.g. The client changed their hours" }}
        onConfirm={async (reason) => (await run("reopen", reopenAction, { id: requestId, reason }))?.error ?? null}
      />
    </>
  );
}
