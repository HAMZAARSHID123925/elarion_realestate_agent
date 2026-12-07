"use client";

import {
  useEffect,
  useRef,
  type ReactNode,
  type ButtonHTMLAttributes,
} from "react";
import { cn } from "@/lib/utils";

export const controlClass =
  "min-h-11 w-full rounded-md border bg-surface px-3 py-2 text-sm";
export const actionClass =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-50";
export function Button({
  className,
  variant,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "secondary" | "danger";
}) {
  const tone = variant ?? (props.type === "submit" ? "primary" : "secondary");
  return (
    <button
      {...props}
      className={cn(
        actionClass,
        tone === "secondary" &&
          "border bg-surface text-foreground hover:bg-surface-muted",
        tone === "danger" && "bg-danger text-white",
        className,
      )}
    />
  );
}
export function EmptyState({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <div className="rounded-lg border border-dashed p-8 text-center">
      <h2 className="font-semibold">{title}</h2>
      <div className="mt-2 text-sm text-muted-foreground">{children}</div>
    </div>
  );
}
export function DemoDialog({
  title,
  children,
  close,
}: {
  title: string;
  children: ReactNode;
  close: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    const previous = document.activeElement as HTMLElement | null;
    dialog?.showModal();
    return () => {
      dialog?.close();
      previous?.focus();
    };
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby="demo-dialog-title"
      onCancel={close}
      className="fixed inset-0 m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-lg overflow-y-auto rounded-lg border bg-surface p-6 text-foreground shadow-xl backdrop:bg-black/30"
    >
      <div className="mb-5 flex items-center justify-between gap-4">
        <h2 id="demo-dialog-title" className="text-xl font-semibold">
          {title}
        </h2>
        <button type="button" onClick={close} className="min-h-11 px-3 text-sm">
          Close
        </button>
      </div>
      {children}
    </dialog>
  );
}
