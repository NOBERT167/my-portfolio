"use client";

import dynamic from "next/dynamic";

// Three.js stays out of the server render and the initial bundle.
const ScrollWorld = dynamic(() => import("./scroll-world"), { ssr: false });

export function ScrollWorldLoader() {
  return <ScrollWorld />;
}
