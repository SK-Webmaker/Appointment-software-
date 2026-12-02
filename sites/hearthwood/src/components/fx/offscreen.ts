import { useEffect, useState, type RefObject } from "react";

/**
 * True once an element is completely off screen (with a little margin), so
 * a heavy scene can stop being painted — and false again the moment any of
 * it could show. Starts false, so nothing is ever hidden on first paint.
 */
export function useOffscreen(ref: RefObject<Element | null>, margin = "160px") {
  const [off, setOff] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const io = new IntersectionObserver(([e]) => setOff(!e?.isIntersecting), {
      rootMargin: `${margin} 0px`,
    });
    io.observe(el);
    return () => io.disconnect();
  }, [ref, margin]);
  return off;
}
