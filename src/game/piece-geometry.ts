import * as THREE from "three";

export type PieceType = "p" | "n" | "b" | "r" | "q" | "k";

type Profile = ReadonlyArray<readonly [number, number]>;
type Role = "body" | "accent";

const SEGMENTS = 64;

function lathe(profile: Profile, segments = SEGMENTS): THREE.LatheGeometry {
  return new THREE.LatheGeometry(
    profile.map(([radius, height]) => new THREE.Vector2(radius, height)),
    segments,
  );
}

function part(
  geometry: THREE.BufferGeometry,
  position: readonly [number, number, number] = [0, 0, 0],
  role: Role = "body",
): THREE.Mesh {
  const mesh = new THREE.Mesh(geometry);
  mesh.position.set(position[0], position[1], position[2]);
  mesh.userData.role = role;
  return mesh;
}

function ring(radius: number, height: number, tube = 0.012): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.TorusGeometry(radius, tube, 14, SEGMENTS));
  mesh.rotation.x = Math.PI / 2;
  mesh.position.y = height;
  mesh.userData.role = "accent";
  return mesh;
}

/** Spun base foot shared by the whole set: wide polished step with a gold band. */
const BASE: Profile = [
  [0, 0],
  [0.168, 0],
  [0.246, 0.014],
  [0.276, 0.04],
  [0.268, 0.068],
  [0.226, 0.092],
  [0.198, 0.11],
  [0.212, 0.128],
  [0.192, 0.148],
  [0.152, 0.163],
  [0, 0.17],
];

function baseFoot(): THREE.Group {
  const group = new THREE.Group();
  group.add(part(lathe(BASE)));
  group.add(ring(0.252, 0.03, 0.013));
  group.add(ring(0.196, 0.142, 0.009));
  return group;
}

function buildPawn(): THREE.Group {
  const group = new THREE.Group();
  group.add(
    part(
      lathe([
        [0, 0.13],
        [0.152, 0.144],
        [0.138, 0.186],
        [0.084, 0.236],
        [0.07, 0.302],
        [0.09, 0.35],
        [0.136, 0.384],
        [0.142, 0.408],
        [0.104, 0.432],
        [0.052, 0.446],
        [0, 0.45],
      ]),
    ),
  );
  group.add(ring(0.11, 0.424, 0.011));
  group.add(part(new THREE.SphereGeometry(0.133, 44, 30), [0, 0.556, 0]));
  return group;
}

function buildRook(): THREE.Group {
  const group = new THREE.Group();
  group.add(
    part(
      lathe([
        [0, 0.13],
        [0.19, 0.146],
        [0.174, 0.2],
        [0.148, 0.4],
        [0.152, 0.446],
        [0.186, 0.482],
        [0.204, 0.522],
        [0.2, 0.55],
        [0.174, 0.566],
        [0, 0.57],
      ]),
    ),
  );
  group.add(ring(0.192, 0.468, 0.013));

  // Battlement: a short tower wall closed with a recessed cap, then six merlons
  // laid on the rim so the notches read from every angle.
  group.add(
    part(new THREE.CylinderGeometry(0.164, 0.172, 0.19, SEGMENTS, 1, true), [0, 0.664, 0]),
  );
  group.add(part(new THREE.CylinderGeometry(0.16, 0.16, 0.024, SEGMENTS), [0, 0.752, 0]));

  for (let index = 0; index < 6; index += 1) {
    const angle = (index * Math.PI) / 3;
    const merlon = part(new THREE.BoxGeometry(0.136, 0.104, 0.082), [
      Math.cos(angle) * 0.126,
      0.766,
      Math.sin(angle) * 0.126,
    ]);
    merlon.rotation.y = -angle;
    group.add(merlon);
  }
  return group;
}

type Station = { readonly t: number; readonly width: number; readonly height: number };

/** Spine of the knight's neck and head, drawn in the x/y plane. */
const KNIGHT_SPINE = new THREE.CatmullRomCurve3(
  [
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(-0.006, 0.062, 0),
    new THREE.Vector3(-0.01, 0.118, 0),
    new THREE.Vector3(0, 0.168, 0),
    new THREE.Vector3(0.058, 0.208, 0),
    new THREE.Vector3(0.142, 0.228, 0),
    new THREE.Vector3(0.234, 0.224, 0),
    new THREE.Vector3(0.322, 0.208, 0),
  ],
  false,
  "catmullrom",
  0.5,
);

/** Half width (across the skull) and half height (along the face) at each point. */
const KNIGHT_STATIONS: readonly Station[] = [
  { t: 0, width: 0.082, height: 0.072 },
  { t: 0.15, width: 0.074, height: 0.07 },
  { t: 0.31, width: 0.077, height: 0.08 },
  { t: 0.45, width: 0.079, height: 0.083 },
  { t: 0.6, width: 0.066, height: 0.062 },
  { t: 0.74, width: 0.056, height: 0.05 },
  { t: 0.88, width: 0.05, height: 0.046 },
  { t: 1, width: 0.044, height: 0.041 },
];

function knightStation(t: number): { width: number; height: number } {
  for (let index = 1; index < KNIGHT_STATIONS.length; index += 1) {
    const previous = KNIGHT_STATIONS[index - 1];
    const next = KNIGHT_STATIONS[index];
    if (t > next.t) continue;
    const span = next.t - previous.t;
    const blend = span === 0 ? 0 : (t - previous.t) / span;
    return {
      width: THREE.MathUtils.lerp(previous.width, next.width, blend),
      height: THREE.MathUtils.lerp(previous.height, next.height, blend),
    };
  }
  const last = KNIGHT_STATIONS[KNIGHT_STATIONS.length - 1];
  return { width: last.width, height: last.height };
}

/**
 * Sweeps oval cross sections along the spine so the head is a closed volume that
 * keeps its silhouette from the front, the side and above. A flat extrusion of
 * a 2D outline was what made the old knight read as a cutout.
 */
function knightHeadGeometry(): THREE.BufferGeometry {
  const rings = 54;
  const radial = 30;
  const axis = new THREE.Vector3(0, 0, 1);
  const across = new THREE.Vector3();
  const point = new THREE.Vector3();
  const tangent = new THREE.Vector3();
  const positions: number[] = [];
  const indices: number[] = [];

  for (let ring = 0; ring <= rings; ring += 1) {
    const t = ring / rings;
    KNIGHT_SPINE.getPointAt(t, point);
    KNIGHT_SPINE.getTangentAt(t, tangent);
    across.crossVectors(tangent, axis).normalize();
    const { width, height } = knightStation(t);

    for (let step = 0; step < radial; step += 1) {
      const angle = (step / radial) * Math.PI * 2;
      const cosine = Math.cos(angle);
      const sine = Math.sin(angle);
      // Slightly squared-off ellipse: a horse's muzzle and cheeks are not round.
      const u = Math.sign(cosine) * Math.abs(cosine) ** 0.86 * width;
      const v = Math.sign(sine) * Math.abs(sine) ** 0.86 * height;
      positions.push(
        point.x + axis.x * u + across.x * v,
        point.y + axis.y * u + across.y * v,
        point.z + axis.z * u + across.z * v,
      );
    }
  }

  for (let ring = 0; ring < rings; ring += 1) {
    for (let step = 0; step < radial; step += 1) {
      const nextStep = (step + 1) % radial;
      const a = ring * radial + step;
      const b = ring * radial + nextStep;
      const c = (ring + 1) * radial + step;
      const d = (ring + 1) * radial + nextStep;
      indices.push(a, b, c, b, d, c);
    }
  }

  // Rounded caps at the nape and at the nose.
  const nape = positions.length / 3;
  KNIGHT_SPINE.getPointAt(0, point);
  positions.push(point.x, point.y, point.z);
  for (let step = 0; step < radial; step += 1) {
    indices.push(nape, (step + 1) % radial, step);
  }

  const nose = positions.length / 3;
  KNIGHT_SPINE.getPointAt(1, point);
  positions.push(point.x, point.y, point.z);
  const lastRing = rings * radial;
  for (let step = 0; step < radial; step += 1) {
    indices.push(nose, lastRing + step, lastRing + ((step + 1) % radial));
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function buildKnight(): THREE.Group {
  const group = new THREE.Group();
  group.add(
    part(
      lathe([
        [0, 0.13],
        [0.192, 0.148],
        [0.18, 0.196],
        [0.148, 0.264],
        [0.152, 0.33],
        [0.164, 0.396],
        [0.152, 0.43],
        [0, 0.442],
      ]),
    ),
  );
  group.add(ring(0.172, 0.318, 0.011));
  group.add(part(knightHeadGeometry(), [0, 0.4, 0]));

  // Mane: a thin carved crest sweeping down the nape behind the skull.
  const mane = new THREE.Shape();
  mane.moveTo(-0.058, -0.02);
  mane.quadraticCurveTo(-0.098, 0.038, -0.106, 0.1);
  mane.quadraticCurveTo(-0.11, 0.152, -0.09, 0.192);
  mane.quadraticCurveTo(-0.072, 0.218, -0.038, 0.224);
  mane.lineTo(-0.008, 0.208);
  mane.quadraticCurveTo(-0.04, 0.178, -0.046, 0.132);
  mane.quadraticCurveTo(-0.05, 0.055, -0.024, -0.02);
  mane.closePath();
  const maneGeometry = new THREE.ExtrudeGeometry(mane, {
    depth: 0.07,
    bevelEnabled: true,
    bevelSegments: 4,
    bevelSize: 0.022,
    bevelThickness: 0.02,
    curveSegments: 18,
    steps: 1,
  });
  maneGeometry.translate(0.012, 0, -0.035);
  group.add(part(maneGeometry, [0, 0.4, 0]));

  // Ears at the poll, tilted back and slightly out.
  for (const side of [-1, 1]) {
    const ear = part(new THREE.ConeGeometry(0.022, 0.08, 16));
    ear.position.set(0.008, 0.685, side * 0.042);
    ear.rotation.z = 0.2;
    ear.rotation.x = side * -0.22;
    group.add(ear);
  }

  // Gold eyes set into both sides of the cheek.
  for (const side of [-1, 1]) {
    group.add(part(new THREE.SphereGeometry(0.015, 18, 12), [0.1, 0.648, side * 0.066], "accent"));
  }

  return group;
}

function buildBishop(): THREE.Group {
  const group = new THREE.Group();
  group.add(
    part(
      lathe([
        [0, 0.13],
        [0.176, 0.146],
        [0.16, 0.196],
        [0.096, 0.25],
        [0.082, 0.358],
        [0.1, 0.418],
        [0.15, 0.452],
        [0.156, 0.484],
        [0.12, 0.516],
        [0.1, 0.538],
        [0, 0.544],
      ]),
    ),
  );
  group.add(ring(0.126, 0.446, 0.013));
  group.add(ring(0.104, 0.53, 0.009));

  // Flame-shaped mitre: a swelling bulb drawn up into a point.
  group.add(
    part(
      lathe([
        [0, 0.532],
        [0.07, 0.552],
        [0.098, 0.606],
        [0.104, 0.662],
        [0.094, 0.718],
        [0.074, 0.772],
        [0.05, 0.822],
        [0.03, 0.866],
        [0.014, 0.9],
        [0, 0.92],
      ]),
    ),
  );
  group.add(ring(0.086, 0.575, 0.01));
  return group;
}

function crownSpike(radius: number, height: number): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.ConeGeometry(radius, height, 18));
  mesh.userData.role = "accent";
  return mesh;
}

function buildQueen(): THREE.Group {
  const group = new THREE.Group();
  group.add(
    part(
      lathe([
        [0, 0.13],
        [0.194, 0.15],
        [0.176, 0.2],
        [0.112, 0.28],
        [0.096, 0.418],
        [0.12, 0.49],
        [0.172, 0.54],
        [0.19, 0.576],
        [0.166, 0.606],
        [0.112, 0.622],
        [0, 0.628],
      ]),
    ),
  );
  group.add(ring(0.148, 0.482, 0.012));
  group.add(ring(0.172, 0.588, 0.011));

  const band = part(new THREE.TorusGeometry(0.152, 0.019, 14, SEGMENTS), [0, 0.646, 0], "accent");
  band.rotation.x = Math.PI / 2;
  group.add(band);

  const spikes = 8;
  for (let index = 0; index < spikes; index += 1) {
    const angle = (index * Math.PI * 2) / spikes;
    const spike = crownSpike(0.044, 0.112);
    spike.position.set(Math.cos(angle) * 0.128, 0.712, Math.sin(angle) * 0.128);
    spike.quaternion.setFromAxisAngle(new THREE.Vector3(-Math.sin(angle), 0, Math.cos(angle)), 0.24);
    group.add(spike);
  }

  group.add(part(new THREE.SphereGeometry(0.05, 28, 20), [0, 0.786, 0], "accent"));
  return group;
}

function buildKing(): THREE.Group {
  const group = new THREE.Group();
  group.add(
    part(
      lathe([
        [0, 0.13],
        [0.198, 0.15],
        [0.18, 0.2],
        [0.118, 0.3],
        [0.102, 0.452],
        [0.126, 0.53],
        [0.178, 0.582],
        [0.196, 0.618],
        [0.17, 0.648],
        [0.114, 0.664],
        [0, 0.67],
      ]),
    ),
  );
  group.add(ring(0.154, 0.522, 0.012));
  group.add(ring(0.178, 0.63, 0.011));

  const band = part(new THREE.TorusGeometry(0.158, 0.02, 14, SEGMENTS), [0, 0.688, 0], "accent");
  band.rotation.x = Math.PI / 2;
  group.add(band);

  const spikes = 8;
  for (let index = 0; index < spikes; index += 1) {
    const angle = (index * Math.PI * 2) / spikes;
    const spike = crownSpike(0.04, 0.09);
    spike.position.set(Math.cos(angle) * 0.132, 0.742, Math.sin(angle) * 0.132);
    spike.quaternion.setFromAxisAngle(new THREE.Vector3(-Math.sin(angle), 0, Math.cos(angle)), 0.2);
    group.add(spike);
  }

  group.add(part(new THREE.CylinderGeometry(0.058, 0.066, 0.05, 28), [0, 0.792, 0], "accent"));
  group.add(part(new THREE.BoxGeometry(0.052, 0.196, 0.052), [0, 0.868, 0], "accent"));
  group.add(part(new THREE.BoxGeometry(0.152, 0.052, 0.052), [0, 0.89, 0], "accent"));
  return group;
}

const BUILDERS: Record<PieceType, () => THREE.Group> = {
  p: buildPawn,
  r: buildRook,
  n: buildKnight,
  b: buildBishop,
  q: buildQueen,
  k: buildKing,
};

const templates = new Map<PieceType, THREE.Group>();

/** Shared, lazily built piece model. Clones reuse the same geometry and materials. */
export function pieceTemplate(type: PieceType): THREE.Group {
  let template = templates.get(type);
  if (!template) {
    template = new THREE.Group();
    // Copy first: adding to a group detaches the children from their old parent.
    for (const child of [...baseFoot().children]) template.add(child);
    for (const child of [...BUILDERS[type]().children]) template.add(child);
    templates.set(type, template);
  }
  return template;
}

/** Height of the tallest piece in board units, used to frame the camera. */
export const PIECE_TOP = 0.96;
