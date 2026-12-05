// node test/fixtures/full-detail-mesh.mjs output.stl [--small]
import { writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

// At z = 20 mm the section is a regular polygon of circumradius 20 mm,
// with 800 sides (32 for the small fixture). This box clips only the top fan.
export const shallowBox = { min: [-2, -2, 39.98], max: [2, 2, 42] };

export function makeFullDetailStl({ small = false } = {}) {
  const sides = small ? 32 : 800, rings = small ? 15 : 625;
  // Two pole fans plus two triangles per side between consecutive rings.
  const facets = 2 * sides * rings;
  const bytes = Buffer.alloc(84 + 50 * facets);
  bytes.write("jumpstart-3d staggered sphere");
  bytes.writeUInt32LE(facets, 80);
  let offset = 84;

  function triangle(a, b, c) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const length = Math.hypot(nx, ny, nz);
    for (const point of [[nx / length, ny / length, nz / length], a, b, c]) {
      for (const coord of point) {
        bytes.writeFloatLE(coord, offset);
        offset += 4;
      }
    }
    offset += 2; // zero attribute bytes
  }

  sphereTriangles(sides, rings, triangle);
  return bytes;
}

function sphereTriangles(sides, rings, triangle) {
  const bottom = [0, 0, 0], top = [0, 0, 40];
  let previous;
  for (let row = 1; row <= rings; row++) {
    const z = 40 * row / (rings + 1);
    const radius = Math.sqrt(z * (40 - z));
    // Offset by half a longitude per ring so the sides have no flat quad pairs.
    const ring = Array.from({ length: sides }, (_, i) => {
      const angle = (i + (row - 1) / 2) * 2 * Math.PI / sides;
      return [Math.fround(radius * Math.cos(angle)), Math.fround(radius * Math.sin(angle)), Math.fround(z)];
    });
    for (let i = 0; i < sides; i++) {
      const next = (i + 1) % sides;
      if (previous) {
        triangle(previous[i], previous[next], ring[i]);
        triangle(previous[next], ring[next], ring[i]);
      } else {
        triangle(bottom, ring[next], ring[i]);
      }
      if (row === rings) triangle(ring[i], ring[next], top);
    }
    previous = ring;
  }
}

export function makeFullDetailIndexed({ small = false } = {}) {
  const sides = small ? 32 : 800, rings = small ? 15 : 625;
  const V = new Float32Array(3 * (sides * rings + 2)), I = new Uint32Array(6 * sides * rings);
  const indices = new WeakMap();
  let next = 0, at = 0;
  const index = (p) => {
    let i = indices.get(p);
    if (i === undefined) {
      i = next++;
      indices.set(p, i);
      V.set(p, i * 3);
    }
    return i;
  };
  sphereTriangles(sides, rings, (a, b, c) => {
    I[at++] = index(a); I[at++] = index(b); I[at++] = index(c);
  });
  return { V, I };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [output, option] = process.argv.slice(2);
  if (!output || (option !== undefined && option !== "--small") || process.argv.length > 4) {
    throw new Error("Usage: node test/fixtures/full-detail-mesh.mjs output.stl [--small]");
  }
  writeFileSync(output, makeFullDetailStl({ small: option === "--small" }));
}
