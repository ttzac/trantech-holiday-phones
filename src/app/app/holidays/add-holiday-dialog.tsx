"use client";

import { ChevronDown, Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { startTransition, useActionState, useEffect, useState } from "react";
import { Form } from "react-aria-components";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DatePicker } from "@/components/ui/date-picker";
import { Input } from "@/components/ui/input";
import { LinkButton } from "@/components/ui/link-button";
import { Modal } from "@/components/ui/modal";
import { cx } from "@/utils/cx";
import { addHolidayAction } from "./actions";

/**
 * One short form: what it's called, which day, which states. Everything else (region, start time,
 * where the date came from) sits behind "More details", because most additions don't need it.
 * On success it jumps to the new holiday, so there is never any doubt that it worked.
 */
export function AddHolidayDialog({ states, currentState, marks }: { states: readonly string[]; currentState: string; marks: Record<string, string> }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="primary" size="sm" leadingIcon={<Plus aria-hidden />} onPress={() => setOpen(true)}>
        Add a holiday
      </Button>
      <Modal isOpen={open} onOpenChange={setOpen} title="Add a holiday" description="Clients in the states you choose will see it in their portal.">
        {open && <AddForm states={states} currentState={currentState} marks={marks} onClose={() => setOpen(false)} />}
      </Modal>
    </>
  );
}

function AddForm({ states, currentState, marks, onClose }: { states: readonly string[]; currentState: string; marks: Record<string, string>; onClose: () => void }) {
  const router = useRouter();
  const [state, formAction, pending] = useActionState(addHolidayAction, undefined);
  const [chosen, setChosen] = useState<string[]>([currentState]);
  const [more, setMore] = useState(false);

  useEffect(() => {
    if (state?.ok && state.link) {
      onClose();
      router.push(state.link);
    }
  }, [state, onClose, router]);

  const toggle = (j: string, on: boolean) => setChosen((c) => (on ? [...c, j] : c.filter((x) => x !== j)));

  return (
    <Form
      validationErrors={state?.fieldErrors}
      className="flex flex-col gap-group"
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        startTransition(() => formAction(data));
      }}
    >
      <input type="hidden" name="from" value={currentState} />
      <Input label="Name" name="name" isRequired placeholder="Royal Queensland Show" autoFocus />
      <DatePicker label="Date" name="holidayDate" isRequired marks={marks} />
      <fieldset>
        <div className="mb-2 flex items-baseline justify-between gap-3">
          <legend className="text-base font-medium text-fg">Applies in</legend>
          <LinkButton size="sm" onPress={() => setChosen(chosen.length === states.length ? [currentState] : [...states])}>
            {chosen.length === states.length ? "Only " + currentState : "All states"}
          </LinkButton>
        </div>
        <div className="grid grid-cols-4 gap-2">
          {states.map((j) => (
            <Checkbox
              key={j}
              name="jurisdictions"
              value={j}
              isSelected={chosen.includes(j)}
              onChange={(on) => toggle(j, on)}
              className={cx("h-11 justify-center rounded-md px-3 ring-1 ring-inset", chosen.includes(j) ? "bg-accent-soft ring-accent" : "bg-surface ring-line")}
            >
              {j}
            </Checkbox>
          ))}
        </div>
        {chosen.length === 0 && <p className="mt-2 text-sm font-medium text-error-text">Choose at least one state.</p>}
      </fieldset>

      <div className="flex flex-col gap-item">
        <LinkButton size="sm" className="self-start" aria-expanded={more} onPress={() => setMore((m) => !m)}>
          <ChevronDown aria-hidden className={cx("mr-1 size-4 transition-transform duration-200 motion-reduce:transition-none", more && "rotate-180")} />
          More details
        </LinkButton>
        {/* Always in the form (just hidden), so what's typed is kept when the section is closed. */}
        <div className={cx("flex flex-col gap-item", !more && "hidden")}>
          <Input label="Only part of the state?" name="regionalNote" placeholder="Brisbane area only" />
          <Input label="Starts at, for part-day holidays" name="partDayStart" type="time" />
          <Input label="Where the date came from" name="sourceName" placeholder="Added by TranTech staff" />
          <Input label="Link to the source" name="sourceUrl" type="url" placeholder="https://" />
        </div>
      </div>

      {state?.error && <Alert size="sm" tone="error" title={state.error} />}

      <div className="sticky bottom-0 z-10 -mx-5 -mb-4 flex flex-col-reverse gap-2 border-t border-line bg-subtle px-5 py-3 sm:flex-row sm:items-center sm:justify-end sm:gap-item">
        <Button variant="ghost" size="md" onPress={onClose} className="max-sm:w-full">
          Cancel
        </Button>
        <Button type="submit" variant="primary" size="md" isPending={pending} isDisabled={chosen.length === 0} className="max-sm:w-full">
          Add holiday
        </Button>
      </div>
    </Form>
  );
}
