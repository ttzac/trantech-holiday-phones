"use client";

import { Play } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { useGuidance } from "./guidance-provider";

/**
 * Getting started, inside the one Help & support page. Replaying the guide never touches the saved
 * hint preference; the switch is the only thing that changes it.
 */
export function HelpAndSupportGuideControls() {
  const { enabled, setEnabled, startTour } = useGuidance();
  const [error, setError] = useState(false);
  return (
    <section data-tour="help-and-support" aria-labelledby="help-getting-started">
      <h2 id="help-getting-started" className="text-lg font-medium">Getting started</h2>
      <div className="mt-3 flex flex-col items-start gap-5">
        <Button variant="secondary" size="lg" leadingIcon={<Play aria-hidden />} onPress={startTour}>Replay interactive guide</Button>
        <div>
          <Switch isSelected={enabled} onChange={(on) => void setEnabled(on).then((ok) => setError(!ok))}>Show helpful hints</Switch>
          <p className="mt-1.5 max-w-[48ch] text-sm text-fg-secondary">We&apos;ll show helpful hints each time you visit. You can hide them whenever you like.</p>
          {error && <p role="alert" className="mt-1.5 text-sm font-medium text-error-text">We couldn&apos;t save that. Please try again.</p>}
        </div>
      </div>
    </section>
  );
}
