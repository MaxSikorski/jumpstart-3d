// Inline SVG icons (stroke style) and shape tile drawings.
const S = (body, extra = "") => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" ${extra}>${body}</svg>`;

export const ICON = {
  customize: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1"/><circle cx="15" cy="6" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="17" cy="18" r="2"/></svg>`,
  flower: S('<circle cx="12" cy="8" r="2" fill="#f5c518" stroke="#b8860b"/><path d="M12 6c-1-3 2-4 2-1M14 8c3-1 4 2 1 2M12 10c1 3-2 4-2 1M10 8c-3 1-4-2-1-2" stroke="#d6336c"/><path d="M12 10v11M12 16c-2-2-4-2-5-1 2 2 4 2 5 1M12 18c2-2 4-2 5-1-2 2-4 2-5 1" stroke="#2f9e44"/>'),
  sketch: S('<rect x="3" y="3" width="18" height="18" rx="1" stroke-dasharray="2 2"/><path d="M7 16 12 7l5 9z"/>'),
  extrude: S('<path d="M5 17h10l4-3H9z" fill="#c9d8f2"/><path d="M5 17V9h10v8M15 9l4-3v8M5 9l4-3h10"/><path d="M12 3v4M10.5 4.5 12 3l1.5 1.5" stroke="#1f4fa8"/>'),
  revolve: S('<ellipse cx="12" cy="17" rx="7" ry="3"/><path d="M5 17V9M19 17V9"/><ellipse cx="12" cy="9" rx="7" ry="3"/><path d="M12 3v18" stroke-dasharray="2 2" stroke="#1f4fa8"/>'),
  fillet: S('<path d="M4 20V10a6 6 0 0 1 6-6h10"/><path d="M4 4h4M4 4v4" stroke-dasharray="1.5 2"/><path d="M8 8l-4-4" stroke="#1f4fa8"/>'),
  chamfer: S('<path d="M4 20V10l6-6h10"/><path d="M4 4h6M4 4v6" stroke-dasharray="1.5 2"/>'),
  jig: S('<path d="M3 18h18v-4H7V6H3z"/><path d="M11 14V9l3-3 3 3v5" stroke="#1f4fa8"/>'),
  rib: S('<path d="M3 17h18M3 17v-3h18v3"/><path d="M7 14V7l3 0v7M14 14l0-8 3 8" stroke="#1f4fa8"/>'),
  keyhole: S('<rect x="5" y="3" width="14" height="18" rx="2"/><circle cx="12" cy="15" r="3" stroke="#1f4fa8"/><path d="M10.6 12.4V7.5a1.4 1.4 0 0 1 2.8 0v4.9" stroke="#1f4fa8"/>'),
  hole: S('<path d="M3 9l9-4 9 4-9 4z"/><path d="M3 9v6l9 4 9-4V9"/><ellipse cx="12" cy="9" rx="3" ry="1.4" fill="#1f4fa8" stroke="#1f4fa8"/><path d="M9 9v5M15 9v5" stroke="#1f4fa8" stroke-dasharray="1.5 1.5"/>'),
  shell: S('<path d="M4 8v10h16V8"/><path d="M7 8v7h10V8"/><path d="M4 8h3M17 8h3"/>'),
  combine: S('<rect x="3" y="7" width="11" height="11" rx="1"/><circle cx="15" cy="10" r="6" fill="#c9d8f2" fill-opacity=".7"/>'),
  move: S('<path d="M12 3v18M3 12h18"/><path d="m9 6 3-3 3 3M9 18l3 3 3-3M6 9l-3 3 3 3M18 9l3 3-3 3"/>'),
  del: S('<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>'),
  box: S('<path d="M4 8l8-4 8 4-8 4z"/><path d="M4 8v8l8 4 8-4V8M12 12v8"/>'),
  cylinder: S('<ellipse cx="12" cy="6" rx="7" ry="2.6"/><path d="M5 6v12c0 1.4 3.1 2.6 7 2.6s7-1.2 7-2.6V6"/>'),
  sphere: S('<circle cx="12" cy="12" r="8"/><ellipse cx="12" cy="12" rx="8" ry="3"/>'),
  torus: S('<ellipse cx="12" cy="12" rx="9" ry="5"/><ellipse cx="12" cy="11.5" rx="3.5" ry="1.6"/>'),
  cone: S('<path d="M12 3 5 18M12 3l7 15"/><ellipse cx="12" cy="18" rx="7" ry="2.6"/>'),
  layerscape: S('<path d="M3 19h18"/><path d="M5 19V9l4-3 3 4 3-5 4 5v9" stroke="#2b62d9"/><path d="M8 19v-5l2-2 2 3v4M14 19v-4l2-2 2 2v4" stroke="#d8402a"/>'),
  helmet: S('<path d="M4 15c0-5 3.6-9.5 8-9.5s8 4.5 8 9.5v3.5h-4.5l-1-2h-5l-1 2H4z"/><path d="M6.5 11.5c2-1 9-1 11 0l-.8 3c-2.5-.8-6.9-.8-9.4 0z" stroke="#1f4fa8"/>'),
  cosforge: S('<path d="M7 3.5c1.2 1.3 3 2 5 2s3.8-.7 5-2l3.5 3-2.5 3.5-1.5-1V20.5h-9V9l-1.5 1L3.5 6.5z"/><path d="M9.5 12h5M12 9.5v5" stroke="#1f4fa8"/>'),
  flexigen: S('<rect x="2.5" y="9" width="5" height="6" rx="2"/><rect x="9.5" y="8" width="5" height="8" rx="2"/><rect x="16.5" y="9" width="5" height="6" rx="2"/><circle cx="8.5" cy="12" r="1" fill="currentColor"/><circle cx="15.5" cy="12" r="1" fill="currentColor"/>'),
  render: S('<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="12" cy="12" r="3.2"/><path d="M8.5 3.5h7"/><path d="M17.5 8.5h.01"/>'),
  appearance: S('<path d="M5 13.5 12.5 6l5.5 5.5L10.5 19z"/><path d="M12.5 6 10 3.5"/><path d="M18 11.5h1.2c.8 0 1.3.9.9 1.6l-.8 1.4"/><path d="M20 17.5c0 1-.7 1.8-1.5 1.8s-1.5-.8-1.5-1.8 1.5-3 1.5-3 1.5 2 1.5 3z" fill="currentColor"/>'),
  prism: S('<path d="M6 7l3-3h6l3 3-3 3H9zM6 7v10l3 3h6l3-3V7M9 10v10M15 10v10"/>'),
  pyramid: S('<path d="M12 3 4 17l8 4 8-4zM12 3v18"/>'),
  tube: S('<ellipse cx="12" cy="6" rx="7" ry="2.6"/><ellipse cx="12" cy="6" rx="3.5" ry="1.2"/><path d="M5 6v12c0 1.4 3.1 2.6 7 2.6s7-1.2 7-2.6V6"/>'),
  capsule: S('<rect x="3" y="7" width="18" height="10" rx="5"/><path d="M8 10h8"/>'),
  line: S('<path d="M5 19 19 5"/><circle cx="5" cy="19" r="1.6" fill="currentColor"/><circle cx="19" cy="5" r="1.6" fill="currentColor"/>'),
  rect: S('<rect x="4" y="6" width="16" height="12"/><circle cx="4" cy="18" r="1.5" fill="currentColor"/><circle cx="20" cy="6" r="1.5" fill="currentColor"/>'),
  spline: S('<path d="M3 17c3-9 6-11 9-6s6 4 9-5"/><circle cx="3" cy="17" r="1.4" fill="currentColor"/><circle cx="12" cy="11" r="1.4" fill="currentColor"/><circle cx="21" cy="6" r="1.4" fill="currentColor"/>'),
  puzzle: S('<path d="M4 4h6v2.2a1.8 1.8 0 1 0 3.6 0V4H20v6h-2.2a1.8 1.8 0 1 0 0 3.6H20V20h-6v-2.2a1.8 1.8 0 1 0-3.6 0V20H4v-6h2.2a1.8 1.8 0 1 0 0-3.6H4z"/>'),
  freehand: S('<path d="M3 18c2.5-.5 3-4 5-6s3.5 1.5 5.5 0 2-4 4-5"/><path d="m17 4 3 3-6.5 6.5-3.6.6.6-3.6z" stroke="#1f4fa8"/>'),
  router: S('<path d="M4 20c3-1 4-5 7-6s5 2 8-1" stroke="#1f4fa8" stroke-width="2.6"/><path d="M14 3v6M11 5h6M12.5 9h3l-.8 3h-1.4z"/>'),
  views3d: S('<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><path d="M14 9l4-3 4 3v7l-4 3-4-3z"/><path d="M14 9l4 3 4-3M18 12v7" stroke="#1f4fa8"/>'),
  svgfile: S('<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4"/><path d="M8.5 16.5c1.5-4 3-4 4-2s2.5 2 3-1.5" stroke="#1f4fa8"/>'),
  dxffile: S('<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4"/><path d="M9 17v-5h5M9 12l5 5" stroke="#1f4fa8"/>'),
  image: S('<rect x="3" y="5" width="18" height="14" rx="1.5"/><circle cx="8.5" cy="10" r="1.6"/><path d="m4 18 5-5 3 3 3-4 5 6" stroke="#1f4fa8"/>'),
  import: S('<path d="M12 3v11M7.5 9.5 12 14l4.5-4.5"/><path d="M4 15v4a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-4"/>'),
  rect3: S('<path d="M5 15 13 5l7 6-8 9z"/><circle cx="5" cy="15" r="1.5" fill="currentColor"/><circle cx="13" cy="5" r="1.5" fill="currentColor"/><circle cx="20" cy="11" r="1.5" fill="currentColor"/>'),
  rectc: S('<rect x="4" y="6" width="16" height="12"/><circle cx="12" cy="12" r="1.5" fill="currentColor"/><circle cx="20" cy="6" r="1.5" fill="currentColor"/>'),
  circle: S('<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="1.3" fill="currentColor"/><path d="M12 12h8" stroke-dasharray="1.5 1.5"/>'),
  arc3: S('<path d="M4 18a10 10 0 0 1 16 0"/><circle cx="4" cy="18" r="1.5" fill="currentColor"/><circle cx="20" cy="18" r="1.5" fill="currentColor"/><circle cx="12" cy="9.6" r="1.5" fill="currentColor"/>'),
  arcc: S('<path d="M20 12a8 8 0 0 0-8-8"/><path d="M12 12V4M12 12h8" stroke-dasharray="1.5 1.5"/><circle cx="12" cy="12" r="1.5" fill="currentColor"/>'),
  polygon: S('<path d="M12 3l8 5v8l-8 5-8-5V8z"/><circle cx="12" cy="12" r="1.3" fill="currentColor"/>'),
  gameboard: S('<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M3 15h18M9 3v18M15 3v18"/><circle cx="18" cy="18" r="1.6" fill="currentColor"/>'),
  bulb: S('<path d="M9 18h6M10 21h4"/><path d="M12 3a6 6 0 0 0-3.6 10.8c.7.6 1.1 1.4 1.1 2.2V17h5v-1c0-.8.4-1.6 1.1-2.2A6 6 0 0 0 12 3z"/>'),
  shapes: S('<path d="M8 20s-5-3.2-5-6.6A2.6 2.6 0 0 1 8 12a2.6 2.6 0 0 1 5 1.4C13 16.8 8 20 8 20z"/><path d="M16.5 3l1.4 3 3.1.4-2.3 2.1.6 3.1-2.8-1.5-2.8 1.5.6-3.1-2.3-2.1 3.1-.4z"/>'),
  offset: S('<path d="M4 20h16M4 20V11h16v9" /><path d="M4 11V7h16v4" stroke-dasharray="2 2"/><path d="M12 9V2M9.5 4.5 12 2l2.5 2.5" stroke="#1f4fa8"/>'),
  pin: S('<path d="M9 3h6l-1 7 3 3H7l3-3z"/><path d="M12 13v8"/>'),
  lock: S('<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>'),
  unlock: S('<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 7.5-2"/>'),
  magnet: S('<path d="M6 3v8a6 6 0 0 0 12 0V3"/><path d="M6 3h4v8a2 2 0 0 0 4 0V3h4" /><path d="M6 7h4M14 7h4"/>'),
  theme: S('<circle cx="12" cy="12" r="8"/><path d="M12 4a8 8 0 0 0 0 16z" fill="currentColor"/>'),
  keyboard: S('<rect x="2" y="6" width="20" height="12" rx="2"/><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 14h10"/>'),
  pattern: S('<rect x="3" y="3" width="5" height="5" rx="1"/><rect x="10" y="3" width="5" height="5" rx="1" stroke-dasharray="2 1.5"/><rect x="17" y="3" width="4" height="5" rx="1" stroke-dasharray="2 1.5"/><rect x="3" y="11" width="5" height="5" rx="1" stroke-dasharray="2 1.5"/><rect x="10" y="11" width="5" height="5" rx="1" stroke-dasharray="2 1.5"/><circle cx="12" cy="20" r="1.5" fill="currentColor"/>'),
  text: S('<path d="M5 6V4h14v2M12 4v16M9 20h6"/>'),
  point: S('<path d="M12 7v10M7 12h10"/><circle cx="12" cy="12" r="2.2" fill="currentColor"/>'),
  trim: S('<circle cx="6" cy="17" r="3"/><circle cx="18" cy="17" r="3"/><path d="M8 15 17 4M16 15 7 4"/>'),
  dim: S('<path d="M4 8v8M20 8v8M4 12h16"/><path d="m7 10-3 2 3 2M17 10l3 2-3 2"/>'),
  select: S('<path d="M5 3l14 8-6 2-3 6z"/>'),
  construction: S('<path d="M4 20 20 4" stroke-dasharray="3 2.5"/>'),
  finish: S('<circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/>'),
  copy: S('<rect x="8" y="8" width="12" height="12" rx="1.5"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/>'),
  paste: S('<rect x="5" y="4" width="14" height="17" rx="1.5"/><rect x="9" y="2.5" width="6" height="3" rx="1"/>'),
  duplicate: S('<rect x="9" y="9" width="11" height="11" rx="1.5"/><rect x="4" y="4" width="11" height="11" rx="1.5"/><path d="M14.5 12v5M12 14.5h5"/>'),
  group: S('<rect x="3" y="3" width="10" height="10" rx="1"/><rect x="11" y="11" width="10" height="10" rx="1"/><path d="M2 2h3M2 2v3M22 22h-3M22 22v-3"/>'),
  ungroup: S('<rect x="3" y="3" width="8" height="8" rx="1"/><rect x="13" y="13" width="8" height="8" rx="1"/>'),
  planeOffset: S('<path d="M3 16l6-4h12l-6 4z"/><path d="M3 10l6-4h12l-6 4z" fill="#f6c58a" fill-opacity=".5" stroke="#c9790c"/><path d="M12 14V9" stroke="#1f4fa8"/>'),
  planeAngle: S('<path d="M3 18l6-4h12l-6 4z"/><path d="M6 17 10 5h10l-4 12" fill="#f6c58a" fill-opacity=".5" stroke="#c9790c"/>'),
  planeMid: S('<path d="M3 19l6-3h12l-6 3z"/><path d="M3 6l6-3h12l-6 3z"/><path d="M3 12.5l6-3h12l-6 3z" fill="#f6c58a" fill-opacity=".5" stroke="#c9790c"/>'),
  joint: S('<circle cx="8" cy="15" r="4"/><circle cx="8" cy="15" r="1.2" fill="currentColor"/><path d="M11 12.5 19 5"/><path d="M16 4.5 20 4l-.5 4" stroke="#1f4fa8"/><path d="M3 21h10"/>'),
  drive: S('<circle cx="12" cy="12" r="8"/><path d="M12 12l4-5" stroke="#1f4fa8"/><path d="M10 4.5a8 8 0 0 1 9 4" stroke="#1f4fa8" stroke-dasharray="2 1.6"/><circle cx="12" cy="12" r="1.3" fill="currentColor"/>'),
  motion: S('<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M10 9v6l5-3z" fill="#1f4fa8" stroke="#1f4fa8"/>'),
  stress: S('<path d="M4 18h16"/><path d="M6 18V9l6-3 6 3v9"/><path d="M6 12h12" stroke="#d9534f"/><path d="M6 15h12" stroke="#e8a317"/><path d="M12 2v3M10 3.5 12 5l2-1.5" stroke="#1f4fa8"/>'),
  printer3d: S('<path d="M4 4h16v4H4z"/><path d="M12 8v3"/><path d="M10.5 11h3l-1.5 2z" fill="currentColor"/><path d="M5 20h14"/><path d="M8 20v-3h8v3" stroke="#1f4fa8"/><path d="M8 17.5h8M8 18.7h8" stroke="#1f4fa8" stroke-width="1"/>'),
  clearSim: S('<circle cx="12" cy="12" r="8"/><path d="M8 8l8 8M16 8l-8 8"/>'),
  sweep: S('<path d="M4 19c4 0 5-3 7-7s4-7 9-7" stroke="#1f4fa8" stroke-dasharray="2 1.6"/><ellipse cx="5" cy="17" rx="2" ry="3.2"/><path d="M5 13.8c4 0 5-3 7-6.8s4-5 7.5-5.4M5 20.2c4.5 0 6-3.2 8-7s3.4-5.8 7-6"/>'),
  floorPlanner: S('<rect x="3" y="3" width="18" height="18" rx="1.5"/><path d="M3 12h7v9M10 12V3M14 3v6h7M14 15h3" stroke="#1f4fa8"/><path d="M6 6h1M6 8h1" stroke-width="2.4"/>'),
  gear: S('<path d="M12 2.5l1.3 2.4 2.6-.8.4 2.7 2.7.4-.8 2.6 2.4 1.3-2.4 1.3.8 2.6-2.7.4-.4 2.7-2.6-.8L12 21.5l-1.3-2.4-2.6.8-.4-2.7-2.7-.4.8-2.6L3.4 12l2.4-1.3L5 8.1l2.7-.4.4-2.7 2.6.8z"/><circle cx="12" cy="12" r="3" stroke="#1f4fa8"/>'),
  hinge: S('<path d="M3 7h7v10H3zM14 7h7v10h-7z"/><path d="M10 9h4M10 15h4" stroke="#1f4fa8" stroke-width="2.4"/><circle cx="12" cy="12" r="1.3" fill="#1f4fa8" stroke="none"/>'),
  thread: S('<path d="M8 3h8v18H8z"/><path d="M8 6l8-2M8 10l8-2M8 14l8-2M8 18l8-2" stroke="#1f4fa8"/>'),
  tag: S('<path d="M3 7.5A2.5 2.5 0 0 1 5.5 5h13A2.5 2.5 0 0 1 21 7.5v9a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 16.5z"/><circle cx="6.5" cy="12" r="1.3"/><path d="M10 10.5h7.5M10 13.5h5" stroke="#1f4fa8"/>'), // jumpstart-3d: name plates
  knurl: S('<rect x="6" y="3" width="12" height="18" rx="1.5"/><path d="M9 3v18M12 3v18M15 3v18" stroke="#1f4fa8"/>'), // jumpstart-3d: knurl
  spring: S('<path d="M7 4h10M7 20h10M8 4c6 1 6 3 0 4s-6 3 0 4 6 3 0 4-6 3 0 4" stroke="#1f4fa8"/>'), // jumpstart-3d: spring
  texture: S('<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9l6-6M3 15 15 3M3 21 21 3M9 21l12-12M15 21l6-6" stroke="#1f4fa8" stroke-width="1.3"/>'),
  scale: S('<rect x="3" y="11" width="10" height="10" rx="1"/><path d="M13 11V5h6v6h-6" stroke-dasharray="2 1.6"/><path d="M14 10l6-6M16 4h4v4" stroke="#1f4fa8"/>'),
  align: S('<path d="M4 3v18"/><rect x="7" y="5" width="12" height="5" rx="1"/><rect x="7" y="14" width="7" height="5" rx="1"/>'),
  splitBody: S('<path d="M4 9l8-4 8 4v7l-8 4-8-4z"/><path d="M3 13.5 21 10.5" stroke="#d9534f" stroke-dasharray="2 1.6"/>'),
  smartRemove: S('<path d="M4 15l6-6h10v9H4z"/><circle cx="12" cy="13" r="2.2" stroke="#d9534f" stroke-dasharray="1.6 1.2"/><path d="M15 4l1 2 2 1-2 1-1 2-1-2-2-1 2-1z" fill="currentColor" stroke="none"/>'),
  splitFace: S('<rect x="4" y="5" width="16" height="14" rx="1"/><path d="M12 5v14" stroke="#d9534f" stroke-dasharray="2 1.6"/>'),
  loft: S('<rect x="5" y="16" width="14" height="5" rx="1" transform="skewX(-20) translate(5 0)"/><circle cx="12" cy="5" r="2.6"/><path d="M9.4 5.5 7 16M14.6 5.5 17 16"/>'),
  mirror: S('<path d="M12 3v18" stroke-dasharray="2 2"/><path d="M9 6 3 18h6zM15 6l6 12h-6z"/>'),
  holeToggle: S('<rect x="4" y="4" width="16" height="16" rx="2" stroke-dasharray="3 2"/>'),
  drop: S('<path d="M12 4v11M7 10l5 5 5-5M4 20h16"/>'),
  isolate: S('<circle cx="12" cy="12" r="3.2" fill="currentColor" stroke="none"/><path d="M12 2.5v4M12 17.5v4M2.5 12h4M17.5 12h4"/><circle cx="12" cy="12" r="7.5" stroke-dasharray="2.2 2"/>'),
  chevron: S('<path d="M9 6l6 6-6 6"/>'),
  eye: S('<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>'),
  eyeOff: S('<path d="M3 3l18 18M10.6 5.1A10 10 0 0 1 12 5c6.4 0 10 7 10 7a17 17 0 0 1-3.2 4M6.6 6.6A17 17 0 0 0 2 12s3.6 7 10 7a9.6 9.6 0 0 0 5.4-1.6"/>'),
  close: S('<path d="M6 6l12 12M18 6 6 18"/>'),
  body: S('<path d="M4 8l8-4 8 4-8 4z"/><path d="M4 8v8l8 4 8-4V8"/>'),
  combineIcon: S('<rect x="3" y="7" width="11" height="11" rx="1"/><circle cx="15" cy="10" r="6"/>'),
  neon: S('<path d="M4 15c0-4 2-7 4-7s2 4 0 6M10 8v8l4-8v8" stroke="#ff2bd6"/><path d="M16 16c3 0 4-2 4-4s-1-4-3-4" stroke="#00b8d4"/><path d="M3 19h18" />'),
  stainedglass: S('<path d="M12 3 4 8v8l8 5 8-5V8z"/><path d="M12 3v18M4 8l16 8M20 8 4 16"/><path d="M8.5 6 8 18.5" stroke="#1f4fa8"/>'),
  chipcarve: S('<path d="M3 21l7.5-7.5"/><path d="M10.5 13.5l7-9.5 2.5 2.5-9.5 7z"/><path d="M14 21l3-5 3 5z" stroke="#1f4fa8"/><path d="M17 16v2.6" stroke="#1f4fa8"/>'),
  lathe: S('<path d="M1.5 12h3M19.5 12h3"/><path d="M4.5 8.5c3 0 3.5 2 6 2s3-2.5 5.5-2.5c2 0 3.5.8 3.5.8v6.4s-1.5.8-3.5.8c-2.5 0-3-2.5-5.5-2.5s-3 2-6 2z"/><path d="M12 22l2.5-6.5" stroke="#1f4fa8" stroke-width="2.2"/>'),
  cam: S('<path d="M9 3h6v5H9z"/><path d="M11 8v6l1 2 1-2V8" stroke="#1f4fa8"/><path d="M3 21h18M5 18h14v3H5z"/><path d="M7 18c1-1.5 3-2 5-2s4 .5 5 2" stroke="#1f4fa8"/>'),
  archWall: S('<path d="M3 20V9h6v11M9 13h12v7H9"/><path d="M3 12h6M3 15.5h6M9 16.5h12" stroke="#1f4fa8"/>'),
  archRoom: S('<rect x="3.5" y="4.5" width="17" height="15" rx=".5"/><rect x="6" y="7" width="12" height="10" stroke="#1f4fa8"/>'),
  archRaise: S('<path d="M4 20h16"/><path d="M6 20v-9h12v9" stroke="#1f4fa8"/><path d="M12 9V3M9.5 5.5 12 3l2.5 2.5"/>'),
  archDoor: S('<path d="M5 21V3h12v18"/><path d="M3 21h18"/><circle cx="14" cy="12.5" r="1" fill="currentColor"/><path d="M8 6h6v4H8z" stroke="#1f4fa8"/>'),
  archWindow: S('<rect x="4" y="4" width="16" height="14" rx="1"/><path d="M12 4v14M4 11h16" stroke="#1f4fa8"/><path d="M3 20h18"/>'),
  archRoof: S('<path d="M2 12 12 4l10 8" stroke="#a85b48"/><path d="M5 10v10h14V10"/><path d="M16 6V3.5h2.5v4.5"/>'),
  archFloor: S('<path d="M2 15 12 10l10 5-10 5z" stroke="#1f4fa8"/><path d="M2 15v2.5l10 5 10-5V15"/>'),
  archPlan: S('<path d="M3 3h18v18H3z"/><path d="M3 10h8v11M11 14h10M15 3v7" stroke="#1f4fa8"/>'),
  archCamera: S('<path d="M3 8h4l2-3h6l2 3h4v11H3z"/><circle cx="12" cy="13" r="3.5" stroke="#1f4fa8"/>'),
  archXray: S('<path d="M4 20V8l8-5 8 5v12z" stroke-dasharray="2.5 2.5"/><path d="M10 20v-6h4v6" stroke="#1f4fa8"/>'),
  archHole: S('<path d="M2 14 12 9l10 5-10 5z"/><path d="M8 14l4-2 4 2-4 2z" fill="#e8a317" stroke="#b07a0c"/>'),
  archStairs: S('<path d="M3 20h4v-4h4v-4h4V8h4V4h2" stroke="#1f4fa8"/><path d="M3 20h18V4"/>'),
  archRail: S('<path d="M3 7h18" stroke="#1f4fa8"/><path d="M4 7v13M20 7v13M8 7v12M12 7v12M16 7v12M3 18h18"/>'),
  archPorch: S('<path d="M2 10 12 5l10 5" stroke="#1f4fa8"/><path d="M4 10v8M20 10v8M12 10v8M3 18h18v3H3z"/>'),
  archFurn: S('<path d="M5 11V8.5A2.5 2.5 0 0 1 7.5 6h9A2.5 2.5 0 0 1 19 8.5V11"/><path d="M3.5 11.5a1.5 1.5 0 0 1 3 0V13h11v-1.5a1.5 1.5 0 0 1 3 0V17h-17z" stroke="#1f4fa8"/><path d="M5.5 17v2M18.5 17v2"/>'),
  archLand: S('<path d="M2 18c3-5 5-7 8-4s5 1 7-1 4-1 5 1v6H2z"/><path d="M5 20c2-1 4-1 6 0s4 1 6 0" stroke="#3d8fd6"/><circle cx="17" cy="6" r="2.5" stroke="#4c8c39"/><path d="M17 8.5V12" stroke="#6b4a2b"/>'),
  archSim: S('<path d="M7 13a4 4 0 0 1 .5-8 5 5 0 0 1 9.5 1.5A3.3 3.3 0 0 1 17 13z"/><path d="M8 15.5l-1 2.5M12 15.5l-1 2.5M16 15.5l-1 2.5" stroke="#3d8fd6"/><path d="M3 21c2-1.3 4-1.3 6 0s4 1.3 6 0 4-1.3 6 0" stroke="#3d8fd6"/>'),
  archFinish: S('<rect x="3" y="4" width="18" height="16" rx="1"/><path d="M3 9h18M3 14h18M9 4v5M15 9v5M9 14v6" stroke="#a85b48"/>'),
  archPlanDoc: S('<path d="M6 3h9l4 4v14H6z"/><path d="M15 3v4h4"/><path d="M9 11h7v6H9zM12 11v3" stroke="#1f4fa8"/>'),
  archExport: S('<path d="M4 15v5h16v-5"/><path d="M12 3v12M8 11l4 4 4-4" stroke="#1f4fa8"/>'),
  archSend: S('<path d="M3 13 12 6l9 7"/><path d="M6 11v8h7"/><path d="M15 17h6M18.5 14.5 21 17l-2.5 2.5" stroke="#1f4fa8"/>'),
  // jumpstart-3d: fill openings. a square plate with one hole drawn dashed (the hole being made solid)
  fillOpen: S('<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="12" cy="12" r="4.5" stroke="#1f4fa8" stroke-dasharray="2.2 2.2"/>'),
  honeycomb: S('<circle cx="12" cy="12" r="9.5"/><path d="M12 2.5v4M12 17.5v4M7.5 9.5 12 6.5l4.5 3v5L12 17.5l-4.5-3z M7.5 9.5 3.5 7.5M16.5 9.5l4-2M7.5 14.5l-4 2M16.5 14.5l4 2" stroke="#b8860b"/>'),
  facePattern: S('<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M8 6.5l2 1.2v2.3l-2 1.2-2-1.2V7.7z M16 6.5l2 1.2v2.3l-2 1.2-2-1.2V7.7z M12 13l2 1.2v2.3l-2 1.2-2-1.2v-2.3z" stroke="#1f4fa8"/>'),
  voxel: S('<path d="M4 9l4-2 4 2-4 2z M4 9v5l4 2v-5 M12 9v5l-4 2"/><path d="M12 9l4-2 4 2-4 2z M12 9v5l4 2v-5 M20 9v5l-4 2" stroke="#1f4fa8"/><path d="M8 7V3l4-1 4 1v4"/>'),
  marble: S('<path d="M3 6h11a3.5 3.5 0 0 1 0 7H9a3.5 3.5 0 0 0 0 7h12"/><circle cx="17" cy="9.5" r="2" fill="#e8453c" stroke="#e8453c"/><path d="M5 6v14" stroke="#1f4fa8"/>'),
  bricks: S('<rect x="3" y="13" width="18" height="7" rx="1"/><rect x="7" y="6" width="10" height="7" rx="1" stroke="#1f4fa8"/><path d="M6 13v-1.6h3V13M15 13v-1.6h3V13M9 6V4.4h2V6M13 6V4.4h2V6"/>'),
  pipe: S('<path d="M4 20V11a7 7 0 0 1 7-7h9" stroke-width="5.5" stroke="#1f4fa8" opacity=".25"/><path d="M4 20V11a7 7 0 0 1 7-7h9"/><ellipse cx="4" cy="20" rx="2.6" ry="1"/><ellipse cx="20" cy="4" rx="1" ry="2.6"/>'),
  coil: S('<path d="M6 19c0 1.2 2.7 2 6 2s6-.8 6-2-2.7-2-6-2-6-.8-6-2 2.7-2 6-2 6-.8 6-2-2.7-2-6-2-6-.8-6-2 2.7-2 6-2 6 .8 6 2"/><path d="M12 3v18" stroke="#1f4fa8" stroke-dasharray="1.5 2"/>'),
  constraints: S('<path d="M4 20 20 4" /><path d="M4 4v16h16" stroke="#1f4fa8"/><circle cx="12" cy="12" r="2" fill="currentColor"/>'),
  cCoincident: S('<path d="M3 19 13 9"/><path d="M11 21 21 11" stroke="#1f4fa8"/><circle cx="12" cy="10" r="2.6" fill="currentColor"/>'),
  cHorizontal: S('<path d="M3 12h18"/><circle cx="3.5" cy="12" r="1.6" fill="currentColor"/><circle cx="20.5" cy="12" r="1.6" fill="currentColor"/><path d="M9 6h6M12 6v12" stroke="#1f4fa8" stroke-width="1.4"/>'),
  cVertical: S('<path d="M12 3v18"/><circle cx="12" cy="3.5" r="1.6" fill="currentColor"/><circle cx="12" cy="20.5" r="1.6" fill="currentColor"/><path d="M6 8l3 8 3-8" stroke="#1f4fa8" stroke-width="1.4" fill="none" transform="translate(6 0)"/>'),
  cParallel: S('<path d="M4 18 16 4"/><path d="M9 20 21 6" stroke="#1f4fa8"/>'),
  cPerpendicular: S('<path d="M4 20h16"/><path d="M12 20V4" stroke="#1f4fa8"/><path d="M12 16h4v4" stroke-width="1.3"/>'),
  cTangent: S('<circle cx="11" cy="13" r="6"/><path d="M3 7h18" stroke="#1f4fa8"/>'),
  cConcentric: S('<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="4" stroke="#1f4fa8"/><circle cx="12" cy="12" r="1" fill="currentColor"/>'),
  cMidpoint: S('<path d="M3 17h18"/><path d="M12 8.5 15.5 14h-7z" fill="#1f4fa8" stroke="#1f4fa8" stroke-linejoin="round"/><path d="M3 15v4M21 15v4" stroke-width="1.3"/>'),
  cEqual: S('<path d="M4 9h16M4 15h16" stroke="#1f4fa8"/><path d="M4 5v8M20 5v8" stroke-width="1.3" transform="translate(0 2)"/>'),
  features: S('<path d="M5 19c0-6 3-11 7-11s7 5 7 11"/><path d="M12 8V3M9.5 5.5 12 3l2.5 2.5" stroke="#1f4fa8"/><path d="M3 19h18"/>'),
  copy2: S('<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M4 16V6a2 2 0 0 1 2-2h10"/>'),
  paste2: S('<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4V2.5h6V4" /><path d="M9 11h6M9 15h4" stroke="#1f4fa8"/>'),
  printsim: S('<path d="M4 4h16v4H4z"/><path d="M12 8v3"/><path d="M10.5 11h3l-1.5 2z" fill="currentColor"/><path d="M5 20h14"/><path d="M8 20v-3h8v3" stroke="#1f4fa8"/><circle cx="18.5" cy="14.5" r="3" stroke="#1f4fa8"/><path d="M17.7 13.4v2.2l1.8-1.1z" fill="#1f4fa8" stroke="none"/>'),
  emboss: S('<path d="M3 19h18" /><path d="M6 16 11 4h2l5 12" /><path d="M8.5 11h7" /><path d="M4 21.5h16" stroke="#1f4fa8" stroke-dasharray="2 1.5"/>'),
  xray: S('<path d="M4 8 12 4l8 4v8l-8 4-8-4z" stroke-dasharray="2.2 1.8"/><circle cx="12" cy="12" r="3.2" stroke="#1f4fa8" stroke-width="2"/><path d="M12 12 4 8M12 12v8M12 12l8-4" stroke-width="1" opacity=".55"/>'),
  section: S('<path d="M4 8.5 12 4l8 4.5v7L12 20l-8-4.5z"/><path d="M12 4v16" stroke="#1f4fa8" stroke-width="2.2"/><path d="M12 8.2 16 10.4M12 12l4 2.2M12 15.8l4 2.2" stroke="#1f4fa8" stroke-width="1.2"/>'),
  ruler: S('<path d="M3 21V5h4v12h14v4z"/><path d="M3 9h2M3 13h2M7 19v-2M11 19v-2M15 19v-2M19 19v-2" stroke="#1f4fa8"/>'),
  trophy: S('<path d="M7 4h10v4a5 5 0 0 1-10 0z" stroke="#c99a10"/><path d="M7 6H4.5a2.5 2.5 0 0 0 2.6 3M17 6h2.5a2.5 2.5 0 0 1-2.6 3" stroke="#c99a10"/><path d="M12 13v3M9 16h6v2H9zM7 21h10l-1-3H8z"/>'),
  dowel: S('<circle cx="12" cy="12" r="3" stroke="#c4622d"/><path d="M14.5 10.5L20 5M9.5 10.5L4 5M12 15v6M14.6 13.5l6 3"/><path d="M18.5 3.5l3 3M2.5 6.5l3-3M10 21h4M20 15l1.5 2.6"/>'),
  scan: S('<path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3"/><path d="M12 7l4.5 2.5v5L12 17l-4.5-2.5v-5z" stroke="#1f4fa8"/><path d="M7.5 9.5L12 12l4.5-2.5M12 12v5" stroke="#1f4fa8"/>'),
  bender: S('<path d="M3 18h7a5 5 0 0 0 5-5V4" stroke-width="2.6" stroke="#ff7a1a"/><path d="M3 21h7a8 8 0 0 0 8-8V4"/><path d="M18 8l2-2 2 2" stroke="#1f4fa8"/>'),
  measure: S('<path d="M3 16.5 16.5 3 21 7.5 7.5 21z"/><path d="M7 13l2 2M10 10l1.5 1.5M13 7l2 2M16 4l1.5 1.5" stroke="#1f4fa8"/>'),
  prim: S('<path d="M4 8l8-4 8 4-8 4z"/><path d="M4 8v8l8 4 8-4V8M12 12v8"/>'),
};

// isometric-ish tile drawings for the beginner shape panel
const T = (body, fill = "#e4572e") => `<svg viewBox="0 0 48 42" aria-hidden="true"><g fill="${fill}" stroke="#2b333d" stroke-width="1" stroke-linejoin="round">${body}</g></svg>`;
const shade = (c, k) => {
  const n = parseInt(c.slice(1), 16);
  const f = (v) => Math.max(0, Math.min(255, Math.round(v * k)));
  return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`;
};
function tile(kind, c) {
  const L = shade(c, 1.12), D = shade(c, 0.78);
  switch (kind) {
    case "box": return T(`<path d="M8 14 24 7l16 7-16 7z" fill="${L}"/><path d="M8 14v15l16 8V21z" fill="${c}"/><path d="M40 14v15l-16 8V21z" fill="${D}"/>`);
    case "cylinder": return T(`<path d="M9 11v19c0 3 7 5.5 15 5.5s15-2.5 15-5.5V11" fill="${c}"/><ellipse cx="24" cy="11" rx="15" ry="5.5" fill="${L}"/>`);
    case "sphere": return T(`<circle cx="24" cy="21" r="16" fill="${c}"/><ellipse cx="19" cy="15" rx="6" ry="4" fill="${L}" stroke="none" opacity=".8"/>`);
    case "cone": return T(`<path d="M24 4 9 31c0 3 7 5.5 15 5.5S39 34 39 31z" fill="${c}"/><path d="M24 4 39 31c0 3-7 5.5-15 5.5" fill="${D}" stroke="none" opacity=".45"/>`);
    case "pyramid": return T(`<path d="M24 4 8 27l16 9z" fill="${c}"/><path d="M24 4l16 23-16 9z" fill="${D}"/>`);
    case "wedge": return T(`<path d="M8 14 24 21v16L8 29z" fill="${c}"/><path d="M8 14l16 7 16-7-16-7z" fill="${L}" opacity="0"/><path d="M24 21 40 29v0l-16 8z" fill="${D}"/><path d="M8 14l16 7 16 8-16-7z" fill="${L}"/>`);
    case "torus": return T(`<ellipse cx="24" cy="23" rx="18" ry="10" fill="${c}"/><ellipse cx="24" cy="21" rx="7" ry="3.3" fill="#f7f8fa"/>`);
    case "tube": return T(`<path d="M9 11v19c0 3 7 5.5 15 5.5s15-2.5 15-5.5V11" fill="${c}"/><ellipse cx="24" cy="11" rx="15" ry="5.5" fill="${L}"/><ellipse cx="24" cy="11" rx="9" ry="3.2" fill="${D}"/>`);
    case "hemisphere": return T(`<path d="M8 26a16 16 0 0 1 32 0c0 3-7 5.5-16 5.5S8 29 8 26z" fill="${c}"/><ellipse cx="24" cy="26" rx="16" ry="5.5" fill="${D}" opacity=".35"/>`);
    case "prism": return T(`<path d="M10 12l7-5h14l7 5v17l-7 5H17l-7-5z" fill="${c}"/><path d="M10 12l7 4h14l7-4-7-5H17z" fill="${L}"/><path d="M17 16v18M31 16v18" fill="none"/>`);
    case "text": return T(`<path d="M7 8h20v6h-6v20h-8V14H7z" fill="${D}" transform="translate(3 2)"/><path d="M7 8h20v6h-6v20h-8V14H7z" fill="${c}"/><path d="M30 34l5-15 5 15h-3l-1-4h-2l-1 4z" fill="${c}"/>`);
    case "star": return T(`<path d="M24 5l5 10.5 11.5 1.5-8.4 8 2.1 11.5L24 31l-10.2 5.5 2.1-11.5-8.4-8L19 15.5z" fill="${c}"/><path d="M24 31v6l-10.2 5.5" fill="none" stroke="none"/>`);
    case "heart": return T(`<path d="M24 37C14 30 7 24 7 16.5 7 11 11 7.5 15.5 7.5c3.6 0 6.5 2.2 8.5 5 2-2.8 4.9-5 8.5-5C37 7.5 41 11 41 16.5 41 24 34 30 24 37z" fill="${c}"/><path d="M14 13c1.5-2 4-2.4 5.5-1.5" fill="none" stroke="${L}" stroke-width="2.2" stroke-linecap="round"/>`);
    case "roof": return T(`<path d="M8 29 L16.0 15.25 L32.0 8.25 L24 22z" fill="${D}"/><path d="M24 36 L40 29 L32.0 8.25 L16.0 15.25z" fill="${L}"/><path d="M8 29 L24 36 L16.0 15.25z" fill="${c}"/>`);
    case "roundroof": return T(`<path d="M8.0 29.0 L8.15 26.14 L8.61 23.53 L9.35 21.26 L10.34 19.42 L11.56 18.08 L12.94 17.3 L28.94 10.3 L30.44 10.11 L32.0 10.5 L33.56 11.47 L35.06 12.98 L36.44 14.97 L37.66 17.37 L38.65 20.08 L39.39 22.99 L39.85 26.01 L40.0 29.0 L24.0 36.0z" fill="${L}"/><path d="M24.0 36.0 L23.85 33.01 L23.39 29.99 L22.65 27.08 L21.66 24.37 L20.44 21.97 L19.06 19.98 L17.56 18.47 L16.0 17.5 L14.44 17.11 L12.94 17.3 L11.56 18.08 L10.34 19.42 L9.35 21.26 L8.61 23.53 L8.15 26.14 L8.0 29.0z" fill="${c}"/>`);
    case "paraboloid": return T(`<path d="M8 32C12 14 18 5 24 5s12 9 16 27c0 3-7 5-16 5S8 35 8 32z" fill="${c}"/><ellipse cx="24" cy="32" rx="16" ry="5" fill="${D}" opacity=".35"/>`);
    case "gem": return T(`<path d="M24 4 8 16l4 14 12 8 12-8 4-14z" fill="${c}"/><path d="M24 4l-8 13h16zM16 17 8 16l4 14 4-13zM32 17l8-1-4 14-4-13z" fill="${L}"/><path d="M16 17l8 21 8-21z" fill="${D}"/>`);
    case "spring": return T(`<g fill="none" stroke="${c}" stroke-width="3.2" stroke-linecap="round"><path d="M10 34c0 2.4 6 4 14 4s14-1.6 14-4-6-4-14-4-14-1.6-14-4 6-4 14-4 14-1.6 14-4-6-4-14-4-14-1.6-14-4 6-4 14-4 14 1.6 14 4"/></g><g fill="none" stroke="#2b333d" stroke-width=".8" opacity=".55"><path d="M10 34c0 2.4 6 4 14 4s14-1.6 14-4M10 26c0 2.4 6 4 14 4M38 22c0-2.4-6-4-14-4"/></g>`);
    case "capsule": return T(`<path d="M14 13h20a10 10 0 0 1 0 20H14a10 10 0 0 1 0-20z" fill="${c}"/><path d="M14 15h20a7 4 0 0 1 0 6H14a7 4 0 0 1 0-6z" fill="${L}" stroke="none" opacity=".75"/>`);
    case "arrow": return T(`<path d="M5 20h22v-8l16 12-16 12v-8H5z" fill="${D}" transform="translate(0 3)"/><path d="M5 18h22v-8l16 12-16 12v-8H5z" fill="${c}"/>`);
    default: return T("");
  }
}
export function shapeTile(kind, color, hole = false) {
  if (hole) {
    const svg = tile(kind, "#c9d0d8");
    return svg.replace('stroke="#2b333d"', 'stroke="#6b7682" stroke-dasharray="2 1.5"');
  }
  return tile(kind, color);
}
