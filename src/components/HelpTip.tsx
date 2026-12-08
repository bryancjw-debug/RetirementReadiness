import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { CircleHelp } from "lucide-react";

export function HelpTip({ label, children }: { label: string; children: ReactNode }) {
  const id = useId();
  const root = useRef<HTMLSpanElement>(null);
  const [pinned, setPinned] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  useEffect(() => {
    if (!pinned) return;
    function close(event: PointerEvent) {
      if (!root.current?.contains(event.target as Node)) setPinned(false);
    }
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [pinned]);
  return <span ref={root} className="help-tip" data-pinned={pinned} data-dismissed={dismissed}
    onMouseLeave={() => setDismissed(false)} onBlur={event => {
      if (!event.currentTarget.contains(event.relatedTarget)) setDismissed(false);
    }} onKeyDown={event => {
      if (event.key === "Escape") { setPinned(false); setDismissed(true); }
    }}>
    <button type="button" aria-label={label} aria-describedby={id} onClick={() => {
      setDismissed(pinned); setPinned(!pinned);
    }}><CircleHelp size={19} aria-hidden="true" /></button>
    <em id={id} role="tooltip">{children}</em>
  </span>;
}
