import * as React from "react";
import { cn } from "@/lib/utils";
import {
  TRANSACTION_STATUSES,
  type TransactionStatus,
} from "@/lib/constants";

type BadgeVariant = "default" | "secondary" | "outline" | "success" | "warning" | "destructive" | "muted";

const badgeVariants: Record<BadgeVariant, string> = {
  default: "bg-primary/10 text-primary border-primary/20",
  secondary: "bg-secondary text-secondary-foreground border-transparent",
  outline: "border-border text-foreground",
  success: "bg-success/10 text-success border-success/20",
  warning: "bg-warning/15 text-warning border-warning/30",
  destructive: "bg-destructive/10 text-destructive border-destructive/20",
  muted: "bg-muted text-muted-foreground border-transparent",
};

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  variant?: BadgeVariant;
}

export function Badge({ className, variant = "default", ...props }: BadgeProps) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium whitespace-nowrap",
        badgeVariants[variant],
        className,
      )}
      {...props}
    />
  );
}

const STATUS_VARIANT: Record<TransactionStatus, BadgeVariant> = {
  PLANNED: "default",
  CONFIRMED: "success",
  RECONCILED: "secondary",
  CANCELED: "muted",
  OVERDUE: "destructive",
};

export function StatusBadge({ status }: { status: string }) {
  const variant = STATUS_VARIANT[status as TransactionStatus] ?? "muted";
  const label = TRANSACTION_STATUSES[status as TransactionStatus] ?? status;
  return <Badge variant={variant}>{label}</Badge>;
}
