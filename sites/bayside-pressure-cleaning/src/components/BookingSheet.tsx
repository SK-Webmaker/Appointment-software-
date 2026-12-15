import { AnimatePresence, motion } from "framer-motion";
import { ArrowLeft, ArrowRight, Check, Mail, MessageSquare, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { BOOKING, FLOW, SITE } from "@/site.config";
import { pickLabel, type FlowStep } from "@/booking/types";
import { useBooking } from "@/context/booking";
import { useReducedMotionSafe } from "@/lib/motion";
import { lockScroll } from "@/lib/smooth";
import {
  dayLabel,
  freeTimes,
  makeRef,
  openDays,
  timeLabel,
  validEmail,
  validPhone,
} from "@/lib/slots";

const EASE = [0.22, 1, 0.36, 1] as const;
const COLS = { 1: "grid-cols-1", 2: "sm:grid-cols-2", 3: "grid-cols-2 sm:grid-cols-3", 4: "grid-cols-4" };

type Done = { ref: string; rows: [string, string][]; name: string; message: string; subject: string };

/**
 * The quote request, step by step, read from FLOW in site.config.ts: what
 * needs cleaning, the property, then your details. It ends with the request
 * written out, ready to send to Lucas by email or text (with photos).
 * Everything you pick is kept if you close it and come back.
 */
export function BookingSheet() {
  const b = useBooking();
  const { sheetOpen, closeSheet, picks, setPick, day, setDay, time, setTime } = b;
  const reduce = useReducedMotionSafe();
  const panel = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const [step, setStep] = useState(0);
  const [dir, setDir] = useState(1);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [suburb, setSuburb] = useState("");
  const [notes, setNotes] = useState("");
  const [tried, setTried] = useState(false);
  const [done, setDone] = useState<Done | null>(null);
  const days = useMemo(() => (sheetOpen ? openDays(10) : []), [sheetOpen]);
  const times = useMemo(() => (day ? freeTimes(day) : []), [day]);

  const ok = (s: FlowStep) => {
    if (s.kind === "choose") return s.groups.every((g) => !!picks[g.key]);
    if (s.kind === "when") return !!day && time !== null && times.includes(time as never);
    return (
      name.trim().length > 1 && validPhone(phone) && (!s.email || validEmail(email))
    );
  };
  const ready = FLOW.map(ok);
  const last = FLOW.length - 1;

  // open on the first step that still needs an answer
  useEffect(() => {
    if (!sheetOpen) return;
    setDone(null);
    setTried(false);
    const first = FLOW.findIndex((s) => s.kind !== "details" && !ok(s));
    setStep(first === -1 ? last : first);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sheetOpen]);

  // lock the page, trap focus, Escape closes, focus goes back where it was
  useEffect(() => {
    if (!sheetOpen) return undefined;
    const opener = document.activeElement as HTMLElement | null;
    const release = lockScroll();
    const t = window.setTimeout(
      () => panel.current?.querySelector<HTMLElement>("[data-autofocus]")?.focus(),
      60,
    );
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeSheet();
      if (e.key !== "Tab" || !panel.current) return;
      const f = panel.current.querySelectorAll<HTMLElement>(
        'a[href],button:not([disabled]),input,textarea,[tabindex]:not([tabindex="-1"])',
      );
      const first = f[0];
      const lastEl = f[f.length - 1];
      if (!first || !lastEl) return;
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        lastEl.focus();
      } else if (!e.shiftKey && document.activeElement === lastEl) {
        e.preventDefault();
        first.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener("keydown", onKey);
      release();
      opener?.focus?.();
    };
  }, [sheetOpen, closeSheet]);

  const go = (n: number) => {
    setDir(n > step ? 1 : -1);
    setStep(n);
    setTried(false);
    body.current?.scrollTo({ top: 0 });
  };
  const next = () => {
    if (step === last) return confirm();
    if (ready[step]) go(step + 1);
    else setTried(true);
  };
  const summary = (): [string, string][] => {
    const rows: [string, string][] = [];
    for (const s of FLOW) {
      if (s.kind === "choose")
        for (const g of s.groups) {
          const l = pickLabel(FLOW, g.key, picks[g.key]);
          if (l) rows.push([g.label, l]);
        }
      if (s.kind === "when" && day && time !== null)
        rows.push([s.label, `${dayLabel(day, { weekday: "long", day: "numeric", month: "long" })}, ${timeLabel(time)}`]);
    }
    return rows;
  };
  const confirm = () => {
    setTried(true);
    const firstBad = ready.findIndex((r) => !r);
    if (firstBad !== -1) {
      if (firstBad !== step) go(firstBad);
      return;
    }
    const ref = makeRef(SITE.refPrefix, `${JSON.stringify(picks)}${name}${phone}`);
    const rows = summary();
    if (suburb.trim()) rows.push(["Suburb", suburb.trim()]);
    const service = rows.find((r) => r[0] === "Service")?.[1] ?? "Pressure cleaning";
    const lines = [
      `Hi ${SITE.owner},`,
      "",
      "I'd like a free quote, please.",
      "",
      ...rows.map(([k, v]) => `${k}: ${v}`),
      ...(notes.trim() ? ["", `Notes: ${notes.trim()}`] : []),
      "",
      `Name: ${name.trim()}`,
      `Mobile: ${phone.trim()}`,
      ...(email.trim() ? [`Email: ${email.trim()}`] : []),
      "",
      `Reference: ${ref}`,
    ];
    setDone({
      ref,
      rows,
      name: name.trim(),
      message: lines.join("\n"),
      subject: `Free quote request: ${service} (${ref})`,
    });
    setDir(1);
    setStep(FLOW.length);
  };
  const finish = () => {
    b.reset();
    setName("");
    setPhone("");
    setEmail("");
    setSuburb("");
    setNotes("");
    closeSheet();
  };

  const s = FLOW[step];
  const chosen = summary()
    .map((r) => r[1])
    .join(" · ");

  return (
    <AnimatePresence>
      {sheetOpen && (
        <motion.div className="fixed inset-0 z-[80]" initial={{ opacity: 1 }} exit={{ opacity: 1 }}>
          <motion.button
            type="button"
            aria-label="Close"
            tabIndex={-1}
            className="absolute inset-0 h-full w-full cursor-default bg-noir/75"
            onClick={closeSheet}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.4 }}
          />
          <motion.div
            ref={panel}
            role="dialog"
            aria-modal="true"
            aria-labelledby="sheet-title"
            className="absolute inset-x-0 bottom-0 flex h-[92svh] flex-col overflow-hidden rounded-t-[22px] bg-card text-ink shadow-2xl md:inset-y-0 md:left-auto md:right-0 md:h-auto md:w-[580px] md:rounded-none md:rounded-l-[22px]"
            initial={reduce ? { opacity: 0 } : { y: "100%" }}
            animate={reduce ? { opacity: 1 } : { y: 0 }}
            exit={reduce ? { opacity: 0 } : { y: "100%" }}
            transition={{ duration: 0.6, ease: EASE }}
          >
            <div className="h-1.5 w-full bg-rose" aria-hidden="true" />
            <div className="flex items-start justify-between gap-4 px-6 pb-3 pt-4 md:px-8 md:pt-7">
              <div>
                <p className="eyebrow">{BOOKING.eyebrow}</p>
                <h2 id="sheet-title" className="mt-2 text-[36px] leading-[0.95]">
                  {done ? (
                    <>
                      {BOOKING.done[0]} <em className="text-rose">{BOOKING.done[1]}</em>
                    </>
                  ) : (
                    <>
                      {BOOKING.title[0]} <em className="text-rose">{BOOKING.title[1]}</em>
                    </>
                  )}
                </h2>
              </div>
              <button
                type="button"
                onClick={closeSheet}
                data-autofocus
                className="grid h-11 w-11 shrink-0 place-items-center rounded-full border border-ink/15 hover:bg-ink hover:text-card"
                aria-label="Close"
              >
                <X size={20} strokeWidth={1.6} />
              </button>
            </div>

            {!done && (
              <ol
                className="grid gap-1.5 px-6 md:px-8"
                style={{ gridTemplateColumns: `repeat(${FLOW.length}, minmax(0, 1fr))` }}
                aria-label="Steps"
              >
                {FLOW.map((f, i) => (
                  <li key={f.id}>
                    <button
                      type="button"
                      onClick={() => (i <= step || ready.slice(0, i).every(Boolean) ? go(i) : null)}
                      aria-current={i === step ? "step" : undefined}
                      className="group w-full pt-2 text-left"
                    >
                      <span
                        className={`block h-[3px] rounded-full transition-colors duration-500 ${i < step || (i === step && ready[i]) ? "bg-rose" : i === step ? "bg-ink/40" : "bg-ink/12"}`}
                      />
                      <span
                        className={`mt-1.5 block truncate text-[12px] font-medium ${i === step ? "text-ink" : "text-ash"}`}
                      >
                        {f.label}
                      </span>
                    </button>
                  </li>
                ))}
              </ol>
            )}

            <div ref={body} className="relative min-h-0 flex-1 overflow-y-auto overscroll-contain">
              <AnimatePresence mode="wait" initial={false} custom={dir}>
                <motion.div
                  key={done ? "done" : step}
                  custom={dir}
                  className="px-6 pb-8 pt-5 md:px-8"
                  initial={reduce ? { opacity: 0 } : { opacity: 0, x: 40 * dir }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={reduce ? { opacity: 0 } : { opacity: 0, x: -40 * dir }}
                  transition={{ duration: 0.35, ease: EASE }}
                >
                  {done ? (
                    <DoneView done={done} onDone={finish} />
                  ) : s?.kind === "choose" ? (
                    <div data-step-kind="choose">
                      <h3 className="text-[24px] leading-tight">{s.title}</h3>
                      {s.intro && <p className="mt-1 text-[15px] text-ash">{s.intro}</p>}
                      {s.groups.map((g) => (
                        <fieldset key={g.key} className="mt-5 min-w-0">
                          <legend className="mb-2.5 text-[13px] font-semibold uppercase tracking-[0.12em] text-ash">
                            {g.label}
                          </legend>
                          <div
                            role="radiogroup"
                            aria-label={g.label}
                            data-group={g.key}
                            className={`grid gap-2 ${COLS[g.columns ?? 2]}`}
                          >
                            {g.options.map((o) => {
                              const on = picks[g.key] === o.id;
                              return (
                                <button
                                  key={o.id}
                                  type="button"
                                  role="radio"
                                  aria-checked={on}
                                  onClick={() => setPick(g.key, o.id)}
                                  className={`flex min-h-[48px] items-start justify-between gap-3 rounded-[12px] border-2 px-4 py-3 text-left transition-colors duration-200 ${on ? "border-rose bg-rose/10" : "border-ink/12 hover:border-ink/40"}`}
                                >
                                  <span className="min-w-0">
                                    <span className="block text-[15.5px] font-semibold leading-snug">
                                      {o.label}
                                    </span>
                                    {o.note && (
                                      <span className="mt-0.5 block text-[13.5px] leading-snug text-ash">
                                        {o.note}
                                      </span>
                                    )}
                                  </span>
                                  {o.meta && (
                                    <span className="shrink-0 pt-0.5 text-right text-[12.5px] font-medium text-ash">
                                      {o.meta}
                                    </span>
                                  )}
                                </button>
                              );
                            })}
                          </div>
                          {tried && !picks[g.key] && (
                            <p className="mt-2 text-[13.5px] font-medium text-rose" role="alert">
                              Choose one to carry on.
                            </p>
                          )}
                        </fieldset>
                      ))}
                    </div>
                  ) : s?.kind === "when" ? (
                    <div data-step-kind="when">
                      <h3 className="text-[24px] leading-tight">{s.title}</h3>
                      {s.intro && <p className="mt-1 text-[15px] text-ash">{s.intro}</p>}
                      <p className="mt-5 text-[13px] font-semibold uppercase tracking-[0.12em] text-ash">
                        Day
                      </p>
                      <div
                        role="radiogroup"
                        aria-label="Day"
                        className="no-scrollbar -mx-6 mt-2.5 flex gap-2 overflow-x-auto px-6 pb-1 md:-mx-8 md:px-8"
                      >
                        {days.map((d) => {
                          const on = d.iso === day;
                          return (
                            <button
                              key={d.iso}
                              type="button"
                              role="radio"
                              aria-checked={on}
                              data-day={d.iso}
                              disabled={d.closed}
                              onClick={() => setDay(d.iso)}
                              className={`flex min-w-[64px] shrink-0 flex-col items-center rounded-[12px] border-2 px-2 py-2.5 transition-colors disabled:cursor-not-allowed disabled:opacity-35 ${on ? "border-rose bg-rose/10" : "border-ink/12 hover:border-ink/40"}`}
                            >
                              <span className="text-[12px] font-medium uppercase text-ash">
                                {dayLabel(d.iso, { weekday: "short" })}
                              </span>
                              <span className="text-[20px] font-semibold leading-tight">
                                {dayLabel(d.iso, { day: "numeric" })}
                              </span>
                              <span className="text-[11.5px] text-ash">
                                {d.closed ? "Closed" : dayLabel(d.iso, { month: "short" })}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                      <p className="mt-6 text-[13px] font-semibold uppercase tracking-[0.12em] text-ash">
                        Time
                      </p>
                      {day ? (
                        <div role="radiogroup" aria-label="Time" className="mt-2.5 grid grid-cols-3 gap-2">
                          {times.map((t) => {
                            const on = t === time;
                            return (
                              <button
                                key={t}
                                type="button"
                                role="radio"
                                aria-checked={on}
                                data-time={t}
                                onClick={() => setTime(t)}
                                className={`min-h-[48px] rounded-[12px] border-2 text-[15px] font-semibold transition-colors ${on ? "border-rose bg-rose/10" : "border-ink/12 hover:border-ink/40"}`}
                              >
                                {timeLabel(t)}
                              </button>
                            );
                          })}
                        </div>
                      ) : (
                        <p className="mt-2.5 text-[15px] text-ash">Pick a day to see the free times.</p>
                      )}
                      {tried && !ready[step] && (
                        <p className="mt-3 text-[13.5px] font-medium text-rose" role="alert">
                          Pick a day and a time to carry on.
                        </p>
                      )}
                    </div>
                  ) : s?.kind === "details" ? (
                    <div data-step-kind="details" className="space-y-4">
                      <h3 className="text-[24px] leading-tight">{s.title}</h3>
                      {chosen && <p className="text-[14.5px] text-ash">{chosen}</p>}
                      <Field
                        label="Your name"
                        value={name}
                        onChange={setName}
                        autoComplete="name"
                        error={tried && name.trim().length < 2 ? "We need a name for the quote." : ""}
                      />
                      <Field
                        label="Mobile"
                        value={phone}
                        onChange={setPhone}
                        type="tel"
                        autoComplete="tel"
                        error={tried && !validPhone(phone) ? "An Australian number, like 0412 345 678." : ""}
                      />
                      {s.email && (
                        <Field
                          label="Email"
                          value={email}
                          onChange={setEmail}
                          type="email"
                          autoComplete="email"
                          error={tried && !validEmail(email) ? "Check the email address." : ""}
                        />
                      )}
                      {s.suburb && (
                        <Field
                          label="Suburb"
                          optional
                          value={suburb}
                          onChange={setSuburb}
                          autoComplete="address-level2"
                        />
                      )}
                      {s.notes && (
                        <label className="block">
                          <span className="mb-1.5 block text-[14px] font-semibold">
                            {s.notes.label} <span className="font-normal text-ash">(optional)</span>
                          </span>
                          <textarea
                            value={notes}
                            onChange={(e) => setNotes(e.target.value)}
                            rows={3}
                            placeholder={s.notes.placeholder}
                            className="w-full rounded-[12px] border-2 border-ink/12 bg-transparent px-4 py-3 text-[16px] outline-none placeholder:text-ash/80 focus:border-rose"
                          />
                        </label>
                      )}
                    </div>
                  ) : null}
                </motion.div>
              </AnimatePresence>
            </div>

            {!done && (
              <div className="flex items-center gap-3 border-t border-ink/10 px-6 py-4 pb-[max(1rem,env(safe-area-inset-bottom))] md:px-8">
                {step > 0 && (
                  <button
                    type="button"
                    onClick={() => go(step - 1)}
                    className="grid h-12 w-12 shrink-0 place-items-center rounded-full border border-ink/15 hover:border-ink/50"
                    aria-label="Back"
                  >
                    <ArrowLeft size={18} />
                  </button>
                )}
                <button
                  type="button"
                  data-next
                  onClick={next}
                  className="btn-primary flex-1"
                >
                  {step === last ? BOOKING.confirm : "Next"}
                  {step === last ? <Check size={18} /> : <ArrowRight size={18} />}
                </button>
              </div>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

function Field({
  label,
  value,
  onChange,
  type = "text",
  autoComplete,
  error,
  optional = false,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  type?: string;
  autoComplete?: string;
  error?: string;
  optional?: boolean;
}) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-[14px] font-semibold">
        {label}
        {optional && <span className="font-normal text-ash"> (optional)</span>}
      </span>
      <input
        type={type}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        autoComplete={autoComplete}
        aria-invalid={!!error}
        className={`h-12 w-full rounded-[12px] border-2 bg-transparent px-4 text-[16px] outline-none focus:border-rose ${error ? "border-rose" : "border-ink/12"}`}
      />
      {error && (
        <span className="mt-1.5 block text-[13.5px] font-medium text-rose" role="alert">
          {error}
        </span>
      )}
    </label>
  );
}

function DoneView({ done, onDone }: { done: Done; onDone: () => void }) {
  const body = encodeURIComponent(done.message);
  const mail = `mailto:${SITE.email}?subject=${encodeURIComponent(done.subject)}&body=${body}`;
  const sms = `${SITE.smsHref}?&body=${body}`;
  return (
    <div data-step-kind="done">
      <div className="flex items-center gap-3">
        <span className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-rose text-card">
          <Check size={22} strokeWidth={2.4} />
        </span>
        <p className="text-[15px]">
          Thanks, {done.name.split(" ")[0]}. Your request is written up — reference{" "}
          <strong className="font-semibold tracking-[0.04em]">{done.ref}</strong>.
        </p>
      </div>
      <dl className="mt-6 divide-y divide-ink/10 rounded-[12px] border border-ink/10">
        {done.rows.map(([k, v]) => (
          <div key={k} className="flex items-baseline justify-between gap-4 px-4 py-3">
            <dt className="text-[13.5px] text-ash">{k}</dt>
            <dd className="text-right text-[15px] font-semibold">{v}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-5 text-[14.5px] leading-relaxed text-ash">{BOOKING.doneNote}</p>
      <div className="mt-5 grid gap-3 sm:grid-cols-2">
        <a href={mail} className="btn-primary">
          <Mail size={18} /> Send by email
        </a>
        <a href={sms} className="btn-ghost">
          <MessageSquare size={18} /> Send by text
        </a>
      </div>
      <p className="mt-5 text-[14px] text-ash">
        Rather talk it through? Call{" "}
        <a href={SITE.phoneHref} className="font-semibold text-rose underline underline-offset-4">
          {SITE.phone}
        </a>
        .
      </p>
      <button type="button" onClick={onDone} className="btn-ghost mt-6 w-full">
        Done
      </button>
    </div>
  );
}
