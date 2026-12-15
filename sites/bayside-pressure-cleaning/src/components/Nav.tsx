import { AnimatePresence, motion } from "framer-motion";
import { Menu as MenuIcon, Phone, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Wordmark } from "./Logo";
import { Magnetic } from "./fx/Magnetic";
import { BOOKING, CHAPTERS, NAV_TONE, SITE } from "@/site.config";
import { useBooking } from "@/context/booking";
import { lockScroll } from "@/lib/smooth";
import { useReducedMotionSafe } from "@/lib/motion";

const LINKS = CHAPTERS.filter((c) => c.nav).map((c) => ({ href: `#${c.id}`, label: c.label }));
const DARK = NAV_TONE === "dark";
const T = DARK
  ? {
      bar: "border-ivory/10 bg-noir/85 text-ivory",
      link: "text-ivory/80 hover:text-silk",
      strong: "text-ivory hover:text-silk",
      btn: "btn-honey",
      sheet: "bg-noir text-ivory",
      rule: "border-ivory/10 divide-ivory/10",
      ghost: "btn-ghost-light",
    }
  : {
      bar: "border-ink/10 bg-ivory/90 text-ink",
      link: "text-ink/80 hover:text-rose",
      strong: "text-ink hover:text-rose",
      btn: "btn-primary",
      sheet: "bg-ivory text-ink",
      rule: "border-ink/10 divide-ink/10",
      ghost: "btn-ghost",
    };

/** The header: logo, chapter links, the phone number and a free-quote button. */
export function Nav() {
  const [open, setOpen] = useState(false);
  const menu = useRef<HTMLDivElement>(null);
  const menuTrigger = useRef<HTMLButtonElement>(null);
  const reduce = useReducedMotionSafe();
  const { openSheet } = useBooking();

  useEffect(() => {
    if (!open) return undefined;
    const release = lockScroll();
    const timer = window.setTimeout(
      () => menu.current?.querySelector<HTMLButtonElement>("button")?.focus(),
      60,
    );
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
      if (e.key !== "Tab" || !menu.current) return;
      const items = menu.current.querySelectorAll<HTMLElement>("a[href],button:not([disabled])");
      const first = items[0];
      const last = items[items.length - 1];
      if (!first || !last) return;
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("keydown", onKey);
      release();
      menuTrigger.current?.focus();
    };
  }, [open]);

  return (
    <>
      <header className={`fixed inset-x-0 top-0 z-50 border-b backdrop-blur-md ${T.bar}`}>
        <nav
          className="mx-auto flex h-16 max-w-[1320px] items-center justify-between px-4 sm:px-5 md:px-8"
          aria-label="Main"
        >
          <a
            href="#top"
            className="flex min-h-[44px] items-center pr-2"
            aria-label={`${SITE.name} — back to top`}
          >
            <Wordmark size={38} tone={DARK ? "light" : "dark"} className="max-lg:hidden" />
            <Wordmark size={28} tone={DARK ? "light" : "dark"} className="max-[399px]:hidden lg:hidden" />
            <Wordmark size={24} tone={DARK ? "light" : "dark"} className="min-[400px]:hidden" />
          </a>

          <div className="hidden items-center gap-7 lg:flex">
            {LINKS.map((l) => (
              <a
                key={l.href}
                href={l.href}
                className={`text-[15px] font-medium transition-colors ${T.link}`}
              >
                {l.label}
              </a>
            ))}
          </div>

          <div className="hidden items-center gap-4 lg:flex">
            <a
              href={SITE.phoneHref}
              className={`flex min-h-[44px] items-center gap-2 text-[15px] font-semibold ${T.strong}`}
            >
              <Phone size={17} strokeWidth={2} /> {SITE.phone}
            </a>
            <Magnetic>
              <button onClick={() => openSheet()} className={`${T.btn} min-h-[44px] px-5`}>
                {BOOKING.cta}
              </button>
            </Magnetic>
          </div>

          <div className="flex shrink-0 items-center gap-0.5 lg:hidden">
            <a
              href={SITE.phoneHref}
              aria-label={`Call ${SITE.phone}`}
              className={`grid h-11 w-11 place-items-center rounded-full max-[429px]:hidden ${T.strong}`}
            >
              <Phone size={20} strokeWidth={2} />
            </a>
            <button
              onClick={() => openSheet()}
              className={`${T.btn} min-h-[42px] px-3 text-[14.5px] sm:px-4 sm:text-[15px]`}
            >
              {BOOKING.short}
            </button>
            <button
              ref={menuTrigger}
              onClick={() => setOpen(true)}
              className="grid h-11 w-11 place-items-center rounded-full"
              aria-label="Open menu"
              aria-expanded={open}
              aria-controls="mobile-menu"
            >
              <MenuIcon size={23} strokeWidth={1.8} />
            </button>
          </div>
        </nav>
      </header>

      <AnimatePresence>
        {open && (
          <motion.div
            ref={menu}
            id="mobile-menu"
            role="dialog"
            aria-modal="true"
            aria-label="Menu"
            className={`fixed inset-0 z-[60] flex flex-col ${T.sheet}`}
            initial={reduce ? false : { opacity: 0, y: -12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -12 }}
            transition={{ duration: reduce ? 0 : 0.25 }}
          >
            <div className={`flex h-16 items-center justify-between border-b px-5 ${T.rule}`}>
              <Wordmark size={38} tone={DARK ? "light" : "dark"} />
              <button
                onClick={() => setOpen(false)}
                className="grid h-11 w-11 place-items-center rounded-full"
                aria-label="Close menu"
                autoFocus
              >
                <X size={24} strokeWidth={1.8} />
              </button>
            </div>
            <ul className={`flex-1 divide-y px-5 pt-2 ${T.rule}`}>
              {LINKS.map((l) => (
                <li key={l.href}>
                  <a
                    href={l.href}
                    onClick={() => setOpen(false)}
                    className="flex min-h-[56px] items-center text-[19px] font-semibold"
                  >
                    {l.label}
                  </a>
                </li>
              ))}
            </ul>
            <div className={`space-y-3 border-t px-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-5 ${T.rule}`}>
              <button
                onClick={() => {
                  setOpen(false);
                  openSheet();
                }}
                className={`${T.btn} w-full`}
              >
                {BOOKING.cta}
              </button>
              <a href={SITE.phoneHref} className={`${T.ghost} w-full`}>
                <Phone size={17} /> Call {SITE.phone}
              </a>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
