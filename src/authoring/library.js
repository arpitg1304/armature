import workcell from "../generated/workcell-catalog.js";

// Composer library v1. IDs are part of saved projects. Give incompatible
// geometry a new ID so an old recipe never silently changes shape.
//
// All design inputs below are millimetres and grams, ordered X, Y (up), Z.
// Only the SI records leave this module. Mass and friction are representative
// starting values for synthetic experiments, not measured material properties.
// A fixed fixture's nominal mass is ignored by the simulator.
export const LIBRARY = {};

const metres = (mm) => mm / 1000;
const sides = [-1, 1];
const sizes = ["small", "medium", "large"];
const steel = "#91a5b4",
  dark = "#3c5064",
  blue = "#4b91cd",
  sky = "#7bc8e6",
  mint = "#62c3a9",
  lime = "#b9d972",
  amber = "#e8ae49",
  red = "#de6857",
  violet = "#9a87d6",
  clay = "#b98052",
  sand = "#dfb886",
  white = "#e1e9e4";

// The collision and render boxes share bounds. The optional accent color
// marks a real structural component, never an invisible collision proxy.
function box(size, offset, color) {
  return {
    size: size.map(metres),
    offset: offset.map(metres),
    ...(color ? { color } : {}),
  };
}

function add(
  id,
  label,
  category,
  kind,
  size,
  grams,
  color,
  friction,
  tags,
  parts,
  role = "part",
) {
  const dims = size.map(metres);
  const key = "lib_" + id;
  if (Object.hasOwn(LIBRARY, key)) throw Error("Duplicate library ID: " + key);
  LIBRARY[key] = {
    label,
    category,
    role,
    kind,
    dims,
    height: dims[1],
    grip: dims[2],
    ...(kind === "sphere" || kind === "cylinder"
      ? { radius: dims[0] / 2 }
      : {}),
    ...(parts ? { parts } : {}),
    color,
    mass: grams / 1000,
    friction,
    tags: tags.split(" "),
  };
}

// A cylinder row supplies diameter and height. A sphere supplies diameter.
function family(category, kind, id, name, friction, tags, rows) {
  for (const [suffix, variant, dims, grams, color] of rows) {
    const size =
      kind === "sphere"
        ? [dims, dims, dims]
        : kind === "cylinder"
          ? [dims[0], dims[1], dims[0]]
          : dims;
    add(
      id + "_" + suffix,
      name + " · " + variant,
      category,
      kind,
      size,
      grams,
      color,
      friction,
      tags,
    );
  }
}

family("Shapes", "box", "cube", "Cube", 0.72, "block stack calibration", [
  [15, "15 mm", [15, 15, 15], 5, sky],
  [20, "20 mm", [20, 20, 20], 9, amber],
  [25, "25 mm", [25, 25, 25], 17, mint],
  [30, "30 mm", [30, 30, 30], 29, violet],
  [40, "40 mm", [40, 40, 40], 66, blue],
  [50, "50 mm", [50, 50, 50], 125, red],
  [60, "60 mm", [60, 60, 60], 210, lime],
  [75, "75 mm", [75, 75, 75], 410, sand],
]);
family("Shapes", "box", "brick", "Brick", 0.7, "block rectangular stack", [
  ["half", "half", [40, 20, 20], 16, amber],
  ["short", "short", [60, 30, 30], 54, blue],
  ["long", "long", [100, 30, 25], 75, red],
  ["wide", "wide", [100, 40, 50], 200, sky],
]);
family("Shapes", "box", "plank", "Plank", 0.6, "flat beam bridge balance", [
  ["short", "short", [80, 12, 26], 15, sand],
  ["medium", "medium", [140, 16, 32], 43, clay],
  ["long", "long", [220, 18, 42], 100, sand],
]);
family("Shapes", "sphere", "ball", "Ball", 0.64, "rolling round sorting", [
  [18, "18 mm", 18, 5, red],
  [25, "25 mm", 25, 9, sky],
  [32, "32 mm", 32, 18, amber],
  [45, "45 mm", 45, 47, mint],
  [55, "55 mm", 55, 86, violet],
  [70, "70 mm", 70, 165, lime],
]);
family("Shapes", "cylinder", "disc", "Disc", 0.54, "round flat stack token", [
  [24, "24 mm", [24, 10], 5, mint],
  [36, "36 mm", [36, 12], 13, amber],
  [50, "50 mm", [50, 15], 31, red],
  [65, "65 mm", [65, 18], 62, blue],
]);
family(
  "Shapes",
  "cylinder",
  "column",
  "Column",
  0.68,
  "round upright pillar balance",
  [
    ["slim", "slim", [18, 75], 20, violet],
    ["short", "short", [30, 35], 25, blue],
    ["medium", "medium", [35, 65], 63, amber],
    ["tall", "tall", [40, 105], 130, mint],
  ],
);

family(
  "Machined",
  "cylinder",
  "dowel",
  "Steel dowel",
  0.32,
  "metal pin alignment rod",
  [
    [8, "8 mm", [8, 40], 16, steel],
    [12, "12 mm", [12, 50], 44, dark],
    [16, "16 mm", [16, 65], 103, steel],
    [20, "20 mm", [20, 80], 197, dark],
  ],
);
family(
  "Machined",
  "cylinder",
  "billet",
  "Aluminum billet",
  0.38,
  "metal blank machining stock",
  [
    ["small", "small", [28, 25], 42, steel],
    ["medium", "medium", [45, 42], 180, steel],
    ["large", "large", [60, 60], 458, steel],
  ],
);
family(
  "Machined",
  "box",
  "gauge",
  "Gauge block",
  0.3,
  "metal precision inspection steel",
  [
    [10, "10 mm", [32, 10, 20], 50, steel],
    [20, "20 mm", [32, 20, 20], 100, dark],
    [30, "30 mm", [32, 30, 20], 151, steel],
    [50, "50 mm", [32, 50, 20], 251, dark],
  ],
);
family(
  "Machined",
  "box",
  "bar",
  "Metal bar",
  0.4,
  "machining stock rectangular",
  [
    ["brass", "brass", [65, 14, 14], 108, amber],
    ["copper", "copper", [80, 16, 24], 275, clay],
    ["alloy", "aluminum", [130, 24, 24], 202, steel],
  ],
);
family(
  "Machined",
  "sphere",
  "bearing",
  "Steel ball",
  0.25,
  "metal bearing rolling",
  [
    [12, "12 mm", 12, 7, steel],
    [18, "18 mm", 18, 24, steel],
    [25, "25 mm", 25, 64, steel],
    [35, "35 mm", 35, 176, steel],
  ],
);

family(
  "Electronics",
  "box",
  "pcb",
  "Circuit board",
  0.47,
  "board module pcb flat",
  [
    ["nano", "nano", [34, 7, 18], 6, mint],
    ["sensor", "sensor", [40, 9, 30], 13, lime],
    ["control", "controller", [85, 15, 56], 45, mint],
    ["power", "power", [105, 24, 70], 135, dark],
  ],
);
family(
  "Electronics",
  "cylinder",
  "cell",
  "Battery cell",
  0.43,
  "battery power sorting",
  [
    ["aaa", "AAA", [10.5, 44.5], 12, amber],
    ["aa", "AA", [14.5, 50.5], 23, blue],
    ["18650", "18650", [18, 65], 46, mint],
    ["21700", "21700", [21, 70], 68, violet],
    ["d", "D", [34, 61.5], 144, red],
  ],
);
family(
  "Electronics",
  "box",
  "pack",
  "Battery pack",
  0.6,
  "battery power module",
  [
    ["9v", "9 V", [26.5, 48.5, 17.5], 46, dark],
    ["compact", "compact", [55, 22, 32], 72, blue],
    ["robot", "robot", [100, 36, 48], 292, dark],
  ],
);
family(
  "Electronics",
  "box",
  "relay",
  "Relay",
  0.52,
  "electrical module plastic",
  [
    ["micro", "micro", [18, 15, 12], 6, blue],
    ["power", "power", [30, 25, 22], 24, red],
    ["industrial", "industrial", [40, 55, 30], 71, amber],
  ],
);

family(
  "Lab",
  "cylinder",
  "vial",
  "Sample vial",
  0.44,
  "tube specimen glass upright",
  [
    ["2ml", "2 mL", [12, 32], 5, sky],
    ["5ml", "5 mL", [16, 42], 11, white],
    ["10ml", "10 mL", [22, 48], 21, mint],
    ["20ml", "20 mL", [28, 60], 39, sky],
    ["50ml", "50 mL", [36, 85], 82, white],
  ],
);
family(
  "Lab",
  "cylinder",
  "dish",
  "Lidded dish",
  0.47,
  "sample petri round stack",
  [
    [35, "35 mm", [35, 12], 6, white],
    [60, "60 mm", [60, 15], 14, sky],
    [90, "90 mm", [90, 16], 27, white],
  ],
);
family(
  "Lab",
  "box",
  "cassette",
  "Sample cassette",
  0.56,
  "lab tray sealed specimen",
  [
    ["slide", "slide case", [80, 10, 28], 18, sky],
    ["filter", "filter", [58, 22, 38], 32, mint],
    ["plate", "plate case", [128, 18, 86], 85, white],
  ],
);
family(
  "Lab",
  "cylinder",
  "weight",
  "Reference mass",
  0.32,
  "calibration test payload metal",
  [
    [20, "20 g", [16, 13], 20, steel],
    [50, "50 g", [22, 17], 50, steel],
    [100, "100 g", [28, 21], 100, steel],
    [200, "200 g", [36, 25], 200, steel],
    [500, "500 g", [48, 36], 500, steel],
  ],
);

family(
  "Logistics",
  "box",
  "parcel",
  "Parcel",
  0.62,
  "cardboard shipping carton warehouse",
  [
    ["slim", "slim", [110, 18, 50], 40, sand],
    ["small", "small", [72, 45, 45], 86, clay],
    ["medium", "medium", [120, 70, 64], 205, sand],
    ["large", "large", [180, 110, 125], 510, clay],
    ["long", "long", [245, 46, 48], 240, sand],
  ],
);
family(
  "Logistics",
  "box",
  "case",
  "Transit case",
  0.7,
  "warehouse sealed container",
  [
    ["small", "small", [92, 38, 55], 125, blue],
    ["medium", "medium", [145, 60, 100], 385, dark],
    ["large", "large", [215, 105, 150], 1210, blue],
  ],
);
family(
  "Logistics",
  "cylinder",
  "drum",
  "Sealed drum",
  0.5,
  "warehouse barrel canister",
  [
    ["small", "small", [44, 60], 75, red],
    ["medium", "medium", [68, 95], 250, blue],
    ["large", "large", [105, 155], 860, amber],
  ],
);

family(
  "Household",
  "box",
  "soap",
  "Soap bar",
  0.36,
  "bath smooth rectangular",
  [
    ["travel", "travel", [52, 21, 34], 34, white],
    ["standard", "standard", [80, 27, 49], 98, mint],
    ["large", "large", [98, 32, 58], 164, sky],
  ],
);
family(
  "Household",
  "box",
  "sponge",
  "Sponge",
  0.94,
  "kitchen cleaning rigid proxy",
  [
    ["mini", "mini", [55, 24, 38], 6, lime],
    ["kitchen", "kitchen", [98, 32, 58], 14, amber],
    ["large", "large", [150, 42, 82], 33, sky],
  ],
);
family("Household", "cylinder", "tin", "Food tin", 0.45, "pantry sealed can", [
  ["spice", "spice", [38, 60], 53, red],
  ["tea", "tea", [55, 92], 117, mint],
  ["soup", "soup", [66, 101], 396, amber],
  ["flat", "flat", [86, 35], 176, blue],
]);
family("Household", "box", "book", "Book", 0.58, "paper stack shelving", [
  ["pocket", "pocket", [95, 16, 62], 72, violet],
  ["journal", "journal", [148, 20, 105], 184, blue],
  ["hardcover", "hardcover", [215, 36, 150], 536, red],
]);

// Centered profiles have three planes of symmetry. Their non-overlapping
// volumes keep the uniform-density center of mass at the authored origin.
// Each row lists X, Y, Z, wall or web thickness, grams, and color.
function series(category, id, name, tags, friction, rows, build) {
  const movable = category === "Profiles";
  rows.forEach(([x, y, z, t, grams, color], i) => {
    const size = sizes[i];
    const parts = build(x, y, z, t);
    add(
      id + "_" + size,
      name + " · " + size,
      category,
      "compound",
      [x, y, z],
      grams,
      color,
      friction,
      tags,
      parts,
      movable ? "part" : "fixture",
    );
  });
}

series(
  "Profiles",
  "cross",
  "Cross key",
  "plus keyed assembly",
  0.66,
  [
    [34, 20, 34, 12, 14, mint],
    [48, 26, 48, 16, 34, amber],
    [64, 32, 64, 24, 80, red],
  ],
  (x, y, z, t) => [
    box([x, y, t], [0, 0, 0]),
    ...sides.map((s) => box([t, y, (z - t) / 2], [0, 0, (s * (z + t)) / 4])),
  ],
);

// Side walls run the full length. End walls only fill the gap between them.
function frame(x, y, z, t, cy = 0) {
  return sides.flatMap((s) => [
    box([t, y, z], [(s * (x - t)) / 2, cy, 0]),
    box([x - 2 * t, y, t], [0, cy, (s * (z - t)) / 2]),
  ]);
}
series(
  "Profiles",
  "frame",
  "Open frame",
  "ring hollow square aperture",
  0.62,
  [
    [38, 18, 38, 8, 18, sky],
    [54, 22, 54, 10, 40, violet],
    [88, 26, 68, 12, 84, mint],
  ],
  (x, y, z, t) => frame(x, y, z, t),
);

series(
  "Profiles",
  "beam",
  "I-beam",
  "extrusion metal web flange",
  0.46,
  [
    [54, 28, 24, 6, 55, steel],
    [84, 38, 32, 8, 156, blue],
    [140, 52, 42, 10, 435, dark],
  ],
  (x, y, z, t) => [
    box([x, y - 2 * t, t], [0, 0, 0]),
    ...sides.map((s) => box([x, t, z], [0, (s * (y - t)) / 2, 0], steel)),
  ],
);

series(
  "Profiles",
  "dogbone",
  "Dog bone",
  "waist precision grasp handle",
  0.68,
  [
    [64, 24, 30, 14, 36, red],
    [96, 32, 44, 20, 95, blue],
    [132, 40, 56, 24, 183, mint],
  ],
  (x, y, z, t) => [
    box([x - 2 * t, y, t], [0, 0, 0], dark),
    ...sides.map((s) => box([t, y, z], [(s * (x - t)) / 2, 0, 0])),
  ],
);

series(
  "Profiles",
  "tube",
  "Hollow beam",
  "square tube channel tunnel",
  0.45,
  [
    [58, 28, 28, 6, 74, steel],
    [90, 36, 36, 8, 198, amber],
    [135, 50, 50, 10, 585, steel],
  ],
  (x, y, z, t) =>
    sides.flatMap((s) => [
      box([x, t, z], [0, (s * (y - t)) / 2, 0]),
      box([x, y - 2 * t, t], [0, 0, (s * (z - t)) / 2]),
    ]),
);

series(
  "Profiles",
  "reel",
  "Square reel",
  "spool bobbin winding",
  0.58,
  [
    [32, 30, 32, 6, 17, blue],
    [46, 42, 46, 8, 48, red],
    [62, 60, 62, 10, 115, amber],
  ],
  (x, y, z, t) => [
    box([x - 2 * t, y - 2 * t, z - 2 * t], [0, 0, 0], dark),
    ...sides.map((s) => box([x, t, z], [0, (s * (y - t)) / 2, 0])),
  ],
);

series(
  "Profiles",
  "octagon",
  "Stepped puck",
  "faceted keyed stepped octagon proxy",
  0.65,
  [
    [36, 15, 36, 8, 16, red],
    [50, 22, 50, 10, 43, blue],
    [66, 30, 66, 14, 119, lime],
  ],
  (x, y, z, t) => [
    box([x - 2 * t, y, z], [0, 0, 0]),
    ...sides.map((s) => box([t, y, z - 2 * t], [(s * (x - t)) / 2, 0, 0])),
  ],
);

// Storage fixtures have open, physically accessible cavities. The bottom
// slab sits below the walls so it never intersects a divider or side wall.
function tray(x, y, z, t) {
  return [
    box([x, t, z], [0, (t - y) / 2, 0], dark),
    ...frame(x, y - t, z, t, t / 2),
  ];
}
series(
  "Storage",
  "tote",
  "Open tote",
  "bin container warehouse drop",
  0.7,
  [
    [105, 55, 88, 6, 96, blue],
    [165, 78, 125, 8, 220, mint],
    [240, 110, 175, 10, 510, amber],
  ],
  tray,
);
series(
  "Storage",
  "tray",
  "Shallow tray",
  "catch pan sorting drop",
  0.62,
  [
    [98, 18, 78, 6, 52, red],
    [150, 24, 105, 6, 87, sky],
    [225, 30, 162, 8, 185, lime],
  ],
  tray,
);

function bins(n) {
  return (x, y, z, t) => [
    ...tray(x, y, z, t),
    ...Array.from({ length: n - 1 }, (_, i) =>
      box(
        [t, y - t, z - 2 * t],
        [(x - t) * ((i + 1) / n - 0.5), t / 2, 0],
        steel,
      ),
    ),
  ];
}
series(
  "Storage",
  "split_bin",
  "Twin bin",
  "sorting divider two pockets",
  0.63,
  [
    [134, 36, 76, 6, 100, sky],
    [184, 50, 100, 8, 170, blue],
    [264, 64, 150, 8, 330, amber],
  ],
  bins(2),
);
series(
  "Storage",
  "sorter",
  "Three-way sorter",
  "sorting divider three pockets",
  0.63,
  [
    [158, 30, 66, 5, 84, mint],
    [218, 42, 88, 8, 140, violet],
    [296, 54, 115, 8, 230, blue],
  ],
  bins(3),
);
series(
  "Storage",
  "vial_rack",
  "Vial rack",
  "lab six wells tube holder",
  0.56,
  [
    [65, 22, 45, 5, 35, sky],
    [104, 30, 71, 5, 78, mint],
    [142, 42, 96, 6, 146, white],
  ],
  (x, y, z, t) => [
    ...bins(3)(x, y, z, t),
    ...[-1, 0, 1].map((i) =>
      box([(x - 4 * t) / 3, y - t, t], [(i * (x - t)) / 3, t / 2, 0], steel),
    ),
  ],
);

// Shelf mouths face along Z. Two side panels span the full height.
series(
  "Storage",
  "shelf",
  "Two-level shelf",
  "rack shelving cubby open back",
  0.58,
  [
    [130, 150, 74, 8, 310, blue],
    [195, 228, 105, 10, 710, dark],
    [275, 325, 150, 12, 1520, steel],
  ],
  (x, y, z, t) => [
    ...sides.map((s) => box([t, y, z], [(s * (x - t)) / 2, 0, 0])),
    ...[-1, 0, 1].map((i) =>
      box([x - 2 * t, t, z], [0, (i * (y - t)) / 2, 0], sand),
    ),
  ],
);
series(
  "Storage",
  "basket",
  "Open-front bin",
  "scoop loading wall warehouse",
  0.66,
  [
    [100, 52, 95, 6, 85, mint],
    [160, 75, 135, 8, 155, blue],
    [224, 88, 180, 10, 325, red],
  ],
  (x, y, z, t) => [
    box([x, t, z], [0, (t - y) / 2, 0], dark),
    ...sides.map((s) => box([t, y - t, z], [(s * (x - t)) / 2, t / 2, 0])),
    box([x - 2 * t, y - t, t], [0, t / 2, (t - z) / 2]),
  ],
);

series(
  "Workholding",
  "pallet",
  "Slatted pallet",
  "warehouse logistics skid deck",
  0.64,
  [
    [125, 26, 100, 8, 120, sand],
    [195, 36, 150, 10, 290, clay],
    [300, 50, 240, 14, 725, sand],
  ],
  (x, y, z, t) => [
    ...[-1, 0, 1].map((i) =>
      box([2 * t, y - t, z], [i * (x / 2 - t), -t / 2, 0], clay),
    ),
    ...[-2, -1, 0, 1, 2].map((i) =>
      box([x, t, (z - 2 * t) / 5], [0, (y - t) / 2, (i * (z + t / 2)) / 5]),
    ),
  ],
);
series(
  "Workholding",
  "guide",
  "Parallel guide",
  "channel alignment slide rails",
  0.4,
  [
    [104, 24, 44, 8, 88, blue],
    [156, 32, 64, 10, 170, steel],
    [226, 42, 92, 12, 345, sky],
  ],
  (x, y, z, t) => [
    box([x, t, z], [0, (t - y) / 2, 0], dark),
    ...sides.map((s) => box([x, y - t, t], [0, t / 2, (s * (z - t)) / 2])),
  ],
);
series(
  "Workholding",
  "corner",
  "Corner stop",
  "L jig alignment fence",
  0.64,
  [
    [75, 30, 65, 8, 77, amber],
    [120, 45, 95, 10, 192, blue],
    [175, 65, 135, 12, 374, red],
  ],
  (x, y, z, t) => [
    box([x, y, t], [0, 0, (t - z) / 2]),
    box([t, y, z - t], [(t - x) / 2, 0, t / 2]),
  ],
);
series(
  "Workholding",
  "nest",
  "U-stop",
  "U jig alignment pocket",
  0.66,
  [
    [64, 25, 52, 10, 66, mint],
    [88, 34, 76, 12, 132, amber],
    [120, 48, 105, 16, 288, blue],
  ],
  (x, y, z, t) => [
    ...sides.map((s) => box([t, y, z], [(s * (x - t)) / 2, 0, 0])),
    box([x - 2 * t, y, t], [0, 0, (t - z) / 2], dark),
  ],
);
series(
  "Workholding",
  "vise",
  "Fixed jaws",
  "vise clamp gap alignment",
  0.78,
  [
    [96, 35, 60, 10, 210, blue],
    [138, 50, 76, 14, 525, red],
    [184, 68, 98, 18, 1120, steel],
  ],
  (x, y, z, t) => [
    box([x, t, z], [0, (t - y) / 2, 0], dark),
    ...sides.map((s) => box([x / 4, y - t, z], [(s * 3 * x) / 8, t / 2, 0])),
  ],
);
series(
  "Workholding",
  "riser",
  "Raised platform",
  "pedestal staging shelf",
  0.67,
  [
    [85, 40, 70, 8, 120, sky],
    [130, 75, 110, 10, 285, steel],
    [200, 125, 150, 14, 617, blue],
  ],
  (x, y, z, t) => [
    box([x, t, z], [0, (y - t) / 2, 0]),
    box([x * 0.6, y - t, z * 0.6], [0, -t / 2, 0], dark),
  ],
);
series(
  "Workholding",
  "pins",
  "Four-pin locator",
  "jig nest guides centering",
  0.58,
  [
    [68, 30, 68, 10, 132, blue],
    [92, 42, 92, 12, 240, mint],
    [124, 56, 124, 14, 525, steel],
  ],
  (x, y, z, t) => [
    box([x, t, z], [0, (t - y) / 2, 0]),
    ...sides.flatMap((a) =>
      sides.map((b) =>
        box([t, y - t, t], [a * (x / 2 - t), t / 2, b * (z / 2 - t)], amber),
      ),
    ),
  ],
);

series(
  "Obstacles",
  "arch",
  "Clearance arch",
  "gate bridge overhead tunnel",
  0.57,
  [
    [104, 92, 36, 12, 135, amber],
    [166, 146, 52, 18, 325, red],
    [236, 210, 68, 24, 652, blue],
  ],
  (x, y, z, t) => [
    box([x, t, z], [0, (y - t) / 2, 0]),
    ...sides.map((s) =>
      box([t, y - t, z], [(s * (x - t)) / 2, -t / 2, 0], dark),
    ),
  ],
);
series(
  "Obstacles",
  "window",
  "Pass-through window",
  "slot aperture wall reach",
  0.53,
  [
    [108, 105, 26, 18, 145, sky],
    [160, 160, 34, 26, 360, amber],
    [230, 208, 46, 36, 715, red],
  ],
  (x, y, z, t) =>
    sides.flatMap((s) => [
      box([t, y, z], [(s * (x - t)) / 2, 0, 0]),
      box([x - 2 * t, t, z], [0, (s * (y - t)) / 2, 0], dark),
    ]),
);
series(
  "Obstacles",
  "steps",
  "Three steps",
  "stairs elevation shelf reach",
  0.7,
  [
    [135, 54, 72, 18, 190, mint],
    [195, 96, 108, 32, 440, blue],
    [270, 144, 145, 48, 870, amber],
  ],
  (x, y, z, t) =>
    [-1, 0, 1].map((i) =>
      box(
        [x / 3, (i + 2) * t, z],
        [(i * x) / 3, ((i + 2) * t - y) / 2, 0],
        i === 0 ? steel : undefined,
      ),
    ),
);
series(
  "Obstacles",
  "baffle",
  "Offset baffle",
  "S maze push detour channel",
  0.56,
  [
    [150, 34, 115, 8, 95, sky],
    [216, 50, 156, 10, 210, amber],
    [315, 68, 204, 12, 431, red],
  ],
  (x, y, z, t) => [
    ...sides.map((s) => box([x, y, t], [0, 0, (s * (z - t)) / 2], dark)),
    ...sides.map((s) =>
      box([t, y, z / 2 - t], [(s * x) / 6, 0, s * (z / 4 - t / 2)]),
    ),
  ],
);
series(
  "Obstacles",
  "fence",
  "Bench barrier",
  "wall rail collision avoidance",
  0.61,
  [
    [120, 52, 32, 10, 122, amber],
    [202, 86, 46, 12, 292, red],
    [305, 128, 64, 16, 612, blue],
  ],
  (x, y, z, t) => [
    box([x, y - t, t], [0, t / 2, 0]),
    ...sides.map((s) =>
      box([2 * t, t, z], [s * (x / 2 - t), -(y - t) / 2, 0], dark),
    ),
  ],
);

// Twin through slots, each centred on a mounting grid line at unit scale.
// Seven disjoint rails leave both openings clear in rendering and collision.
series(
  "Workholding",
  "mount",
  "Slotted mounting plate",
  "industrial bench clamp base fixture 50mm",
  0.58,
  [
    [140, 12, 90, 12, 370, steel],
    [240, 16, 140, 14, 1270, blue],
    [340, 20, 190, 16, 3010, mint],
  ],
  (x, y, z, t) => {
    const center = x - 40 - t;
    return [
      box([center, y, z], [0, 0, 0]),
      ...sides.flatMap((s) => [
        box([20 - t / 2, y, z], [s * (x / 2 - 10 + t / 4), 0, 0]),
        ...sides.map((end) =>
          box([t, y, 20], [s * (x / 2 - 20), 0, end * (z / 2 - 10)]),
        ),
      ]),
    ];
  },
);

import { machineGrid } from "./machining.js";
function machined(id, label, recipe, color, tags, hardware) {
  const { dims, parts, grid } = machineGrid(recipe);
  add(
    id,
    label,
    "Workholding",
    "compound",
    dims.map((x) => 1000 * x),
    850,
    color,
    0.55,
    tags,
    parts,
    "fixture",
  );
  Object.assign(LIBRARY["lib_" + id], {
    grid,
    ...(hardware ? { hardware } : {}),
  });
}
for (const [type, size, bore] of [
  ["bolt", "M10", 0.011],
  ["screw", "M6", 0.007],
]) {
  machined(
    "plate_" + type,
    "Captive " + size + " " + type + " plate",
    {
      columns: 2,
      rows: 2,
      pitchX: 0.102,
      pitchZ: 0.078,
      width: bore,
      depth: bore,
      height: 0.026,
      floor: 0,
      round: true,
    },
    white,
    "assembly bore fasten " + size + " " + type,
    { kind: "plate", type },
  );
  machined(
    "driver_" + type,
    size + " powered driver dock",
    {
      columns: 1,
      rows: 1,
      pitchX: 0.084,
      pitchZ: 0.084,
      width: 0.026,
      depth: 0.026,
      height: 0.018,
      floor: 0.006,
      round: true,
    },
    dark,
    "screwdriver bit tool spindle fasten " + size + " " + type,
    { kind: "driver", type },
  );
}
for (const [name, columns, rows, size, color] of [
  ["nest", 2, 2, 0.032, mint],
  ["tray", 4, 3, 0.026, blue],
  ["feeder", 6, 1, 0.022, amber],
  ["pallet", 3, 2, 0.046, steel],
]) {
  machined(
    name + "_array",
    "Pocket " + name + " · " + columns + " × " + rows,
    {
      columns,
      rows,
      pitchX: size + 0.016,
      pitchZ: size + 0.016,
      width: size,
      depth: size,
      height: 0.016,
      floor: 0.006,
    },
    color,
    "batch pocket slots indexed " + name,
  );
}

// Workcell geometry has its own IDs. In particular, lib_bearing_* are balls.

const families = {
  spacer: ["Turned spacer", steel, "sleeve bushing alloy"],
  "sealed-bearing": ["Sealed bearing", steel, "ring steel race"],
  "locating-pin": ["Locating pin", white, "shaft dowel steel"],
  "keyed-housing": ["Keyed socket", white, "connector housing contacts"],
  "angle-bracket": ["Angle bracket", blue, "mounting slotted alloy"],
};
for (const record of workcell.records) {
  const {
    id,
    family,
    dims,
    mass,
    parts,
    grasp,
    features,
    symmetry,
    limits,
    moments,
  } = record;
  const [name, color, tags] = families[family];
  const type = "lib_wc_" + id.replaceAll("-", "_");
  const size = features.bore_m
    ? dims[0] * 1000 + " × " + features.bore_m * 1000 + " mm"
    : features.columns
      ? "2 × " + features.columns
      : Math.round(dims[2] * 10000) / 10 + " mm";
  LIBRARY[type] = {
    label: name + " · " + size,
    category: "Workcell Parts",
    role: "part",
    kind: parts ? "compound" : "cylinder",
    dims,
    height: dims[1],
    grip: grasp.span,
    ...(parts ? { parts } : { radius: dims[0] / 2 }),
    color,
    mass,
    friction: 0.5,
    tags: [
      ...tags.split(" "),
      id,
      ...(features.bore_m ? ["bore", features.bore_m * 1000 + "mm"] : []),
    ],
    workcell: {
      id,
      revision: workcell.revision,
      grasp,
      features,
      symmetry,
      limits,
    },
    moments,
  };
}
