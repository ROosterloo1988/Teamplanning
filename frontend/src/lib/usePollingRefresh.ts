"use client";

import { useEffect, useRef } from "react";

/** Ververst periodiek op de achtergrond, zodat een wijziging van buitenaf
 * (bv. een live/recap-link die de DartConnect-achtergrondtaak net heeft
 * gevonden) ook verschijnt zonder dat iemand de pagina handmatig hoeft te
 * verversen. Pauzeert zolang het tabblad niet zichtbaar is (geen zin om op
 * de achtergrond te blijven pollen) en ververst meteen zodra het weer
 * zichtbaar wordt — bv. na terugschakelen vanuit een andere app. */
export function usePollingRefresh(callback: () => void, intervalMs: number): void {
  const callbackRef = useRef(callback);
  callbackRef.current = callback;

  useEffect(() => {
    let interval: ReturnType<typeof setInterval> | null = null;

    function start() {
      if (interval) return;
      interval = setInterval(() => callbackRef.current(), intervalMs);
    }
    function stop() {
      if (interval) {
        clearInterval(interval);
        interval = null;
      }
    }
    function handleVisibility() {
      if (document.visibilityState === "visible") {
        callbackRef.current();
        start();
      } else {
        stop();
      }
    }

    if (document.visibilityState === "visible") start();
    document.addEventListener("visibilitychange", handleVisibility);
    return () => {
      stop();
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [intervalMs]);
}
