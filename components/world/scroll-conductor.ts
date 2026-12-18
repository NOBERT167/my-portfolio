/*
 * Native-scroll conductor for the persistent systems-city world.
 * Ported from the build-threejs-scroll-worlds reference conductor, but without
 * its own requestAnimationFrame: the world's render loop calls `update(dt)` so
 * there is exactly one RAF on the page.
 *
 * `exact` is the reproducible story state (anchors, DOM, gating).
 * `smooth` is the damped render state (camera and world interpolation only).
 */

export interface ConductorState {
  exact: number;
  smooth: number;
  index: number;
  localExact: number;
  smoothIndex: number;
  localSmooth: number;
  direction: number;
  count: number;
}

interface ConductorOptions {
  sections: HTMLElement[];
  damping?: number;
  reducedMotion?: boolean;
}

const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));

export function createScrollConductor({
  sections,
  damping = 4.6,
  reducedMotion = false,
}: ConductorOptions) {
  if (!sections.length) throw new Error("Scroll conductor needs sections");

  let anchors: number[] = [];
  let exact = 0;
  let smooth = 0;
  let direction = 0;
  let previousY = 0;
  let reduce = reducedMotion;
  let widthAtMeasure = 0;
  let resizeObserver: ResizeObserver | null = null;
  let startedAt = 0;

  const maxScroll = () =>
    Math.max(1, document.documentElement.scrollHeight - window.innerHeight);

  function measure() {
    const max = maxScroll();
    widthAtMeasure = window.innerWidth;
    anchors = sections.map((element, index) => {
      if (index === 0) return 0;
      if (index === sections.length - 1) return max;
      const top = element.getBoundingClientRect().top + window.scrollY;
      // A chapter is "arrived" when its section's centre meets the viewport centre.
      return clamp(
        top + element.offsetHeight * 0.5 - window.innerHeight * 0.5,
        0,
        max,
      );
    });
    for (let index = 1; index < anchors.length; index += 1) {
      anchors[index] = Math.max(anchors[index], anchors[index - 1] + 1);
    }
  }

  function progressAt(y: number) {
    if (!anchors.length) measure();
    const value = clamp(y, 0, maxScroll());
    if (value <= anchors[0]) return 0;
    for (let index = 0; index < anchors.length - 1; index += 1) {
      if (value <= anchors[index + 1]) {
        const span = Math.max(1, anchors[index + 1] - anchors[index]);
        return index + clamp((value - anchors[index]) / span, 0, 1);
      }
    }
    return anchors.length - 1;
  }

  function read() {
    const y = window.scrollY;
    const delta = y - previousY;
    if (Math.abs(delta) > 0.25) direction = delta > 0 ? 1 : -1;
    previousY = y;
    exact = progressAt(y);
  }

  function split(progress: number) {
    const last = sections.length - 1;
    const index = clamp(Math.floor(progress), 0, last);
    return { index, local: index === last ? 0 : clamp(progress - index, 0, 1) };
  }

  function state(): ConductorState {
    const e = split(exact);
    const s = split(smooth);
    return {
      exact,
      smooth,
      index: e.index,
      localExact: e.local,
      smoothIndex: s.index,
      localSmooth: s.local,
      direction,
      count: sections.length,
    };
  }

  /** Advance the damped state; returns true while it is still moving. */
  function update(dt: number) {
    const before = smooth;
    const gap = Math.abs(exact - smooth);
    // Long jumps (nav links, scrollbar drags) still glide, but never take
    // more than about a second; a restored scroll right after start snaps.
    const lambda = damping * Math.max(1, gap / 1.2);
    const settling = performance.now() - startedAt < 1200;
    smooth =
      reduce || settling
        ? exact
        : smooth + (exact - smooth) * (1 - Math.exp(-lambda * dt));
    if (Math.abs(smooth - exact) < 0.0002) smooth = exact;
    return smooth !== before;
  }

  const onScroll = () => read();
  const onResize = () => {
    const coarse = window.matchMedia("(pointer: coarse)").matches;
    // Ignore touch-browser URL-bar height changes; re-measure on real width changes.
    if (coarse && window.innerWidth === widthAtMeasure) return;
    measure();
    read();
  };
  const onRestore = () => {
    measure();
    read();
  };

  function start() {
    startedAt = performance.now();
    measure();
    previousY = window.scrollY;
    exact = progressAt(previousY);
    smooth = exact;
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onResize, { passive: true });
    window.addEventListener("orientationchange", onRestore, { passive: true });
    window.addEventListener("pageshow", onRestore);
    window.addEventListener("hashchange", onRestore);
    resizeObserver = new ResizeObserver(onRestore);
    sections.forEach((section) => resizeObserver?.observe(section));
  }

  function stop() {
    window.removeEventListener("scroll", onScroll);
    window.removeEventListener("resize", onResize);
    window.removeEventListener("orientationchange", onRestore);
    window.removeEventListener("pageshow", onRestore);
    window.removeEventListener("hashchange", onRestore);
    resizeObserver?.disconnect();
    resizeObserver = null;
  }

  return {
    start,
    stop,
    measure,
    read,
    update,
    getState: state,
    setReducedMotion(value: boolean) {
      reduce = value;
      if (reduce) smooth = exact;
    },
  };
}

export type ScrollConductor = ReturnType<typeof createScrollConductor>;
