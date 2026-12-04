import type { ReactNode } from "react";
import { TranTechLogo } from "@/components/brand/logo";
import { Card, CardBody } from "@/components/ui/card";

export function AuthCard({ title, description, children, footer }: { title: string; description?: ReactNode; children: ReactNode; footer?: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center bg-app px-4 py-12">
      <div className="w-full max-w-[400px]">
        <TranTechLogo className="mb-8 h-10 w-auto" />
        <Card>
          <CardBody className="p-6 sm:p-8">
            <h1 className="text-xl font-semibold text-fg">{title}</h1>
            {description && <p className="mt-1.5 text-base text-fg-secondary">{description}</p>}
            <div className="mt-6">{children}</div>
          </CardBody>
        </Card>
        {footer && <div className="mt-6 text-center text-base text-fg-secondary">{footer}</div>}
      </div>
    </div>
  );
}
