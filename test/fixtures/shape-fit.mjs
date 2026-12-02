export function denseBox() {
  const vertices = [];
  const triangles = [];
  const n = 40;
  const faces = [
    (a, b) => [b, a, 0], (a, b) => [a, b, 30],
    (a, b) => [a, -10, b], (a, b) => [a, 10, 30 - b],
    (a, b) => [-10, a, 30 - b], (a, b) => [10, a, b],
  ];
  for (let side = 0; side < faces.length; side++) {
    const start = vertices.length / 3;
    for (let i = 0; i <= n; i++) {
      const a = -10 + 20 * i / n;
      for (let j = 0; j <= n; j++) {
        const b = side < 2 ? -10 + 20 * j / n : 30 * j / n;
        vertices.push(...faces[side](a, b));
      }
    }
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) {
        const a = start + i * (n + 1) + j;
        const b = a + n + 1;
        triangles.push(a, b, a + 1, b, b + 1, a + 1);
      }
    }
  }
  // Add 800 triangles without changing any shared face boundaries.
  for (let i = 0; i < 400 * 3; i += 3) {
    const [a, b, c] = triangles.slice(i, i + 3);
    const center = vertices.length / 3;
    for (let j = 0; j < 3; j++) vertices.push((vertices[3 * a + j] + vertices[3 * b + j] + vertices[3 * c + j]) / 3);
    triangles[i + 2] = center;
    triangles.push(b, c, center, c, a, center);
  }
  return { vertices, triangles };
}
