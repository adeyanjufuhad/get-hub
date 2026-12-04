"use client";

import { useEffect, useState } from "react";

interface NavigatorPerf extends Navigator {
  deviceMemory?: number;
  connection?: {
    saveData?: boolean;
    effectiveType?: string;
  };
}

/**
 * True on devices that struggle with live WebGL shaders, multi-canvas effects,
 * or 60fps CSS-variable loops: phones/tablets (coarse touch pointer or narrow
 * viewport), low-RAM/low-CPU devices, Data Saver connections, or users who
 * prefer reduced motion.
 */
export function isLowPowerDevice(): boolean {
  if (typeof window === "undefined") return true;
  if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return true;
  if (window.matchMedia?.("(hover: none), (pointer: coarse)").matches) return true;
  if (window.innerWidth < 768) return true;

  const nav = navigator as NavigatorPerf;
  if (typeof nav.hardwareConcurrency === "number" && nav.hardwareConcurrency <= 4) return true;
  if (typeof nav.deviceMemory === "number" && nav.deviceMemory <= 4) return true;
  if (nav.connection?.saveData) return true;
  if (nav.connection?.effectiveType && /2g|3g/i.test(nav.connection.effectiveType)) return true;

  return false;
}

/**
 * Returns true only after hydration on capable desktop devices with hover/fine
 * pointer. Defaults to false on SSR and on mobile/low-end devices so phones
 * never allocate WebGL contexts or canvas loops on first paint.
 */
export function useRichEffects(): boolean {
  const [rich, setRich] = useState(false);

  useEffect(() => {
    const update = () => setRich(!isLowPowerDevice());
    update();

    const mqMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    const mqPointer = window.matchMedia?.("(hover: none), (pointer: coarse)");
    mqMotion?.addEventListener?.("change", update);
    mqPointer?.addEventListener?.("change", update);
    return () => {
      mqMotion?.removeEventListener?.("change", update);
      mqPointer?.removeEventListener?.("change", update);
    };
  }, []);

  return rich;
}
