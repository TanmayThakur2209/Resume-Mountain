import { useEffect, useRef } from "react";

type TrailPoint = { x: number; y: number; timestamp: number };

const TRAIL_LIFETIME_MS = 200;
const MAX_TRAIL_POINTS = 256;

export function CursorFollower() {
  const overlayRef = useRef<SVGSVGElement>(null);
  const pathRef = useRef<SVGPathElement>(null);

  useEffect(() => {
    const overlay = overlayRef.current;
    const path = pathRef.current;
    const finePointer = window.matchMedia("(pointer: fine)");
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (!overlay || !path || !finePointer.matches || reducedMotion.matches) return;

    let points: TrailPoint[] = [];
    let frame = 0;

    const renderTrail = () => {
      frame = 0;
      const now = performance.now();
      points = points.filter((point) => now - point.timestamp <= TRAIL_LIFETIME_MS);

      if (points.length >= 2) {
        const pathData = points
          .map((point, index) => `${index === 0 ? "M" : "L"} ${point.x.toFixed(1)} ${point.y.toFixed(1)}`)
          .join(" ");
        path.setAttribute("d", pathData);
        overlay.classList.add("cursor-trail-visible");
      } else {
        overlay.classList.remove("cursor-trail-visible");
        path.removeAttribute("d");
      }

      if (points.length) frame = window.requestAnimationFrame(renderTrail);
    };

    const handlePointerMove = (event: PointerEvent) => {
      points.push({ x: event.clientX, y: event.clientY, timestamp: performance.now() });
      if (points.length > MAX_TRAIL_POINTS) points = points.slice(-MAX_TRAIL_POINTS);
      if (!frame) frame = window.requestAnimationFrame(renderTrail);
    };

    window.addEventListener("pointermove", handlePointerMove, { passive: true });
    return () => {
      window.removeEventListener("pointermove", handlePointerMove);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, []);

  return (
    <svg aria-hidden="true" className="cursor-trail" ref={overlayRef}>
      <path className="cursor-trail-path" ref={pathRef} />
    </svg>
  );
}
