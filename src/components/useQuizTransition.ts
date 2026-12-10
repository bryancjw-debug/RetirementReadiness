import { useEffect, useLayoutEffect, useRef } from "react";

export function useQuizTransition(position: number, enabled = true) {
  const previous = useRef<{ position: number; enabled: boolean; snapshots: { ghost: HTMLElement; left: number; width: number }[] } | null>(null);
  const cleanup = useRef<() => void>(() => {});
  useLayoutEffect(() => {
    const selector = ".quiz-step:not([data-motion-ghost]), [data-step-summary]:not([data-motion-ghost])" + (window.innerWidth > 1000 ? ", .quiz-navigation:not([data-motion-ghost])" : "");
    const elements = Array.from(document.querySelectorAll<HTMLElement>(selector)).filter(element => !element.closest("[hidden]"));
    const last = previous.current;
    const changed = last?.position !== position;
    if (changed) cleanup.current();
    previous.current = { position, enabled, snapshots: elements.map(element => {
      const { left, width } = element.getBoundingClientRect();
      return { ghost: element.cloneNode(true) as HTMLElement, left, width };
    }) };
    if (!changed || !last?.enabled || !enabled || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const direction = position > last.position ? 1 : -1;
    const animations: Animation[] = [];
    const ghosts: HTMLElement[] = [];
    elements.forEach((element, index) => {
      const snapshot = last.snapshots[index];
      if (!snapshot || !element.parentElement) return;
      const { ghost, left, width } = snapshot;
      const parent = element.parentElement;
      parent.style.position = "relative";
      const frame = parent.getBoundingClientRect();
      const top = element.getBoundingClientRect().top - frame.top - parent.clientTop;
      ghost.querySelectorAll("[id]").forEach(node => node.removeAttribute("id"));
      ghost.removeAttribute("id");
      ghost.inert = true;
      ghost.dataset.motionGhost = "true";
      ghost.setAttribute("aria-hidden", "true");
      Object.assign(ghost.style, { position: "absolute", gridArea: "auto", top: `${top}px`, left: `${left - frame.left - parent.clientLeft}px`, bottom: "auto", right: "auto", width: `${width}px`, margin: "0", pointerEvents: "none", animation: "none", zIndex: "6" });
      parent.appendChild(ghost);
      ghosts.push(ghost);
      const options: KeyframeAnimationOptions = { duration: 1100, easing: "cubic-bezier(.4,0,.2,1)", fill: "both" };
      animations.push(ghost.animate([{ opacity: 1, transform: "translateY(0)", offset: 0 }, { opacity: 0, transform: `translateY(${-direction * 60}px)`, offset: .52 }, { opacity: 0, transform: `translateY(${-direction * 80}px)` }], options));
      animations.push(element.animate([{ opacity: 0, transform: `translateY(${direction * 80}px)` }, { opacity: 0, transform: `translateY(${direction * 70}px)`, offset: .3 }, { opacity: 1, transform: "translateY(0)" }], options));
    });
    const dispose = () => { animations.forEach(animation => animation.cancel()); ghosts.forEach(ghost => ghost.remove()); };
    cleanup.current = dispose;
    void Promise.allSettled(animations.map(animation => animation.finished)).then(dispose);
  });
  useEffect(() => () => cleanup.current(), []);
}
