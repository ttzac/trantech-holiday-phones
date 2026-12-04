"use client";

import { useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { Textarea } from "@/components/ui/textarea";
import { clarifyAction } from "@/app/app/requests/actions";
import { useRunAction } from "./use-run-action";

/** Ask the client a question (emails them a link to update the request) or read the one already waiting. */
export function ClientQuestionDialog({ requestId, mode, isOpen, onOpenChange, existingQuestion }: { requestId: string; mode: "ask" | "view"; isOpen: boolean; onOpenChange: (o: boolean) => void; existingQuestion: string | null }) {
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const { run, pending } = useRunAction();
  const viewing = mode === "view";

  async function send() {
    setError(null);
    const res = await run("question", clarifyAction, { id: requestId, message: text });
    if (res?.error) setError(res.error);
    else {
      setText("");
      onOpenChange(false);
    }
  }

  return (
    <Modal
      isOpen={isOpen}
      onOpenChange={(o) => !pending && onOpenChange(o)}
      title={viewing ? "Question for the client" : "Ask the client a question"}
      description={viewing ? "Sent by email with a link to update their request." : "They get an email with a link to update their request. The request waits for their answer."}
      isKeyboardDismissDisabled={pending}
      footer={(close) =>
        viewing ? (
          <Button variant="primary" onPress={close}>
            Close
          </Button>
        ) : (
          <>
            <Button variant="secondary" onPress={close} isDisabled={pending}>
              Cancel
            </Button>
            <Button variant="primary" isPending={pending} isDisabled={text.trim().length < 5} onPress={send}>
              Send question
            </Button>
          </>
        )
      }
    >
      {viewing ? (
        <p className="whitespace-pre-line rounded-sm bg-subtle px-3 py-2 text-base text-fg">{existingQuestion ?? "No question text was recorded."}</p>
      ) : (
        <div className="flex flex-col gap-3">
          <Textarea label="Your question" value={text} onChange={setText} rows={4} isRequired placeholder="e.g. Should the Gold Coast office follow the same hours?" />
          {error && <Alert tone="error" size="sm" title={error} />}
        </div>
      )}
    </Modal>
  );
}
