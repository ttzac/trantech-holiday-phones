"use client";

import { Trash2 } from "lucide-react";
import { startTransition, useActionState, useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { deleteClientAction } from "../actions";

/**
 * Admin-only permanent delete, with the client name typed to confirm. A client that has been in a
 * campaign, been invited or made a request can't be deleted (the server and database refuse too); the
 * dialog says so and points to Archive.
 */
export function DeleteClient({ clientId, name, hasHistory }: { clientId: string; name: string; hasHistory: boolean }) {
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const [state, action, pending] = useActionState(deleteClientAction, undefined);
  const matches = typed.trim() === name.trim();

  function submit() {
    if (!matches || pending) return;
    const fd = new FormData();
    fd.set("id", clientId);
    fd.set("confirmName", typed);
    startTransition(() => action(fd));
  }

  return (
    <>
      <Button variant="danger-soft" size="sm" leadingIcon={<Trash2 aria-hidden />} onPress={() => setOpen(true)}>
        Delete
      </Button>
      <Modal
        isOpen={open}
        onOpenChange={(o) => {
          if (pending) return;
          if (!o) setTyped("");
          setOpen(o);
        }}
        isKeyboardDismissDisabled={pending}
        title={hasHistory ? "This client can't be deleted" : "Delete this client?"}
        footer={(close) =>
          hasHistory ? (
            <Button variant="secondary" onPress={close}>
              Close
            </Button>
          ) : (
            <>
              <Button variant="secondary" onPress={close} isDisabled={pending}>
                Cancel
              </Button>
              <Button variant="danger" isPending={pending} isDisabled={!matches} onPress={submit}>
                Delete client
              </Button>
            </>
          )
        }
      >
        {hasHistory ? (
          <p className="text-base text-fg-secondary">This client has been added to a campaign, and its invitations and requests are kept as a permanent record. Archive the client instead.</p>
        ) : (
          <form
            className="flex flex-col gap-item"
            onSubmit={(e) => {
              e.preventDefault();
              submit();
            }}
          >
            <p className="text-base text-fg-secondary">
              This permanently deletes <strong className="font-medium text-fg">{name}</strong> with its contacts, locations, phone systems and trading hours. It can&rsquo;t be undone. The activity log keeps a record.
            </p>
            <Input label={`Type “${name}” to confirm`} value={typed} onChange={setTyped} autoComplete="off" autoFocus isDisabled={pending} />
            {state?.error && <Alert tone="error" size="sm" title={state.error} />}
          </form>
        )}
      </Modal>
    </>
  );
}
