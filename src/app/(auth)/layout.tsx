import type { ReactNode } from "react";
import { CarArt } from "@/components/ui/car";
import { Logo } from "@/components/ui/display";
import { TAGLINE } from "@/lib/domain";

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <main className="lamp relative grid min-h-dvh items-center overflow-hidden lg:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)]">
      <div className="page-enter relative z-10 mx-auto w-full max-w-md px-5 pb-10 pt-8 lg:order-none">
        <div className="mb-8 flex items-center gap-4"><Logo className="size-16 drop-shadow-[0_0_22px_rgb(255_143_43/0.55)]" /><div><p dir="ltr" className="text-end text-3xl font-bold tracking-wide">ELWARSHA</p><p className="text-muted">{TAGLINE}</p></div></div>
        <div className="panel p-6">{children}</div>
      </div>
      <div className="relative -order-1 flex items-end justify-start pt-10 lg:justify-center lg:order-none lg:h-dvh lg:items-center lg:pt-0" aria-hidden>
        <div className="garage-floor absolute inset-x-0 bottom-0 top-3/4 lg:top-[58%]" />
        <CarArt color="برتقالي" lights className="relative w-[120%] max-w-none sm:w-full lg:w-[118%]" />
      </div>
    </main>
  );
}
