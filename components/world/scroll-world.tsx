"use client";

import { useEffect, useRef, useState } from "react";
import { EXPERIENCES } from "@/constants";
import { cn } from "@/lib/utils";
import { createScrollConductor } from "./scroll-conductor";
import {
  createSystemsCity,
  type CityStats,
  type SystemsCity,
} from "./systems-city";
import { CHAPTERS } from "./world-spec";

const SECTION_SELECTOR = "#main-content > section";
const PROJECT_CARD_SELECTOR = "#projects article";

function supportsWebGL2() {
  try {
    return Boolean(document.createElement("canvas").getContext("webgl2"));
  } catch {
    return false;
  }
}

/**
 * Fixed WebGL canvas behind the homepage. The page itself stays the
 * semantic story and the fallback: if WebGL is missing, fails or loses its
 * context, `html.has-world` is removed and the normal page shows.
 */
export default function ScrollWorld() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [ready, setReady] = useState(false);
  const [stats, setStats] = useState<CityStats | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !supportsWebGL2()) return;

    const sections = Array.from(
      document.querySelectorAll<HTMLElement>(SECTION_SELECTOR),
    );
    if (sections.length !== CHAPTERS.length) {
      if (process.env.NODE_ENV !== "production") {
        console.warn(
          `[systems-city] expected ${CHAPTERS.length} homepage sections, found ${sections.length}; world disabled.`,
        );
      }
      return;
    }

    const root = document.documentElement;
    const reducedQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    // Dev-only overlay and window.__city handle: add ?world-debug to the URL.
    const debug =
      process.env.NODE_ENV !== "production" &&
      new URLSearchParams(window.location.search).has("world-debug");
    let city: SystemsCity | null = null;
    let cancelled = false;

    const conductor = createScrollConductor({
      sections,
      reducedMotion: reducedQuery.matches,
    });

    const showFallback = () => {
      root.classList.remove("has-world");
      setReady(false);
    };

    const boot = async () => {
      await document.fonts?.ready;
      if (cancelled) return;
      try {
        city = createSystemsCity({
          canvas,
          conductor,
          dark: root.classList.contains("dark"),
          reducedMotion: reducedQuery.matches,
          roleCount: EXPERIENCES.length,
          onFirstFrame: () => {
            if (cancelled) return;
            root.classList.add("has-world");
            setReady(true);
          },
          onContextLost: showFallback,
          onStats: debug ? setStats : undefined,
        });
        if (debug)
          (window as unknown as { __city?: SystemsCity }).__city = city;
        await city.start();
      } catch (error) {
        console.error("[systems-city] failed to start", error);
        showFallback();
      }
    };

    // Let the page paint and hydrate before building the world.
    const idle = window.requestIdleCallback
      ? window.requestIdleCallback(() => void boot(), { timeout: 1500 })
      : window.setTimeout(() => void boot(), 250);

    const themeObserver = new MutationObserver(() => {
      city?.setTheme(root.classList.contains("dark"));
    });
    themeObserver.observe(root, {
      attributes: true,
      attributeFilter: ["class"],
    });

    const onReducedChange = (event: MediaQueryListEvent) =>
      city?.setReducedMotion(event.matches);
    reducedQuery.addEventListener("change", onReducedChange);

    // Mirror project-card hover and keyboard focus onto that project's tower.
    const cardIndex = (target: EventTarget | null) => {
      const card =
        target instanceof Element
          ? target.closest(PROJECT_CARD_SELECTOR)
          : null;
      if (!card) return null;
      return Array.from(
        document.querySelectorAll(PROJECT_CARD_SELECTOR),
      ).indexOf(card);
    };
    const onEnter = (event: Event) =>
      city?.highlightProject(cardIndex(event.target));
    const onLeave = (event: Event) => {
      const next = (event as FocusEvent | PointerEvent).relatedTarget;
      if (cardIndex(next) === null) city?.highlightProject(null);
    };
    document.addEventListener("pointerover", onEnter);
    document.addEventListener("focusin", onEnter);
    document.addEventListener("pointerout", onLeave);
    document.addEventListener("focusout", onLeave);

    return () => {
      cancelled = true;
      if (window.cancelIdleCallback && typeof idle === "number")
        window.cancelIdleCallback(idle);
      window.clearTimeout(idle as number);
      themeObserver.disconnect();
      reducedQuery.removeEventListener("change", onReducedChange);
      document.removeEventListener("pointerover", onEnter);
      document.removeEventListener("focusin", onEnter);
      document.removeEventListener("pointerout", onLeave);
      document.removeEventListener("focusout", onLeave);
      city?.destroy();
      conductor.stop();
      root.classList.remove("has-world");
    };
  }, []);

  return (
    <>
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className={cn(
          "world-canvas pointer-events-none fixed inset-x-0 top-0 z-0 h-[100lvh] w-full opacity-0",
          ready && "opacity-100",
        )}
      />
      {stats ? (
        <div className="fixed bottom-3 left-3 z-[70] rounded-md bg-black/75 px-3 py-2 font-mono text-[11px] leading-5 text-white">
          <div>
            {stats.chapter} · exact {stats.exact.toFixed(2)} · smooth{" "}
            {stats.smooth.toFixed(2)}
          </div>
          <div>
            {stats.fps} fps · {stats.calls} calls ·{" "}
            {(stats.triangles / 1000).toFixed(1)}k tris · dpr{" "}
            {stats.dpr.toFixed(2)} · {stats.tier}
          </div>
        </div>
      ) : null}
    </>
  );
}
