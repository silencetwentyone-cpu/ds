import { useEffect, useState, type ButtonHTMLAttributes, type ReactNode } from "react";
import { createPortal } from "react-dom";
import type { Tone } from "@/lib/ds/types";

const TONE = ["bg-tone-0", "bg-tone-1", "bg-tone-2", "bg-tone-3", "bg-tone-4"] as const;

export function toneClass(tone: Tone): string {
  return TONE[tone] ?? TONE[0];
}

export function Wordmark({
  compact = false,
  loading = false,
  done = false,
  onDone,
}: {
  compact?: boolean;
  loading?: boolean;
  done?: boolean;
  onDone?: () => void;
}) {
  return (
    <div className={`flex items-center ${compact ? "gap-2.5" : "gap-4"}`}>
      <span className={`font-serif leading-none text-gold ${compact ? "text-2xl" : "text-5xl"}`}>XXI</span>
      <span className="flex flex-col leading-none">
        <span className={`font-serif italic text-gold ${compact ? "text-sm" : "text-2xl"}`}>Discipline</span>
        <span className="my-0.5 flex items-center gap-1.5">
          <span
            className={`block origin-left bg-gold ${compact ? "h-0.5 w-8" : "h-1 w-16"} ${loading ? "ds-rule-load" : ""} ${done ? "ds-rule-done" : ""}`}
            onAnimationEnd={(e) => {
              if (done && e.animationName === "ds-rule-stop") onDone?.();
            }}
          />
          <span className={`font-serif italic leading-none text-mute ${compact ? "text-xs" : "text-base"}`}>in</span>
        </span>
        <span className={`font-serif italic text-ink ${compact ? "text-sm" : "text-2xl"}`}>Silence</span>
      </span>
    </div>
  );
}

export function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <section className={`rounded-lg border border-line bg-card ${className}`}>{children}</section>
  );
}

export function Btn({
  gold,
  quiet,
  danger,
  className = "",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { gold?: boolean; quiet?: boolean; danger?: boolean }) {
  const look = danger
    ? "border-fail/50 text-fail"
    : gold
      ? "border-gold bg-gold text-paper"
      : quiet
        ? "border-transparent text-mute"
        : "border-line text-ink";
  return (
    <button
      {...props}
      className={`inline-flex min-h-11 items-center justify-center rounded-lg border px-3 text-sm transition-colors duration-150 hover:border-gold disabled:opacity-40 ${look} ${className}`}
    />
  );
}

export function Field({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <label className="flex flex-col gap-1 text-sm text-mute">
      {label}
      {children}
    </label>
  );
}

export const control =
  "min-h-11 w-full rounded-lg border border-line bg-paper px-3 text-ink outline-none focus:border-gold";

export function Sheet({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    setMounted(true);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);
  if (!mounted) return null;
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-paper/90 sm:items-center">
      <div className="flex h-[100dvh] max-h-[100dvh] w-full min-h-0 flex-col bg-card sm:h-auto sm:max-h-[85vh] sm:max-w-lg sm:rounded-lg sm:border sm:border-line">
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-line px-4 py-3 pt-[max(0.75rem,env(safe-area-inset-top))]">
          <h2 className="font-serif text-xl">{title}</h2>
          <Btn quiet onClick={onClose} aria-label="Закрыть">
            Закрыть
          </Btn>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-3 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
          {children}
        </div>
      </div>
    </div>,
    document.body,
  );
}

export function Foot() {
  return (
    <p className="px-1 pt-6 text-xs leading-relaxed text-mute">
      Личная книга режима. Отметка — факт. Кабинет — зеркало, не начальник.
    </p>
  );
}
