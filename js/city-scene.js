import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";

function hashString(value) {
  let hash = 0;
  for (let index = 0; index < value.length; index += 1) {
    hash = (hash * 31 + value.charCodeAt(index)) | 0;
  }
  return Math.abs(hash);
}

function createRandom(seed) {
  let state = seed % 2147483647;
  if (state <= 0) {
    state += 2147483646;
  }

  return () => {
    state = (state * 16807) % 2147483647;
    return (state - 1) / 2147483646;
  };
}

function byCommits(left, right) {
  return (
    (right.commits || 0) - (left.commits || 0) ||
    (right.contributions || 0) - (left.contributions || 0) ||
    left.username.localeCompare(right.username)
  );
}

function createPixelWindowTexture({
  seed,
  rows,
  columns,
  litRatio,
  palette,
  wallColor,
  windowOff
}) {
  const cell = 10;
  const gap = 3;
  const pad = 6;
  const width = pad * 2 + columns * cell + (columns - 1) * gap;
  const height = pad * 2 + rows * cell + (rows - 1) * gap;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;

  const context = canvas.getContext("2d");
  const random = createRandom(seed);

  context.fillStyle = wallColor;
  context.fillRect(0, 0, width, height);

  for (let row = 0; row < rows; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      const x = pad + column * (cell + gap);
      const y = pad + row * (cell + gap);

      context.fillStyle = random() < litRatio
        ? palette[Math.floor(random() * palette.length)]
        : windowOff;
      context.fillRect(x, y, cell, cell);
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.NearestFilter;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  return texture;
}

function createLabelSprite(title, subtitle, tint) {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 180;
  const context = canvas.getContext("2d");

  context.clearRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = "rgba(4, 8, 18, 0.76)";
  context.strokeStyle = "rgba(255,255,255,0.14)";
  context.lineWidth = 4;
  roundRect(context, 18, 18, 476, 144, 22);
  context.fill();
  context.stroke();

  context.font = "700 42px 'Space Grotesk', sans-serif";
  context.fillStyle = "#edf2ff";
  context.textAlign = "center";
  context.fillText(title, canvas.width / 2, 78);

  context.font = "700 30px 'Space Mono', monospace";
  context.fillStyle = tint;
  context.fillText(subtitle, canvas.width / 2, 122);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;

  const material = new THREE.SpriteMaterial({
    map: texture,
    transparent: true,
    depthWrite: false,
    depthTest: false
  });

  const sprite = new THREE.Sprite(material);
  sprite.scale.set(110, 38, 1);
  sprite.center.set(0.5, 0);
  return sprite;
}

function roundRect(context, x, y, width, height, radius) {
  context.beginPath();
  context.moveTo(x + radius, y);
  context.lineTo(x + width - radius, y);
  context.quadraticCurveTo(x + width, y, x + width, y + radius);
  context.lineTo(x + width, y + height - radius);
  context.quadraticCurveTo(x + width, y + height, x + width - radius, y + height);
  context.lineTo(x + radius, y + height);
  context.quadraticCurveTo(x, y + height, x, y + height - radius);
  context.lineTo(x, y + radius);
  context.quadraticCurveTo(x, y, x + radius, y);
  context.closePath();
}

function createRoad(scene, width, depth, position) {
  const road = new THREE.Mesh(
    new THREE.BoxGeometry(width, 2, depth),
    new THREE.MeshStandardMaterial({
      color: 0x0a1123,
      roughness: 0.95,
      metalness: 0.05
    })
  );
  road.position.copy(position);
  road.receiveShadow = true;
  scene.add(road);

  const lane = new THREE.Mesh(
    new THREE.PlaneGeometry(width * 0.92, depth * 0.05),
    new THREE.MeshBasicMaterial({
      color: 0x7ec6ff,
      transparent: true,
      opacity: 0.12,
      side: THREE.DoubleSide
    })
  );
  lane.rotation.x = -Math.PI / 2;
  lane.position.set(position.x, position.y + 1.2, position.z);
  scene.add(lane);
}

function createPlaza(scene, position, radius, color) {
  const base = new THREE.Mesh(
    new THREE.CylinderGeometry(radius, radius * 1.12, 4, 48),
    new THREE.MeshStandardMaterial({
      color: 0x101b34,
      emissive: new THREE.Color(color).multiplyScalar(0.08),
      roughness: 0.8,
      metalness: 0.1
    })
  );
  base.position.copy(position);
  base.receiveShadow = true;
  scene.add(base);

  const ring = new THREE.Mesh(
    new THREE.RingGeometry(radius * 0.84, radius * 0.96, 56),
    new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.42,
      side: THREE.DoubleSide
    })
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.set(position.x, position.y + 2.2, position.z);
  scene.add(ring);
}

function createBuildingMaterials(seed, palette, rows, columns, litRatio, accentColor, leader = false) {
  const wallTexture = createPixelWindowTexture({
    seed,
    rows,
    columns,
    litRatio,
    palette,
    wallColor: leader ? "#18284f" : "#111b35",
    windowOff: leader ? "#15203a" : "#0b1226"
  });

  const sideTexture = createPixelWindowTexture({
    seed: seed + 91,
    rows,
    columns: Math.max(2, Math.round(columns * 0.7)),
    litRatio: Math.max(0.08, litRatio * 0.85),
    palette,
    wallColor: leader ? "#132246" : "#0f1731",
    windowOff: leader ? "#101935" : "#090f22"
  });

  const frontMaterial = new THREE.MeshStandardMaterial({
    map: wallTexture,
    emissive: new THREE.Color(accentColor).multiplyScalar(leader ? 0.4 : 0.16),
    emissiveMap: wallTexture,
    roughness: 0.58,
    metalness: leader ? 0.24 : 0.16
  });

  const sideMaterial = new THREE.MeshStandardMaterial({
    map: sideTexture,
    emissive: new THREE.Color(accentColor).multiplyScalar(leader ? 0.26 : 0.1),
    emissiveMap: sideTexture,
    roughness: 0.6,
    metalness: 0.12
  });

  const roofMaterial = new THREE.MeshStandardMaterial({
    color: leader ? 0xe0a33d : 0x22365f,
    emissive: new THREE.Color(accentColor).multiplyScalar(leader ? 0.9 : 0.24),
    roughness: 0.45,
    metalness: leader ? 0.5 : 0.2
  });

  return [
    sideMaterial,
    sideMaterial,
    roofMaterial,
    roofMaterial,
    frontMaterial,
    frontMaterial
  ];
}

function createLeaderPartyShip(radius, accent) {
  const shipGroup = new THREE.Group();

  const saucerBase = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 0.34, radius * 0.5, 10, 40),
    new THREE.MeshStandardMaterial({
      color: 0xefe6ff,
      emissive: new THREE.Color("#a770ff"),
      emissiveIntensity: 0.45,
      roughness: 0.24,
      metalness: 0.82
    })
  );
  shipGroup.add(saucerBase);

  const saucerDome = new THREE.Mesh(
    new THREE.SphereGeometry(radius * 0.22, 28, 20),
    new THREE.MeshStandardMaterial({
      color: 0xbfe8ff,
      emissive: new THREE.Color("#7fd7ff"),
      emissiveIntensity: 0.9,
      roughness: 0.12,
      metalness: 0.28,
      transparent: true,
      opacity: 0.92
    })
  );
  saucerDome.position.y = 10;
  shipGroup.add(saucerDome);

  const lowerRing = new THREE.Mesh(
    new THREE.TorusGeometry(radius * 0.44, 2.8, 14, 48),
    new THREE.MeshBasicMaterial({
      color: accent,
      transparent: true,
      opacity: 0.82
    })
  );
  lowerRing.rotation.x = Math.PI / 2;
  lowerRing.position.y = -1;
  shipGroup.add(lowerRing);

  const discoHalo = new THREE.Mesh(
    new THREE.TorusGeometry(radius * 0.62, 3.5, 16, 64),
    new THREE.MeshBasicMaterial({
      color: 0xff7bfa,
      transparent: true,
      opacity: 0.45
    })
  );
  discoHalo.rotation.x = Math.PI / 2;
  discoHalo.position.y = -5;
  shipGroup.add(discoHalo);

  const beam = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 0.12, radius * 0.34, 150, 24, 1, true),
    new THREE.MeshBasicMaterial({
      color: 0x8ef3ff,
      transparent: true,
      opacity: 0.14,
      side: THREE.DoubleSide,
      depthWrite: false
    })
  );
  beam.position.y = -78;
  shipGroup.add(beam);

  const lightDots = new THREE.Group();
  for (let index = 0; index < 10; index += 1) {
    const angle = (index / 10) * Math.PI * 2;
    const light = new THREE.Mesh(
      new THREE.SphereGeometry(2.4, 12, 12),
      new THREE.MeshBasicMaterial({
        color: index % 2 === 0 ? 0xffd86f : 0x7fe1ff,
        transparent: true,
        opacity: 0.95
      })
    );
    light.position.set(Math.cos(angle) * radius * 0.4, -2, Math.sin(angle) * radius * 0.4);
    lightDots.add(light);
  }
  shipGroup.add(lightDots);

  shipGroup.userData = {
    lowerRing,
    discoHalo,
    beam,
    lightDots
  };

  return shipGroup;
}

const NON_LEADER_STYLES = [
  "classic",
  "brutalist",
  "modern",
  "artdeco",
  "tiered",
  "cylindrical",
  "exoskeleton",
  "eco",
  "spire",
  "monolith",
  "offset",
  "crystal",
  "twist",
  "pagoda",
  "lattice",
  "diamond"
];

function pickTowerStyle(index) {
  return NON_LEADER_STYLES[index % NON_LEADER_STYLES.length];
}

function getStyleConfig(style, color, accent) {
  switch (style) {
    case "brutalist":
      return {
        palette: ["#a89c8a", "#9a8e7a", "#bba896"],
        wallColor: "#5a5145",
        windowOff: "#1d1812",
        crownColor: 0x3a3024,
        roughness: 0.92,
        metalness: 0.04,
        emissiveScale: 0.05,
        litMul: 0.4,
        columnsMul: 0.55
      };
    case "modern":
      return {
        palette: ["#9adfff", "#7ec0ee", "#cdf2ff", "#dde6ff"],
        wallColor: "#1a2740",
        windowOff: "#0a1224",
        crownColor: 0x2a4366,
        roughness: 0.32,
        metalness: 0.46,
        emissiveScale: 0.22,
        litMul: 1.1,
        columnsMul: 1.45
      };
    case "artdeco":
      return {
        palette: ["#ffe4a3", "#f0c878", "#fff0c8"],
        wallColor: "#2a2010",
        windowOff: "#1a1408",
        crownColor: 0xc89a4e,
        roughness: 0.42,
        metalness: 0.34,
        emissiveScale: 0.20,
        litMul: 0.9,
        columnsMul: 1.0
      };
    case "tiered":
      return {
        palette: ["#ff9a6e", "#ffb88c", "#ffd9c4"],
        wallColor: "#3a2418",
        windowOff: "#241410",
        crownColor: 0xa84e2e,
        roughness: 0.5,
        metalness: 0.18,
        emissiveScale: 0.18,
        litMul: 0.8,
        columnsMul: 0.9
      };
    case "cylindrical":
      return {
        palette: ["#8ff4ff", "#5eb4ff", "#d8fbff"],
        wallColor: "#10243c",
        windowOff: "#07101e",
        crownColor: 0x64d8ff,
        roughness: 0.28,
        metalness: 0.52,
        emissiveScale: 0.28,
        litMul: 1.2,
        columnsMul: 1.7
      };
    case "exoskeleton":
      return {
        palette: ["#ff9a48", "#ffd0a4", "#79c8ff"],
        wallColor: "#181716",
        windowOff: "#090807",
        crownColor: 0xcc5f24,
        roughness: 0.5,
        metalness: 0.36,
        emissiveScale: 0.24,
        litMul: 0.75,
        columnsMul: 0.8
      };
    case "eco":
      return {
        palette: ["#9affb9", "#69db88", "#d9ffd7"],
        wallColor: "#183323",
        windowOff: "#07170e",
        crownColor: 0x4fb86e,
        roughness: 0.72,
        metalness: 0.1,
        emissiveScale: 0.18,
        litMul: 0.85,
        columnsMul: 1.05
      };
    case "spire":
      return {
        palette: ["#b59cff", "#7bd7ff", "#f3e8ff"],
        wallColor: "#171132",
        windowOff: "#080615",
        crownColor: 0x7f6dff,
        roughness: 0.25,
        metalness: 0.62,
        emissiveScale: 0.34,
        litMul: 1.15,
        columnsMul: 1.3
      };
    case "monolith":
      return {
        palette: ["#ff7d73", "#ffbd9b", "#86a8ff"],
        wallColor: "#262b34",
        windowOff: "#10131a",
        crownColor: 0x3a414e,
        roughness: 0.86,
        metalness: 0.08,
        emissiveScale: 0.14,
        litMul: 0.55,
        columnsMul: 0.65
      };
    case "offset":
      return {
        palette: ["#ff8fe5", "#8fdcff", "#ffd7fb"],
        wallColor: "#201735",
        windowOff: "#0c0818",
        crownColor: 0x8c55cc,
        roughness: 0.38,
        metalness: 0.34,
        emissiveScale: 0.3,
        litMul: 1.0,
        columnsMul: 1.2
      };
    case "crystal":
      return {
        palette: ["#a3f0ff", "#7ad0ff", "#dffaff", "#bafff0"],
        wallColor: "#0c1b2c",
        windowOff: "#040a14",
        crownColor: 0x9fe9ff,
        roughness: 0.18,
        metalness: 0.78,
        emissiveScale: 0.38,
        litMul: 1.25,
        columnsMul: 1.0
      };
    case "twist":
      return {
        palette: ["#ffb86b", "#ffd9a8", "#ff7be1", "#ffc4f0"],
        wallColor: "#1d1230",
        windowOff: "#0a0518",
        crownColor: 0xff7bd3,
        roughness: 0.36,
        metalness: 0.48,
        emissiveScale: 0.32,
        litMul: 1.05,
        columnsMul: 1.15
      };
    case "pagoda":
      return {
        palette: ["#ff7a55", "#ffd0a8", "#ffe1b4", "#ff9a78"],
        wallColor: "#321a14",
        windowOff: "#1a0a08",
        crownColor: 0xd44a2a,
        roughness: 0.6,
        metalness: 0.18,
        emissiveScale: 0.22,
        litMul: 0.85,
        columnsMul: 0.9
      };
    case "lattice":
      return {
        palette: ["#c0ff5e", "#7eff9c", "#e6ffb8"],
        wallColor: "#0e1a14",
        windowOff: "#040806",
        crownColor: 0x7fe04a,
        roughness: 0.42,
        metalness: 0.4,
        emissiveScale: 0.28,
        litMul: 1.1,
        columnsMul: 1.3
      };
    case "diamond":
      return {
        palette: ["#e7c9ff", "#b289ff", "#fff0ff", "#9d6dff"],
        wallColor: "#150924",
        windowOff: "#06030f",
        crownColor: 0xb27dff,
        roughness: 0.22,
        metalness: 0.7,
        emissiveScale: 0.36,
        litMul: 1.15,
        columnsMul: 1.0
      };
    case "classic":
    default:
      return {
        palette: [color, accent, "#dbeaff", "#a8d8ff"],
        wallColor: "#111b35",
        windowOff: "#0b1226",
        crownColor: 0x2f4a83,
        roughness: 0.58,
        metalness: 0.16,
        emissiveScale: 0.16,
        litMul: 1.0,
        columnsMul: 1.0
      };
  }
}

function createStyledMaterials(seed, floors, columns, litRatio, accent, config) {
  const adjLit = Math.min(0.98, litRatio * config.litMul);
  const adjColumns = Math.max(2, Math.round(columns * config.columnsMul));

  const wallTexture = createPixelWindowTexture({
    seed,
    rows: floors,
    columns: adjColumns,
    litRatio: adjLit,
    palette: config.palette,
    wallColor: config.wallColor,
    windowOff: config.windowOff
  });

  const sideTexture = createPixelWindowTexture({
    seed: seed + 91,
    rows: floors,
    columns: Math.max(2, Math.round(adjColumns * 0.7)),
    litRatio: Math.max(0.05, adjLit * 0.85),
    palette: config.palette,
    wallColor: config.wallColor,
    windowOff: config.windowOff
  });

  const front = new THREE.MeshStandardMaterial({
    map: wallTexture,
    emissive: new THREE.Color(accent).multiplyScalar(config.emissiveScale),
    emissiveMap: wallTexture,
    roughness: config.roughness,
    metalness: config.metalness
  });

  const side = new THREE.MeshStandardMaterial({
    map: sideTexture,
    emissive: new THREE.Color(accent).multiplyScalar(config.emissiveScale * 0.62),
    emissiveMap: sideTexture,
    roughness: Math.min(1, config.roughness + 0.02),
    metalness: config.metalness * 0.7
  });

  const roof = new THREE.MeshStandardMaterial({
    color: config.crownColor,
    emissive: new THREE.Color(accent).multiplyScalar(config.emissiveScale * 1.4),
    roughness: 0.45,
    metalness: 0.2
  });

  return [side, side, roof, roof, front, front];
}

function buildStyledTowerStructure({ style, baseWidth, baseDepth, height, crownHeight, materials, config, accent, seed }) {
  const random = createRandom(seed + 7);
  const bodies = [];
  const decorations = [];

  if (style === "brutalist") {
    const slabs = 3;
    const slabH = height / slabs;
    for (let i = 0; i < slabs; i += 1) {
      const w = baseWidth * (1 - i * 0.04);
      const d = baseDepth * (1 - i * 0.04);
      const offX = (random() - 0.5) * baseWidth * 0.18;
      const offZ = (random() - 0.5) * baseDepth * 0.18;
      const slab = new THREE.Mesh(
        new THREE.BoxGeometry(w, slabH * 0.94, d),
        materials
      );
      slab.position.set(offX, slabH * (i + 0.5), offZ);
      bodies.push(slab);
    }

    const cap = new THREE.Mesh(
      new THREE.BoxGeometry(baseWidth * 0.8, crownHeight * 0.6, baseDepth * 0.8),
      new THREE.MeshStandardMaterial({
        color: 0x2e2618,
        roughness: 0.92,
        metalness: 0.04
      })
    );
    cap.position.y = height + crownHeight * 0.3;
    decorations.push(cap);

    return {
      bodies,
      decorations,
      topY: height,
      apexY: height + crownHeight * 0.6,
      topWidth: baseWidth * 0.92,
      topDepth: baseDepth * 0.92
    };
  }

  if (style === "modern") {
    const slimW = baseWidth * 0.78;
    const slimD = baseDepth * 0.78;
    const main = new THREE.Mesh(
      new THREE.BoxGeometry(slimW, height, slimD),
      materials
    );
    main.position.y = height / 2;
    bodies.push(main);

    const taper = new THREE.Mesh(
      new THREE.BoxGeometry(slimW * 0.85, crownHeight * 0.6, slimD * 0.85),
      new THREE.MeshStandardMaterial({
        color: 0x1c2a44,
        emissive: new THREE.Color(accent).multiplyScalar(0.5),
        roughness: 0.32,
        metalness: 0.5
      })
    );
    taper.position.y = height + crownHeight * 0.3;
    decorations.push(taper);

    const antennaH = crownHeight * 4.5;
    const antenna = new THREE.Mesh(
      new THREE.CylinderGeometry(0.5, 1.4, antennaH, 12),
      new THREE.MeshStandardMaterial({
        color: 0xc8d6e6,
        emissive: new THREE.Color(accent).multiplyScalar(0.7),
        roughness: 0.3,
        metalness: 0.85
      })
    );
    antenna.position.y = height + crownHeight * 0.6 + antennaH / 2;
    decorations.push(antenna);

    const beacon = new THREE.Mesh(
      new THREE.SphereGeometry(1.6, 14, 14),
      new THREE.MeshBasicMaterial({ color: 0xff4040 })
    );
    beacon.position.y = height + crownHeight * 0.6 + antennaH + 1.5;
    decorations.push(beacon);

    return {
      bodies,
      decorations,
      topY: height,
      apexY: height + crownHeight * 0.6 + antennaH + 4,
      topWidth: slimW,
      topDepth: slimD
    };
  }

  if (style === "artdeco") {
    const tiers = [
      { w: 1.0, d: 1.0, h: 0.55 },
      { w: 0.78, d: 0.78, h: 0.28 },
      { w: 0.55, d: 0.55, h: 0.17 }
    ];
    let y = 0;
    let lastW = 0;
    let lastD = 0;
    for (const t of tiers) {
      const w = baseWidth * t.w;
      const d = baseDepth * t.d;
      const h = height * t.h;
      const tier = new THREE.Mesh(
        new THREE.BoxGeometry(w, h, d),
        materials
      );
      tier.position.y = y + h / 2;
      bodies.push(tier);
      y += h;
      lastW = w;
      lastD = d;
    }

    const drum = new THREE.Mesh(
      new THREE.CylinderGeometry(lastW * 0.32, lastW * 0.42, crownHeight * 0.85, 18),
      new THREE.MeshStandardMaterial({
        color: 0xd4a85a,
        emissive: new THREE.Color("#ffcd6a").multiplyScalar(0.5),
        roughness: 0.32,
        metalness: 0.74
      })
    );
    drum.position.y = height + crownHeight * 0.42;
    decorations.push(drum);

    const spireH = crownHeight * 3.4;
    const spire = new THREE.Mesh(
      new THREE.ConeGeometry(lastW * 0.18, spireH, 14),
      new THREE.MeshStandardMaterial({
        color: 0xffd97a,
        emissive: new THREE.Color("#ffd366").multiplyScalar(0.7),
        roughness: 0.25,
        metalness: 0.82
      })
    );
    spire.position.y = height + crownHeight * 0.85 + spireH / 2;
    decorations.push(spire);

    return {
      bodies,
      decorations,
      topY: height,
      apexY: height + crownHeight * 0.85 + spireH,
      topWidth: lastW,
      topDepth: lastD
    };
  }

  if (style === "tiered") {
    const tiers = [
      { w: 1.0, d: 1.0, h: 0.36 },
      { w: 0.82, d: 0.82, h: 0.26 },
      { w: 0.64, d: 0.64, h: 0.20 },
      { w: 0.46, d: 0.46, h: 0.18 }
    ];
    let y = 0;
    let lastW = 0;
    let lastD = 0;
    for (const t of tiers) {
      const w = baseWidth * t.w;
      const d = baseDepth * t.d;
      const h = height * t.h;
      const tier = new THREE.Mesh(
        new THREE.BoxGeometry(w, h, d),
        materials
      );
      tier.position.y = y + h / 2;
      bodies.push(tier);
      y += h;
      lastW = w;
      lastD = d;
    }

    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(lastW * 0.42, 20, 14, 0, Math.PI * 2, 0, Math.PI / 2),
      new THREE.MeshStandardMaterial({
        color: 0xb55a3a,
        emissive: new THREE.Color("#ff8c5a").multiplyScalar(0.45),
        roughness: 0.4,
        metalness: 0.32
      })
    );
    dome.position.y = height;
    decorations.push(dome);

    return {
      bodies,
      decorations,
      topY: height,
      apexY: height + lastW * 0.42,
      topWidth: lastW,
      topDepth: lastD
    };
  }

  if (style === "cylindrical") {
    const radius = Math.max(baseWidth, baseDepth) * 0.42;
    const body = new THREE.Mesh(
      new THREE.CylinderGeometry(radius, radius * 1.08, height, 28),
      materials[4]
    );
    body.position.y = height / 2;
    bodies.push(body);

    const ringMaterial = new THREE.MeshBasicMaterial({
      color: new THREE.Color(accent),
      transparent: true,
      opacity: 0.55
    });
    for (let i = 1; i <= 4; i += 1) {
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(radius * (1.02 + i * 0.015), 1.2, 8, 48),
        ringMaterial
      );
      ring.rotation.x = Math.PI / 2;
      ring.position.y = height * (i / 5);
      decorations.push(ring);
    }

    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(radius * 0.72, 24, 14, 0, Math.PI * 2, 0, Math.PI / 2),
      new THREE.MeshStandardMaterial({
        color: config.crownColor,
        emissive: new THREE.Color(accent).multiplyScalar(0.65),
        roughness: 0.22,
        metalness: 0.58
      })
    );
    dome.position.y = height;
    decorations.push(dome);

    return {
      bodies,
      decorations,
      topY: height,
      apexY: height + radius * 0.72,
      topWidth: radius * 2,
      topDepth: radius * 2
    };
  }

  if (style === "exoskeleton") {
    const coreW = baseWidth * 0.64;
    const coreD = baseDepth * 0.64;
    const core = new THREE.Mesh(
      new THREE.BoxGeometry(coreW, height, coreD),
      materials
    );
    core.position.y = height / 2;
    bodies.push(core);

    const frameMaterial = new THREE.MeshStandardMaterial({
      color: 0xd36d30,
      emissive: new THREE.Color("#ff7838").multiplyScalar(0.45),
      roughness: 0.34,
      metalness: 0.66
    });
    const legPositions = [
      [baseWidth * 0.48, baseDepth * 0.48],
      [-baseWidth * 0.48, baseDepth * 0.48],
      [baseWidth * 0.48, -baseDepth * 0.48],
      [-baseWidth * 0.48, -baseDepth * 0.48]
    ];
    legPositions.forEach(([x, z]) => {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(4, height * 0.96, 4), frameMaterial);
      leg.position.set(x, height * 0.48, z);
      decorations.push(leg);
    });
    for (let i = 1; i <= 4; i += 1) {
      const deck = new THREE.Mesh(
        new THREE.BoxGeometry(baseWidth * 1.05, 4, baseDepth * 1.05),
        frameMaterial
      );
      deck.position.y = height * (i / 5);
      decorations.push(deck);
    }

    const crown = new THREE.Mesh(
      new THREE.BoxGeometry(baseWidth * 0.9, crownHeight * 0.55, baseDepth * 0.9),
      frameMaterial
    );
    crown.position.y = height + crownHeight * 0.28;
    decorations.push(crown);

    return {
      bodies,
      decorations,
      topY: height,
      apexY: height + crownHeight * 0.55,
      topWidth: baseWidth,
      topDepth: baseDepth
    };
  }

  if (style === "eco") {
    const tiers = [
      { r: 0.58, h: 0.30 },
      { r: 0.50, h: 0.25 },
      { r: 0.42, h: 0.22 },
      { r: 0.34, h: 0.18 }
    ];
    let y = 0;
    let lastRadius = 0;
    for (const tier of tiers) {
      const tierH = height * tier.h;
      const radius = Math.max(baseWidth, baseDepth) * tier.r;
      const body = new THREE.Mesh(
        new THREE.CylinderGeometry(radius * 0.92, radius, tierH, 18),
        materials[4]
      );
      body.position.y = y + tierH / 2;
      bodies.push(body);

      const garden = new THREE.Mesh(
        new THREE.TorusGeometry(radius * 0.96, 2.2, 8, 36),
        new THREE.MeshStandardMaterial({
          color: 0x66d47d,
          emissive: new THREE.Color("#48d36f").multiplyScalar(0.35),
          roughness: 0.82,
          metalness: 0.02
        })
      );
      garden.rotation.x = Math.PI / 2;
      garden.position.y = y + tierH;
      decorations.push(garden);
      y += tierH;
      lastRadius = radius;
    }

    const glassCap = new THREE.Mesh(
      new THREE.SphereGeometry(lastRadius * 0.7, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2),
      new THREE.MeshStandardMaterial({
        color: 0x9fffc0,
        emissive: new THREE.Color("#69ff98").multiplyScalar(0.42),
        roughness: 0.36,
        metalness: 0.18
      })
    );
    glassCap.position.y = height;
    decorations.push(glassCap);

    return {
      bodies,
      decorations,
      topY: height,
      apexY: height + lastRadius * 0.7,
      topWidth: lastRadius * 2,
      topDepth: lastRadius * 2
    };
  }

  if (style === "spire") {
    const body = new THREE.Mesh(
      new THREE.ConeGeometry(baseWidth * 0.56, height, 4),
      materials[4]
    );
    body.rotation.y = Math.PI / 4;
    body.position.y = height / 2;
    bodies.push(body);

    const edgeMaterial = new THREE.MeshBasicMaterial({
      color: new THREE.Color(accent),
      transparent: true,
      opacity: 0.62
    });
    for (let i = 0; i < 4; i += 1) {
      const fin = new THREE.Mesh(
        new THREE.BoxGeometry(2.4, height * 0.78, 2.4),
        edgeMaterial
      );
      const angle = Math.PI / 4 + i * Math.PI / 2;
      fin.position.set(
        Math.cos(angle) * baseWidth * 0.34,
        height * 0.45,
        Math.sin(angle) * baseWidth * 0.34
      );
      decorations.push(fin);
    }

    const needle = new THREE.Mesh(
      new THREE.CylinderGeometry(0.8, 2.4, crownHeight * 3.6, 12),
      new THREE.MeshStandardMaterial({
        color: config.crownColor,
        emissive: new THREE.Color(accent).multiplyScalar(0.85),
        roughness: 0.2,
        metalness: 0.78
      })
    );
    needle.position.y = height + crownHeight * 1.8;
    decorations.push(needle);

    return {
      bodies,
      decorations,
      topY: height,
      apexY: height + crownHeight * 3.6,
      topWidth: baseWidth * 0.7,
      topDepth: baseWidth * 0.7
    };
  }

  if (style === "monolith") {
    const slabs = [
      { w: 0.92, d: 1.0, h: 0.32, x: -0.06, z: 0.03 },
      { w: 1.0, d: 0.84, h: 0.30, x: 0.08, z: -0.08 },
      { w: 0.78, d: 0.92, h: 0.24, x: -0.02, z: 0.08 },
      { w: 0.62, d: 0.72, h: 0.14, x: 0.10, z: 0.00 }
    ];
    let y = 0;
    let lastW = 0;
    let lastD = 0;
    slabs.forEach((slabInfo) => {
      const h = height * slabInfo.h;
      const w = baseWidth * slabInfo.w;
      const d = baseDepth * slabInfo.d;
      const slab = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), materials);
      slab.position.set(baseWidth * slabInfo.x, y + h / 2, baseDepth * slabInfo.z);
      bodies.push(slab);
      y += h;
      lastW = w;
      lastD = d;
    });

    const cutGlow = new THREE.Mesh(
      new THREE.BoxGeometry(baseWidth * 0.72, 3, baseDepth * 0.08),
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(accent),
        transparent: true,
        opacity: 0.65
      })
    );
    cutGlow.position.set(0, height * 0.56, baseDepth * 0.49);
    decorations.push(cutGlow);

    return {
      bodies,
      decorations,
      topY: height,
      apexY: height,
      topWidth: lastW,
      topDepth: lastD
    };
  }

  if (style === "offset") {
    const lower = new THREE.Mesh(
      new THREE.BoxGeometry(baseWidth * 0.72, height * 0.62, baseDepth * 0.72),
      materials
    );
    lower.position.set(-baseWidth * 0.12, height * 0.31, 0);
    bodies.push(lower);

    const upper = new THREE.Mesh(
      new THREE.BoxGeometry(baseWidth * 0.58, height * 0.52, baseDepth * 0.58),
      materials
    );
    upper.position.set(baseWidth * 0.16, height * 0.74, 0);
    upper.rotation.y = Math.PI / 10;
    bodies.push(upper);

    const sail = new THREE.Mesh(
      new THREE.ConeGeometry(baseWidth * 0.28, crownHeight * 3.2, 3),
      new THREE.MeshStandardMaterial({
        color: config.crownColor,
        emissive: new THREE.Color(accent).multiplyScalar(0.72),
        roughness: 0.24,
        metalness: 0.64
      })
    );
    sail.position.set(baseWidth * 0.32, height + crownHeight * 1.6, 0);
    sail.rotation.y = Math.PI / 6;
    decorations.push(sail);

    return {
      bodies,
      decorations,
      topY: height,
      apexY: height + crownHeight * 3.2,
      topWidth: baseWidth * 0.7,
      topDepth: baseDepth * 0.7
    };
  }

  if (style === "crystal") {
    const shardCount = 5;
    let y = 0;
    let lastSize = Math.max(baseWidth, baseDepth) * 0.46;
    const shardGeoms = [
      THREE.IcosahedronGeometry,
      THREE.OctahedronGeometry,
      THREE.DodecahedronGeometry
    ];
    for (let i = 0; i < shardCount; i += 1) {
      const taper = 1 - i * 0.14;
      const size = Math.max(baseWidth, baseDepth) * 0.46 * taper;
      const h = height * (0.22 - i * 0.03);
      const GeomClass = shardGeoms[i % shardGeoms.length];
      const shard = new THREE.Mesh(
        new GeomClass(size, 0),
        materials[4]
      );
      shard.scale.set(1, 1.4 + i * 0.18, 1);
      shard.rotation.y = i * 0.41 + random() * 0.6;
      shard.position.y = y + size * 0.7;
      bodies.push(shard);
      y += h + size * 0.7;
      lastSize = size;
    }

    const prismMaterial = new THREE.MeshStandardMaterial({
      color: new THREE.Color(accent),
      emissive: new THREE.Color(accent).multiplyScalar(0.8),
      transparent: true,
      opacity: 0.55,
      roughness: 0.12,
      metalness: 0.32
    });
    const cap = new THREE.Mesh(
      new THREE.OctahedronGeometry(lastSize * 0.9, 0),
      prismMaterial
    );
    cap.position.y = y + lastSize * 0.6;
    cap.rotation.y = Math.PI / 4;
    decorations.push(cap);

    return {
      bodies,
      decorations,
      topY: y,
      apexY: y + lastSize * 1.4,
      topWidth: lastSize * 1.6,
      topDepth: lastSize * 1.6
    };
  }

  if (style === "twist") {
    const slices = 14;
    const sliceH = height / slices;
    const totalTwist = Math.PI * 0.9;
    for (let i = 0; i < slices; i += 1) {
      const taper = 1 - (i / slices) * 0.42;
      const w = baseWidth * 0.78 * taper;
      const d = baseDepth * 0.78 * taper;
      const slice = new THREE.Mesh(
        new THREE.BoxGeometry(w, sliceH * 1.02, d),
        materials
      );
      slice.position.y = sliceH * (i + 0.5);
      slice.rotation.y = (i / slices) * totalTwist;
      bodies.push(slice);
    }

    const crystalCap = new THREE.Mesh(
      new THREE.ConeGeometry(baseWidth * 0.32, crownHeight * 2.6, 6),
      new THREE.MeshStandardMaterial({
        color: config.crownColor,
        emissive: new THREE.Color(accent).multiplyScalar(0.7),
        roughness: 0.2,
        metalness: 0.7
      })
    );
    crystalCap.position.y = height + crownHeight * 1.3;
    crystalCap.rotation.y = totalTwist;
    decorations.push(crystalCap);

    return {
      bodies,
      decorations,
      topY: height,
      apexY: height + crownHeight * 2.6,
      topWidth: baseWidth * 0.56,
      topDepth: baseDepth * 0.56
    };
  }

  if (style === "pagoda") {
    const tiers = 6;
    let y = 0;
    let lastW = 0;
    let lastD = 0;
    for (let i = 0; i < tiers; i += 1) {
      const taper = 1 - i * 0.11;
      const w = baseWidth * taper;
      const d = baseDepth * taper;
      const tierH = height * (0.13 + i * 0.005);
      const body = new THREE.Mesh(
        new THREE.BoxGeometry(w * 0.78, tierH, d * 0.78),
        materials
      );
      body.position.y = y + tierH / 2;
      bodies.push(body);

      const roof = new THREE.Mesh(
        new THREE.ConeGeometry(Math.max(w, d) * 0.62, tierH * 0.55, 4),
        new THREE.MeshStandardMaterial({
          color: config.crownColor,
          emissive: new THREE.Color(accent).multiplyScalar(0.4),
          roughness: 0.42,
          metalness: 0.36
        })
      );
      roof.rotation.y = Math.PI / 4;
      roof.position.y = y + tierH + tierH * 0.25;
      decorations.push(roof);

      y += tierH + tierH * 0.42;
      lastW = w;
      lastD = d;
    }

    const finial = new THREE.Mesh(
      new THREE.CylinderGeometry(0.8, 2.6, crownHeight * 2.4, 10),
      new THREE.MeshStandardMaterial({
        color: 0xffd56d,
        emissive: new THREE.Color("#ffd56d").multiplyScalar(0.85),
        roughness: 0.22,
        metalness: 0.82
      })
    );
    finial.position.y = y + crownHeight * 1.2;
    decorations.push(finial);

    const orb = new THREE.Mesh(
      new THREE.SphereGeometry(3.4, 14, 14),
      new THREE.MeshBasicMaterial({ color: 0xffe27a })
    );
    orb.position.y = y + crownHeight * 2.5;
    decorations.push(orb);

    return {
      bodies,
      decorations,
      topY: y,
      apexY: y + crownHeight * 2.5,
      topWidth: lastW,
      topDepth: lastD
    };
  }

  if (style === "lattice") {
    const coreW = baseWidth * 0.5;
    const coreD = baseDepth * 0.5;
    const core = new THREE.Mesh(
      new THREE.BoxGeometry(coreW, height, coreD),
      materials
    );
    core.position.y = height / 2;
    bodies.push(core);

    const beamMaterial = new THREE.MeshStandardMaterial({
      color: config.crownColor,
      emissive: new THREE.Color(accent).multiplyScalar(0.55),
      roughness: 0.32,
      metalness: 0.7
    });
    const corners = [
      [baseWidth * 0.48, baseDepth * 0.48],
      [-baseWidth * 0.48, baseDepth * 0.48],
      [baseWidth * 0.48, -baseDepth * 0.48],
      [-baseWidth * 0.48, -baseDepth * 0.48]
    ];
    corners.forEach(([x, z]) => {
      const post = new THREE.Mesh(
        new THREE.CylinderGeometry(2, 2.4, height * 1.02, 8),
        beamMaterial
      );
      post.position.set(x, height / 2, z);
      decorations.push(post);
    });

    const diagCount = 8;
    for (let i = 0; i < diagCount; i += 1) {
      const yLevel = height * (i / diagCount) + height * 0.06;
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(Math.max(baseWidth, baseDepth) * 0.62, 1.2, 6, 4),
        beamMaterial
      );
      ring.rotation.x = Math.PI / 2;
      ring.rotation.z = Math.PI / 4;
      ring.position.y = yLevel;
      decorations.push(ring);
    }

    for (let i = 0; i < 14; i += 1) {
      const angle = (i / 14) * Math.PI * 2 + random() * 0.4;
      const yLevel = height * random();
      const node = new THREE.Mesh(
        new THREE.SphereGeometry(2.8, 10, 10),
        new THREE.MeshBasicMaterial({ color: new THREE.Color(accent) })
      );
      node.position.set(
        Math.cos(angle) * baseWidth * 0.5,
        yLevel,
        Math.sin(angle) * baseDepth * 0.5
      );
      decorations.push(node);
    }

    const cap = new THREE.Mesh(
      new THREE.IcosahedronGeometry(baseWidth * 0.28, 0),
      beamMaterial
    );
    cap.position.y = height + crownHeight;
    decorations.push(cap);

    return {
      bodies,
      decorations,
      topY: height,
      apexY: height + crownHeight + baseWidth * 0.28,
      topWidth: baseWidth,
      topDepth: baseDepth
    };
  }

  if (style === "diamond") {
    const segments = 5;
    let y = 0;
    let lastSize = 0;
    for (let i = 0; i < segments; i += 1) {
      const taper = 1 - i * 0.14;
      const size = baseWidth * 0.5 * taper;
      const segH = height * (0.24 - i * 0.025);
      const oct = new THREE.Mesh(
        new THREE.OctahedronGeometry(size, 0),
        materials[4]
      );
      oct.scale.set(1, segH / size, 1);
      oct.rotation.y = (i % 2) * Math.PI / 4;
      oct.position.y = y + segH / 2;
      bodies.push(oct);
      y += segH * 0.86;
      lastSize = size;
    }

    const beam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.8, 0.8, height * 1.05, 8),
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(accent),
        transparent: true,
        opacity: 0.5
      })
    );
    beam.position.y = height / 2;
    decorations.push(beam);

    const apex = new THREE.Mesh(
      new THREE.OctahedronGeometry(lastSize * 0.9, 0),
      new THREE.MeshStandardMaterial({
        color: config.crownColor,
        emissive: new THREE.Color(accent).multiplyScalar(0.95),
        roughness: 0.16,
        metalness: 0.78
      })
    );
    apex.position.y = y + lastSize * 1.0;
    decorations.push(apex);

    return {
      bodies,
      decorations,
      topY: y,
      apexY: y + lastSize * 1.8,
      topWidth: lastSize * 2,
      topDepth: lastSize * 2
    };
  }

  // classic
  const main = new THREE.Mesh(
    new THREE.BoxGeometry(baseWidth, height, baseDepth),
    materials
  );
  main.position.y = height / 2;
  bodies.push(main);

  const crown = new THREE.Mesh(
    new THREE.BoxGeometry(baseWidth * 0.74, crownHeight, baseDepth * 0.72),
    new THREE.MeshStandardMaterial({
      color: config.crownColor,
      emissive: new THREE.Color(accent).multiplyScalar(0.35),
      roughness: 0.42,
      metalness: 0.38
    })
  );
  crown.position.y = height + crownHeight / 2;
  decorations.push(crown);

  return {
    bodies,
    decorations,
    topY: height,
    apexY: height + crownHeight,
    topWidth: baseWidth,
    topDepth: baseDepth
  };
}

function createSignatureFeature({ style, baseWidth, baseDepth, height, crownHeight, topWidth, topDepth, apexY, accent, commitRatio }) {
  const group = new THREE.Group();
  const prestige = 0.8 + commitRatio * 1.8;
  const accentColor = new THREE.Color(accent);
  const lightMaterial = new THREE.MeshBasicMaterial({
    color: accentColor,
    transparent: true,
    opacity: Math.min(0.82, 0.36 + commitRatio * 0.42)
  });
  const metalMaterial = new THREE.MeshStandardMaterial({
    color: accentColor.clone().offsetHSL(0, -0.08, -0.08),
    emissive: accentColor.clone().multiplyScalar(0.45 + commitRatio * 0.45),
    roughness: 0.26,
    metalness: 0.72
  });

  function add(mesh) {
    mesh.castShadow = true;
    group.add(mesh);
    return mesh;
  }

  if (style === "classic") {
    const spireHeight = crownHeight * (3.2 + prestige);
    const positions = [
      [topWidth * 0.52, topDepth * 0.52],
      [-topWidth * 0.52, topDepth * 0.52],
      [topWidth * 0.52, -topDepth * 0.52],
      [-topWidth * 0.52, -topDepth * 0.52]
    ];
    positions.forEach(([x, z]) => {
      const tower = add(new THREE.Mesh(
        new THREE.CylinderGeometry(2.6, 4.8, spireHeight * 0.72, 10),
        metalMaterial
      ));
      tower.position.set(x, height + spireHeight * 0.36, z);

      const needle = add(new THREE.Mesh(
        new THREE.ConeGeometry(5.6, spireHeight * 0.48, 10),
        metalMaterial
      ));
      needle.position.set(x, height + spireHeight * 0.96, z);
    });
  }

  if (style === "brutalist") {
    for (let i = 0; i < 3; i += 1) {
      const bridge = add(new THREE.Mesh(
        new THREE.BoxGeometry(baseWidth * (1.1 + i * 0.12), 5, baseDepth * 0.12),
        lightMaterial
      ));
      bridge.position.set(0, height * (0.34 + i * 0.18), baseDepth * (0.46 + i * 0.06));
    }

    const crownBlock = add(new THREE.Mesh(
      new THREE.BoxGeometry(baseWidth * 1.08, crownHeight * prestige, baseDepth * 0.58),
      metalMaterial
    ));
    crownBlock.position.set(baseWidth * 0.16, height + crownHeight * prestige * 0.5, 0);
  }

  if (style === "modern") {
    const sail = add(new THREE.Mesh(
      new THREE.BoxGeometry(baseWidth * 0.12, height * (0.78 + commitRatio * 0.25), baseDepth * 1.55),
      lightMaterial
    ));
    sail.position.set(-baseWidth * 0.42, height * 0.52, 0);
    sail.rotation.y = -Math.PI / 6;

    const crownRing = add(new THREE.Mesh(
      new THREE.TorusGeometry(topWidth * (0.58 + commitRatio * 0.16), 1.8 + commitRatio * 2.2, 10, 54),
      lightMaterial
    ));
    crownRing.rotation.x = Math.PI / 2;
    crownRing.position.y = apexY + 12;
  }

  if (style === "artdeco") {
    const finCount = 8;
    for (let i = 0; i < finCount; i += 1) {
      const angle = (i / finCount) * Math.PI * 2;
      const fin = add(new THREE.Mesh(
        new THREE.BoxGeometry(2.8, height * (0.34 + commitRatio * 0.22), 5.4),
        metalMaterial
      ));
      fin.position.set(Math.cos(angle) * topWidth * 0.54, height * 0.82, Math.sin(angle) * topDepth * 0.54);
      fin.rotation.y = -angle;
    }

    const sunburst = add(new THREE.Mesh(
      new THREE.TorusGeometry(topWidth * 0.42, 2.4, 10, 48),
      lightMaterial
    ));
    sunburst.rotation.x = Math.PI / 2;
    sunburst.position.y = apexY - crownHeight * 0.45;
  }

  if (style === "tiered") {
    for (let i = 0; i < 3; i += 1) {
      const roof = add(new THREE.Mesh(
        new THREE.CylinderGeometry(topWidth * (0.78 - i * 0.13), topWidth * (0.92 - i * 0.13), 5.5, 4),
        metalMaterial
      ));
      roof.rotation.y = Math.PI / 4;
      roof.position.y = height * (0.58 + i * 0.14);
    }
  }

  if (style === "cylindrical") {
    for (let i = 0; i < 3; i += 1) {
      const orbit = add(new THREE.Mesh(
        new THREE.TorusGeometry(topWidth * (0.56 + i * 0.12 + commitRatio * 0.1), 1.4, 8, 64),
        lightMaterial
      ));
      orbit.rotation.x = Math.PI / 2.25;
      orbit.rotation.z = i * Math.PI / 5;
      orbit.position.y = height * (0.44 + i * 0.16);
    }
  }

  if (style === "exoskeleton") {
    const braceHeight = height * 0.42;
    for (let i = 0; i < 4; i += 1) {
      const brace = add(new THREE.Mesh(
        new THREE.BoxGeometry(4.5, braceHeight, 4.5),
        metalMaterial
      ));
      brace.position.set((i % 2 === 0 ? 1 : -1) * baseWidth * 0.46, height * (0.28 + i * 0.13), (i < 2 ? 1 : -1) * baseDepth * 0.46);
      brace.rotation.z = (i % 2 === 0 ? 1 : -1) * Math.PI / 9;
    }
  }

  if (style === "eco") {
    const canopyMaterial = new THREE.MeshStandardMaterial({
      color: 0x6dff8d,
      emissive: new THREE.Color("#56dd74").multiplyScalar(0.38 + commitRatio * 0.35),
      roughness: 0.78,
      metalness: 0.04
    });
    for (let i = 0; i < 5; i += 1) {
      const pod = add(new THREE.Mesh(
        new THREE.SphereGeometry(baseWidth * (0.08 + commitRatio * 0.02), 12, 8),
        canopyMaterial
      ));
      const angle = i * 1.256;
      pod.position.set(Math.cos(angle) * baseWidth * 0.48, height * (0.3 + i * 0.12), Math.sin(angle) * baseDepth * 0.48);
    }
  }

  if (style === "spire") {
    const halo = add(new THREE.Mesh(
      new THREE.TorusGeometry(topWidth * (0.74 + commitRatio * 0.2), 2.2, 10, 64),
      lightMaterial
    ));
    halo.rotation.x = Math.PI / 2;
    halo.position.y = apexY - crownHeight * 1.2;

    const beacon = add(new THREE.Mesh(
      new THREE.OctahedronGeometry(7 + commitRatio * 8, 0),
      new THREE.MeshBasicMaterial({ color: accentColor })
    ));
    beacon.position.y = apexY + 8;
  }

  if (style === "monolith") {
    for (let i = 0; i < 4; i += 1) {
      const fissure = add(new THREE.Mesh(
        new THREE.BoxGeometry(baseWidth * (0.52 + i * 0.06), 3.2, 2.4),
        lightMaterial
      ));
      fissure.position.set((i % 2 === 0 ? -1 : 1) * baseWidth * 0.08, height * (0.26 + i * 0.17), baseDepth * 0.51);
      fissure.rotation.z = (i % 2 === 0 ? -1 : 1) * Math.PI / 36;
    }
  }

  if (style === "offset") {
    const shard = add(new THREE.Mesh(
      new THREE.ConeGeometry(baseWidth * 0.22, crownHeight * (4.2 + prestige), 3),
      lightMaterial
    ));
    shard.position.set(-baseWidth * 0.36, apexY - crownHeight * 0.4, baseDepth * 0.22);
    shard.rotation.z = -Math.PI / 10;

    const skyDeck = add(new THREE.Mesh(
      new THREE.BoxGeometry(baseWidth * 1.05, 4, baseDepth * 0.2),
      metalMaterial
    ));
    skyDeck.position.set(0, height * 0.64, 0);
    skyDeck.rotation.y = Math.PI / 7;
  }

  if (style === "crystal") {
    for (let i = 0; i < 6; i += 1) {
      const angle = (i / 6) * Math.PI * 2;
      const shard = add(new THREE.Mesh(
        new THREE.TetrahedronGeometry(5 + commitRatio * 3, 0),
        lightMaterial
      ));
      shard.position.set(
        Math.cos(angle) * topWidth * 0.62,
        height * (0.35 + (i % 3) * 0.18),
        Math.sin(angle) * topDepth * 0.62
      );
      shard.rotation.y = angle;
    }

    const halo = add(new THREE.Mesh(
      new THREE.TorusGeometry(topWidth * 0.8, 1.6, 8, 64),
      lightMaterial
    ));
    halo.rotation.x = Math.PI / 2;
    halo.position.y = apexY - crownHeight;
  }

  if (style === "twist") {
    const ribbonCount = 3;
    for (let i = 0; i < ribbonCount; i += 1) {
      const offset = (i / ribbonCount) * Math.PI * 2;
      const ribbon = add(new THREE.Mesh(
        new THREE.TorusGeometry(baseWidth * 0.46, 1.8, 6, 96, Math.PI * 1.6),
        lightMaterial
      ));
      ribbon.rotation.x = Math.PI / 2;
      ribbon.rotation.z = offset;
      ribbon.position.y = height * 0.5;
      ribbon.scale.y = height / (baseWidth * 0.9);
    }

    const apexOrb = add(new THREE.Mesh(
      new THREE.OctahedronGeometry(6 + commitRatio * 6, 0),
      new THREE.MeshBasicMaterial({ color: accentColor })
    ));
    apexOrb.position.y = apexY + 6;
  }

  if (style === "pagoda") {
    for (let i = 0; i < 4; i += 1) {
      const lantern = add(new THREE.Mesh(
        new THREE.SphereGeometry(3 + commitRatio * 1.6, 14, 12),
        new THREE.MeshBasicMaterial({
          color: 0xffa64a,
          transparent: true,
          opacity: 0.85
        })
      ));
      const angle = (i / 4) * Math.PI * 2 + Math.PI / 4;
      lantern.position.set(
        Math.cos(angle) * baseWidth * 0.46,
        height * (0.32 + i * 0.16),
        Math.sin(angle) * baseDepth * 0.46
      );
    }

    const archGate = add(new THREE.Mesh(
      new THREE.TorusGeometry(baseWidth * 0.34, 2.2, 8, 24, Math.PI),
      metalMaterial
    ));
    archGate.rotation.x = Math.PI;
    archGate.position.set(0, baseWidth * 0.34 + 4, baseDepth * 0.52);
  }

  if (style === "lattice") {
    const cageMaterial = new THREE.MeshBasicMaterial({
      color: accentColor,
      transparent: true,
      opacity: 0.45,
      wireframe: true
    });
    const cage = add(new THREE.Mesh(
      new THREE.IcosahedronGeometry(baseWidth * 0.62, 1),
      cageMaterial
    ));
    cage.position.y = height * 0.55;
    cage.scale.y = height / (baseWidth * 1.2);

    const seed = add(new THREE.Mesh(
      new THREE.DodecahedronGeometry(8 + commitRatio * 5, 0),
      new THREE.MeshBasicMaterial({ color: accentColor })
    ));
    seed.position.y = apexY + 4;
  }

  if (style === "diamond") {
    for (let i = 0; i < 5; i += 1) {
      const flake = add(new THREE.Mesh(
        new THREE.OctahedronGeometry(3.2 + commitRatio * 2.2, 0),
        new THREE.MeshBasicMaterial({ color: accentColor })
      ));
      const angle = i * 1.4;
      const r = baseWidth * (0.48 + (i % 2) * 0.08);
      flake.position.set(Math.cos(angle) * r, height * (0.28 + i * 0.14), Math.sin(angle) * r);
    }

    const aura = add(new THREE.Mesh(
      new THREE.TorusGeometry(baseWidth * 0.42, 1.4, 6, 48),
      lightMaterial
    ));
    aura.rotation.x = Math.PI / 2;
    aura.position.y = apexY - 4;

    const aura2 = add(new THREE.Mesh(
      new THREE.TorusGeometry(baseWidth * 0.34, 1.0, 6, 48),
      lightMaterial
    ));
    aura2.rotation.x = Math.PI / 3;
    aura2.position.y = apexY - 4;
  }

  return group.children.length ? group : null;
}

function createAirplane(seed) {
  const accents = ["#ff7b7b", "#9afcff", "#ffd57a", "#aef0a0", "#ff9eff", "#ffae5a"];
  const accent = accents[seed % accents.length];

  const group = new THREE.Group();

  const fuselageMaterial = new THREE.MeshStandardMaterial({
    color: 0xeef2f8,
    emissive: 0x1a2032,
    roughness: 0.42,
    metalness: 0.55
  });
  const trimMaterial = new THREE.MeshStandardMaterial({
    color: 0x4a5468,
    roughness: 0.5,
    metalness: 0.4
  });

  const fuselage = new THREE.Mesh(
    new THREE.CylinderGeometry(2.2, 2.2, 28, 14),
    fuselageMaterial
  );
  fuselage.rotation.x = Math.PI / 2;
  group.add(fuselage);

  const nose = new THREE.Mesh(
    new THREE.ConeGeometry(2.2, 4, 14),
    fuselageMaterial
  );
  nose.position.set(0, 0, -16);
  nose.rotation.x = -Math.PI / 2;
  group.add(nose);

  const wings = new THREE.Mesh(
    new THREE.BoxGeometry(28, 0.8, 6),
    trimMaterial
  );
  wings.position.set(0, -0.5, 0);
  group.add(wings);

  const hStab = new THREE.Mesh(
    new THREE.BoxGeometry(10, 0.6, 3),
    trimMaterial
  );
  hStab.position.set(0, 0.4, 12);
  group.add(hStab);

  const vStab = new THREE.Mesh(
    new THREE.BoxGeometry(0.6, 5, 4),
    trimMaterial
  );
  vStab.position.set(0, 2.5, 12.5);
  group.add(vStab);

  const lightR = new THREE.Mesh(
    new THREE.SphereGeometry(0.7, 8, 8),
    new THREE.MeshBasicMaterial({ color: 0xff2a2a })
  );
  lightR.position.set(14.2, -0.3, 0);
  group.add(lightR);

  const lightG = new THREE.Mesh(
    new THREE.SphereGeometry(0.7, 8, 8),
    new THREE.MeshBasicMaterial({ color: 0x2aff5a })
  );
  lightG.position.set(-14.2, -0.3, 0);
  group.add(lightG);

  const beacon = new THREE.Mesh(
    new THREE.SphereGeometry(0.8, 10, 10),
    new THREE.MeshBasicMaterial({ color: 0xffffff })
  );
  beacon.position.set(0, 3.0, 8);
  group.add(beacon);

  const strobeMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(accent),
    transparent: true,
    opacity: 0.85
  });
  const strobe = new THREE.Mesh(
    new THREE.SphereGeometry(0.6, 10, 10),
    strobeMat
  );
  strobe.position.set(0, -2.6, -2);
  group.add(strobe);

  group.userData = { beacon, strobe, accent };
  return group;
}

function createAirTraffic(scene, count) {
  const planes = [];
  for (let i = 0; i < count; i += 1) {
    const plane = createAirplane(i + 1);

    const altitude = 460 + ((i * 73) % 280);
    const pathRadius = 880 + ((i * 137) % 420);
    const angularSpeedBase = 0.045 + (((i * 13) % 7) / 7) * 0.05;
    const angularSpeed = angularSpeedBase * (i % 2 === 0 ? 1 : -1);
    const angleOffset = (i * 0.62) % (Math.PI * 2);
    const tilt = (((i * 31) % 17) / 17 - 0.5) * 0.22;
    const bobAmp = 5 + (i % 4) * 1.4;

    plane.userData.path = { altitude, pathRadius, angularSpeed, angleOffset, tilt, bobAmp };
    scene.add(plane);
    planes.push(plane);
  }

  const aheadVec = new THREE.Vector3();

  return {
    planes,
    update(elapsed) {
      planes.forEach((plane) => {
        const { altitude, pathRadius, angularSpeed, angleOffset, tilt, bobAmp } = plane.userData.path;
        const angle = angleOffset + elapsed * angularSpeed;
        const x = Math.cos(angle) * pathRadius;
        const z = Math.sin(angle) * pathRadius;
        const y = altitude + Math.sin(elapsed * 0.5 + angleOffset) * bobAmp;
        plane.position.set(x, y, z);

        const aheadAngle = angle + Math.sign(angularSpeed) * 0.05;
        aheadVec.set(
          Math.cos(aheadAngle) * pathRadius,
          y,
          Math.sin(aheadAngle) * pathRadius
        );
        plane.lookAt(aheadVec);
        plane.rotation.z += tilt * Math.sin(elapsed * 0.3 + angleOffset);

        if (plane.userData.beacon) {
          const t = (elapsed * 1.4 + angleOffset) % 1.6;
          const lit = t < 0.12 ? 1.0 : 0.18;
          plane.userData.beacon.material.color.setRGB(lit, lit, lit);
        }
        if (plane.userData.strobe) {
          const pulse = (Math.sin(elapsed * 4.5 + angleOffset * 3) + 1) * 0.5;
          plane.userData.strobe.material.opacity = 0.35 + pulse * 0.6;
        }
      });
    }
  };
}

// ---------------- Predio pegando fogo (quem abandonou o barco) ----------------

const DEPARTED_ACCENT = "#ff5a1f";

function charStyleConfig(config) {
  return {
    ...config,
    palette: ["#ff6a1a", "#ff9a3c", "#ffcc55"],
    wallColor: "#17110f",
    windowOff: "#0b0807",
    crownColor: "#241914",
    emissiveScale: (config.emissiveScale || 0.2) * 0.8
  };
}

function createBuildingFire({ seed, height, baseWidth, baseDepth, topY, topWidth, topDepth }) {
  const random = createRandom(seed + 777);
  const group = new THREE.Group();
  const flames = [];
  const smoke = [];

  const outerMaterial = () => new THREE.MeshBasicMaterial({
    color: 0xff4d00,
    transparent: true,
    opacity: 0.85,
    blending: THREE.AdditiveBlending,
    depthWrite: false
  });
  const innerMaterial = () => new THREE.MeshBasicMaterial({
    color: 0xffd24a,
    transparent: true,
    opacity: 0.95,
    blending: THREE.AdditiveBlending,
    depthWrite: false
  });

  function addFlame(x, y, z, size) {
    const flame = new THREE.Group();
    const outer = new THREE.Mesh(new THREE.ConeGeometry(size, size * 3.2, 8), outerMaterial());
    const inner = new THREE.Mesh(new THREE.ConeGeometry(size * 0.55, size * 2, 8), innerMaterial());
    outer.position.y = size * 1.6;
    inner.position.y = size;
    flame.add(outer, inner);
    flame.position.set(x, y, z);
    group.add(flame);
    flames.push({ flame, outer, inner, phase: random() * Math.PI * 2, speed: 7 + random() * 6 });
  }

  // Labaredas no telhado
  const roofFlames = 7;
  for (let i = 0; i < roofFlames; i += 1) {
    const x = (random() - 0.5) * topWidth * 0.8;
    const z = (random() - 0.5) * topDepth * 0.8;
    addFlame(x, topY, z, 7 + random() * 7);
  }

  // Fogo saindo pelas janelas (frente e lateral)
  const widthAt = (y, base, top) => base + (top - base) * Math.min(1, y / height);
  for (let i = 0; i < 6; i += 1) {
    const y = height * (0.2 + random() * 0.65);
    const front = i % 2 === 0;
    const sign = random() > 0.5 ? 1 : -1;
    const w = widthAt(y, baseWidth, topWidth);
    const d = widthAt(y, baseDepth, topDepth);
    const along = (random() - 0.5) * (front ? w : d) * 0.7;
    if (front) addFlame(along, y, sign * (d / 2 + 2), 3.5 + random() * 2.5);
    else addFlame(sign * (w / 2 + 2), y, along, 3.5 + random() * 2.5);
  }

  // Fumaca subindo
  for (let i = 0; i < 12; i += 1) {
    const puff = new THREE.Mesh(
      new THREE.IcosahedronGeometry(9 + random() * 6, 1),
      new THREE.MeshBasicMaterial({ color: 0x2f2926, transparent: true, opacity: 0.5, depthWrite: false })
    );
    group.add(puff);
    smoke.push({
      puff,
      offset: random(),
      driftX: (random() - 0.5) * 60,
      driftZ: (random() - 0.5) * 60,
      x: (random() - 0.5) * topWidth * 0.5,
      z: (random() - 0.5) * topDepth * 0.5
    });
  }

  const light = new THREE.PointLight(0xff6a20, 3, 260, 0);
  light.position.set(0, topY + 20, 0);
  group.add(light);

  const smokeRise = 220;
  group.userData.update = (elapsed) => {
    flames.forEach(({ flame, outer, inner, phase, speed }) => {
      const flicker = Math.sin(elapsed * speed + phase) * 0.5 + Math.sin(elapsed * speed * 1.7 + phase * 2) * 0.25;
      flame.scale.set(1 + flicker * 0.15, 1 + flicker * 0.45, 1 + flicker * 0.15);
      flame.rotation.y = elapsed * 0.8 + phase;
      outer.material.opacity = 0.7 + flicker * 0.2;
      inner.material.opacity = 0.85 + flicker * 0.15;
    });

    smoke.forEach(({ puff, offset, driftX, driftZ, x, z }) => {
      const t = (elapsed * 0.12 + offset) % 1;
      puff.position.set(x + driftX * t, topY + 25 + t * smokeRise, z + driftZ * t);
      puff.scale.setScalar(0.6 + t * 2.2);
      puff.material.opacity = 0.5 * (1 - t);
    });

    light.intensity = 2.6 + Math.sin(elapsed * 11) * 0.6 + Math.sin(elapsed * 23) * 0.3;
  };

  return group;
}

function createMainTower(competitor, options) {
  const {
    position,
    isLeader,
    commitRatio,
    color,
    towerStyle
  } = options;

  const departed = Boolean(competitor.departed);
  const accent = departed ? DEPARTED_ACCENT : options.accent;
  const seed = hashString(competitor.username);
  const group = new THREE.Group();
  group.position.copy(position);

  const baseWidth = 42 + commitRatio * 24 + (isLeader ? 18 : 0);
  const baseDepth = 34 + commitRatio * 22 + (isLeader ? 14 : 0);
  const height = 150 + commitRatio * 370 + (isLeader ? 130 : 0);
  const crownHeight = height * (isLeader ? 0.1 : 0.07);
  const floors = Math.max(10, Math.round(height / 10));
  const columns = Math.max(4, Math.round(baseWidth / 7));
  const litRatio = Math.min(0.98, 0.2 + commitRatio * 0.73);

  const style = isLeader ? "leader" : towerStyle;
  const bodies = [];
  let topY;
  let topWidth;
  let topDepth;
  let apexY;

  if (isLeader) {
    const materials = createBuildingMaterials(
      seed,
      ["#fff1b7", "#ffd56d", "#ffc14e", "#c7ebff"],
      floors,
      columns,
      litRatio,
      accent,
      true
    );

    const body = new THREE.Mesh(
      new THREE.BoxGeometry(baseWidth, height, baseDepth),
      materials
    );
    body.castShadow = true;
    body.receiveShadow = true;
    body.position.y = height / 2;
    body.userData.competitor = competitor;
    group.add(body);
    bodies.push(body);

    const crown = new THREE.Mesh(
      new THREE.BoxGeometry(baseWidth * 0.74, crownHeight, baseDepth * 0.72),
      new THREE.MeshStandardMaterial({
        color: 0xf7c557,
        emissive: new THREE.Color(accent).multiplyScalar(1.2),
        roughness: 0.42,
        metalness: 0.38
      })
    );
    crown.position.y = height + crownHeight / 2;
    crown.castShadow = true;
    group.add(crown);

    const royalMaterial = new THREE.MeshStandardMaterial({
      color: 0xffd56d,
      emissive: new THREE.Color("#ffd56d"),
      emissiveIntensity: 1.1,
      roughness: 0.18,
      metalness: 0.86
    });
    for (let i = 0; i < 8; i += 1) {
      const angle = (i / 8) * Math.PI * 2;
      const rib = new THREE.Mesh(
        new THREE.BoxGeometry(4.5, height * 0.76, 5.5),
        royalMaterial
      );
      rib.position.set(
        Math.cos(angle) * baseWidth * 0.54,
        height * 0.5,
        Math.sin(angle) * baseDepth * 0.54
      );
      rib.rotation.y = -angle;
      rib.castShadow = true;
      group.add(rib);
    }

    const royalCrown = new THREE.Group();
    for (let i = 0; i < 6; i += 1) {
      const angle = (i / 6) * Math.PI * 2;
      const spike = new THREE.Mesh(
        new THREE.ConeGeometry(5.5, crownHeight * 2.8, 12),
        royalMaterial
      );
      spike.position.set(
        Math.cos(angle) * baseWidth * 0.34,
        height + crownHeight * 1.65,
        Math.sin(angle) * baseDepth * 0.34
      );
      spike.castShadow = true;
      royalCrown.add(spike);
    }
    group.add(royalCrown);

    topY = height;
    topWidth = baseWidth;
    topDepth = baseDepth;
    apexY = height + crownHeight * 3.05;
  } else {
    const baseConfig = getStyleConfig(style, color, accent);
    const config = departed ? charStyleConfig(baseConfig) : baseConfig;
    const materials = createStyledMaterials(
      seed,
      floors,
      columns,
      departed ? Math.min(litRatio, 0.35) : litRatio,
      accent,
      config
    );
    const struct = buildStyledTowerStructure({
      style,
      baseWidth,
      baseDepth,
      height,
      crownHeight,
      materials,
      config,
      accent,
      seed
    });

    struct.bodies.forEach((mesh) => {
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.userData.competitor = competitor;
      group.add(mesh);
      bodies.push(mesh);
    });

    struct.decorations.forEach((mesh) => {
      mesh.castShadow = true;
      group.add(mesh);
    });

    topY = struct.topY;
    topWidth = struct.topWidth;
    topDepth = struct.topDepth;
    apexY = struct.apexY;

    const signature = createSignatureFeature({
      style,
      baseWidth,
      baseDepth,
      height,
      crownHeight,
      topWidth,
      topDepth,
      apexY,
      accent,
      commitRatio
    });
    if (signature) {
      group.add(signature);
    }
  }

  const labelBaseY = isLeader
    ? apexY + 80
    : Math.max(apexY + 32, height + crownHeight + 92);

  const roofGlow = new THREE.Mesh(
    new THREE.TorusGeometry(topWidth * 0.34, isLeader ? 2.6 : 1.4, 12, 42),
    new THREE.MeshBasicMaterial({
      color: accent,
      transparent: true,
      opacity: isLeader ? 0.7 : 0.35
    })
  );
  roofGlow.rotation.x = Math.PI / 2;
  roofGlow.position.y = topY + (isLeader ? crownHeight + 24 : crownHeight + 14);
  group.add(roofGlow);

  let haloRing = null;
  let orbCluster = null;
  let crownTier = null;
  let cornerLights = null;
  let partyShip = null;
  const label = createLabelSprite(
    competitor.username,
    departed ? "🔥 abandonou o barco" : `${competitor.commits || 0} commits`,
    isLeader && !departed ? "#ffdd88" : accent
  );
  label.position.set(0, labelBaseY, 0);
  group.add(label);

  const baseGlow = new THREE.Mesh(
    new THREE.CircleGeometry(Math.max(baseWidth, baseDepth) * (isLeader ? 0.82 : 0.68), 48),
    new THREE.MeshBasicMaterial({
      color: accent,
      transparent: true,
      opacity: isLeader ? 0.26 : 0.12
    })
  );
  baseGlow.rotation.x = -Math.PI / 2;
  baseGlow.position.y = 1.5;
  group.add(baseGlow);

  let beam = null;
  if (isLeader) {
    crownTier = new THREE.Mesh(
      new THREE.BoxGeometry(baseWidth * 0.54, crownHeight * 0.72, baseDepth * 0.52),
      new THREE.MeshStandardMaterial({
        color: 0xffe097,
        emissive: new THREE.Color("#ffd977"),
        emissiveIntensity: 1.35,
        roughness: 0.28,
        metalness: 0.66
      })
    );
    crownTier.position.y = height + crownHeight + crownHeight * 0.38;
    crownTier.castShadow = true;
    group.add(crownTier);

    beam = new THREE.Mesh(
      new THREE.CylinderGeometry(baseWidth * 0.08, baseWidth * 0.22, 380, 24, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0xffd56d,
        transparent: true,
        opacity: 0.14,
        side: THREE.DoubleSide,
        depthWrite: false
      })
    );
    beam.position.y = height + 180;
    group.add(beam);

    haloRing = new THREE.Mesh(
      new THREE.TorusGeometry(baseWidth * 0.48, 4.4, 18, 64),
      new THREE.MeshBasicMaterial({
        color: 0xffe18c,
        transparent: true,
        opacity: 0.55
      })
    );
    haloRing.rotation.x = Math.PI / 2;
    haloRing.position.y = height + crownHeight + 54;
    group.add(haloRing);

    orbCluster = new THREE.Group();
    const orbMaterial = new THREE.MeshBasicMaterial({
      color: 0xffefb4,
      transparent: true,
      opacity: 0.95
    });
    const orbOffsets = [
      [baseWidth * 0.42, height + crownHeight + 72, 0],
      [-baseWidth * 0.42, height + crownHeight + 72, 0],
      [0, height + crownHeight + 72, baseDepth * 0.42],
      [0, height + crownHeight + 72, -baseDepth * 0.42]
    ];
    orbOffsets.forEach(([x, y, z]) => {
      const orb = new THREE.Mesh(new THREE.SphereGeometry(6, 20, 20), orbMaterial);
      orb.position.set(x, y, z);
      orbCluster.add(orb);
    });
    group.add(orbCluster);

    cornerLights = new THREE.Group();
    const finMaterial = new THREE.MeshStandardMaterial({
      color: 0xffd56d,
      emissive: new THREE.Color("#ffd46a"),
      emissiveIntensity: 0.95,
      roughness: 0.22,
      metalness: 0.74
    });
    const finPositions = [
      [baseWidth * 0.46, height * 0.5, baseDepth * 0.46],
      [-baseWidth * 0.46, height * 0.5, baseDepth * 0.46],
      [baseWidth * 0.46, height * 0.5, -baseDepth * 0.46],
      [-baseWidth * 0.46, height * 0.5, -baseDepth * 0.46]
    ];
    finPositions.forEach(([x, y, z]) => {
      const fin = new THREE.Mesh(
        new THREE.BoxGeometry(5, height * 0.72, 5),
        finMaterial
      );
      fin.position.set(x, y, z);
      fin.castShadow = true;
      cornerLights.add(fin);
    });
    group.add(cornerLights);

    const spire = new THREE.Mesh(
      new THREE.CylinderGeometry(3, 6, 72, 16),
      new THREE.MeshStandardMaterial({
        color: 0xffd56d,
        emissive: new THREE.Color("#ffdc8c"),
        emissiveIntensity: 1.2,
        roughness: 0.2,
        metalness: 0.8
      })
    );
    spire.position.y = height + crownHeight + 40;
    group.add(spire);

    const trophy = new THREE.Mesh(
      new THREE.OctahedronGeometry(12, 0),
      new THREE.MeshStandardMaterial({
        color: 0xffefb2,
        emissive: new THREE.Color("#ffe7a0"),
        emissiveIntensity: 1.5,
        roughness: 0.16,
        metalness: 0.92
      })
    );
    trophy.position.y = height + crownHeight + 82;
    group.add(trophy);

    partyShip = createLeaderPartyShip(baseWidth, accent);
    partyShip.position.set(0, height + crownHeight + 118, 0);
    group.add(partyShip);
  }

  let fire = null;
  if (departed) {
    fire = createBuildingFire({ seed, height, baseWidth, baseDepth, topY, topWidth, topDepth });
    group.add(fire);
  }

  group.userData = {
    competitor,
    fire,
    body: bodies[0],
    bodies,
    style,
    label,
    labelBaseY,
    beam,
    haloRing,
    orbCluster,
    roofGlow,
    crownTier,
    cornerLights,
    partyShip,
    towerTop: Math.max(topY + crownHeight, apexY),
    apexY,
    focusHeight: height * 0.55
  };

  return group;
}

function createFillerTower({ seed, position, height, width, depth, color, accent, leaderDistrict }) {
  const rows = Math.max(6, Math.round(height / 14));
  const columns = Math.max(2, Math.round(width / 8));
  const materials = createBuildingMaterials(
    seed,
    leaderDistrict ? ["#ffe9a7", "#ffd974", "#9fd7ff"] : [color, accent, "#bad8ff"],
    rows,
    columns,
    leaderDistrict ? 0.52 : 0.36,
    accent,
    false
  );

  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(width, height, depth),
    materials
  );
  mesh.position.copy(position);
  mesh.position.y += height / 2;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function addDistrictFillers(scene, districtCenter, options) {
  const {
    seed,
    baseHeight,
    color,
    accent,
    leaderDistrict
  } = options;

  const random = createRandom(seed);
  const offsets = [];
  const step = 56;

  for (let x = -2; x <= 2; x += 1) {
    for (let z = -2; z <= 2; z += 1) {
      if (Math.abs(x) <= 1 && Math.abs(z) <= 1) {
        continue;
      }

      offsets.push([x * step + (random() - 0.5) * 10, z * step + (random() - 0.5) * 10]);
    }
  }

  offsets.forEach(([xOffset, zOffset], index) => {
    const height = baseHeight * (0.22 + random() * (leaderDistrict ? 0.46 : 0.34));
    const width = 18 + random() * (leaderDistrict ? 18 : 12);
    const depth = 18 + random() * (leaderDistrict ? 16 : 10);
    const filler = createFillerTower({
      seed: seed + index * 17,
      position: new THREE.Vector3(districtCenter.x + xOffset, 0, districtCenter.z + zOffset),
      height,
      width,
      depth,
      color,
      accent,
      leaderDistrict
    });
    scene.add(filler);
  });
}

function createStars(scene) {
  const geometry = new THREE.BufferGeometry();
  const count = 900;
  const positions = new Float32Array(count * 3);

  for (let index = 0; index < count; index += 1) {
    const radius = 900 + Math.random() * 1200;
    const theta = Math.random() * Math.PI * 2;
    const y = 260 + Math.random() * 520;

    positions[index * 3] = Math.cos(theta) * radius;
    positions[index * 3 + 1] = y;
    positions[index * 3 + 2] = Math.sin(theta) * radius;
  }

  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));

  const material = new THREE.PointsMaterial({
    color: 0x8fdcff,
    size: 3,
    transparent: true,
    opacity: 0.85,
    sizeAttenuation: true
  });

  const points = new THREE.Points(geometry, material);
  scene.add(points);
  return points;
}

function createNeonPulses(scene) {
  const pulses = [];
  const length = 1800;
  const pulseColors = [0x89d7ff, 0xff7bfa, 0xffd56d, 0x6fdd8b];

  const configs = [
    { axis: "x", color: pulseColors[0], lane: -16 },
    { axis: "x", color: pulseColors[1], lane: 16 },
    { axis: "z", color: pulseColors[2], lane: -16 },
    { axis: "z", color: pulseColors[3], lane: 16 }
  ];

  configs.forEach((cfg, index) => {
    const mat = new THREE.MeshBasicMaterial({
      color: cfg.color,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    });
    const w = cfg.axis === "x" ? 60 : 4;
    const d = cfg.axis === "x" ? 4 : 60;
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, 0.6, d), mat);
    if (cfg.axis === "x") {
      mesh.position.set(-length / 2, 1.6, cfg.lane);
    } else {
      mesh.position.set(cfg.lane, 1.6, -length / 2);
    }
    mesh.userData = { axis: cfg.axis, length, speed: 240 + index * 40, phase: index * 0.4 };
    scene.add(mesh);
    pulses.push(mesh);
  });

  return {
    pulses,
    update(elapsed) {
      pulses.forEach((p) => {
        const { axis, length, speed, phase } = p.userData;
        const travel = ((elapsed * speed) % (length * 1.6)) - length * 0.8;
        if (axis === "x") {
          p.position.x = travel;
        } else {
          p.position.z = travel;
        }
        p.material.opacity = 0.55 + (Math.sin(elapsed * 4 + phase) + 1) * 0.18;
      });
    }
  };
}

function createMoon(scene) {
  const group = new THREE.Group();

  const moon = new THREE.Mesh(
    new THREE.SphereGeometry(110, 40, 40),
    new THREE.MeshStandardMaterial({
      color: 0xfff4d4,
      emissive: new THREE.Color("#ffe6a0"),
      emissiveIntensity: 1.4,
      roughness: 0.6,
      metalness: 0.05
    })
  );
  group.add(moon);

  const halo1 = new THREE.Mesh(
    new THREE.SphereGeometry(140, 32, 32),
    new THREE.MeshBasicMaterial({
      color: 0xffe6a0,
      transparent: true,
      opacity: 0.18,
      depthWrite: false
    })
  );
  group.add(halo1);

  const halo2 = new THREE.Mesh(
    new THREE.SphereGeometry(180, 28, 28),
    new THREE.MeshBasicMaterial({
      color: 0xffd57a,
      transparent: true,
      opacity: 0.08,
      depthWrite: false
    })
  );
  group.add(halo2);

  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(160, 1.6, 8, 96),
    new THREE.MeshBasicMaterial({
      color: 0xfff0c8,
      transparent: true,
      opacity: 0.42
    })
  );
  ring.rotation.x = Math.PI / 2.4;
  group.add(ring);

  group.position.set(-1100, 760, -1300);
  scene.add(group);

  return { group, ring };
}

function createHotAirBalloon(seed) {
  const palettes = [
    ["#ff6f91", "#ffd07a"],
    ["#7ad7ff", "#c7f0ff"],
    ["#ffd56d", "#ff9079"],
    ["#b792ff", "#ffaef2"],
    ["#6fdd8b", "#d6ffb8"]
  ];
  const colors = palettes[seed % palettes.length];

  const group = new THREE.Group();

  const envelope = new THREE.Mesh(
    new THREE.SphereGeometry(22, 24, 20),
    new THREE.MeshStandardMaterial({
      color: colors[0],
      emissive: new THREE.Color(colors[0]).multiplyScalar(0.35),
      roughness: 0.6,
      metalness: 0.05
    })
  );
  envelope.scale.set(1, 1.18, 1);
  envelope.position.y = 24;
  group.add(envelope);

  const stripe = new THREE.Mesh(
    new THREE.SphereGeometry(22.2, 24, 20, 0, Math.PI * 2, Math.PI * 0.36, Math.PI * 0.18),
    new THREE.MeshStandardMaterial({
      color: colors[1],
      emissive: new THREE.Color(colors[1]).multiplyScalar(0.45),
      roughness: 0.5,
      metalness: 0.06
    })
  );
  stripe.scale.set(1, 1.18, 1);
  stripe.position.y = 24;
  group.add(stripe);

  const basket = new THREE.Mesh(
    new THREE.BoxGeometry(10, 7, 10),
    new THREE.MeshStandardMaterial({
      color: 0x6b3d22,
      roughness: 0.85,
      metalness: 0.05
    })
  );
  basket.position.y = -8;
  group.add(basket);

  const ropeMaterial = new THREE.LineBasicMaterial({ color: 0x2a1a10 });
  [[5, 5], [-5, 5], [5, -5], [-5, -5]].forEach(([x, z]) => {
    const geom = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(x, -5, z),
      new THREE.Vector3(x * 0.4, 8, z * 0.4)
    ]);
    group.add(new THREE.Line(geom, ropeMaterial));
  });

  const burner = new THREE.Mesh(
    new THREE.SphereGeometry(2, 10, 10),
    new THREE.MeshBasicMaterial({ color: 0xffb84a })
  );
  burner.position.y = 0;
  group.add(burner);

  group.userData.burner = burner;
  return group;
}

function createBalloons(scene, count) {
  const balloons = [];
  for (let i = 0; i < count; i += 1) {
    const balloon = createHotAirBalloon(i + 1);
    balloon.userData.path = {
      radius: 540 + ((i * 67) % 380),
      altitude: 280 + ((i * 47) % 200),
      angularSpeed: 0.025 + ((i * 11) % 9) / 9 * 0.025,
      angleOffset: (i * 1.27) % (Math.PI * 2),
      bobAmp: 8 + (i % 5) * 2,
      bobSpeed: 0.4 + (i % 4) * 0.12
    };
    scene.add(balloon);
    balloons.push(balloon);
  }

  return {
    balloons,
    update(elapsed) {
      balloons.forEach((balloon) => {
        const { radius, altitude, angularSpeed, angleOffset, bobAmp, bobSpeed } = balloon.userData.path;
        const angle = angleOffset + elapsed * angularSpeed;
        balloon.position.set(
          Math.cos(angle) * radius,
          altitude + Math.sin(elapsed * bobSpeed + angleOffset) * bobAmp,
          Math.sin(angle) * radius
        );
        balloon.rotation.y = -angle + Math.PI / 2;
        if (balloon.userData.burner) {
          const flicker = 0.5 + Math.sin(elapsed * 8 + angleOffset * 4) * 0.3;
          balloon.userData.burner.material.color.setRGB(1, 0.65 + flicker * 0.2, 0.18 + flicker * 0.18);
        }
      });
    }
  };
}

function createDrone(accent) {
  const group = new THREE.Group();

  const body = new THREE.Mesh(
    new THREE.BoxGeometry(6, 1.6, 6),
    new THREE.MeshStandardMaterial({
      color: 0x222a3a,
      emissive: new THREE.Color(accent).multiplyScalar(0.6),
      roughness: 0.3,
      metalness: 0.7
    })
  );
  group.add(body);

  const armMat = new THREE.MeshStandardMaterial({
    color: 0x1a2238,
    roughness: 0.5,
    metalness: 0.5
  });
  const arms = [
    [4, 0, 4],
    [-4, 0, 4],
    [4, 0, -4],
    [-4, 0, -4]
  ];
  const rotors = [];
  arms.forEach(([x, y, z]) => {
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 4, 6), armMat);
    arm.position.set(x * 0.5, y, z * 0.5);
    arm.rotation.z = Math.PI / 4;
    group.add(arm);

    const rotor = new THREE.Mesh(
      new THREE.CylinderGeometry(2.4, 2.4, 0.2, 12),
      new THREE.MeshBasicMaterial({
        color: 0x88c4ff,
        transparent: true,
        opacity: 0.32
      })
    );
    rotor.position.set(x, 1.4, z);
    group.add(rotor);
    rotors.push(rotor);
  });

  const led = new THREE.Mesh(
    new THREE.SphereGeometry(0.7, 10, 10),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(accent) })
  );
  led.position.set(0, -1, 3);
  group.add(led);

  group.userData = { rotors, led };
  return group;
}

function createDroneSwarm(scene, count, leaderPos) {
  const accents = ["#ff7bfa", "#89d7ff", "#ffd56d", "#6fdd8b"];
  const drones = [];
  for (let i = 0; i < count; i += 1) {
    const drone = createDrone(accents[i % accents.length]);
    drone.userData.path = {
      center: leaderPos.clone(),
      orbitRadius: 90 + ((i * 13) % 80),
      orbitHeight: 180 + ((i * 17) % 260),
      angularSpeed: 0.55 + (((i * 7) % 5) / 5) * 0.55,
      angleOffset: (i / count) * Math.PI * 2,
      vertSpeed: 0.6 + (i % 3) * 0.2,
      vertAmp: 30 + (i % 4) * 14
    };
    scene.add(drone);
    drones.push(drone);
  }

  return {
    drones,
    update(elapsed) {
      drones.forEach((drone) => {
        const { center, orbitRadius, orbitHeight, angularSpeed, angleOffset, vertSpeed, vertAmp } = drone.userData.path;
        const angle = angleOffset + elapsed * angularSpeed;
        drone.position.set(
          center.x + Math.cos(angle) * orbitRadius,
          orbitHeight + Math.sin(elapsed * vertSpeed + angleOffset) * vertAmp,
          center.z + Math.sin(angle) * orbitRadius
        );
        drone.rotation.y = -angle + Math.PI / 2;
        drone.userData.rotors.forEach((r, idx) => {
          r.rotation.y += 0.6 + idx * 0.05;
        });
        const led = drone.userData.led;
        if (led) {
          const pulse = 0.5 + Math.sin(elapsed * 6 + angleOffset * 3) * 0.5;
          led.material.opacity = 0.4 + pulse * 0.6;
        }
      });
    }
  };
}

function createHologramBillboards(scene, count) {
  const billboards = [];
  const messages = ["// COMMIT", "★ 2026 ★", "PUSH IT", "GH:OPEN", "+++ DEV"];
  const tints = ["#89d7ff", "#ff7bfa", "#ffd56d", "#6fdd8b", "#ff9079"];

  for (let i = 0; i < count; i += 1) {
    const canvas = document.createElement("canvas");
    canvas.width = 512;
    canvas.height = 160;
    const ctx = canvas.getContext("2d");
    ctx.clearRect(0, 0, 512, 160);
    ctx.fillStyle = "rgba(8, 16, 32, 0.0)";
    ctx.fillRect(0, 0, 512, 160);
    ctx.font = "800 92px 'Space Mono', monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const tint = tints[i % tints.length];
    ctx.fillStyle = tint;
    ctx.shadowColor = tint;
    ctx.shadowBlur = 24;
    ctx.fillText(messages[i % messages.length], 256, 80);

    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.minFilter = THREE.LinearFilter;

    const material = new THREE.MeshBasicMaterial({
      map: texture,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    });

    const plane = new THREE.Mesh(new THREE.PlaneGeometry(140, 44), material);
    const angle = (i / count) * Math.PI * 2 + 0.4;
    const radius = 520 + ((i * 53) % 240);
    plane.position.set(Math.cos(angle) * radius, 220 + ((i * 31) % 160), Math.sin(angle) * radius);
    plane.userData = {
      baseY: plane.position.y,
      bobSpeed: 0.4 + (i % 3) * 0.15,
      phase: i * 0.8
    };
    scene.add(plane);

    const glow = new THREE.Mesh(
      new THREE.PlaneGeometry(160, 56),
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(tint),
        transparent: true,
        opacity: 0.12,
        depthWrite: false,
        blending: THREE.AdditiveBlending
      })
    );
    glow.position.copy(plane.position);
    glow.userData = plane.userData;
    scene.add(glow);

    billboards.push(plane, glow);
  }

  return {
    billboards,
    update(elapsed, cameraPosition) {
      billboards.forEach((board) => {
        const { baseY, bobSpeed, phase } = board.userData;
        board.position.y = baseY + Math.sin(elapsed * bobSpeed + phase) * 6;
        if (cameraPosition) {
          board.lookAt(cameraPosition);
        }
      });
    }
  };
}

function easeOutCubic(value) {
  return 1 - Math.pow(1 - value, 3);
}

function easeOutBack(value) {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(value - 1, 3) + c1 * Math.pow(value - 1, 2);
}

function createFireworks(scene) {
  const systems = [];

  function launch(position, color) {
    const count = 120;
    const positions = new Float32Array(count * 3);
    const velocities = [];
    const colors = new Float32Array(count * 3);
    const baseColor = new THREE.Color(color);
    const accentColor = new THREE.Color(color).offsetHSL(0.1, 0, 0.2);

    for (let i = 0; i < count; i++) {
      positions[i * 3] = position.x;
      positions[i * 3 + 1] = position.y;
      positions[i * 3 + 2] = position.z;

      const theta = Math.random() * Math.PI * 2;
      const phi = Math.random() * Math.PI;
      const speed = 80 + Math.random() * 180;
      velocities.push(
        Math.sin(phi) * Math.cos(theta) * speed,
        Math.cos(phi) * speed * 0.8 + 60,
        Math.sin(phi) * Math.sin(theta) * speed
      );

      const c = Math.random() > 0.5 ? baseColor : accentColor;
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));

    const material = new THREE.PointsMaterial({
      size: 5,
      vertexColors: true,
      transparent: true,
      opacity: 1,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      sizeAttenuation: true
    });

    const points = new THREE.Points(geometry, material);
    scene.add(points);
    systems.push({ points, velocities, age: 0, maxAge: 2.2 });
  }

  function update(delta) {
    for (let i = systems.length - 1; i >= 0; i--) {
      const sys = systems[i];
      sys.age += delta;
      if (sys.age >= sys.maxAge) {
        scene.remove(sys.points);
        sys.points.geometry.dispose();
        sys.points.material.dispose();
        systems.splice(i, 1);
        continue;
      }

      const positions = sys.points.geometry.attributes.position.array;
      const gravity = -120 * delta;
      const drag = 1 - delta * 1.2;

      for (let j = 0; j < positions.length / 3; j++) {
        sys.velocities[j * 3] *= drag;
        sys.velocities[j * 3 + 1] += gravity;
        sys.velocities[j * 3 + 1] *= drag;
        sys.velocities[j * 3 + 2] *= drag;

        positions[j * 3] += sys.velocities[j * 3] * delta;
        positions[j * 3 + 1] += sys.velocities[j * 3 + 1] * delta;
        positions[j * 3 + 2] += sys.velocities[j * 3 + 2] * delta;
      }

      sys.points.geometry.attributes.position.needsUpdate = true;
      sys.points.material.opacity = 1 - (sys.age / sys.maxAge);
    }
  }

  return { launch, update };
}

function buildCity(scene, competition) {
  const competitors = [...competition.competitors].sort(byCommits);
  const maxCommits = Math.max(...competitors.map((competitor) => competitor.commits || 0), 1);
  const palette = [
    { color: "#72b8ff", accent: "#9edbff" },
    { color: "#6f8cff", accent: "#afc0ff" },
    { color: "#ff9079", accent: "#ffc1b3" },
    { color: "#b792ff", accent: "#e0ceff" },
    { color: "#59d99b", accent: "#bff5d5" }
  ];

  const baseDistricts = [
    new THREE.Vector3(0, 2, 0),
    new THREE.Vector3(-220, 2, -170),
    new THREE.Vector3(210, 2, -180),
    new THREE.Vector3(-200, 2, 190),
    new THREE.Vector3(230, 2, 200),
    new THREE.Vector3(-420, 2, -10),
    new THREE.Vector3(420, 2, 10),
    new THREE.Vector3(0, 2, -350),
    new THREE.Vector3(0, 2, 380),
    new THREE.Vector3(-400, 2, -340)
  ];

  const districts = [...baseDistricts];
  const ringSpacing = 210;
  const minDistrictSpacing = 180;
  while (districts.length < competitors.length) {
    const extraIndex = districts.length - baseDistricts.length;
    let attempt = 0;
    let candidate;

    do {
      const candidateIndex = extraIndex + attempt;
      const angle = candidateIndex * 2.399963229728653;
      const ring = Math.floor(candidateIndex / 8) + 3;
      const radius = ring * ringSpacing;
      candidate = new THREE.Vector3(
        Math.cos(angle) * radius,
        2,
        Math.sin(angle) * radius
      );
      attempt += 1;
    } while (
      attempt < 64 &&
      districts.some((district) => district.distanceTo(candidate) < minDistrictSpacing)
    );

    districts.push(candidate);
  }

  const majorTowers = [];
  const selectables = [];

  createRoad(scene, 1800, 90, new THREE.Vector3(0, 0, 0));
  createRoad(scene, 90, 1800, new THREE.Vector3(0, 0, 0));

  competitors.forEach((competitor, index) => {
    const district = districts[index].clone();
    const isLeader = index === 0;
    const colors = palette[index % palette.length];
    const commitRatio = (competitor.commits || 0) / maxCommits;
    const towerStyle = isLeader ? "leader" : pickTowerStyle(index - 1);

    createPlaza(scene, district, isLeader ? 62 : 46, isLeader ? "#ffc85a" : colors.accent);

    const tower = createMainTower(competitor, {
      position: district,
      isLeader,
      commitRatio,
      color: colors.color,
      accent: isLeader ? "#ffc85a" : colors.accent,
      towerStyle
    });

    scene.add(tower);
    majorTowers.push(tower);
    selectables.push(...(tower.userData.bodies || [tower.userData.body]));

    const towerHeight = tower.userData.focusHeight * 1.8;
    addDistrictFillers(scene, district, {
      seed: hashString(competitor.username),
      baseHeight: towerHeight,
      color: colors.color,
      accent: isLeader ? "#ffc85a" : colors.accent,
      leaderDistrict: isLeader
    });
  });

  return { majorTowers, selectables, competitors };
}

export function createCityScene(container, competition, { onSelect } = {}) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.8));
  renderer.setSize(container.clientWidth, container.clientHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  container.innerHTML = "";
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x040814);
  scene.fog = new THREE.FogExp2(0x050915, 0.0006);

  const camera = new THREE.PerspectiveCamera(
    48,
    container.clientWidth / container.clientHeight,
    0.1,
    4000
  );
  camera.position.set(880, 640, 920);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.075;
  controls.enablePan = false;
  controls.rotateSpeed = 1.75;
  controls.zoomSpeed = 1.35;
  controls.maxPolarAngle = Math.PI / 2.05;
  controls.minDistance = 180;
  controls.maxDistance = 2200;
  controls.target.set(0, 90, 0);

  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  composer.addPass(
    new UnrealBloomPass(
      new THREE.Vector2(container.clientWidth, container.clientHeight),
      0.78,
      0.8,
      0.22
    )
  );

  const ambientLight = new THREE.AmbientLight(0x8ca8ff, 0.68);
  scene.add(ambientLight);

  const hemiLight = new THREE.HemisphereLight(0x6fb7ff, 0x0c1020, 0.52);
  scene.add(hemiLight);

  const moonLight = new THREE.DirectionalLight(0xd5e6ff, 1.3);
  moonLight.position.set(240, 420, 120);
  moonLight.castShadow = true;
  moonLight.shadow.mapSize.set(2048, 2048);
  moonLight.shadow.camera.near = 0.1;
  moonLight.shadow.camera.far = 1800;
  moonLight.shadow.camera.left = -900;
  moonLight.shadow.camera.right = 900;
  moonLight.shadow.camera.top = 900;
  moonLight.shadow.camera.bottom = -900;
  scene.add(moonLight);

  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(3200, 3200),
    new THREE.MeshStandardMaterial({
      color: 0x060b18,
      roughness: 0.98,
      metalness: 0.04
    })
  );
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);

  const gridHelper = new THREE.GridHelper(3200, 64, 0x17315f, 0x0f1e3f);
  gridHelper.position.y = 1;
  scene.add(gridHelper);

  const horizon = new THREE.Mesh(
    new THREE.CylinderGeometry(980, 980, 10, 64, 1, true),
    new THREE.MeshBasicMaterial({
      color: 0x0a1530,
      transparent: true,
      opacity: 0.34,
      side: THREE.BackSide
    })
  );
  horizon.position.y = 4;
  scene.add(horizon);

  createStars(scene);
  const moon = createMoon(scene);

  const { majorTowers, selectables, competitors } = buildCity(scene, competition);

  const fireworks = createFireworks(scene);
  const airTraffic = createAirTraffic(scene, 7);
  const balloons = createBalloons(scene, 6);
  const hologramBillboards = createHologramBillboards(scene, 8);
  const neonPulses = createNeonPulses(scene);
  const leaderTowerForDrones = majorTowers[0];
  const droneSwarm = leaderTowerForDrones
    ? createDroneSwarm(scene, 8, leaderTowerForDrones.position)
    : { update() {} };

  // Building grow animation
  const growAnims = [];
  majorTowers.forEach((tower, index) => {
    tower.scale.y = 0.001;
    tower.userData._originalY = tower.position.y;
    growAnims.push({
      tower,
      delay: index * 0.18,
      duration: 1.2,
      elapsed: 0,
      done: false
    });
  });

  const focusMarker = new THREE.Mesh(
    new THREE.RingGeometry(32, 46, 64),
    new THREE.MeshBasicMaterial({
      color: 0xffd467,
      transparent: true,
      opacity: 0.8,
      side: THREE.DoubleSide
    })
  );
  focusMarker.rotation.x = -Math.PI / 2;
  focusMarker.position.y = 2.2;
  scene.add(focusMarker);

  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  const focusTarget = new THREE.Vector3(0, 80, 0);
  const transitionState = {
    active: false,
    progress: 1,
    duration: 0.9,
    startTarget: controls.target.clone(),
    endTarget: controls.target.clone(),
    startPosition: camera.position.clone(),
    endPosition: camera.position.clone()
  };
  const focusState = {
    tower: majorTowers[0] || null
  };

  function setFocus(login, immediate = false) {
    const tower = majorTowers.find((candidate) => candidate.userData.competitor.username === login);
    if (!tower) {
      return;
    }

    focusState.tower = tower;
    const position = tower.position.clone();
    const focusHeight = tower.userData.focusHeight || 90;
    const nextTarget = new THREE.Vector3(position.x, Math.max(42, focusHeight), position.z);
    focusTarget.copy(nextTarget);
    focusMarker.position.set(position.x, 2.2, position.z);

    const currentOffset = camera.position.clone().sub(controls.target);
    currentOffset.normalize();
    const desiredDistance = 260 + focusHeight * 0.62;
    const nextCameraPosition = nextTarget.clone().add(currentOffset.multiplyScalar(desiredDistance));
    nextCameraPosition.y = Math.max(nextCameraPosition.y, focusHeight + 110);

    if (immediate) {
      controls.target.copy(nextTarget);
      camera.position.copy(nextCameraPosition);
      transitionState.active = false;
      transitionState.progress = 1;
    } else {
      transitionState.active = true;
      transitionState.progress = 0;
      transitionState.startTarget.copy(controls.target);
      transitionState.endTarget.copy(nextTarget);
      transitionState.startPosition.copy(camera.position);
      transitionState.endPosition.copy(nextCameraPosition);
    }

    onSelect?.(tower.userData.competitor);
  }

  const rootPointLight = new THREE.PointLight(0x82d1ff, 2.4, 760, 2);
  rootPointLight.position.set(0, 320, 0);
  scene.add(rootPointLight);

  const leaderTower = majorTowers[0];
  if (leaderTower) {
    const leaderSpot = new THREE.PointLight(0xffd98c, 4.8, 1100, 2);
    leaderSpot.position.set(
      leaderTower.position.x,
      leaderTower.userData.focusHeight + 160,
      leaderTower.position.z
    );
    scene.add(leaderSpot);
  }

  function onPointerDown(event) {
    const rect = renderer.domElement.getBoundingClientRect();
    pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointer, camera);
    const intersections = raycaster.intersectObjects(selectables, false);
    if (!intersections.length) {
      return;
    }

    const competitor = intersections[0].object.userData.competitor;
    if (competitor) {
      setFocus(competitor.username);

      // Fireworks on leader tower click
      const clickedTower = majorTowers.find((t) => t.userData.competitor.username === competitor.username);
      if (clickedTower && competitor.username === competitors[0]?.username) {
        const top = clickedTower.userData.towerTop || 300;
        const pos = clickedTower.position.clone();
        pos.y = top + 40;
        const colors = ["#ffd56d", "#ff7bfa", "#89d7ff", "#6fdd8b", "#ff9079"];
        for (let burst = 0; burst < 3; burst++) {
          setTimeout(() => {
            const offset = pos.clone();
            offset.x += (Math.random() - 0.5) * 60;
            offset.y += Math.random() * 80;
            offset.z += (Math.random() - 0.5) * 60;
            fireworks.launch(offset, colors[Math.floor(Math.random() * colors.length)]);
          }, burst * 300);
        }
      }
    }
  }

  renderer.domElement.addEventListener("pointerdown", onPointerDown);

  const clock = new THREE.Clock();
  let animationFrame = null;

  function animate() {
    animationFrame = requestAnimationFrame(animate);
    const delta = clock.getDelta();
    const elapsed = clock.elapsedTime;

    if (transitionState.active) {
      transitionState.progress = Math.min(
        1,
        transitionState.progress + delta / transitionState.duration
      );
      const eased = easeOutCubic(transitionState.progress);
      camera.position.lerpVectors(
        transitionState.startPosition,
        transitionState.endPosition,
        eased
      );
      controls.target.lerpVectors(
        transitionState.startTarget,
        transitionState.endTarget,
        eased
      );

      if (transitionState.progress >= 1) {
        transitionState.active = false;
      }
    }

    controls.update();

    // Building grow animation
    for (const anim of growAnims) {
      if (anim.done) continue;
      anim.elapsed += delta;
      const t = Math.max(0, (anim.elapsed - anim.delay) / anim.duration);
      if (t <= 0) continue;
      const clamped = Math.min(1, t);
      anim.tower.scale.y = easeOutBack(clamped);
      if (clamped >= 1) anim.done = true;
    }

    // Fireworks
    fireworks.update(delta);

    // Air traffic
    airTraffic.update(elapsed);

    // Ambient sky elements
    balloons.update(elapsed);
    droneSwarm.update(elapsed);
    hologramBillboards.update(elapsed, camera.position);
    neonPulses.update(elapsed);
    if (moon.ring) {
      moon.ring.rotation.z += 0.0015;
    }

    majorTowers.forEach((tower, index) => {
      const glow = tower.userData.roofGlow;
      if (glow) {
        glow.rotation.z += 0.0025 + index * 0.0002;
      }

      const beam = tower.userData.beam;
      if (beam) {
        beam.material.opacity = 0.12 + Math.sin(elapsed * 1.8) * 0.03;
      }

      const haloRing = tower.userData.haloRing;
      if (haloRing) {
        haloRing.rotation.z -= 0.0042;
      }

      const orbCluster = tower.userData.orbCluster;
      if (orbCluster) {
        orbCluster.rotation.y += 0.012;
        orbCluster.position.y = Math.sin(elapsed * 1.3) * 4;
      }

      const partyShip = tower.userData.partyShip;
      if (partyShip) {
        const orbitRadius = 44;
        partyShip.position.x = Math.cos(elapsed * 0.55) * orbitRadius;
        partyShip.position.z = Math.sin(elapsed * 0.55) * orbitRadius;
        partyShip.position.y = (tower.userData.towerTop || 200) + 118 + Math.sin(elapsed * 2.1) * 7;
        partyShip.rotation.y += 0.03;

        const { lowerRing, discoHalo, beam, lightDots } = partyShip.userData;
        if (lowerRing) {
          lowerRing.rotation.z += 0.028;
        }
        if (discoHalo) {
          discoHalo.rotation.z -= 0.022;
          discoHalo.material.opacity = 0.3 + (Math.sin(elapsed * 4.2) + 1) * 0.12;
        }
        if (beam) {
          beam.material.opacity = 0.09 + (Math.sin(elapsed * 5.4) + 1) * 0.05;
        }
        if (lightDots) {
          lightDots.rotation.y -= 0.06;
        }
      }

      const fire = tower.userData.fire;
      if (fire) {
        fire.userData.update(elapsed);
      }

      const label = tower.userData.label;
      if (label) {
        label.position.y = (tower.userData.labelBaseY || 120) + Math.sin(elapsed * 1.4 + index) * 4;
      }
    });

    composer.render();
  }

  function onResize() {
    const width = container.clientWidth;
    const height = container.clientHeight;
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height);
    composer.setSize(width, height);
  }

  const resizeObserver = new ResizeObserver(onResize);
  resizeObserver.observe(container);

  animate();
  if (competitors[0]) {
    setFocus(competitors[0].username, true);
  }

  return {
    focusCompetitor: setFocus,
    screenshot() {
      composer.render();
      return renderer.domElement.toDataURL("image/png");
    },
    launchFireworks(username) {
      const tower = majorTowers.find((t) => t.userData.competitor.username === username);
      if (!tower) return;
      const top = tower.userData.towerTop || 300;
      const pos = tower.position.clone();
      pos.y = top + 40;
      const colors = ["#ffd56d", "#ff7bfa", "#89d7ff", "#6fdd8b", "#ff9079"];
      for (let burst = 0; burst < 5; burst++) {
        setTimeout(() => {
          const offset = pos.clone();
          offset.x += (Math.random() - 0.5) * 80;
          offset.y += Math.random() * 100;
          offset.z += (Math.random() - 0.5) * 80;
          fireworks.launch(offset, colors[Math.floor(Math.random() * colors.length)]);
        }, burst * 250);
      }
    },
    dispose() {
      if (animationFrame !== null) {
        cancelAnimationFrame(animationFrame);
      }
      resizeObserver.disconnect();
      renderer.domElement.removeEventListener("pointerdown", onPointerDown);
      composer.dispose();
      controls.dispose();
      renderer.dispose();
      container.innerHTML = "";
    }
  };
}
