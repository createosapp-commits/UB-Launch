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
import { Check } from "lucide-react";
import { GlassButton } from "@/components/ui/apple-tahoe-liquid-glass-button";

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

function CtaButton({
  label,
  planName,
  index,
  onConfirm,
}: {
  label: string;
  planName: string;
  index: number;
  onConfirm: () => void;
}) {
  return (
    <div className="vt-in-up mt-auto px-5 pb-5 relative z-[2]" style={{ "--vt-d": `${0.7 + index * 0.1}s` } as CSSProperties}>
      <GlassButton
        type="button"
        size="sm"
        glassColor="rgba(255, 255, 255, 0.72)"
        onClick={onConfirm}
        aria-label={`${label} with the ${planName}`}
        className="w-full h-12 rounded-full px-6 text-[10px] font-black uppercase tracking-widest text-[#1A1830] border-none cursor-pointer whitespace-nowrap"
      >
        {label}
      </GlassButton>
    </div>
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
.vt-stage .vt-billing{font:inherit;color:inherit}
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
