import { useEffect, useState } from "react";

// Accessibility: always expose the final value, not 60 intermediate announcements.
export function useAnimatedMetric(value, duration = 520) {
  const target = Number.isFinite(Number(value)) ? Number(value) : 0;
  const [animated, setAnimated] = useState(target);
  useEffect(() => {
    const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
    let id;
    if (preference.matches) { setAnimated(target); return; }
    let start;
    setAnimated(0);
    const tick = stamp => {
      start ??= stamp;
      const ratio = Math.min(1, (stamp - start) / duration);
      setAnimated(target * (1 - (1 - ratio) ** 3));
      if (ratio < 1) id = requestAnimationFrame(tick);
    };
    const stop = () => { cancelAnimationFrame(id); setAnimated(target); };
    preference.addEventListener?.("change", stop);
    id = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(id); preference.removeEventListener?.("change", stop); };
  }, [target, duration]);
  return animated;
}

export default function AnimatedMetric({ value, suffix = "" }) {
  const animated = useAnimatedMetric(value);
  return <span><span aria-hidden="true">{Math.round(animated).toLocaleString()}{suffix}</span><span className="sr-only">{Number(value).toLocaleString()}{suffix}</span></span>;
}

export function MetricBar({ value, className = "", label }) {
  const target = Math.min(100, Math.max(0, Number(value) || 0));
  const animated = useAnimatedMetric(target, 650);
  return <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={target}
      className={className} style={{ width: `${animated}%` }} />;
}
