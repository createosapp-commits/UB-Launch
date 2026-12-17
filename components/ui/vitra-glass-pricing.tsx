import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { motion, useMotionValue, useReducedMotion, useSpring } from "motion/react";
import { ArrowRight, Check } from "lucide-react";

export type VitraPlan = {
  id: string;
  name: string;
  /** Price per month, billed monthly. 0 = free. */
  monthly: number;
  /** Price per month, billed yearly. */
  yearly: number;
  features: string[];
  popular?: boolean;
  metaLabel?: string;
};

export type VitraBilling = "monthly" | "yearly";

export type VitraPricingProps = {
  plans?: VitraPlan[];
  /** Optional custom backdrop image URL. When omitted, renders the native UrbanDash ambient glass backdrop. */
  image?: string;
  defaultYearly?: boolean;
  defaultSelected?: string;
  currency?: string;
  ctaLabel?: string;
  /** Max card tilt in degrees on hover. 0 turns it off. */
  tilt?: number;
  /** Subtle SVG water distortion filter on supported browsers. */
  water?: boolean;
  /** Embed cleanly inside an existing page section instead of taking a full-screen #060606 stage. */
  embedded?: boolean;
  /** Show or hide the monthly/yearly toggle switch. */
  showBillingToggle?: boolean;
  /** Show decimal places even for whole numbers. Defaults to false when price is an integer. */
  alwaysShowDecimals?: boolean;
  onSelect?: (plan: VitraPlan, billing: VitraBilling) => void;
  onBillingChange?: (billing: VitraBilling) => void;
  className?: string;
};

export const DEFAULT_PLANS: VitraPlan[] = [
  {
    id: "pro-partner",
    name: "Pro Partner Plan",
    monthly: 499,
    yearly: 499,
    metaLabel: "Billed monthly · Cancel anytime",
    features: [
      "Live business pin & search discovery in your service area",
      "Instant nearby job requests & real-time customer chat",
      "Custom pricing, booking management & job tracking",
      "Direct customer EFT invoicing with your banking details",
      "Full Business Partner Dashboard access",
    ],
  },
];

const EASE = [0.16, 1, 0.3, 1] as const;
const DIGITS = ["0", "1", "2", "3", "4", "5", "6", "7", "8", "9"];

function useFinePointer() {
  const [fine, setFine] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(hover: hover) and (pointer: fine)");
    setFine(mq.matches);
    const on = () => setFine(mq.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  return fine;
}

function formatPriceString(value: number, alwaysShowDecimals: boolean): string {
  if (!alwaysShowDecimals && Number.isInteger(value)) {
    return String(value);
  }
  return value.toFixed(2);
}

/* ───────────────────────── price odometer ───────────────────────── */

function Odometer({
  value,
  live,
  currency,
  alwaysShowDecimals,
}: {
  value: number;
  live: boolean;
  currency: string;
  alwaysShowDecimals: boolean;
}) {
  if (value === 0) return <span className="vt-price">Free</span>;
  const template = formatPriceString(value, alwaysShowDecimals);
  const current = formatPriceString(live ? value : 0, alwaysShowDecimals).padStart(template.length, "0");
  const chars = current.split("");
  let wheel = 0;

  return (
    <span className="vt-price" aria-hidden="true">
      <span>{currency}</span>
      {chars.map((c, i) => {
        if (c === ".") return <span key={i}>.</span>;
        const delay = 0.06 * wheel++;
        return (
          <span key={i} className="vt-odo">
            <span
              className="vt-odo-col"
              style={{ transform: `translateY(${-Number(c) * 10}%)`, transitionDelay: `${delay}s` }}
            >
              {DIGITS.map((n) => (
                <span key={n}>{n}</span>
              ))}
            </span>
          </span>
        );
      })}
      <span className="vt-per">/m</span>
    </span>
  );
}

/* ───────────────────────── call to action ───────────────────────── */

type Phase = "idle" | "busy" | "done";
type Ripple = { id: number; x: number; y: number; to: number };

function CtaButton({
  label,
  planName,
  selected,
  fine,
  reduce,
  index,
  onConfirm,
}: {
  label: string;
  planName: string;
  selected: boolean;
  fine: boolean;
  reduce: boolean;
  index: number;
  onConfirm: () => void;
}) {
  const body = useRef<HTMLSpanElement>(null);
  const [phase, setPhase] = useState<Phase>("idle");
  const [pressed, setPressed] = useState(false);
  const [ripples, setRipples] = useState<Ripple[]>([]);
  const lx = useSpring(0, { stiffness: 220, damping: 26 });
  const ly = useSpring(0, { stiffness: 220, damping: 26 });

  useEffect(() => {
    if (phase === "idle") return;
    const t = window.setTimeout(
      () => {
        if (phase === "busy") {
          onConfirm();
          setPhase("done");
        } else {
          setPhase("idle");
        }
      },
      phase === "busy" ? (reduce ? 180 : 420) : 1400,
    );
    return () => window.clearTimeout(t);
  }, [phase, onConfirm, reduce]);

  const move = (e: ReactPointerEvent<HTMLButtonElement>) => {
    if (!fine || reduce) return;
    const r = e.currentTarget.getBoundingClientRect();
    lx.set(((e.clientX - r.left) / r.width - 0.5) * 10);
    ly.set(((e.clientY - r.top) / r.height - 0.5) * 6);
  };
  const release = () => {
    setPressed(false);
    lx.set(0);
    ly.set(0);
  };

  const down = (e: ReactPointerEvent<HTMLButtonElement>) => {
    setPressed(true);
    if (reduce || phase !== "idle" || !body.current) return;
    const r = body.current.getBoundingClientRect();
    setRipples((rs) => [
      ...rs,
      { id: e.timeStamp, x: e.clientX - r.left, y: e.clientY - r.top, to: (r.width / 40) * 2.4 },
    ]);
  };

  const text = (
    <>
      <span>{label}</span>
      <span>{label}</span>
    </>
  );

  return (
    <button
      type="button"
      className={`vt-cta vt-in-up${selected ? " is-on" : ""} is-${phase}`}
      style={{ "--vt-d": `${0.7 + index * 0.1}s` } as CSSProperties}
      aria-busy={phase === "busy"}
      aria-disabled={phase !== "idle"}
      onPointerMove={move}
      onPointerDown={down}
      onPointerUp={() => setPressed(false)}
      onPointerLeave={release}
      onPointerCancel={release}
      onClick={() => {
        if (phase === "idle") setPhase("busy");
      }}
    >
      <motion.span
        ref={body}
        className="vt-cta-body"
        aria-hidden="true"
        style={{ x: lx, y: ly }}
        animate={{ scale: pressed && !reduce ? 0.965 : 1 }}
        transition={pressed ? { duration: 0.18, ease: "easeOut" } : { type: "spring", stiffness: 420, damping: 20 }}
      >
        <span className="vt-cta-fill" />
        <span className="vt-cta-shine" />
        {ripples.map((r) => (
          <motion.span
            key={r.id}
            className="vt-ripple"
            style={{ left: r.x, top: r.y }}
            initial={{ scale: 0, opacity: 0.55 }}
            animate={{ scale: r.to, opacity: 0 }}
            transition={{ duration: 0.9, ease: [0.25, 1, 0.5, 1] }}
            onAnimationComplete={() => setRipples((rs) => rs.filter((x) => x.id !== r.id))}
          />
        ))}
        <span className="vt-labels vt-labels-light">{text}</span>
        <span className="vt-labels vt-labels-dark">{text}</span>
        <span className="vt-chip">
          <span className="vt-chip-bg" />
          <span className="vt-arrows">
            <ArrowRight size={14} strokeWidth={2} />
            <ArrowRight size={14} strokeWidth={2} />
          </span>
        </span>
        <span className="vt-spin" />
        <span className="vt-done">
          <Check size={14} strokeWidth={2.4} /> Opening registration
        </span>
      </motion.span>
      <span className="vt-sr">{phase === "busy" ? `Selecting the ${planName}` : `${label} with the ${planName}`}</span>
    </button>
  );
}

/* ───────────────────────── plan card ───────────────────────── */

function PlanCard({
  plan,
  index,
  yearly,
  live,
  ready,
  selected,
  sweep,
  currency,
  ctaLabel,
  tilt,
  fine,
  reduce,
  alwaysShowDecimals,
  singleMode,
  onSelect,
}: {
  plan: VitraPlan;
  index: number;
  yearly: boolean;
  live: boolean;
  ready: boolean;
  selected: boolean;
  sweep: number;
  currency: string;
  ctaLabel: string;
  tilt: number;
  fine: boolean;
  reduce: boolean;
  alwaysShowDecimals: boolean;
  singleMode: boolean;
  onSelect: (id: string) => void;
}) {
  const rx = useSpring(0, { stiffness: 120, damping: 20 });
  const ry = useSpring(0, { stiffness: 120, damping: 20 });
  const gx = useSpring(0, { stiffness: 260, damping: 30 });
  const gy = useSpring(0, { stiffness: 260, damping: 30 });
  const [glare, setGlare] = useState(false);
  const canTilt = fine && !reduce && ready && tilt > 0;

  const move = (e: ReactPointerEvent<HTMLElement>) => {
    if (!canTilt) return;
    const r = e.currentTarget.getBoundingClientRect();
    const px = (e.clientX - r.left) / r.width;
    const py = (e.clientY - r.top) / r.height;
    ry.set((px - 0.5) * tilt);
    rx.set((0.5 - py) * tilt * 0.82);
    gx.set(e.clientX - r.left);
    gy.set(e.clientY - r.top);
    if (!glare) setGlare(true);
  };
  const leave = () => {
    rx.set(0);
    ry.set(0);
    setGlare(false);
  };

  const confirm = useCallback(() => onSelect(plan.id), [onSelect, plan.id]);
  const money = (n: number) => `${currency}${formatPriceString(n, alwaysShowDecimals)}`;
  const meta =
    plan.metaLabel ??
    (plan.monthly === 0 ? "Free forever" : yearly ? `${money(plan.yearly * 12)} billed yearly` : "Billed monthly");
  const spoken = plan.monthly === 0 ? "Free" : `${money(yearly ? plan.yearly : plan.monthly)} per month`;
  const d = (s: number) => ({ "--vt-d": `${s}s` }) as CSSProperties;

  return (
    <article
      className={`vt-slot${plan.popular && !singleMode ? " is-popular" : ""}${selected ? " is-selected" : ""}`}
      aria-labelledby={`${plan.id}-vt-name`}
      onPointerMove={move}
      onPointerLeave={leave}
    >
      <div className="vt-lift" style={d(0.18 + index * 0.12)}>
        <motion.div
          className="vt-card"
          style={{ rotateX: rx, rotateY: ry, transformPerspective: 1100, ...d(0.18 + index * 0.12) }}
        >
          <div className="vt-rim" aria-hidden="true">
            <i />
          </div>
          <div className="vt-sheen" aria-hidden="true" />
          <motion.div
            className="vt-glare"
            aria-hidden="true"
            style={{ x: gx, y: gy }}
            animate={{ opacity: glare ? 1 : 0 }}
            transition={{ duration: glare ? 0.45 : 0.7, ease: EASE }}
          />
          {sweep > 0 && !reduce && (
            <div key={sweep} className="vt-sweep" aria-hidden="true" style={{ animationDelay: `${index * 0.09}s` }} />
          )}

          <header className="vt-head">
            <h3 className="vt-amount">
              <Odometer
                value={yearly ? plan.yearly : plan.monthly}
                live={live}
                currency={currency}
                alwaysShowDecimals={alwaysShowDecimals}
              />
              <span className="vt-sr">{spoken}</span>
            </h3>
            <p className="vt-name vt-in-up" id={`${plan.id}-vt-name`} style={d(0.42 + index * 0.06)}>
              {plan.name}
            </p>
            <p className="vt-meta vt-in-up" style={d(0.48 + index * 0.06)}>
              <span key={meta}>{meta}</span>
            </p>
          </header>

          <hr className="vt-rule" style={d(0.45 + index * 0.1)} />

          <ul className="vt-feats">
            {plan.features.map((f, j) => (
              <li className="vt-feat" key={f} style={d(0.5 + (index * plan.features.length + j) * 0.04)}>
                <span className="vt-feat-ic">
                  <Check size={12} strokeWidth={2.4} />
                </span>
                <span>{f}</span>
              </li>
            ))}
          </ul>

          <CtaButton
            label={ctaLabel}
            planName={plan.name}
            selected={selected}
            fine={fine}
            reduce={reduce}
            index={index}
            onConfirm={confirm}
          />
        </motion.div>
      </div>
    </article>
  );
}

/* ───────────────────────── component ───────────────────────── */

export default function VitraPricing({
  plans = DEFAULT_PLANS,
  image,
  defaultYearly = false,
  defaultSelected,
  currency = "R",
  ctaLabel = "Get Started",
  tilt = 10,
  water = true,
  embedded = true,
  showBillingToggle = false,
  alwaysShowDecimals = false,
  onSelect,
  onBillingChange,
  className = "",
}: VitraPricingProps) {
  const reduce = useReducedMotion() ?? false;
  const fine = useFinePointer();
  const grid = useRef<HTMLDivElement>(null);
  const [yearly, setYearly] = useState(defaultYearly);
  const [live, setLive] = useState(false);
  const [ready, setReady] = useState(false);
  const [sweep, setSweep] = useState(0);
  const [msg, setMsg] = useState("");
  const [selected, setSelected] = useState(
    defaultSelected ?? plans.find((p) => p.popular)?.id ?? plans[0]?.id ?? "",
  );
  const filterId = `vt-water-${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
  const singleMode = plans.length === 1;

  const save = Math.max(
    0,
    ...plans.filter((p) => p.monthly > 0).map((p) => Math.round((1 - p.yearly / p.monthly) * 100)),
  );

  useEffect(() => {
    if (reduce) {
      setLive(true);
      setReady(true);
      return;
    }
    const a = window.setTimeout(() => setLive(true), 450);
    const b = window.setTimeout(() => setReady(true), 1200);
    return () => {
      window.clearTimeout(a);
      window.clearTimeout(b);
    };
  }, [reduce]);

  useLayoutEffect(() => {
    const g = grid.current;
    if (!g || singleMode || g.scrollWidth <= g.clientWidth) return;
    const i = Math.max(0, plans.findIndex((p) => p.popular));
    const el = g.children[i] as HTMLElement | undefined;
    if (el) g.scrollLeft = el.offsetLeft - (g.clientWidth - el.offsetWidth) / 2;
  }, [plans, singleMode]);

  const px = useMotionValue(0);
  const py = useMotionValue(0);
  const sx = useSpring(px, { stiffness: 40, damping: 18 });
  const sy = useSpring(py, { stiffness: 40, damping: 18 });
  const lean = (e: ReactPointerEvent<HTMLElement>) => {
    if (!fine || reduce || !ready) return;
    const r = e.currentTarget.getBoundingClientRect();
    px.set(((e.clientX - r.left) / r.width - 0.5) * -28);
    py.set(((e.clientY - r.top) / r.height - 0.5) * -18);
  };

  const toggle = () => {
    const next = !yearly;
    setYearly(next);
    setSweep((s) => s + 1);
    setMsg(next ? `Billed yearly. You save ${save} percent.` : "Billed monthly.");
    onBillingChange?.(next ? "yearly" : "monthly");
  };

  const choose = useCallback(
    (id: string) => {
      setSelected(id);
      const plan = plans.find((p) => p.id === id);
      if (!plan) return;
      setMsg(`${plan.name} selected.`);
      onSelect?.(plan, yearly ? "yearly" : "monthly");
    },
    [plans, onSelect, yearly],
  );

  return (
    <div
      className={`vt-stage${embedded ? " vt-embedded" : ""}${singleMode ? " vt-single" : ""}${reduce ? " vt-still" : ""} ${className}`}
      aria-label="Partner Pricing"
      onPointerMove={lean}
    >
      <style>{css(water ? filterId : null)}</style>

      {/* Atmospheric UrbanDash Violet/Indigo Water-Glass Backdrop */}
      <div className="vt-photo" aria-hidden="true">
        <div className="vt-drift">
          {image ? (
            <motion.img className="vt-photo-img" src={image} alt="" style={{ x: sx, y: sy }} draggable={false} />
          ) : (
            <motion.div className="vt-urbandash-mesh" style={{ x: sx, y: sy }}>
              <span className="vt-orb vt-orb-a" />
              <span className="vt-orb vt-orb-b" />
              <span className="vt-orb vt-orb-c" />
            </motion.div>
          )}
        </div>
      </div>
      <div className="vt-shade" aria-hidden="true" />

      {water && (
        <svg className="vt-defs" aria-hidden="true" width="0" height="0">
          <filter id={filterId} x="0" y="0" width="100%" height="100%" colorInterpolationFilters="sRGB">
            <feTurbulence type="fractalNoise" baseFrequency="0.006 0.011" numOctaves={2} seed={7} result="n" />
            <feDisplacementMap in="SourceGraphic" in2="n" scale={36} xChannelSelector="R" yChannelSelector="G" result="d" />
            <feGaussianBlur in="d" stdDeviation={8} result="b" />
            <feColorMatrix in="b" type="saturate" values="1.35" />
          </filter>
        </svg>
      )}

      <div ref={grid} className={`vt-grid${singleMode ? " vt-grid-single" : ""}`}>
        {plans.map((p, i) => (
          <div key={p.id} className="contents">
            <PlanCard
              plan={p}
              index={i}
              yearly={yearly}
              live={live}
              ready={ready}
              selected={selected === p.id}
              sweep={sweep}
              currency={currency}
              ctaLabel={ctaLabel}
              tilt={tilt}
              fine={fine}
              reduce={reduce}
              alwaysShowDecimals={alwaysShowDecimals}
              singleMode={singleMode}
              onSelect={choose}
            />
          </div>
        ))}
      </div>

      {showBillingToggle && (
        <div className="vt-billing-row vt-in-up" style={{ "--vt-d": "0.9s" } as CSSProperties}>
          <button
            type="button"
            role="switch"
            aria-checked={yearly}
            className={`vt-billing${yearly ? " is-on" : ""}`}
            onClick={toggle}
          >
            <span className="vt-switch" aria-hidden="true">
              <span className="vt-switch-on" />
              <span className="vt-knob">
                <i>
                  <b />
                </i>
              </span>
            </span>
            <span>Billed Yearly</span>
            {save > 0 && (
              <span className="vt-save" aria-hidden={!yearly}>
                Save {save}%
              </span>
            )}
          </button>
        </div>
      )}

      <p className="vt-sr" aria-live="polite">
        {msg}
      </p>
    </div>
  );
}

/* ───────────────────────── styles ───────────────────────── */

const css = (filterId: string | null) => `
.vt-stage{
  --vt-cream:#FFFFFF;
  --vt-ink:#0E0D1F;
  --vt-violet:#6450FF;
  --vt-lavender:#8C78FF;
  --vt-lilac:#C4B5FD;
  --vt-amber:#A596FF;
  --vt-cyan:#EDE8FF;
  --vt-ease:cubic-bezier(.22,1,.36,1);
  --vt-expo:cubic-bezier(.16,1,.3,1);
  --vt-spring:cubic-bezier(.34,1.56,.64,1);
  position:relative; isolation:isolate; min-height:100dvh; width:100%;
  display:flex; flex-direction:column; align-items:center; justify-content:center;
  padding:clamp(28px,6vh,72px) 16px clamp(28px,5vh,56px); overflow:hidden;
  background:#0E0D1F; color:rgba(255,255,255,.94);
  font-family:var(--font-sans,"Geist Variable",ui-sans-serif,system-ui,sans-serif);
  font-size:14px; line-height:1.45;
  -webkit-font-smoothing:antialiased; color-scheme:dark;
}
.vt-stage.vt-embedded{
  min-height:unset;
  border-radius:2.5rem;
  padding:clamp(24px,4vw,44px);
  border:none;
  box-shadow:0 30px 80px -20px rgba(100,80,255,.35);
  background:linear-gradient(135deg,#6450FF 0%,#8C78FF 50%,#A596FF 100%);
}
.vt-stage *,.vt-stage *::before,.vt-stage *::after{box-sizing:border-box}
.vt-stage button{font:inherit;color:inherit}
.vt-sr{position:absolute!important;width:1px;height:1px;margin:-1px;padding:0;overflow:hidden;clip-path:inset(50%);white-space:nowrap;border:0}

/* backdrop */
.vt-photo{position:absolute;inset:0;z-index:0;overflow:hidden;pointer-events:none;animation:vt-fade 1.2s ease-out both}
.vt-drift{position:absolute;inset:-8%;animation:vt-drift 16s ease-in-out infinite alternate}
.vt-photo-img{width:100%;height:100%;object-fit:cover;display:block;scale:1.06;user-select:none}
.vt-urbandash-mesh{
  position:relative; width:100%; height:100%;
  background:transparent;
}
.vt-orb{position:absolute;border-radius:9999px;filter:blur(110px);opacity:1;pointer-events:none}
.vt-orb-a{width:65%;height:65%;top:-20%;left:-18%;background:rgba(255,255,255,.14)}
.vt-orb-b{width:60%;height:60%;bottom:-20%;right:-15%;background:rgba(255,255,255,.12)}
.vt-orb-c{width:38%;height:38%;top:28%;right:14%;background:rgba(255,255,255,.08)}

.vt-shade{position:absolute;inset:0;z-index:0;pointer-events:none;background:
  radial-gradient(110% 90% at 50% 45%,rgba(14,13,31,.06),rgba(14,13,31,.42)),
  linear-gradient(180deg,rgba(14,13,31,.16),rgba(14,13,31,.06) 45%,rgba(14,13,31,.28))}
.vt-stage.vt-embedded .vt-shade{display:none}
.vt-defs{position:absolute;width:0;height:0}
@keyframes vt-fade{from{opacity:0}}
@keyframes vt-drift{to{transform:translate(-18px,12px) scale(1.04)}}

/* intro: each part rises on its own delay (--vt-d) */
.vt-lift{display:flex;flex:1;width:100%;animation:vt-lift 1.2s var(--vt-expo) var(--vt-d) both;transform-origin:50% 100%}
.vt-in-up{animation:vt-up .75s var(--vt-expo) var(--vt-d) both}
@keyframes vt-lift{from{transform:translateY(32px) scale(.98)}}
@keyframes vt-up{from{transform:translateY(14px);opacity:0}}
@keyframes vt-in{from{opacity:0}}
@keyframes vt-draw{from{transform:scaleX(0)}}
@keyframes vt-feat{from{transform:translateX(-12px);opacity:0}}
@keyframes vt-ic{from{transform:scale(0) rotate(-90deg)}}

/* grid */
.vt-grid{position:relative;z-index:2;display:grid;grid-template-columns:repeat(3,minmax(0,330px));justify-content:center;gap:18px;width:100%}
.vt-grid.vt-grid-single{grid-template-columns:minmax(0,410px);justify-content:center}
.vt-slot{position:relative;display:flex;width:100%}

.vt-card{
  position:relative;flex:1;display:flex;flex-direction:column;min-height:470px;width:100%;
  border-radius:28px;border:1px solid rgba(255,255,255,.32);
  background:
    linear-gradient(150deg,rgba(255,255,255,.24),rgba(255,255,255,.10) 40%,rgba(255,255,255,.06) 72%,rgba(255,255,255,.18)),
    rgba(255,255,255,.08);
  -webkit-backdrop-filter:blur(18px) saturate(165%);backdrop-filter:blur(18px) saturate(165%);
  ${filterId ? `backdrop-filter:url(#${filterId}) blur(12px) saturate(155%) brightness(1.03);` : ""}
  box-shadow:
    inset 1.5px 1.5px 0 rgba(255,255,255,.55),
    inset -1px -1px 0 rgba(255,255,255,.18),
    inset 0 0 0 1px rgba(255,255,255,.1),
    inset 0 18px 40px -18px rgba(255,255,255,.24),
    inset 0 -30px 60px -30px rgba(255,255,255,.14),
    0 24px 60px -22px rgba(48,34,140,.42);
  text-shadow:0 1px 10px rgba(64,46,180,.28);overflow:hidden;
  animation:vt-in 1.1s var(--vt-expo) var(--vt-d) both;
}

/* iridescent rim: a turning conic masked to the 1px edge */
.vt-rim{position:absolute;inset:0;z-index:3;border-radius:inherit;padding:1.2px;
  -webkit-mask:linear-gradient(#000 0 0) content-box,linear-gradient(#000 0 0);-webkit-mask-composite:xor;
  mask:linear-gradient(#000 0 0) content-box exclude,linear-gradient(#000 0 0);
  overflow:hidden;pointer-events:none;opacity:.75;transition:opacity .7s var(--vt-ease)}
.vt-rim i{position:absolute;inset:-60%;animation:vt-spin 10s linear infinite;background:conic-gradient(from 0deg,
  transparent 0 6%,var(--vt-lilac) 12%,rgba(255,255,255,.95) 16%,transparent 24%,transparent 34%,rgba(255,255,255,.95) 40%,transparent 48%,
  transparent 58%,var(--vt-lavender) 64%,transparent 72%,transparent 82%,rgba(255,255,255,.8) 88%,transparent 94%)}
.vt-slot.is-selected .vt-rim,.vt-slot:hover .vt-rim{opacity:1}
@keyframes vt-spin{to{transform:rotate(1turn)}}

.vt-sheen{position:absolute;inset:0;pointer-events:none;background:
  radial-gradient(70% 34% at 18% 0%,rgba(255,255,255,.34),transparent 70%),
  radial-gradient(60% 24% at 90% 100%,rgba(196,181,253,.18),transparent 70%),
  linear-gradient(115deg,transparent 38%,rgba(255,255,255,.08) 46%,transparent 54%)}
.vt-glare{position:absolute;left:0;top:0;width:440px;height:440px;margin:-220px 0 0 -220px;border-radius:50%;pointer-events:none;opacity:0;
  background:radial-gradient(circle,rgba(255,255,255,.16),rgba(237,232,255,.05) 36%,transparent 64%)}
.vt-sweep{position:absolute;top:-10%;bottom:-10%;left:0;width:70%;pointer-events:none;
  background:linear-gradient(100deg,transparent 20%,rgba(255,255,255,.08) 42%,rgba(255,255,255,.2) 50%,rgba(255,255,255,.08) 58%,transparent 80%);
  animation:vt-sweep 1.15s cubic-bezier(.65,0,.35,1) both}
@keyframes vt-sweep{from{transform:translateX(-170%)}to{transform:translateX(170%)}}

.vt-head,.vt-rule,.vt-feats,.vt-cta{position:relative;z-index:2;text-align:left}

.vt-head{padding:34px 30px 0}
.vt-amount{
  margin:0;
  font-family:var(--font-heading,"Geist Variable",ui-sans-serif,system-ui,sans-serif);
  font-size:clamp(38px,3.6vw,48px);
  font-weight:800;
  line-height:1.05;
  letter-spacing:-.03em;
  color:var(--vt-cream);
}
.vt-name{
  margin:10px 0 0;
  font-size:15px;
  font-weight:700;
  color:rgba(255,255,255,.94);
  letter-spacing:-.01em;
}
.vt-meta{margin:3px 0 0;height:1.5em;overflow:clip;font-size:12.5px;font-weight:500;color:rgba(237,232,255,.78);text-shadow:none}
.vt-meta span{display:block;animation:vt-rise .6s var(--vt-ease) both}
@keyframes vt-rise{from{transform:translateY(100%);opacity:0}}
.vt-rule{margin:22px 30px 24px;height:1px;border:0;background:linear-gradient(90deg,rgba(255,255,255,.36),rgba(255,255,255,.1));
  transform-origin:0 50%;animation:vt-draw 1s var(--vt-expo) var(--vt-d) both}
.vt-feats{list-style:none;margin:0 0 32px;padding:0 30px;display:grid;gap:14px}
.vt-feat{display:flex;align-items:center;gap:14px;font-size:13px;font-weight:500;line-height:1.45;color:rgba(255,255,255,.94);animation:vt-feat .75s var(--vt-expo) var(--vt-d) both}
.vt-feat-ic{flex:none;display:grid;place-items:center;width:24px;height:24px;border-radius:50%;color:var(--vt-cream);
  background:rgba(255,255,255,.14);border:1px solid rgba(255,255,255,.22);animation:vt-ic .7s cubic-bezier(.34,2.2,.64,1) calc(var(--vt-d) + .05s) both}

/* price odometer */
.vt-price{display:inline-flex;align-items:baseline;font-variant-numeric:tabular-nums;text-shadow:none}
.vt-odo{display:inline-block;height:1.08em;overflow:clip;vertical-align:bottom}
.vt-odo-col{display:flex;flex-direction:column;transition:transform 1.05s var(--vt-expo)}
.vt-odo-col>span{display:block;height:1.08em;line-height:1.08;text-align:center}
.vt-per{margin-left:.08em;font-size:0.46em;font-weight:600;color:rgba(237,232,255,.78);letter-spacing:0}

/* call to action: the button is a still hit area, the body leans and sinks */
.vt-cta{position:relative;display:block;margin:auto 12px 12px;height:54px;padding:0;border:0;border-radius:999px;background:none;
  cursor:pointer;touch-action:manipulation;font-size:12px;font-weight:800;letter-spacing:.12em;text-transform:uppercase;-webkit-tap-highlight-color:transparent}
.vt-cta[aria-disabled="true"]{cursor:default}
.vt-cta.is-busy{cursor:progress}
.vt-cta:focus{outline:0}
.vt-cta:focus-visible .vt-cta-body{outline:2px solid var(--vt-cream);outline-offset:4px}
.vt-cta::before{content:"";position:absolute;inset:8px 14px -6px;border-radius:inherit;pointer-events:none;
  background:radial-gradient(60% 100% at 50% 100%,rgba(255,255,255,.32),transparent 70%);opacity:0;transition:opacity .6s var(--vt-ease)}
.vt-cta.is-on::before,.vt-cta.is-busy::before,.vt-cta.is-done::before{opacity:1}
.vt-cta-body{position:absolute;inset:0;display:block;overflow:hidden;border-radius:inherit;
  background:linear-gradient(180deg,rgba(255,255,255,.16),rgba(255,255,255,.04) 60%),rgba(14,13,31,.62);
  box-shadow:inset 0 1px 0 rgba(255,255,255,.22),inset 0 -1px 0 rgba(14,13,31,.45),0 12px 26px -12px rgba(14,13,31,.78)}
.vt-cta-body::after{content:"";position:absolute;inset:0;z-index:6;border-radius:inherit;padding:1px;pointer-events:none;
  background:linear-gradient(180deg,rgba(255,255,255,.6),rgba(255,255,255,.14) 50%,rgba(255,255,255,.3));
  -webkit-mask:linear-gradient(#000 0 0) content-box,linear-gradient(#000 0 0);-webkit-mask-composite:xor;
  mask:linear-gradient(#000 0 0) content-box exclude,linear-gradient(#000 0 0);opacity:.72;transition:opacity .4s var(--vt-ease)}
.vt-cta:hover .vt-cta-body::after{opacity:1}
.vt-cta-fill{position:absolute;inset:0;border-radius:inherit;background:linear-gradient(180deg,#FFFFFF,#F5F3FF 75%,#EDE8FF);
  box-shadow:inset 0 -2px 6px rgba(100,80,255,.08),inset 0 1px 0 #FFFFFF;transform:translateY(102%);transition:transform .65s var(--vt-ease)}
.vt-cta.is-on .vt-cta-fill,.vt-cta.is-busy .vt-cta-fill,.vt-cta.is-done .vt-cta-fill{transform:none}
.vt-cta-shine{position:absolute;top:0;bottom:0;left:0;width:45%;z-index:2;pointer-events:none;
  background:linear-gradient(100deg,transparent,rgba(255,255,255,.24) 50%,transparent);transform:translateX(-160%) skewX(-18deg)}
.vt-cta.is-on .vt-cta-shine{background:linear-gradient(100deg,transparent,rgba(255,255,255,.95) 50%,transparent)}
.vt-cta:hover .vt-cta-shine{animation:vt-shine .95s var(--vt-ease)}
@keyframes vt-shine{to{transform:translateX(330%) skewX(-18deg)}}
.vt-labels{position:absolute;left:0;right:0;top:50%;z-index:3;height:1.6em;margin-top:-.8em;line-height:1.6em;display:grid;overflow:clip;
  transition:opacity .4s var(--vt-ease),transform .55s var(--vt-ease)}
.vt-labels>span{grid-area:1/1;place-self:center;transition:transform .55s var(--vt-ease)}
.vt-labels>span+span{transform:translateY(110%)}
.vt-cta:hover .vt-labels>span:first-child{transform:translateY(-110%)}
.vt-cta:hover .vt-labels>span+span{transform:none}
.vt-labels-light{color:var(--vt-cream)}
.vt-labels-dark{color:var(--vt-ink);opacity:0}
.vt-cta.is-on .vt-labels-light{opacity:0}
.vt-cta.is-on .vt-labels-dark{opacity:1}
.vt-chip{position:absolute;top:6px;bottom:6px;right:6px;z-index:4;aspect-ratio:1;display:grid;place-items:center;border-radius:50%;overflow:hidden;
  transition:opacity .35s var(--vt-ease),transform .5s var(--vt-spring)}
.vt-chip-bg{position:absolute;inset:0;border-radius:inherit;background:rgba(255,255,255,.12);border:1px solid rgba(255,255,255,.18)}
.vt-chip-bg::after{content:"";position:absolute;inset:-1px;border-radius:inherit;background:var(--vt-cream);transform:scale(0);transition:transform .5s var(--vt-spring)}
.vt-cta:hover .vt-chip-bg::after{transform:none}
.vt-cta.is-on .vt-chip-bg,.vt-cta.is-on .vt-chip-bg::after{background:var(--vt-ink);border-color:var(--vt-ink)}
.vt-arrows{position:relative;width:14px;height:14px}
.vt-arrows svg{position:absolute;inset:0;transition:transform .5s var(--vt-ease)}
.vt-arrows svg:first-child{color:var(--vt-cream)}
.vt-arrows svg+svg{color:var(--vt-ink);transform:translateX(-190%)}
.vt-cta.is-on .vt-arrows svg{color:var(--vt-cream)}
.vt-cta:hover .vt-arrows svg:first-child{transform:translateX(190%)}
.vt-cta:hover .vt-arrows svg+svg{transform:none}
.vt-spin{position:absolute;left:50%;top:50%;z-index:5;width:20px;height:20px;margin:-10px 0 0 -10px;border-radius:50%;
  border:2px solid rgba(14,13,31,.16);border-top-color:var(--vt-ink);opacity:0;transition:opacity .3s var(--vt-ease)}
.vt-cta.is-busy .vt-spin{opacity:1;animation:vt-spin .7s linear infinite}
.vt-done{position:absolute;inset:0;z-index:5;display:flex;align-items:center;justify-content:center;gap:8px;color:var(--vt-ink);
  opacity:0;transform:translateY(100%);transition:opacity .45s var(--vt-ease),transform .55s var(--vt-spring)}
.vt-done svg{transform:scale(0) rotate(-45deg);transition:transform .5s var(--vt-spring) .12s}
.vt-cta.is-done .vt-done{opacity:1;transform:none}
.vt-cta.is-done .vt-done svg{transform:none}
.vt-cta.is-busy .vt-labels,.vt-cta.is-done .vt-labels{opacity:0!important;transform:translateY(-100%)}
.vt-cta.is-busy .vt-chip,.vt-cta.is-done .vt-chip{opacity:0;transform:scale(.5)}
.vt-ripple{position:absolute;z-index:2;width:40px;height:40px;margin:-20px 0 0 -20px;border-radius:50%;pointer-events:none;background:rgba(100,80,255,.22)}

/* billing switch */
.vt-billing-row{position:relative;z-index:2;margin-top:clamp(20px,3vh,32px)}
.vt-billing{display:inline-flex;align-items:center;gap:14px;padding:8px 12px;border:0;border-radius:999px;background:none;cursor:pointer;
  font-size:16px;font-weight:400;color:rgba(255,255,255,.86)}
.vt-billing:focus{outline:0}
.vt-billing:focus-visible{outline:2px solid var(--vt-cream);outline-offset:4px}
.vt-switch{position:relative;flex:none;width:46px;height:26px;border-radius:999px;border:1px solid rgba(255,255,255,.34);background:rgba(255,255,255,.08)}
.vt-switch-on{position:absolute;inset:-1px;border-radius:inherit;background:var(--vt-cream);opacity:0;transition:opacity .35s var(--vt-ease)}
.vt-knob{position:absolute;top:3px;left:3px;width:18px;height:18px;transition:transform .55s var(--vt-spring)}
.vt-knob i{position:relative;display:block;width:100%;height:100%;border-radius:50%;background:var(--vt-cream);transition:transform .3s var(--vt-spring)}
.vt-knob i::before{content:"";position:absolute;inset:0;border-radius:50%;background:var(--vt-ink);opacity:0;transition:opacity .3s var(--vt-ease)}
.vt-knob b{position:absolute;inset:6px;border-radius:50%;background:var(--vt-cream);opacity:0;transition:opacity .3s var(--vt-ease) .1s}
.vt-billing:active .vt-knob i{transform:scaleX(1.3)}
.vt-billing.is-on .vt-switch-on{opacity:1}
.vt-billing.is-on .vt-knob{transform:translateX(20px)}
.vt-billing.is-on .vt-knob i::before,.vt-billing.is-on .vt-knob b{opacity:1}
.vt-save{padding:4px 10px;border-radius:999px;font-size:11px;font-weight:600;color:var(--vt-ink);
  background:var(--vt-cream);border:1px solid rgba(255,255,255,.5);opacity:0;transform:translateX(-10px) scale(.85);
  transition:opacity .4s var(--vt-ease),transform .6s var(--vt-spring)}
.vt-billing.is-on .vt-save{opacity:1;transform:none}

@media (max-width:1080px){
  .vt-grid{grid-template-columns:repeat(3,minmax(0,300px));gap:14px}
  .vt-grid.vt-grid-single{grid-template-columns:minmax(0,410px)}
  .vt-head{padding-inline:24px}.vt-rule{margin-inline:24px}
  .vt-feats{padding-inline:24px;gap:12px}.vt-feat{gap:12px;font-size:12.5px}
}
@media (max-width:820px){
  .vt-stage:not(.vt-single){justify-content:flex-start;padding-top:44px}
  .vt-grid:not(.vt-grid-single){grid-template-columns:none;grid-auto-flow:column;grid-auto-columns:min(82vw,330px);justify-content:start;gap:14px;
    overflow-x:auto;scroll-snap-type:x mandatory;overscroll-behavior-x:contain;
    padding:30px calc((100vw - min(82vw,330px)) / 2);margin-inline:-16px;width:100vw;scrollbar-width:none}
  .vt-grid::-webkit-scrollbar{display:none}
  .vt-slot{scroll-snap-align:center}
  .vt-card{min-height:440px}
  .vt-stage.vt-embedded{border-radius:2rem;padding:20px}
  .vt-head{padding:28px 22px 0}.vt-rule{margin:18px 22px 20px}.vt-feats{padding:0 22px}
}

.vt-still *,.vt-still *::before,.vt-still *::after{animation:none!important;transition-duration:.01ms!important}
@media (prefers-contrast:more){
  .vt-card{border-color:rgba(255,255,255,.6);background:rgba(14,13,31,.92)}
  .vt-feat,.vt-meta,.vt-billing{color:var(--vt-cream)}
}
@media (forced-colors:active){
  .vt-card{border:1px solid CanvasText}
  .vt-cta,.vt-switch{border:1px solid ButtonText}
}
`;
