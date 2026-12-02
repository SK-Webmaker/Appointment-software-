import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { FLOW, SITE } from "@/site.config";
import { groupsOf } from "@/booking/types";
import { isoDay } from "@/lib/slots";

export type Picks = Record<string, string>;

type BookingState = {
  picks: Picks;
  setPick: (key: string, id: string) => void;
  day: string;
  setDay: (d: string) => void;
  time: number | null;
  setTime: (t: number | null) => void;
  /** anything chosen yet? (the floating bar changes its message) */
  started: boolean;
  sheetOpen: boolean;
  openSheet: (picks?: Picks) => void;
  closeSheet: () => void;
  reset: () => void;
};

const Ctx = createContext<BookingState | null>(null);
type Saved = { picks: Picks; day: string; time: number | null };
const EMPTY: Saved = { picks: {}, day: "", time: null };

/** Restore only what still makes sense: known options, days not yet past. */
function load(): Saved {
  try {
    const raw = localStorage.getItem(SITE.storeKey);
    if (!raw) return EMPTY;
    const v = JSON.parse(raw) as Partial<Saved>;
    const picks: Picks = {};
    for (const g of groupsOf(FLOW)) {
      const id = v.picks?.[g.key];
      if (typeof id === "string" && g.options.some((o) => o.id === id)) picks[g.key] = id;
    }
    const day =
      typeof v.day === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v.day) && v.day >= isoDay(new Date())
        ? v.day
        : "";
    return { picks, day, time: day && typeof v.time === "number" ? v.time : null };
  } catch {
    return EMPTY;
  }
}

export function BookingProvider({ children }: { children: ReactNode }) {
  const [picks, setPicks] = useState<Picks>({});
  const [day, setDayRaw] = useState("");
  const [time, setTime] = useState<number | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const restored = useRef(false);

  useEffect(() => {
    const s = load();
    setPicks(s.picks);
    setDayRaw(s.day);
    setTime(s.time);
    restored.current = true;
  }, []);

  useEffect(() => {
    if (!restored.current) return;
    try {
      localStorage.setItem(SITE.storeKey, JSON.stringify({ picks, day, time }));
    } catch {
      /* private mode */
    }
  }, [picks, day, time]);

  const setPick = useCallback((key: string, id: string) => {
    setPicks((p) => ({ ...p, [key]: id }));
  }, []);
  const setDay = useCallback((d: string) => {
    setDayRaw(d);
    setTime(null);
  }, []);
  const openSheet = useCallback((more?: Picks) => {
    if (more) setPicks((p) => ({ ...p, ...more }));
    setSheetOpen(true);
  }, []);
  const closeSheet = useCallback(() => setSheetOpen(false), []);
  const reset = useCallback(() => {
    setPicks({});
    setDayRaw("");
    setTime(null);
  }, []);

  const value = useMemo<BookingState>(
    () => ({
      picks,
      setPick,
      day,
      setDay,
      time,
      setTime,
      started: Object.keys(picks).length > 0,
      sheetOpen,
      openSheet,
      closeSheet,
      reset,
    }),
    [picks, setPick, day, setDay, time, sheetOpen, openSheet, closeSheet, reset],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useBooking() {
  const v = useContext(Ctx);
  if (!v) throw new Error("useBooking must be used inside <BookingProvider>");
  return v;
}
