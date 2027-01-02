"use client";
/**
 * A soft, plush-looking cat face: fluffy edge, studio light from the top left, glossy eyes and its own clothes. The eyes
 * follow the pointer, it blinks, reacts when pointed at or tapped, and its expression follows the employee's real state.
 * Drawn as vectors, so it is sharp at any size and needs no 3D support.
 */
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { lookOf, type Extra, type Eyes, type Look, type Mouth } from "./characters";
import type { CatState } from "./states";
import styles from "./workforce.module.css";

const EARS: Record<Look["ears"], string> = {
  point: "M30 82 L38 20 Q42 12 50 18 L88 48 Z",
  tall: "M34 80 L30 6 Q36 2 42 8 L84 50 Z",
  tuft: "M30 82 L34 24 L30 8 L46 20 L88 48 Z",
  round: "M30 80 Q20 22 52 24 Q78 28 88 52 Z",
  fold: "M28 78 Q32 34 66 34 Q88 40 88 52 L46 50 Q40 70 28 78 Z",
};

function Eye({ type, cx, side, colour, bot }: { type: Eyes; cx: number; side: -1 | 1; colour: string; bot: boolean }) {
  const cy = 104;
  const line = { fill: "none", stroke: bot ? colour : "#17131f", strokeWidth: 6, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
  if (type === "happy" || (type === "wink" && side === 1)) return <path d={`M${cx - 14} ${cy + 6} Q${cx} ${cy - 14} ${cx + 14} ${cy + 6}`} {...line} />;
  if (type === "sleepy") return <path d={`M${cx - 14} ${cy} Q${cx} ${cy + 9} ${cx + 14} ${cy}`} {...line} />;
  if (type === "pixel") return <path d={`M${cx - 12} ${cy + 10} v-14 h6 v-8 h12 v8 h6 v14`} fill="none" stroke={colour} strokeWidth={6} />;
  if (bot) {
    if (type === "dot") return <circle cx={cx} cy={cy} r={7} fill={colour} />;
    if (type === "slit") return <ellipse cx={cx} cy={cy} rx={15} ry={6} fill={colour} transform={`rotate(${side * -14} ${cx} ${cy})`} />;
    return <g><ellipse cx={cx} cy={cy} rx={11} ry={15} fill={colour} /><circle cx={cx + 4} cy={cy - 6} r={3.5} fill="#fff" /></g>;
  }
  // Everyday eyes are glossy beads, which reads soft and dimensional; the expressive ones keep their whites.
  if (type === "dot" || type === "round" || type === "shine") {
    const big = type === "dot" ? 0.8 : type === "shine" ? 1.15 : 1;
    return <g data-pupil><ellipse cx={cx} cy={cy} rx={11 * big} ry={14 * big} fill="#15111c" /><ellipse cx={cx + 3.5 * big} cy={cy - 5 * big} rx={4 * big} ry={5 * big} fill="#fff" /><circle cx={cx - 4 * big} cy={cy + 6 * big} r={2 * big} fill="#fff" opacity={0.8} /><path d={`M${cx - 7 * big} ${cy + 9 * big}q${7 * big} ${5 * big} ${14 * big} 0`} fill="none" stroke={colour} strokeWidth={2.5} strokeLinecap="round" opacity={0.7} /></g>;
  }
  const white = <ellipse cx={cx} cy={cy} rx={18} ry={18} fill="#fff" stroke="#17131f" strokeWidth={2.5} />;
  if (type === "star") return <g>{white}<path d={`M${cx} ${cy - 14}l4 9 10 1-7 7 2 10-9-5-9 5 2-10-7-7 10-1z`} fill={colour} /></g>;
  if (type === "heart") return <g>{white}<path d={`M${cx} ${cy + 11}C${cx - 20} ${cy - 2} ${cx - 9} ${cy - 16} ${cx} ${cy - 5}C${cx + 9} ${cy - 16} ${cx + 20} ${cy - 2} ${cx} ${cy + 11}z`} fill="#f43f5e" /></g>;
  if (type === "spiral") return <g>{white}<path d={`M${cx} ${cy}a3 3 0 0 1 6 0a6 6 0 0 1-12 0a9 9 0 0 1 18 0a12 12 0 0 1-24 0`} fill="none" stroke="#17131f" strokeWidth={2.5} /></g>;
  if (type === "clover") return <g>{white}{[[0, -6], [6, 0], [0, 6], [-6, 0]].map(([x, y]) => <circle key={`${x}${y}`} cx={cx + x!} cy={cy + y!} r={6} fill={colour} />)}</g>;
  const slit = type === "slit";
  return (
    <g>
      {white}
      <g data-pupil>
        <ellipse cx={cx} cy={cy + 1} rx={slit ? 11 : 12} ry={slit ? 14 : 14} fill={colour} />
        <ellipse cx={cx} cy={cy + 1} rx={slit ? 3 : 7} ry={slit ? 12 : 9} fill="#17131f" />
        <circle cx={cx + 5} cy={cy - 6} r={4.5} fill="#fff" />
        <circle cx={cx - 4} cy={cy + 7} r={2} fill="#fff" />
      </g>
      {type === "fierce" && <path d={`M${cx - 22} ${cy - (side === -1 ? 24 : 6)}L${cx + 22} ${cy - (side === -1 ? 6 : 24)}L${cx + 22} ${cy - 30}L${cx - 22} ${cy - 30}z`} fill="var(--cat-head)" stroke="none" />}
      {type === "fierce" && <path d={`M${cx - 20} ${cy - (side === -1 ? 23 : 7)}L${cx + 20} ${cy - (side === -1 ? 7 : 23)}`} {...line} />}
    </g>
  );
}

function MouthShape({ type, colour, bot }: { type: Mouth; colour: string; bot: boolean }) {
  const ink = bot ? colour : "#17131f";
  const line = { fill: "none", stroke: ink, strokeWidth: 4.5, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
  if (type === "smile") return <path d="M86 136 Q100 150 114 136" {...line} />;
  if (type === "cat") return <path d="M84 136 Q92 147 100 137 Q108 147 116 136" {...line} />;
  if (type === "flat") return <path d="M88 140 H112" {...line} />;
  if (type === "smirk") return <path d="M88 141 Q104 147 116 133" {...line} />;
  if (type === "o") return <ellipse cx={100} cy={142} rx={7} ry={9} fill={bot ? "none" : "#7a1f35"} stroke={ink} strokeWidth={4} />;
  const open = "M80 134 Q100 140 120 134 Q116 160 100 160 Q84 160 80 134 Z";
  return (
    <g>
      <path d={open} fill={bot ? colour : "#7a1f35"} stroke={ink} strokeWidth={3.5} strokeLinejoin="round" />
      {(type === "grin" || type === "fang") && !bot && <path d={type === "fang" ? "M87 137 l5 12 5-10 M103 139 l5 10 5-12" : "M83 136 Q100 142 117 136 L115 143 Q100 148 85 143 Z"} fill="#fff" />}
      {(type === "open" || type === "tongue") && !bot && <path d="M90 154 Q100 142 110 154 Q106 160 100 160 Q94 160 90 154 Z" fill="#fb7185" />}
      {type === "tongue" && <path d="M92 152 q8 20 18 2 z" fill="#fb7185" stroke="#be123c" strokeWidth={2} />}
    </g>
  );
}

function ExtraShape({ type, look }: { type: Extra; look: Look }) {
  const dark = "#17131f", gold = "#fbbf24";
  const frame = { fill: "none", stroke: dark, strokeWidth: 4 };
  switch (type) {
    case "glasses": return <g {...frame}><rect x={50} y={88} width={42} height={32} rx={9} /><rect x={108} y={88} width={42} height={32} rx={9} /><path d="M92 100h16" /></g>;
    case "round-glasses": return <g {...frame}><circle cx={72} cy={104} r={24} /><circle cx={128} cy={104} r={24} /><path d="M96 100h8" /></g>;
    case "shades": return <g><path d="M46 92h48l-5 24q-18 10-35 0zM106 92h48l-8 24q-17 10-35 0z" fill="#0b0b12" /><path d="M94 96h12" stroke="#0b0b12" strokeWidth={5} /><path d="M56 98l12 0M116 98l12 0" stroke="#fff" strokeWidth={3} opacity={0.7} /></g>;
    case "monocle": return <g><circle cx={128} cy={104} r={23} fill="none" stroke={gold} strokeWidth={4} /><path d="M146 119q10 30-6 52" fill="none" stroke={gold} strokeWidth={2.5} /></g>;
    case "visor": return <path d="M40 90q60-16 120 0l-6 28q-54 12-108 0z" fill="#22d3ee" opacity={0.38} stroke="#67e8f9" strokeWidth={3} />;
    case "goggles": return <g><path d="M46 62h108" stroke="#64748b" strokeWidth={7} /><circle cx={78} cy={62} r={15} fill="#bae6fd" stroke="#475569" strokeWidth={6} /><circle cx={122} cy={62} r={15} fill="#bae6fd" stroke="#475569" strokeWidth={6} /></g>;
    case "headphones": return <g><path d="M30 104q0-76 70-76t70 76" fill="none" stroke={dark} strokeWidth={9} /><rect x={18} y={92} width={24} height={44} rx={11} fill={look.back[1]} stroke={dark} strokeWidth={4} /><rect x={158} y={92} width={24} height={44} rx={11} fill={look.back[1]} stroke={dark} strokeWidth={4} /></g>;
    case "headset": return <g><path d="M32 104q0-74 68-74t68 74" fill="none" stroke={dark} strokeWidth={7} /><rect x={20} y={94} width={22} height={38} rx={10} fill={dark} /><path d="M30 130q6 30 44 28" fill="none" stroke={dark} strokeWidth={5} /><circle cx={78} cy={158} r={7} fill={dark} /></g>;
    case "crown": return <path d="M70 52l-4-34 20 18 14-26 14 26 20-18-4 34z" fill={gold} stroke="#b45309" strokeWidth={3} strokeLinejoin="round" />;
    case "tophat": return <g fill={dark}><rect x={74} y={6} width={52} height={40} rx={5} /><rect x={58} y={42} width={84} height={10} rx={5} /><rect x={74} y={34} width={52} height={8} fill="#b91c1c" /></g>;
    case "beret": return <g><ellipse cx={112} cy={46} rx={48} ry={18} fill="#e11d48" transform="rotate(12 112 46)" /><circle cx={120} cy={27} r={6} fill="#e11d48" /></g>;
    case "cap": return <g><path d="M56 60q4-40 44-40t44 40z" fill={look.back[1]} /><path d="M52 58q48-12 96 0l-4 10q-44-10-88 0z" fill={dark} /><circle cx={100} cy={40} r={7} fill={gold} /></g>;
    case "beanie": return <g><path d="M48 66q4-52 52-52t52 52z" fill="#fb7185" /><rect x={46} y={56} width={108} height={16} rx={8} fill="#be123c" /><circle cx={100} cy={14} r={10} fill="#fff1f2" /></g>;
    case "detective": return <g fill="#8a6a43"><path d="M60 56q2-38 40-38t40 38z" /><path d="M40 56q60-18 120 0l-12 10q-48-14-96 0z" /><circle cx={100} cy={18} r={6} /><path d="M62 46q38-10 76 0" stroke="#5b4329" strokeWidth={4} fill="none" /></g>;
    case "horns": return <g fill="#ef4444" stroke="#7f1d1d" strokeWidth={3}><path d="M70 50q-16-14-6-36q4 22 24 28z" /><path d="M130 50q16-14 6-36q-4 22-24 28z" /></g>;
    case "stitches": return <g stroke={dark} strokeWidth={3} strokeLinecap="round"><path d="M112 52l22 26" fill="none" /><path d="M116 64l10-7M124 73l10-8" /></g>;
    case "bandage": return <g transform="rotate(-28 60 132)"><rect x={44} y={124} width={34} height={15} rx={7} fill="#f5d0a9" /><path d="M55 128v7M61 128v7M67 128v7" stroke="#a16207" strokeWidth={2} /></g>;
    case "flower": return <g>{[0, 1, 2, 3, 4].map((i) => <circle key={i} cx={52 + Math.cos(i * 1.26) * 12} cy={54 + Math.sin(i * 1.26) * 12} r={10} fill="#f9a8d4" />)}<circle cx={52} cy={54} r={7} fill={gold} /></g>;
    case "bow": return <g fill="#f43f5e" stroke="#9f1239" strokeWidth={2.5}><path d="M136 48l-24-14v30zM136 48l24-14v30z" strokeLinejoin="round" /><circle cx={136} cy={48} r={8} /></g>;
    case "bowtie": return <g fill="#e11d48" stroke="#881337" strokeWidth={2.5}><path d="M100 176l-24-12v24zM100 176l24-12v24z" strokeLinejoin="round" /><circle cx={100} cy={176} r={7} /></g>;
    case "tie": return <g><path d="M92 170h16l-4 10 8 22H88l8-22z" fill="#dc2626" stroke="#7f1d1d" strokeWidth={2} /></g>;
    case "leaf": return <g fill="#22c55e">{[[-11, -11], [11, -11], [-11, 11], [11, 11]].map(([x, y]) => <circle key={`${x}${y}`} cx={100 + x!} cy={36 + y!} r={12} />)}<circle cx={100} cy={36} r={5} fill="#14532d" /></g>;
    case "bolt": return <path d="M156 40l-18 30h13l-8 28 28-38h-14l11-20z" fill={gold} stroke="#b45309" strokeWidth={2.5} strokeLinejoin="round" />;
    case "star-pin": return <path d="M152 44l5 11 12 1-9 8 3 12-11-6-11 6 3-12-9-8 12-1z" fill={gold} />;
    case "greybrows": return <g stroke="#e5e7eb" strokeWidth={9} strokeLinecap="round" fill="none"><path d="M54 78q16-12 34-2" /><path d="M112 76q18-10 34 2" /></g>;
    case "moustache": return <path d="M100 128q-16-6-34 12q20 6 34-6q14 12 34 6q-18-18-34-12z" fill="#f1f5f9" />;
    case "mask": return <path d="M44 92q56-22 112 0q-10 40-56 16q-46 24-56-16z" fill={dark} opacity={0.5} />;
    case "freckles": return <g fill="#a16207" opacity={0.7}>{[[50, 128], [58, 134], [46, 138], [150, 128], [142, 134], [154, 138]].map(([x, y]) => <circle key={`${x}${y}`} cx={x} cy={y} r={2.4} />)}</g>;
    case "blush": return <g fill="#fb7185" opacity={0.5}><ellipse cx={50} cy={128} rx={13} ry={8} /><ellipse cx={150} cy={128} rx={13} ry={8} /></g>;
    case "antenna": return <g><path d="M100 50V20" stroke="#64748b" strokeWidth={5} /><circle cx={100} cy={16} r={10} fill={look.glow} className={styles.pulse} /></g>;
    case "halo": return <ellipse cx={100} cy={16} rx={36} ry={9} fill="none" stroke={gold} strokeWidth={6} />;
    case "pencil": return <g transform="rotate(34 160 62)"><rect x={154} y={32} width={11} height={56} rx={2} fill={gold} /><path d="M154 88h11l-5.5 12z" fill="#fde68a" /><rect x={154} y={28} width={11} height={10} fill="#f472b6" /></g>;
    case "bandana": return <g><path d="M52 62q48-30 96 0l-6 12q-42-20-84 0z" fill="#dc2626" /><circle cx={80} cy={60} r={3} fill="#fff" /><circle cx={104} cy={53} r={3} fill="#fff" /><circle cx={126} cy={62} r={3} fill="#fff" /></g>;
  }
}

/** An outline with a fine, uneven edge, so the head reads as fur or felt and not as a flat circle. */
export function fluffy(cx: number, cy: number, rx: number, ry: number, depth: number): string {
  const tufts = 46;
  const at = (i: number, push: number) => {
    const angle = (i / tufts) * Math.PI * 2;
    return `${(cx + Math.cos(angle) * (rx + push)).toFixed(1)} ${(cy + Math.sin(angle) * (ry + push)).toFixed(1)}`;
  };
  let path = `M${at(0, 0)}`;
  for (let i = 0; i < tufts; i++) path += `Q${at(i + 0.5, depth * (1 + ((i * 7) % 5) / 6))} ${at(i + 1, 0)}`;
  return `${path}Z`;
}

function OutfitShape({ look }: { look: Look }) {
  const c = look.cloth, edge = "#00000040";
  const body = <path d="M34 200 Q40 162 100 158 Q160 162 166 200 Z" fill={c} stroke={edge} strokeWidth={2} />;
  switch (look.outfit) {
    case "hoodie": return <g>{body}<path d="M58 170q42 26 84 0q-6 22-42 24q-36-2-42-24z" fill="#00000033" /><path d="M88 182v16M112 182v16" stroke="#fff" strokeWidth={3} strokeLinecap="round" /></g>;
    case "suit": return <g>{body}<path d="M76 166l24 34 24-34z" fill="#f8fafc" /><path d="M95 176h10l-2 7 5 17H92l5-17z" fill={c === "#e11d48" ? "#0f172a" : "#e11d48"} /></g>;
    case "shirt": return <g>{body}<path d="M72 164l28 18-16 12zM128 164l-28 18 16 12z" fill="#fff" stroke={edge} /></g>;
    case "scarf": return <g><path d="M48 166q52 22 104 0q6 14-4 22q-48 18-96 0q-10-8-4-22z" fill={c} stroke={edge} strokeWidth={2} /><path d="M118 182l14 18h-22l-4-14z" fill={c} stroke={edge} strokeWidth={2} /></g>;
    case "turtleneck": return <g>{body}<rect x={68} y={158} width={64} height={22} rx={11} fill={c} stroke={edge} strokeWidth={2} /><path d="M80 162v14M92 163v15M104 163v15M116 162v14" stroke="#00000030" strokeWidth={3} /></g>;
    case "apron": return <g><path d="M34 200 Q40 162 100 158 Q160 162 166 200 Z" fill="#f1f5f9" /><path d="M70 170h60l8 30H62z" fill={c} /><path d="M70 170l-8-14M130 170l8-14" stroke={c} strokeWidth={5} /></g>;
    case "sweater": return <g>{body}<path d="M52 182l12-8 12 8 12-8 12 8 12-8 12 8 12-8 12 8" fill="none" stroke="#fff" strokeWidth={4} opacity={0.8} /></g>;
    case "space": return <g><path d="M34 200 Q40 164 100 160 Q160 164 166 200 Z" fill="#e2e8f0" /><rect x={58} y={160} width={84} height={15} rx={7} fill="#94a3b8" /><circle cx={124} cy={189} r={6} fill={c} /><circle cx={142} cy={189} r={4} fill="#22c55e" /></g>;
    default: return null;
  }
}

/** Expression for a state; idle keeps the cat's own character. */
function expression(look: Look, state: CatState, liked: boolean): { eyes: Eyes; mouth: Mouth; badge: string } {
  if (liked) return { eyes: look.eyes === "happy" ? "heart" : "happy", mouth: "open", badge: "" };
  if (state === "working") return { eyes: look.eyes, mouth: "flat", badge: "⌨️" };
  if (state === "thinking") return { eyes: look.eyes, mouth: "o", badge: "💭" };
  if (state === "talking") return { eyes: look.eyes, mouth: "open", badge: "💬" };
  if (state === "meeting") return { eyes: look.eyes, mouth: "smile", badge: "🔎" };
  if (state === "waiting") return { eyes: look.eyes, mouth: "flat", badge: "⏳" };
  if (state === "completed") return { eyes: "happy", mouth: "smile", badge: "✅" };
  if (state === "celebration") return { eyes: "star", mouth: "open", badge: "🎉" };
  return { eyes: look.eyes, mouth: look.mouth, badge: "" };
}

export function CatFace({ id, label, state = "idle", asleep = false, className = "" }: { id: string; label: string; state?: CatState; asleep?: boolean; className?: string }) {
  const look = lookOf(id);
  const key = useId().replace(/:/g, "");
  const host = useRef<SVGSVGElement>(null);
  const [liked, setLiked] = useState(false);
  const bot = look.kind === "bot";
  const face = expression(look, state, liked);
  const head = useMemo(() => fluffy(100, 112, 74, 63, look.fluff), [look]);
  const eyes: Eyes = asleep ? "sleepy" : face.eyes;

  useEffect(() => {
    const svg = host.current;
    if (!svg || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let frame = 0;
    const move = (event: PointerEvent) => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const box = svg.getBoundingClientRect();
        const dx = event.clientX - (box.left + box.width / 2), dy = event.clientY - (box.top + box.height / 2);
        const far = Math.max(1, Math.hypot(dx, dy) / 160);
        svg.style.setProperty("--look-x", `${Math.max(-5, Math.min(5, dx / 30 / far))}px`);
        svg.style.setProperty("--look-y", `${Math.max(-4, Math.min(4, dy / 30 / far))}px`);
      });
    };
    window.addEventListener("pointermove", move, { passive: true });
    return () => { window.removeEventListener("pointermove", move); cancelAnimationFrame(frame); };
  }, []);

  return (
    <svg ref={host} viewBox="0 0 200 200" role="img" aria-label={label} className={`${styles.face} ${className}`} data-state={asleep ? "asleep" : state}
      style={{ "--cat-head": bot ? "#0d0f1c" : look.head } as React.CSSProperties}
      onPointerEnter={() => setLiked(true)} onPointerLeave={() => setLiked(false)}>
      <defs>
        <radialGradient id={`h${key}`}><stop offset="0.25" stopColor={look.back[0]} stopOpacity="0.55" /><stop offset="0.65" stopColor={look.back[1]} stopOpacity="0.3" /><stop offset="1" stopColor={look.back[1]} stopOpacity="0" /></radialGradient>
        <radialGradient id={`s${key}`} cx="0.34" cy="0.26" r="0.9"><stop offset="0" stopColor="#fff" stopOpacity="0.55" /><stop offset="0.35" stopColor="#fff" stopOpacity="0.08" /><stop offset="0.7" stopColor="#000" stopOpacity="0.08" /><stop offset="1" stopColor="#1a0b2e" stopOpacity="0.46" /></radialGradient>
      </defs>
      <circle cx="100" cy="104" r="100" fill={`url(#h${key})`} />
      <ellipse cx="100" cy="190" rx="62" ry="9" fill="#000" opacity="0.28" />
      <g className={styles.bob}>
        <OutfitShape look={look} />
      <g transform={`rotate(${look.tilt} 100 150)`}>
        {[false, true].map((mirror) => (
          <g key={String(mirror)} transform={mirror ? "translate(200 0) scale(-1 1)" : undefined}>
            <path d={EARS[look.ears]} fill={look.head} />
            <path d={EARS[look.ears]} fill={`url(#s${key})`} />
            <path d={EARS[look.ears]} fill={bot ? look.second : "#f7a1bd"} opacity={0.9} transform="translate(22 18) scale(0.6)" />
          </g>
        ))}
        <path d={head} fill={look.head} />
        {!bot && look.markings === "stripes" && <path d="M84 52l5 22M100 48v24M116 52l-5 22M30 118l22 4M32 134l20-1M170 118l-22 4M168 134l-20-1" stroke={look.second} strokeWidth={7} strokeLinecap="round" fill="none" opacity={0.85} />}
        {!bot && look.markings === "patch" && <path d="M114 50q52 6 60 58q-34 22-54-8q-16-30-6-50z" fill={look.second} />}
        {!bot && look.markings === "mask" && <g fill={look.second} opacity={0.75}><ellipse cx="72" cy="104" rx="29" ry="26" /><ellipse cx="128" cy="104" rx="29" ry="26" /></g>}
        {!bot && (look.markings === "muzzle" || look.markings === "blaze") && <ellipse cx="100" cy="144" rx="42" ry="28" fill={look.second} />}
        {!bot && look.markings === "blaze" && <path d="M92 48q8-4 16 0l6 88H86z" fill={look.second} />}
        <path d={head} fill={`url(#s${key})`} />
        <path d="M168 132q-12 34-50 42" fill="none" stroke={look.back[0]} strokeWidth="5" strokeLinecap="round" opacity="0.6" />
        <ellipse cx="66" cy="72" rx="22" ry="11" transform="rotate(-28 66 72)" fill="#fff" opacity="0.28" />
        {bot && <><rect x="40" y="74" width="120" height="92" rx="36" fill="#0d0f1c" stroke={look.second} strokeWidth="5" /><path d="M56 88q22-10 46-8" stroke="#fff" strokeWidth="5" strokeLinecap="round" opacity="0.22" fill="none" /></>}
        <g className={styles.blink}>
          <Eye type={eyes} cx={72} side={-1} colour={look.glow} bot={bot} />
          <Eye type={eyes} cx={128} side={1} colour={look.glow} bot={bot} />
        </g>
        {!bot && <path d="M92 122q8-5 16 0q-2 8-8 9q-6-1-8-9z" fill="#f472a0" />}
        <g className={state === "talking" ? styles.talk : undefined}><MouthShape type={asleep ? "cat" : face.mouth} colour={look.glow} bot={bot} /></g>
        {!bot && <path d="M58 132L20 126M58 140L22 146M142 132l38-6M142 140l36 6" stroke="#fff" strokeWidth={2.5} strokeLinecap="round" opacity={0.85} />}
        {look.extras.map((extra) => <ExtraShape key={extra} type={extra} look={look} />)}
      </g>
      </g>
      {(face.badge || asleep) && <g><circle cx="166" cy="166" r="24" fill="#fff" /><text x="166" y="175" textAnchor="middle" fontSize="26">{asleep ? "💤" : face.badge}</text></g>}
    </svg>
  );
}
