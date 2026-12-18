/*
 * Chapter ledger for the systems-city scroll world.
 * One entry per homepage <section>, in document order. Units are metres;
 * the avenue runs along -Z from the city edge (z=+70) to the beacon (z=-385).
 * See docs/scroll-world.md for the world bible behind these numbers.
 */

export type Vec3 = [number, number, number];

export interface CameraPose {
  position: Vec3;
  target: Vec3;
  fov: number;
}

export interface WorldChannels {
  /** Fraction of windows lit: the city "wakes" as the visitor travels. */
  wake: number;
  fog: number;
  /** Glow of the avenue path that leads to the beacon. */
  avenue: number;
  beacon: number;
  lattice: number;
  /** Minimum crown glow on the six project towers. */
  district: number;
  exposure: number;
}

/** A camera waypoint between two chapters (e.g. threading a window). */
export interface ViaPoint {
  position: Vec3;
  target: Vec3;
}

export interface Chapter {
  id: string;
  beat: string;
  landmark: string;
  camera: CameraPose;
  /** Phone / portrait composition of the same beat. */
  mobile: CameraPose;
  /** Waypoints flown through on the way INTO this chapter. */
  via?: { camera: ViaPoint[]; mobile?: ViaPoint[] };
  world: WorldChannels;
}

export const CHAPTERS: Chapter[] = [
  {
    id: "hero",
    beat: "Nobert builds clear products; the whole city is ahead, mostly dark.",
    landmark: "skyline + distant beacon beam",
    // Pitched slightly up from an open approach: the skyline sits low,
    // the hero copy reads against sky.
    camera: { position: [0, 38, 110], target: [0, 60, -150], fov: 50 },
    mobile: { position: [0, 42, 140], target: [0, 64, -150], fov: 62 },
    world: {
      wake: 0.14,
      fog: 0.0032,
      avenue: 0.32,
      beacon: 0.5,
      lattice: 0.15,
      district: 0.12,
      exposure: 0.95,
    },
  },
  {
    id: "about",
    beat: "Inside the full-stack core: through a lit window into the studio where Nobert is coding.",
    landmark: "studio loft in the core tower's service layer",
    camera: {
      position: [9.4, 12.15, -31.7],
      target: [8.0, 11.6, -35.0],
      fov: 56,
    },
    mobile: {
      position: [10.0, 12.4, -30.6],
      target: [7.4, 11.4, -34.4],
      fov: 66,
    },
    // Descend onto the tower and thread the front window, square to the glass.
    via: {
      camera: [
        { position: [12, 14.2, -10], target: [12, 12.2, -40] },
        { position: [12, 12.45, -24.2], target: [11, 12.0, -36] },
      ],
    },
    world: {
      wake: 0.2,
      fog: 0.0052,
      avenue: 0.42,
      beacon: 0.45,
      lattice: 0.15,
      district: 0.12,
      exposure: 1.0,
    },
  },
  {
    id: "projects",
    beat: "Down the avenue between the towers he has built.",
    landmark: "six project towers flanking the avenue",
    camera: { position: [0, 7, -58], target: [0, 32, -150], fov: 56 },
    mobile: { position: [0, 9, -44], target: [0, 34, -150], fov: 68 },
    // Leave the studio through the back window, then drop onto the avenue.
    via: {
      camera: [
        { position: [12.1, 12.4, -35.6], target: [12.3, 12.1, -60] },
        { position: [12.3, 12.15, -44.5], target: [8, 10, -90] },
      ],
    },
    world: {
      wake: 0.3,
      fog: 0.0046,
      avenue: 0.62,
      beacon: 0.5,
      lattice: 0.2,
      district: 0.3,
      exposure: 1.04,
    },
  },
  {
    id: "testimonials",
    beat: "Rise above the district and see the work as a whole.",
    landmark: "the district from above, bridge and beacon beyond",
    camera: { position: [-34, 112, -36], target: [0, 8, -140], fov: 46 },
    mobile: { position: [-38, 132, -20], target: [0, 8, -140], fov: 58 },
    world: {
      wake: 0.34,
      fog: 0.0026,
      avenue: 0.72,
      beacon: 0.6,
      lattice: 0.35,
      district: 0.6,
      exposure: 1.05,
    },
  },
  {
    id: "experience",
    beat: "Cross the bridge: one pylon for each role that carried the work here.",
    landmark: "cable bridge over the dark river",
    camera: { position: [46, 44, -204], target: [0, 14, -256], fov: 46 },
    mobile: { position: [50, 52, -190], target: [0, 14, -256], fov: 58 },
    world: {
      wake: 0.36,
      fog: 0.0042,
      avenue: 0.8,
      beacon: 0.65,
      lattice: 0.45,
      district: 0.2,
      exposure: 1.0,
    },
  },
  {
    id: "skills",
    beat: "The lattice of tools that holds everything together.",
    landmark: "lit skills lattice on its column",
    camera: { position: [21, 21, -304], target: [0, 16, -332], fov: 48 },
    mobile: { position: [26, 24, -294], target: [0, 16, -332], fov: 62 },
    world: {
      wake: 0.42,
      fog: 0.0052,
      avenue: 0.86,
      beacon: 0.72,
      lattice: 1.0,
      district: 0.2,
      exposure: 1.06,
    },
  },
  {
    id: "contact",
    beat: "The beacon at the end of the avenue: start the conversation.",
    landmark: "beacon spire and its beam",
    camera: { position: [17, 6, -344], target: [0, 62, -385], fov: 54 },
    mobile: { position: [19, 6, -334], target: [0, 66, -385], fov: 66 },
    world: {
      wake: 0.5,
      fog: 0.0038,
      avenue: 1.0,
      beacon: 1.0,
      lattice: 0.8,
      district: 0.2,
      exposure: 1.08,
    },
  },
];

/* Landmark layout shared by geometry and the dev-only camera collision check. */

export const FOUNDATION = { x: 12, z: -34, plinth: 26 };

/**
 * Studio loft inside the foundation's service layer (13 m box, y 10–19,
 * faces at z = -27.5 and -40.5). The camera enters through the front window
 * and leaves through the back one, so both window centres sit on x = 12.
 */
export const STUDIO = {
  min: [6.1, 10.3, -39.9] as Vec3,
  max: [17.9, 14.4, -28.1] as Vec3,
  window: { x: 12, y: 12.4, width: 3.4, height: 2.4 },
  frontFace: -27.5,
  backFace: -40.5,
  /** Developer's chair: back to the room, facing the blue wall (-X). */
  seat: [7.25, 10.3, -34.3] as Vec3,
};

export interface TowerSpec {
  /** Matches the homepage showcase order in components/projects.tsx. */
  project: string;
  kind: "setback" | "cylinder" | "stepped" | "slab" | "twin" | "tapered";
  x: number;
  z: number;
  width: number;
  depth: number;
  height: number;
}

export const TOWERS: TowerSpec[] = [
  {
    project: "Judiciary of Kenya Supplier Portal",
    kind: "setback",
    x: -23,
    z: -86,
    width: 14,
    depth: 14,
    height: 62,
  },
  {
    project: "DevPulse",
    kind: "cylinder",
    x: 23,
    z: -96,
    width: 14,
    depth: 14,
    height: 54,
  },
  {
    project: "AI-Powered OData MVC Code Generator",
    kind: "stepped",
    x: -25,
    z: -118,
    width: 16,
    depth: 16,
    height: 72,
  },
  {
    project: "React Spotlight Search",
    kind: "slab",
    x: 24,
    z: -126,
    width: 9,
    depth: 18,
    height: 48,
  },
  {
    project: "React Confirm Dialog",
    kind: "twin",
    x: -22,
    z: -148,
    width: 14,
    depth: 8,
    height: 44,
  },
  {
    project: "React 3D Icons",
    kind: "tapered",
    x: 23,
    z: -152,
    width: 13,
    depth: 13,
    height: 50,
  },
];

export const BRIDGE = { zStart: -204, zEnd: -296, deckY: 14, width: 9 };
export const RIVER = { zStart: -200, zEnd: -300 };
export const LATTICE = { x: 0, y: 17, z: -332, nodes: 5, spacing: 4.2 };
export const BEACON = { x: 0, z: -385, height: 96 };
