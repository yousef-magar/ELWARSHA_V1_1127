import { LoaderCircle } from "lucide-react";
import Link from "next/link";
import type { ComponentProps } from "react";
import { cn } from "@/lib/cn";

const variants = {
  primary: "btn-primary bg-amber text-amber-ink font-semibold hover:bg-amber-hi",
  secondary: "border border-line-strong bg-raised text-ink hover:bg-hover",
  ghost: "text-muted hover:bg-hover hover:text-ink",
  danger: "border border-bad/40 bg-bad/10 text-bad hover:bg-bad/20",
};
const sizes = { md: "min-h-11 px-4 gap-2", sm: "min-h-9 px-3 gap-1.5 text-sm", icon: "size-11 shrink-0" };
type Look = { variant?: keyof typeof variants; size?: keyof typeof sizes };

export const buttonClass = ({ variant = "secondary", size = "md" }: Look = {}, extra?: string) =>
  cn("inline-flex items-center justify-center whitespace-nowrap rounded-xl transition duration-150 active:scale-[0.97] disabled:opacity-50 disabled:active:scale-100", variants[variant], sizes[size], extra);

export function Button({ variant, size, loading, className, children, disabled, type = "button", ...p }: ComponentProps<"button"> & Look & { loading?: boolean }) {
  return (
    <button type={type} disabled={disabled || loading} aria-busy={loading || undefined} className={buttonClass({ variant, size }, className)} {...p}>
      {loading && <LoaderCircle className="size-4 animate-spin" aria-hidden />}
      {children}
    </button>
  );
}
export function ButtonLink({ variant, size, className, ...p }: ComponentProps<typeof Link> & Look) {
  return <Link className={buttonClass({ variant, size }, className)} {...p} />;
}
