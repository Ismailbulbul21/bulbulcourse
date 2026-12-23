import type { ReactNode } from "react";

/** Small drawings for the answers on "Macallin Gaar ah". Decoration only: every answer also has its words. */
const INK = "#12141f";
const Art = ({ box, children }: { box: string; children: ReactNode }) => (
  <svg className="sq-art" viewBox={box} aria-hidden>{children}</svg>
);

export const AppArt = (
  <Art box="60 0 120 160">
    <rect x="64" y="5" width="112" height="190" rx="20" fill="#fff" stroke={INK} strokeWidth="6" />
    <rect x="102" y="13" width="36" height="6" rx="3" fill={INK} />
    <text x="78" y="42" fontSize="13" fontWeight="800" fill={INK}>Dukaankayga</text>
    <rect x="78" y="52" width="39" height="36" rx="8" fill="#ff8f4d" />
    <rect x="123" y="52" width="39" height="36" rx="8" fill="#7d5bff" />
    <rect x="78" y="94" width="39" height="36" rx="8" fill="#1fae74" />
    <rect x="123" y="94" width="39" height="36" rx="8" fill="#2f7bff" />
    <rect x="78" y="137" width="84" height="30" rx="7" fill={INK} />
  </Art>
);

/** A browser window; `blocks` of its three parts are built, the others are still empty. */
const Browser = ({ blocks, head = blocks > 0 }: { blocks: number; head?: boolean }) => {
  const empty = { fill: "none", stroke: "#8a90a3", strokeWidth: 2.5, strokeDasharray: "6 6" };
  return (
    <Art box="10 0 220 160">
      <rect x="15" y="5" width="210" height="190" rx="14" fill="#fff" stroke={INK} strokeWidth="6" />
      <path d="M15 32h210" stroke={INK} strokeWidth="4" />
      {[30, 43, 56].map((x) => <circle key={x} cx={x} cy="19" r="4.5" fill={INK} />)}
      <rect x="55" y="46" width="130" height="16" rx="6" {...(head ? { fill: INK } : empty)} />
      <rect x="88" y="71" width="64" height="16" rx="7" {...(blocks > 1 ? { fill: "#ff8f4d" } : empty)} />
      {["#2f7bff", "#ff8f4d", "#1fae74"].map((c, i) => (
        <rect key={c} x={30 + i * 63} y="98" width="54" height="50" rx="8" {...(i < blocks ? { fill: c } : empty)} />
      ))}
    </Art>
  );
};
export const WebArt = <Browser blocks={3} />;
export const BuiltArt = [<Browser key="0" blocks={0} />, <Browser key="1" blocks={1} />, <Browser key="3" blocks={3} />];

export const ComputerArt = (
  <Art box="20 6 200 146">
    <rect x="50" y="16" width="140" height="96" rx="12" fill="#fff" stroke={INK} strokeWidth="6" />
    <path d="M97 65l15 15 32-34" fill="none" stroke="#0f8a55" strokeWidth="10" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M24 126h192l-10 16a8 8 0 0 1-7 4H41a8 8 0 0 1-7-4z" fill={INK} />
  </Art>
);
export const NoComputerArt = (
  <Art box="20 6 200 146">
    <rect x="50" y="16" width="140" height="96" rx="12" fill="none" stroke={INK} strokeWidth="5" strokeDasharray="11 10" />
    <path d="M104 48l32 32M136 48l-32 32" stroke="#c3281c" strokeWidth="10" strokeLinecap="round" />
    <path d="M24 130h192" stroke={INK} strokeWidth="5" strokeDasharray="11 10" />
  </Art>
);

const rays = Array.from({ length: 12 }, (_, i) => {
  const a = (i * Math.PI) / 6;
  return `M${120 + 48 * Math.cos(a)} ${80 + 48 * Math.sin(a)}L${120 + 64 * Math.cos(a)} ${80 + 64 * Math.sin(a)}`;
}).join("");
export const PartArt = {
  morning: (
    <Art box="30 6 180 146">
      <path d={rays.split("M").slice(8).map((r) => `M${r}`).join("")} transform="translate(0 34)" stroke={INK} strokeWidth="6" strokeLinecap="round" />
      <path d="M84 114a36 36 0 0 1 72 0z" fill="#ff8f4d" stroke={INK} strokeWidth="6" strokeLinejoin="round" />
      <path d="M36 114h168M70 136h100" stroke={INK} strokeWidth="6" strokeLinecap="round" />
    </Art>
  ),
  afternoon: (
    <Art box="44 4 152 152">
      <path d={rays} stroke={INK} strokeWidth="6" strokeLinecap="round" />
      <circle cx="120" cy="80" r="36" fill="#ffc62e" stroke={INK} strokeWidth="6" />
    </Art>
  ),
  evening: (
    <Art box="48 8 172 144">
      <path d="M136 20a62 62 0 1 0 46 88 50 50 0 0 1-46-88z" fill="#7d5bff" stroke={INK} strokeWidth="6" strokeLinejoin="round" />
      <path d="M172 28v24M160 40h24M206 66v14M199 73h14" stroke={INK} strokeWidth="6" strokeLinecap="round" />
    </Art>
  ),
};

/** A calendar page with the number of months on it. */
export const MonthArt = (n: string) => (
  <Art box="50 0 140 152">
    <rect x="58" y="20" width="124" height="124" rx="16" fill="#fff" stroke={INK} strokeWidth="6" />
    <path d="M58 50V36a16 16 0 0 1 16-16h92a16 16 0 0 1 16 16v14z" fill={INK} />
    <path d="M90 10v22M150 10v22" stroke={INK} strokeWidth="9" strokeLinecap="round" />
    <text x="120" y="126" textAnchor="middle" fontSize="76" fontWeight="800" fill={INK}>{n}</text>
  </Art>
);
