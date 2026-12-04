import type { ReactNode } from "react";
import { cx } from "@/utils/cx";
import { Card, CardBody, CardHeader } from "./card";

/**
 * A Vantu card: subtle shell, optional header, white body.
 * Pass `flush` when the body holds a table or list that should reach the edges.
 */
export function Panel({ title, description, actions, children, className, bodyClassName, flush }: { title?: ReactNode; description?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string; bodyClassName?: string; flush?: boolean }) {
  return (
    <Card className={className}>
      {(title || actions) && <CardHeader title={title} description={description} actions={actions} divided={flush} />}
      <CardBody className={cx(!flush && (title || actions ? "px-5 pb-5 pt-group" : "p-5"), bodyClassName)}>{children}</CardBody>
    </Card>
  );
}
