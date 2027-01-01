import { useId } from "react";
import { cn } from "@/lib/cn";
import { normalize } from "@/lib/text";

/** Body paint for each colour the app suggests. Black is lifted so it still reads on a dark page. */
const PAINT: [string, string][] = [
  ["أبيض", "#e9ecef"], ["أسود", "#3a3e46"], ["فضي", "#b4bac3"], ["رمادي", "#7a818c"], ["رصاصي", "#7a818c"], ["أحمر", "#cf2e2e"], ["كحلي", "#2b4480"], ["أزرق", "#2f77d0"],
  ["نبيتي", "#7f2339"], ["ذهبي", "#c39a45"], ["بيج", "#cdbb97"], ["أخضر", "#2f8a57"], ["بني", "#76503a"], ["برتقالي", "#ea6d1f"], ["أصفر", "#e9be2c"], ["شامبين", "#d3c2a3"], ["زيتي", "#6c733d"],
];
const KEYS = PAINT.map(([name, hex]) => [normalize(name), hex] as const);
export const paintOf = (color: string | null | undefined) => {
  const c = normalize(color ?? "");
  return (c && KEYS.find(([name]) => c.includes(name))?.[1]) || "#8d949f";
};

/** A car in its own recorded colour, nose towards the reading direction. Decorative: the name always stands beside it. */
export function CarArt({ color, className, lights }: { color?: string | null; className?: string; /** Headlights on, for large scenes. */ lights?: boolean }) {
  const id = useId().replace(/[^\w-]/g, "");
  const wheel = (cx: number) => (
    <g key={cx} transform={`translate(${cx} 60)`}>
      <circle r="15" fill="#08090b" /><circle r="10.5" fill="#2a2e35" /><circle r="9.5" fill="none" stroke="#c3c8d0" strokeWidth="1.6" />
      {[0, 72, 144, 216, 288].map((a) => <path key={a} d="M0-2.5V-9" stroke="#c3c8d0" strokeWidth="2.4" strokeLinecap="round" transform={`rotate(${a})`} />)}
      <circle r="2.6" fill="#c3c8d0" />
    </g>
  );
  return (
    <svg viewBox={lights ? "-130 0 380 84" : "0 4 240 74"} className={cn("shrink-0", className)} aria-hidden>
      <defs>
        <linearGradient id={`${id}s`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fff" stopOpacity="0.42" /><stop offset="0.45" stopColor="#fff" stopOpacity="0.04" /><stop offset="0.62" stopColor="#000" stopOpacity="0.1" /><stop offset="1" stopColor="#000" stopOpacity="0.55" />
        </linearGradient>
        <linearGradient id={`${id}g`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#5b6675" /><stop offset="0.5" stopColor="#1b2027" /><stop offset="1" stopColor="#0d1014" /></linearGradient>
        {lights && <linearGradient id={`${id}b`} x1="1" y1="0" x2="0" y2="0"><stop offset="0" stopColor="#ffe3b8" stopOpacity="0.6" /><stop offset="1" stopColor="#ffb45e" stopOpacity="0" /></linearGradient>}
      </defs>
      <ellipse cx="120" cy="74" rx="112" ry="4" fill="#000" opacity="0.5" />
      {lights && <path className="headlight" d="M16 41-130 14V82L16 46Z" fill={`url(#${id}b)`} />}
      <path d="M30 64V50H210V64Z" fill="#08090b" />
      {[paintOf(color), `url(#${id}s)`].map((fill) => <path key={fill} fill={fill} d="M9 58C7 50 8 44 14 41 26 36 44 34 66 32 82 18 98 11 120 10 148 9 166 14 184 29 200 30 218 32 226 36 232 40 233 50 231 58 230 61 227 62 223 62H206A18 18 0 0 0 170 62H70A18 18 0 0 0 34 62H16C12 62 10 61 9 58Z" />)}
      <path d="M14 41C26 36 44 34 66 32 82 18 98 11 120 10 148 9 166 14 184 29 200 30 218 32 226 36" fill="none" stroke="#fff" strokeOpacity="0.45" strokeWidth="1" />
      <path d="M77 33C89 21.5 101 16 118 15.5V33Z M123 15.5C145 15 159 19.5 173 31.5L172 33H123Z" fill={`url(#${id}g)`} />
      <path d="M120.5 34V60M76 35C72 44 72 52 74 60M170 35C174 39 173 42 170 44" fill="none" stroke="#000" strokeOpacity="0.35" strokeWidth="1" />
      <path d="M20 46C70 41 170 41 224 45" fill="none" stroke="#fff" strokeOpacity="0.2" strokeWidth="1.2" />
      <path d="M103 41.5h9M155 41.5h9" stroke="#000" strokeOpacity="0.45" strokeWidth="2" strokeLinecap="round" />
      <path d="M12 45C17 41.5 23 40 30 39.5L25 45Z" fill="#fff3dc" /><path d="M219 37.5 228.5 39.5 231 46 222 44Z" fill="#ff4b3e" />
      {wheel(52)}{wheel(188)}
    </svg>
  );
}

/** Car name with its picture, for lists. */
export function CarName({ car }: { car: { brand: string; model: string; year?: number | null; color?: string | null } }) {
  return <span className="inline-flex items-center gap-3 align-middle"><CarArt color={car.color} className="w-16" /><span>{car.brand} {car.model} {car.year ?? ""}</span></span>;
}
