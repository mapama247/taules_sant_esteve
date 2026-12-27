(() => {
  'use strict';

  /* ------------------------------------------------------------------
   * Configuration. All lengths are in centimetres.
   * Room coordinates: origin at the top-left inside corner of the room
   * (the corner next to the "Distribuidor" opening), x to the right,
   * y down towards the window, same orientation as the paper plan.
   * ------------------------------------------------------------------ */
  const DEFAULTS = {
    tableL: 180,       // table length
    tableW: 74,        // table width
    seatsLong: 3,      // people per long side
    seatsShort: 1,     // people per short side
    margin: 45,        // walkway along the walls: tables and chairs must stay out of it (while shown)
    chairSize: 34,     // size of the square chair drawn on the plan
    showChairs: true,
    furnW: 60,         // default size of a new custom furniture piece
    furnL: 60,
    rtN: 12,           // a new round table: people around it
    rtCP: 60,          // and cm of edge per person (the diameter follows)
    ctL: 160,          // default size and seats of a new custom table
    ctW: 80,
    ctSL: 3,
    ctSS: 2,
    showMargin: false, // draw the red walkway band (always starts off)
    showDoorL: true,   // draw the left door's yellow swing zone (and keep it clear)
    showDoorR: false,  // the right door: usually left wide open, so off
    roomW: 410,        // inside width (left wall to right wall), measured
    roomL: 695,        // inside length (top wall to window wall), measured
    nicheW: 70,        // depth of the fireplace + built-in shelves on the right wall
    nicheFrom: 370,    // where that block starts, measured from the top wall (135 cm below the right door)
  };

  // Openings, measured along the wall from the top (left/right walls) or left (top/bottom).
  // Each door swings into the room; its leaf is as wide as the opening.
  // Both are hinged at the end nearest the top wall ('from'); that never changes.
  const DOORS = [
    { wall: 'left', from: 35, to: 120, label: 'al rebedor' }, // 35 cm below the top wall, 85 cm wide
    { wall: 'right', from: 150, to: 235, label: 'al passadís' },
  ];
  const WINDOWS = [
    { wall: 'bottom', from: 35, to: 295 },  // 260 cm wide: 35 cm from the left wall, 45 cm from the fireplace
    { wall: 'left', from: 445, to: 660 },   // onto the terrace: 215 cm long, 35 cm above the bottom wall
  ];

  // What a first-time visitor finds in the room: the furniture that is
  // usually there. It can be moved or deleted like any other element.
  const DEFAULT_LAYOUT = [
    { kind: 'f', nm: 'TV', w: 120, h: 60, rot: 1, x: 345, y: 245 }, // TV cabinet: against the right wall, above the fireplace
    { kind: 'f', nm: 'Bufet', w: 160, h: 45, rot: 0, x: 140, y: 6 }, // along the top wall, its right end at 3 m
    { kind: 'f', nm: 'Tocadiscos', w: 75, h: 37.5, rot: 0, x: 328, y: 8 }, // in the top right corner, as in layouts/4pers-default.json
  ];

  // The tables and furniture of the house, ready to add without measuring.
  // nm is the name shown on the plan. Tables go in lengthwise, like the IKEA one.
  const PRESETS = {
    menjador: { nm: 'Menjador', rot: 1, tl: 160, tw: 78.5, sl: 3, ss: 1 },
    cuina: { nm: 'Cuina', rot: 1, tl: 120, tw: 80, sl: 2, ss: 1 },
    terrassa: { nm: 'Terrassa', rot: 1, tl: 230, tw: 100, sl: 4, ss: 1 },
    sofa: { kind: 'f', nm: 'Sofà', w: 215, h: 95, rot: 0 },
    centre: { kind: 'f', nm: 'Taula centre', w: 93, h: 93, rot: 0 },
    tocadiscos: { kind: 'f', nm: 'Tocadiscos', w: 75, h: 37.5, rot: 0 },
    tv: { kind: 'f', nm: 'TV', w: 120, h: 60, rot: 0 },
    bufet: { kind: 'f', nm: 'Bufet', w: 160, h: 45, rot: 0 },
  };
  // Layouts saved before elements had names: the two usual pieces get theirs back.
  const LEGACY_NAMES = [{ w: 120, h: 60, nm: 'TV' }, { w: 160, h: 45, nm: 'Bufet' }];

  const GRID = 5;            // search step when looking for a free spot
  const PAD = 38;            // svg padding above and below the room (room for the rulers)
  const PADX = 70;           // padding at the sides, wide enough for the wall measurements
  const DIM_OFF = 30;        // how far outside the wall the measurement chains run
  const WALL = 15;           // drawn wall thickness
  const LS_STATE = 'taules.state.v1';
  const LS_LAYOUTS = 'taules.layouts.v1';

  /* ------------------------------------------------------------------ */

  let S = { ...DEFAULTS };
  let tables = [];
  let nextId = 1;
  let sel = new Set();   // ids of the selected tables
  let undoStack = [];
  let redoStack = [];
  let drag = null;       // active table drag (one or more tables)
  let marquee = null;    // active box selection
  let spin = null;       // active free rotation (dragging the rotate handle)
  let chairSel = null;   // { id, key }: a single chair picked with a double-click
  let palPending = null; // pointer down on a palette item, not yet moved
  let lastTap = { id: null, time: 0 };
  let lastTotal = null;

  const $ = (s) => document.querySelector(s);
  const svg = $('#plan');

  /* ---------- geometry helpers ---------- */

  // Elements are tables or custom furniture (kind 'f', own w × h, no seats).
  // A table uses the default size and seats from the settings, unless it is a
  // custom table with its own: tl × tw cm, sl seats per long side, ss per short side.
  // A round table (kind 'c') seats n people with cp cm of edge each: its
  // circumference is n × cp, so its diameter is n × cp / π.
  const isFurn = (t) => t.kind === 'f';
  const isRound = (t) => t.kind === 'c';
  const roundDiam = (n, cp) => Math.max(30, Math.round(n * cp / Math.PI));
  const isCustom = (t) => !isFurn(t) && !isRound(t) && t.tl != null;
  const tLen = (t) => (isCustom(t) ? t.tl : S.tableL);
  const tWid = (t) => (isCustom(t) ? t.tw : S.tableW);
  const seatsLong = (t) => (isCustom(t) ? t.sl : S.seatsLong);
  const seatsShort = (t) => (isCustom(t) ? t.ss : S.seatsShort);
  const dims = (t) => (isRound(t) ? { w: roundDiam(t.n, t.cp), h: roundDiam(t.n, t.cp) }
    : isFurn(t)
    ? (t.rot ? { w: t.h, h: t.w } : { w: t.w, h: t.h })
    : (t.rot ? { w: tWid(t), h: tLen(t) } : { w: tLen(t), h: tWid(t) }));
  const dimsOf = (t) => dims(t);
  const isIkea = (t) => !isFurn(t) && !isRound(t) && !isCustom(t);
  // The name drawn on a table of the house: "Taula menjador", or "T. menjador"
  // when the full name is wider than the table (11 px text, about 6 px a letter).
  const TNAME_PX = 11 * 0.6;
  function labelOf(t, width) {
    if (isFurn(t)) return t.nm || '';
    const base = t.nm ? t.nm.toLowerCase() : isIkea(t) ? 'plegable' : '';
    if (!base) return '';
    const full = `Taula ${base}`;
    return width == null || full.length * TNAME_PX <= width - 6 ? full : `T. ${base}`;
  }
  const customOf = (t) => (isCustom(t) ? { tl: t.tl, tw: t.tw, sl: t.sl, ss: t.ss } : {});
  const specOf = (t) => ({ ...(t.nm ? { nm: t.nm } : {}), ...(isFurn(t) ? { kind: 'f', w: t.w, h: t.h } : {}), ...(isRound(t) ? { kind: 'c', n: t.n, cp: t.cp } : {}), ...customOf(t), rot: t.rot, ...(t.a ? { a: t.a } : {}), ...(t.nc ? { nc: [...t.nc] } : {}) });

  // Removed chairs are stored per table as seat keys ('top0', 'left2', …),
  // named after the side of the unrotated footprint. When a turn relabels the
  // sides, move the keys along: k quarter turns clockwise, labels for `rot`.
  const SIDE_CW = { top: 'right', right: 'bottom', bottom: 'left', left: 'top' };
  // t: the table, for its seat counts
  const seatsOn = (t, rot, side) => Math.max(0, Math.floor(((side === 'top' || side === 'bottom') === !rot) ? seatsLong(t) : seatsShort(t)));
  function turnChairs(nc, rot, k, t) {
    if (!nc || !nc.length) return undefined;
    k = ((k % 4) + 4) % 4;
    let list = nc;
    for (let step = 0; step < k; step++) {
      const r = rot;
      list = list.map((key) => {
        const m = /^([a-z]+)(\d+)$/.exec(key);
        if (!m || m[1] === 'c') return key; // round tables: chairs turn with the table
        const side = m[1], i = Number(m[2]);
        // top→right and bottom→left keep the order; right→bottom and left→top reverse it
        const rev = side === 'right' || side === 'left';
        return SIDE_CW[side] + (rev ? seatsOn(t, r, side) - 1 - i : i);
      });
      rot = rot ? 0 : 1;
    }
    return list;
  }
  const rectOf = (t) => { const d = dims(t); return { x: t.x, y: t.y, w: d.w, h: d.h }; };
  const ov = (a0, a1, b0, b1) => Math.max(0, Math.min(a1, b1) - Math.max(a0, b0));
  const inter = (a, b) => ov(a.x, a.x + a.w, b.x, b.x + b.w) * ov(a.y, a.y + a.h, b.y, b.y + b.h);
  const areaOf = (r) => r.w * r.h;
  const round1 = (v) => Math.round(v * 10) / 10;

  // Free rotation: on top of its 90° turn (rot) an element may be tilted by
  // t.a degrees (between -45 and 45) around its centre. rectOf() is the
  // footprint before tilting; a "frame" maps between that local footprint
  // and the room. With t.a = 0 every check below is the plain rectangle one.
  const angOf = (t) => t.a || 0;
  const DEG = Math.PI / 180;
  function frame(t) {
    const r = rectOf(t), a = angOf(t);
    return { r, a, c: { x: r.x + r.w / 2, y: r.y + r.h / 2 }, cos: Math.cos(a * DEG), sin: Math.sin(a * DEG), round: isRound(t) ? r.w / 2 : 0 };
  }
  const toGlobal = (f, p) => { const dx = p.x - f.c.x, dy = p.y - f.c.y; return { x: f.c.x + dx * f.cos - dy * f.sin, y: f.c.y + dx * f.sin + dy * f.cos }; };
  const toLocal = (f, p) => { const dx = p.x - f.c.x, dy = p.y - f.c.y; return { x: f.c.x + dx * f.cos + dy * f.sin, y: f.c.y - dx * f.sin + dy * f.cos }; };
  const corners = (r) => [{ x: r.x, y: r.y }, { x: r.x + r.w, y: r.y }, { x: r.x + r.w, y: r.y + r.h }, { x: r.x, y: r.y + r.h }];
  const bboxPts = (ps) => {
    const x = Math.min(...ps.map((p) => p.x)), y = Math.min(...ps.map((p) => p.y));
    return { x, y, w: Math.max(...ps.map((p) => p.x)) - x, h: Math.max(...ps.map((p) => p.y)) - y };
  };
  const globalPoly = (f, r) => corners(r).map((p) => toGlobal(f, p));
  const rectIn = (f, r, g) => corners(r).map((p) => toLocal(g, toGlobal(f, p))); // f-local rect as a polygon in g-local coords
  const aligned = (deg) => { const m = ((deg % 90) + 90) % 90; return m < 0.01 || m > 89.99; };
  const oddTurn = (deg) => Math.abs(Math.round(deg / 90)) % 2 === 1;
  // the element's outline in its local coordinates (a round table: a 32-gon), inset by d
  function localPoly(f, d = 0) {
    if (!f.round) return corners(shrink(f.r, d));
    const R = Math.max(0, f.round - d);
    return Array.from({ length: 32 }, (_, i) => ({ x: f.c.x + R * Math.cos(i * Math.PI / 16), y: f.c.y + R * Math.sin(i * Math.PI / 16) }));
  }
  const polyIn = (f, ps, g) => ps.map((p) => toLocal(g, toGlobal(f, p))); // f-local points in g-local coords
  // sample points (room coordinates) inside an f-local convex polygon
  function polySamples(f, poly, N = 8) {
    const b = bboxPts(poly), out = [];
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
      const p = { x: b.x + (i + 0.5) * b.w / N, y: b.y + (j + 0.5) * b.h / N };
      if (inPoly(poly, p)) out.push(toGlobal(f, p));
    }
    return out;
  }
  const aabbOf = (t) => (angOf(t) ? bboxPts(globalPoly(frame(t), rectOf(t))) : rectOf(t));
  const shrink = (r, d) => ({ x: r.x + d, y: r.y + d, w: Math.max(0, r.w - 2 * d), h: Math.max(0, r.h - 2 * d) });
  const inRects = (rects, p) => rects.some((q) => p.x >= q.x && p.x <= q.x + q.w && p.y >= q.y && p.y <= q.y + q.h);
  function inPoly(ps, p) { // convex polygon
    let sign = 0;
    for (let i = 0; i < ps.length; i++) {
      const a = ps[i], b = ps[(i + 1) % ps.length];
      const c = (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);
      if (Math.abs(c) < 1e-9) continue;
      if (sign && Math.sign(c) !== sign) return false;
      sign = Math.sign(c);
    }
    return true;
  }
  function polysIntersect(A, B) { // separating axis test for convex polygons
    for (const P of [A, B]) for (let i = 0; i < P.length; i++) {
      const a = P[i], b = P[(i + 1) % P.length], nx = a.y - b.y, ny = b.x - a.x;
      const pa = A.map((p) => p.x * nx + p.y * ny), pb = B.map((p) => p.x * nx + p.y * ny);
      if (Math.max(...pa) <= Math.min(...pb) || Math.max(...pb) <= Math.min(...pa)) return false;
    }
    return true;
  }
  // N × N sample points of the f-local rectangle r, in room coordinates
  function samples(f, r, N = 12) {
    const out = [];
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) out.push(toGlobal(f, { x: r.x + (i + 0.5) * r.w / N, y: r.y + (j + 0.5) * r.h / N }));
    return out;
  }

  // The room floor shrunk by m on every wall (including the fireplace block),
  // as a list of non-overlapping rectangles.
  function regionRects(m) {
    const W = S.roomW, L = S.roomL;
    const nw = Math.min(Math.max(S.nicheW, 0), W);
    const nf = Math.min(Math.max(S.nicheFrom, 0), L);
    const rects = [];
    if (nw <= 0 || nf >= L) {
      rects.push({ x: m, y: m, w: W - 2 * m, h: L - 2 * m });
    } else {
      rects.push({ x: m, y: m, w: W - 2 * m, h: nf - 2 * m });
      const y0 = Math.max(m, nf - m);
      rects.push({ x: m, y: y0, w: W - nw - 2 * m, h: L - m - y0 });
    }
    return rects.filter((r) => r.w > 0 && r.h > 0);
  }

  const insideFrac = (r, rects) => {
    const a = areaOf(r);
    if (a <= 0) return 1;
    return rects.reduce((s, rr) => s + inter(r, rr), 0) / a;
  };

  // Door swing zones: a quarter disc centred on the hinge, radius = door width.
  // qx/qy give the quadrant the door sweeps into (+1 = towards larger x/y).
  const doorOn = (d) => (d.wall === 'right' ? S.showDoorR : S.showDoorL); // each door has its own switch
  function doorZones() {
    const W = S.roomW, L = S.roomL;
    return DOORS.map((o, i) => {
      const R = o.to - o.from;
      const atEnd = o.hinge === 'end';
      const along = atEnd ? o.to : o.from, dir = atEnd ? -1 : 1;
      switch (o.wall) {
        case 'left': return { cx: 0, cy: along, R, qx: 1, qy: dir, vertical: true };
        case 'right': return { cx: W, cy: along, R, qx: -1, qy: dir, vertical: true };
        case 'top': return { cx: along, cy: 0, R, qx: dir, qy: 1, vertical: false };
        default: return { cx: along, cy: L, R, qx: dir, qy: -1, vertical: false };
      }
    });
  }

  const doorBox = (z) => ({ x: z.qx > 0 ? z.cx : z.cx - z.R, y: z.qy > 0 ? z.cy : z.cy - z.R, w: z.R, h: z.R });

  // Does rectangle r reach into the door swing by more than `tol` cm?
  function hitsDoor(r, z, tol = 0.5) {
    const box = doorBox(z);
    const c = { x: Math.max(r.x, box.x), y: Math.max(r.y, box.y) };
    const c2 = { x: Math.min(r.x + r.w, box.x + box.w), y: Math.min(r.y + r.h, box.y + box.h) };
    if (c2.x - c.x <= tol || c2.y - c.y <= tol) return false;
    const nx = Math.max(c.x, Math.min(z.cx, c2.x)), ny = Math.max(c.y, Math.min(z.cy, c2.y));
    return Math.hypot(nx - z.cx, ny - z.cy) < z.R - tol;
  }

  // Fraction of rectangle r inside the door swing (sampled).
  function doorFrac(r, z) {
    if (!hitsDoor(r, z, 0)) return 0;
    const N = 10;
    let inside = 0;
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
      const px = r.x + (i + 0.5) * r.w / N, py = r.y + (j + 0.5) * r.h / N;
      if ((px - z.cx) * z.qx >= 0 && (py - z.cy) * z.qy >= 0 && Math.hypot(px - z.cx, py - z.cy) <= z.R) inside++;
    }
    return inside / (N * N);
  }

  const inSwing = (z, p) => (p.x - z.cx) * z.qx >= 0 && (p.y - z.cy) * z.qy >= 0 && Math.hypot(p.x - z.cx, p.y - z.cy) <= z.R;

  // the same checks for a rectangle r given in the local coordinates of frame f
  function fracIn(f, r, rects) {
    if (!f.a) return insideFrac(r, rects);
    const ps = samples(f, r);
    return ps.filter((p) => inRects(rects, p)).length / ps.length;
  }
  function doorFracF(f, r, z) {
    if (!f.a) return doorFrac(r, z);
    const ps = samples(f, r);
    return ps.filter((p) => inSwing(z, p)).length / ps.length;
  }
  const hitsDoorF = (f, r, z) => (f.a ? doorFracF(f, shrink(r, 0.5), z) > 0 : hitsDoor(r, z));

  // do the elements of frames fa and fb overlap by more than 2 cm?
  function overlapsF(fa, fb) {
    if (fa.round || fb.round) return polysIntersect(localPoly(fa, 1), polyIn(fb, localPoly(fb, 1), fa));
    if (aligned(fb.a - fa.a)) {
      const q = bboxPts(rectIn(fb, fb.r, fa)), r = fa.r;
      return ov(r.x, r.x + r.w, q.x, q.x + q.w) > 2 && ov(r.y, r.y + r.h, q.y, q.y + q.h) > 2;
    }
    return polysIntersect(corners(shrink(fa.r, 1)), rectIn(fb, shrink(fb.r, 1), fa));
  }

  function doorPath(z) {
    // closed leaf lies along the wall, open leaf points into the room
    const p1 = z.vertical ? { x: z.cx, y: z.cy + z.qy * z.R } : { x: z.cx + z.qx * z.R, y: z.cy };
    const p2 = z.vertical ? { x: z.cx + z.qx * z.R, y: z.cy } : { x: z.cx, y: z.cy + z.qy * z.R };
    const cross = (p1.x - z.cx) * (p2.y - z.cy) - (p1.y - z.cy) * (p2.x - z.cx);
    return { area: `M${z.cx},${z.cy}L${p1.x},${p1.y}A${z.R},${z.R} 0 0 ${cross > 0 ? 1 : 0} ${p2.x},${p2.y}Z`, leaf: p2 };
  }

  // Seat slots around a table: each long side is split into seatsLong equal
  // slots, each short side into seatsShort. Each slot has a "chair zone": the
  // strip outside the table edge, as deep as the drawn chair (gap + square).
  const CHAIR_GAP = 4; // cm between the table edge and a drawn chair
  function seatSlots(t) {
    if (isFurn(t)) return [];
    if (isRound(t)) { // n chairs evenly around, the first at the top (turned with the table)
      const n = Math.max(0, Math.floor(t.n || 0));
      return Array.from({ length: n }, (_, i) => ({ side: 'c', ang: (t.rot ? 90 : 0) - 90 + i * 360 / n, key: 'c' + i, state: 'free' }));
    }
    const r = rectOf(t), cd = CHAIR_GAP + S.chairSize;
    const horizLong = !t.rot; // top/bottom edges are the long ones when rot = 0
    const out = [];
    const sides = [
      { side: 'top', horiz: true },
      { side: 'bottom', horiz: true },
      { side: 'left', horiz: false },
      { side: 'right', horiz: false },
    ];
    for (const sd of sides) {
      const len = sd.horiz ? r.w : r.h;
      const n = Math.max(0, Math.floor(sd.horiz === horizLong ? seatsLong(t) : seatsShort(t)));
      if (!n) continue;
      const s = len / n;
      for (let i = 0; i < n; i++) {
        let z;
        if (sd.side === 'top') z = { x: r.x + i * s, y: r.y - cd, w: s, h: cd };
        else if (sd.side === 'bottom') z = { x: r.x + i * s, y: r.y + r.h, w: s, h: cd };
        else if (sd.side === 'left') z = { x: r.x - cd, y: r.y + i * s, w: cd, h: s };
        else z = { x: r.x + r.w, y: r.y + i * s, w: cd, h: s };
        out.push({ side: sd.side, horiz: sd.horiz, slot: s, zone: z, key: sd.side + i, state: 'free' });
      }
    }
    return out;
  }

  // The chair square as drawn: chairSize wide, 4 cm out from the table edge,
  // centred on its slot (local coordinates of the table, like seat.zone).
  // Centre of a round table's chair, and the chair as a polygon (any seat), local coordinates.
  function roundChairCentre(seat, r) {
    const d = r.w / 2 + CHAIR_GAP + S.chairSize / 2, a = seat.ang * DEG;
    return { x: r.x + r.w / 2 + d * Math.cos(a), y: r.y + r.h / 2 + d * Math.sin(a) };
  }
  function seatPoly(seat, r, inset = 0) {
    if (seat.side !== 'c') return corners(shrink(chairRect(seat, r), inset));
    const c = roundChairCentre(seat, r), h = S.chairSize / 2 - inset, a = seat.ang * DEG, ca = Math.cos(a), sa = Math.sin(a);
    return [[-h, -h], [h, -h], [h, h], [-h, h]].map(([u, v]) => ({ x: c.x + u * ca - v * sa, y: c.y + u * sa + v * ca }));
  }

  function chairRect(seat, r) {
    const z = seat.zone, cs = S.chairSize, gap = CHAIR_GAP;
    const mx = z.x + z.w / 2 - cs / 2, my = z.y + z.h / 2 - cs / 2;
    if (seat.side === 'top') return { x: mx, y: r.y - gap - cs, w: cs, h: cs };
    if (seat.side === 'bottom') return { x: mx, y: r.y + r.h + gap, w: cs, h: cs };
    if (seat.side === 'left') return { x: r.x - gap - cs, y: my, w: cs, h: cs };
    return { x: r.x + r.w + gap, y: my, w: cs, h: cs };
  }

  // A slot is lost when another table or piece of furniture is in front of at
  // least half of it. Returns 'joined' when it is pushed right against the
  // edge (no chair drawn), 'blocked' when it is just too close (red chair), or null.
  function slotCoveredBy(seat, r) {
    const z = seat.zone;
    const lateral = seat.horiz ? ov(z.x, z.x + z.w, r.x, r.x + r.w) : ov(z.y, z.y + z.h, r.y, r.y + r.h);
    const depth = seat.horiz ? ov(z.y, z.y + z.h, r.y, r.y + r.h) : ov(z.x, z.x + z.w, r.x, r.x + r.w);
    if (!(lateral >= seat.slot * 0.5 - 0.01 && depth > 0.5)) return null;
    let gap; // distance from the table edge to the obstacle
    if (seat.side === 'top') gap = (z.y + z.h) - (r.y + r.h);
    else if (seat.side === 'bottom') gap = r.y - z.y;
    else if (seat.side === 'left') gap = (z.x + z.w) - (r.x + r.w);
    else gap = r.x - z.x;
    return gap <= 2 ? 'joined' : 'blocked';
  }

  // slotCoveredBy for a seat of the element in frame fa and an obstacle in frame fb
  function coveredF(seat, fa, fb) {
    if (fb.round) return null; // nothing is pushed flush against a curve: its chairs just touch
    const pb = rectIn(fb, fb.r, fa);
    if (aligned(fb.a - fa.a)) return slotCoveredBy(seat, bboxPts(pb));
    // at an angle to each other: lost when the obstacle fills enough of the chair zone
    const z = seat.zone, N = 8;
    let n = 0;
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) if (inPoly(pb, { x: z.x + (i + 0.5) * z.w / N, y: z.y + (j + 0.5) * z.h / N })) n++;
    return n / (N * N) > 0.15 ? 'blocked' : null;
  }

  function analyse() {
    const inner = regionRects(S.margin);
    const floor = regionRects(0);
    const useMargin = S.showMargin && S.margin > 0; // hidden margin = walkway not enforced
    const doors = doorZones().filter((z, i) => doorOn(DOORS[i])); // a hidden zone = door kept shut or fully open: ignore it
    const info = tables.map((t) => { const f = frame(t); return { t, f, r: f.r, seats: seatSlots(t), warn: new Set() }; });

    for (const a of info) {
      // the only problems marked on an element: leaving the room, or overlapping
      // another element (by more than 2 cm: hand-placed tables are rarely exact)
      if (fracIn(a.f, a.r, floor) < 0.999) a.warn.add('outside');
      for (const b of info) {
        if (b === a) continue;
        if (overlapsF(a.f, b.f)) a.warn.add('overlap');
      }
    }

    // Seats. A chair is hidden where another element is pushed right against
    // its side of the table (tables joined). Otherwise it's drawn, and counts;
    // it turns red ('touch') when its square touches anything: a wall, the
    // walkway band or a door swing (while shown), another table, a piece of
    // furniture or another chair. Whether there's really room is left to the eye.
    const chairPoly = (a, seat) => seatPoly(seat, a.r, 0.5);
    for (const a of info) {
      for (const seat of a.seats) {
        if (a.t.nc && a.t.nc.includes(seat.key)) { seat.state = 'removed'; continue; } // chair taken away by hand
        if (seat.side !== 'c' && info.some((b) => b !== a && coveredF(seat, a.f, b.f) === 'joined')) { seat.state = 'joined'; continue; }
        let hit;
        if (seat.side !== 'c') {
          const cr = chairRect(seat, a.r), crIn = shrink(cr, 0.5);
          hit = fracIn(a.f, crIn, floor) < 0.999 ||               // a wall
            (useMargin && fracIn(a.f, crIn, inner) < 0.999) ||    // the walkway
            doors.some((dz) => hitsDoorF(a.f, cr, dz));           // a door swing
        } else { // a round table's chair stands at an angle: judged on sample points
          const pts = polySamples(a.f, chairPoly(a, seat));
          hit = pts.some((p) => !inRects(floor, p)) || (useMargin && pts.some((p) => !inRects(inner, p))) ||
            doors.some((dz) => pts.some((p) => inSwing(dz, p)));
        }
        // a table or piece of furniture
        if (hit || info.some((b) => b !== a && polysIntersect(chairPoly(a, seat), polyIn(b.f, localPoly(b.f), a.f)))) seat.state = 'touch';
      }
    }
    // chairs touching chairs of other tables
    for (const a of info) {
      for (const sa of a.seats) {
        if (sa.state === 'removed' || sa.state === 'joined') continue;
        for (const b of info) {
          if (b === a) continue;
          if (b.seats.some((sb) => sb.state !== 'removed' && sb.state !== 'joined' &&
            polysIntersect(chairPoly(a, sa), polyIn(b.f, seatPoly(sb, b.r), a.f)))) { sa.state = 'touch'; break; }
        }
      }
    }

    let total = 0;
    for (const a of info) {
      a.count = 0;
      for (const s of a.seats) {
        if (s.state === 'free' || s.state === 'touch') { a.count++; total++; } // every chair drawn counts
      }
    }
    return { info, total };
  }

  /* ---------- dragging ---------- */

  // Tables follow the pointer freely, to the nearest centimetre.
  const dragPosition = (nx, ny) => ({ x: Math.round(nx), y: Math.round(ny) });

  function bbox(list) {
    const rs = list.map(aabbOf);
    const x = Math.min(...rs.map((r) => r.x)), y = Math.min(...rs.map((r) => r.y));
    const x2 = Math.max(...rs.map((r) => r.x + r.w)), y2 = Math.max(...rs.map((r) => r.y + r.h));
    return { x, y, w: x2 - x, h: y2 - y };
  }

  // box around elements in the (possibly tilted) frame of the first one
  function selBox(list) {
    const f0 = frame(list[0]);
    return { f0, b: bboxPts(list.flatMap((t) => { const f = frame(t); return rectIn(f, f.r, f0); })) };
  }

  // turn t so its long axis points at `o` degrees (o = rot·90 + tilt), centred on c
  function setOrientation(t, c, o, orig) {
    let n = ((o % 180) + 180) % 180;
    if (n > 135) n -= 180;
    t.rot = n > 45 ? 1 : 0;
    const a = round1(t.rot ? n - 90 : n);
    if (Math.abs(a) < 0.05) delete t.a; else t.a = a;
    if (orig && orig.nc) { // the chairs turn with the table
      const k = Math.round((o - (orig.rot * 90 + orig.a) - angOf(t) + orig.a) / 90);
      t.nc = turnChairs(orig.nc, orig.rot, k, t);
    }
    const d = dims(t);
    t.x = round1(c.x - d.w / 2); t.y = round1(c.y - d.h / 2);
  }
  const rotPt = (p, c, deg) => {
    const co = Math.cos(deg * DEG), si = Math.sin(deg * DEG), dx = p.x - c.x, dy = p.y - c.y;
    return { x: c.x + dx * co - dy * si, y: c.y + dx * si + dy * co };
  };

  function findFreeSpot(spec) {
    const probe = { ...spec, x: 0, y: 0 };
    const { w, h } = dims(probe);
    const inner = regionRects(S.margin);
    const others = tables.map(aabbOf);
    const tries = [(CHAIR_GAP + S.chairSize) * 2, 0];
    for (const gap of tries) {
      for (let y = S.margin; y + h <= S.roomL - S.margin + 0.01; y += GRID) {
        for (let x = S.margin; x + w <= S.roomW - S.margin + 0.01; x += GRID) {
          const r = { x, y, w, h };
          if (insideFrac(r, inner) < 0.999) continue;
          const grown = { x: x - gap, y: y - gap, w: w + 2 * gap, h: h + 2 * gap };
          if (others.some((o) => inter(gap ? grown : r, o) > 0.01)) continue;
          return { x, y };
        }
      }
    }
    return { x: (S.roomW - w) / 2, y: (S.roomL - h) / 2 };
  }

  /* ---------- state / history / storage ---------- */

  const snapshot = () => JSON.stringify(tables);

  /* ---------- groups ----------
   * Tables with the same `g` form a group: clicking one selects them all,
   * so they move, rotate, duplicate and delete as one table. */

  // the ids of t's whole group (or just t)
  const groupIds = (t) => (t.g ? tables.filter((o) => o.g === t.g).map((o) => o.id) : [t.id]);
  const withGroups = (ids) => {
    const out = new Set(ids);
    for (const t of tables) if (out.has(t.id) && t.g) for (const id of groupIds(t)) out.add(id);
    return out;
  };

  // drop groups that are down to a single table
  function cleanGroups() {
    const n = {};
    for (const t of tables) if (t.g) n[t.g] = (n[t.g] || 0) + 1;
    for (const t of tables) if (t.g && n[t.g] < 2) delete t.g;
  }

  // Push tables together so they touch, with no gaps: the most central table
  // stays put, and each other table (nearest first) moves to the closest spot
  // where it sits flush against an already placed one without overlapping.
  function packTables(tlist) {
    // Tables only fit flush when they are square to each other: all take the
    // first one's tilt, each turning about its own centre. (Otherwise a tilted
    // and a straight table would only meet at a corner, and the chair between
    // them would stay, in red, instead of going away.)
    const a0 = tlist[0].a || 0;
    for (const t of tlist) { if (a0) t.a = a0; else delete t.a; }
    // work in the (possibly tilted) frame of the first element, on stand-in rectangles
    const f0 = frame(tlist[0]);
    const list = tlist.map((t) => { const f = frame(t); return { t, ...bboxPts(rectIn(f, f.r, f0)) }; });
    const rectOf = (o) => ({ x: o.x, y: o.y, w: o.w, h: o.h });
    const dims = (o) => ({ w: o.w, h: o.h });
    const centre = (t) => ({ x: t.x + t.w / 2, y: t.y + t.h / 2 });
    const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
    const gap = (a, b) => {
      const dx = Math.max(0, a.x - (b.x + b.w), b.x - (a.x + a.w));
      const dy = Math.max(0, a.y - (b.y + b.h), b.y - (a.y + a.h));
      return Math.hypot(dx, dy);
    };
    const anchor = list.reduce((best, t) => {
      const sum = list.reduce((n, o) => n + dist(centre(t), centre(o)), 0);
      return sum < best.sum ? { t, sum } : best;
    }, { t: list[0], sum: Infinity }).t;
    const placed = [anchor];
    let rest = list.filter((t) => t !== anchor);
    while (rest.length) {
      // the table closest to what is already placed goes next
      rest.sort((a, b) => Math.min(...placed.map((p) => gap(rectOf(a), rectOf(p)))) - Math.min(...placed.map((p) => gap(rectOf(b), rectOf(p)))));
      const t = rest.shift();
      const { w, h } = dims(t);
      let best = null;
      for (const p of placed) {
        const m = rectOf(p);
        const ys = [m.y, m.y + m.h - h, m.y + (m.h - h) / 2];
        const xs = [m.x, m.x + m.w - w, m.x + (m.w - w) / 2];
        const cands = [
          ...ys.map((y) => ({ x: m.x - w, y })), ...ys.map((y) => ({ x: m.x + m.w, y })),
          ...xs.map((x) => ({ x, y: m.y - h })), ...xs.map((x) => ({ x, y: m.y + m.h })),
        ];
        for (const c of cands) {
          const r = { x: c.x, y: c.y, w, h };
          if (placed.some((o) => { const q = rectOf(o); return ov(r.x, r.x + w, q.x, q.x + q.w) > 0.5 && ov(r.y, r.y + h, q.y, q.y + q.h) > 0.5; })) continue;
          const d = dist(c, t);
          if (!best || d < best.d) best = { ...c, d };
        }
      }
      if (best) { t.x = best.x; t.y = best.y; }
      placed.push(t);
    }
    for (const o of list) {
      const c = toGlobal(f0, centre(o)), d = dimsOf(o.t);
      o.t.x = round1(c.x - d.w / 2); o.t.y = round1(c.y - d.h / 2);
    }
  }

  function groupSel() {
    const list = selected();
    if (list.length < 2) return;
    const before = snapshot();
    packTables(list);
    const gid = tables.reduce((m, t) => Math.max(m, t.g || 0), 0) + 1;
    for (const t of list) t.g = gid;
    commit(before); render();
  }

  function ungroupSel() {
    const list = selected().filter((t) => t.g);
    if (!list.length) return;
    const before = snapshot();
    for (const t of list) delete t.g;
    commit(before); render();
  }

  function commit(before) {
    cleanGroups();
    if (before === snapshot()) return;
    undoStack.push(before);
    if (undoStack.length > 200) undoStack.shift();
    redoStack = [];
    save();
  }

  function restore(json) {
    tables = JSON.parse(json);
    nextId = tables.reduce((m, t) => Math.max(m, t.id), 0) + 1;
    sel = new Set([...sel].filter((id) => tables.some((t) => t.id === id)));
  }

  function undo() {
    if (!undoStack.length) return;
    redoStack.push(snapshot());
    restore(undoStack.pop());
    save(); render();
  }
  function redo() {
    if (!redoStack.length) return;
    undoStack.push(snapshot());
    restore(redoStack.pop());
    save(); render();
  }

  function save() {
    try { localStorage.setItem(LS_STATE, JSON.stringify({ v: 5, S, tables })); } catch (e) { /* ignore */ }
  }

  // Settings saved before the fireplace was measured (it was estimated at
  // 313 cm from the top wall; it really starts 135 cm below the right door).
  function fixSettings(s) {
    const out = { ...(s || {}) };
    // the room is fixed (measured): always use the built-in size, never a saved one
    delete out.roomW; delete out.roomL; delete out.nicheW; delete out.nicheFrom;
    // the IKEA folding table is always the same: 180 × 74 cm, 3 seats per long side, 1 per short
    delete out.seatsLong; delete out.seatsShort; // the IKEA table always seats 3 per long side, 1 per short (its size can be set)
    delete out.showDims; // wall measurements: always shown now
    delete out.showDoors; // replaced by one switch per door
    delete out.showMargin; // the walkway band always starts hidden: switch it on by hand when wanted
    delete out.chairDepth; // no longer used: chairs are judged by their drawn square
    delete out.rtN; delete out.rtCP; // the round table card always opens at its defaults (12 people, 60 cm each)
    if (out.ctL === 120 && out.ctW === 80 && out.ctSL === 2 && out.ctSS === 1) Object.assign(out, { ctL: 160, ctSL: 3, ctSS: 2 }); // old custom-table defaults
    return out;
  }

  // legacy: saved before elements had names (v < 4)
  function sanitizeTables(arr, legacy) {
    return (arr || []).map((t, i) => ({
      id: i + 1, x: Number(t.x) || 0, y: Number(t.y) || 0, rot: t.rot ? 1 : 0,
      ...(t.kind !== 'c' && typeof t.nm === 'string' && t.nm.trim() ? { nm: t.nm.trim().slice(0, 40) } : {}),
      ...(legacy && t.kind === 'f' && !t.nm ? (({ nm }) => (nm ? { nm } : {}))(LEGACY_NAMES.find((n) => n.w === Number(t.w) && n.h === Number(t.h)) || {}) : {}),
      ...(t.g ? { g: Number(t.g) } : {}),
      ...(Number(t.a) ? { a: round1(Math.max(-45, Math.min(45, Number(t.a)))) } : {}),
      ...(t.kind === 'f' ? { kind: 'f', w: Math.max(5, Number(t.w) || 60), h: Math.max(5, Number(t.h) || 60) } : {}),
      ...(t.kind === 'c' ? { kind: 'c', n: Math.max(1, Math.min(40, Math.floor(Number(t.n) || 6))), cp: Math.max(20, Math.min(200, Number(t.cp) || 60)) } : {}),
      ...(t.kind !== 'f' && Array.isArray(t.nc) && t.nc.length ? { nc: t.nc.filter((k) => /^((top|bottom|left|right)\d+|c\d+)$/.test(k)) } : {}),
      ...(t.kind !== 'f' && t.kind !== 'c' && t.tl != null ? {
        tl: Math.max(20, Number(t.tl) || 120), tw: Math.max(20, Number(t.tw) || 80),
        sl: Math.max(0, Math.floor(Number(t.sl) || 0)), ss: Math.max(0, Math.floor(Number(t.ss) || 0)),
      } : {}),
    }));
  }

  /* ---------- share links ----------
     #z=… : JSON, deflate-compressed, base64url (current links)
     #j=… : the same JSON, uncompressed, base64url (when that's shorter)
     #l=… : old links, with every setting (still read)
     The JSON is { s: settings that differ from the defaults, t: elements }. */
  const b64url = (bytes) => { let bin = ''; bytes.forEach((b) => { bin += String.fromCharCode(b); }); return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
  const unb64url = (str) => Uint8Array.from(atob(str.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
  const pipe = async (bytes, stream) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());
  // settings that only fill the palette inputs, or the fixed room: never shared
  const NOT_SHARED = ['rtN', 'rtCP', 'chairDepth', 'seatsLong', 'seatsShort', 'furnW', 'furnL', 'ctL', 'ctW', 'ctSL', 'ctSS', 'roomW', 'roomL', 'nicheW', 'nicheFrom'];

  function shareData() {
    const s = {};
    for (const k of Object.keys(DEFAULTS)) {
      if (NOT_SHARED.includes(k) || JSON.stringify(S[k]) === JSON.stringify(DEFAULTS[k])) continue;
      s[k] = S[k];
    }
    return { v: 4, ...(Object.keys(s).length ? { s } : {}), t: tables.map((t) => (isFurn(t) ? [round1(t.x), round1(t.y), t.rot, t.g || 0, t.w, t.h, ...(t.nm ? [t.a || 0, t.nm] : t.a ? [t.a] : [])]
      : isRound(t) ? [round1(t.x), round1(t.y), t.rot, t.g || 0, t.a || 0, t.nc || null, { c: [t.n, t.cp] }]
      : isCustom(t) ? [round1(t.x), round1(t.y), t.rot, t.g || 0, t.a || 0, t.nc || null, [t.tl, t.tw, t.sl, t.ss], ...(t.nm ? [t.nm] : [])]
      : t.nc ? [round1(t.x), round1(t.y), t.rot, t.g || 0, t.a || 0, t.nc]
      : t.a ? [round1(t.x), round1(t.y), t.rot, t.g || 0, t.a] : t.g ? [round1(t.x), round1(t.y), t.rot, t.g] : [round1(t.x), round1(t.y), t.rot])) };
  }

  async function shareHash() {
    const raw = new TextEncoder().encode(JSON.stringify(shareData()));
    const plain = 'j=' + b64url(raw);
    if (typeof CompressionStream === 'undefined') return plain;
    try {
      const z = 'z=' + b64url(await pipe(raw, new CompressionStream('deflate-raw')));
      return z.length < plain.length ? z : plain;
    } catch (e) { return plain; }
  }

  // the shared data in the address, or null
  async function readShareHash() {
    const m = location.hash.match(/^#([lzj])=(.+)$/);
    if (!m) return null;
    try {
      if (m[1] === 'l') return JSON.parse(decodeURIComponent(escape(atob(decodeURIComponent(m[2])))));
      const bytes = unb64url(m[2]);
      const json = m[1] === 'z' ? await pipe(bytes, new DecompressionStream('deflate-raw')) : bytes;
      return JSON.parse(new TextDecoder().decode(json));
    } catch (e) { console.warn('Bad share link', e); return null; }
  }

  function applyShared(data) {
    S = { ...DEFAULTS, ...fixSettings(data.s) };
    tables = sanitizeTables((data.t || []).map((a) => ({ x: a[0], y: a[1], rot: a[2], g: a[3], nm: a[7], ...(a.length >= 6 && typeof a[5] === 'number' ? { kind: 'f', w: a[4], h: a[5], a: a[6] } : { a: a[4], nc: a[5], ...(Array.isArray(a[6]) ? { tl: a[6][0], tw: a[6][1], sl: a[6][2], ss: a[6][3] } : {}), ...(a[6] && Array.isArray(a[6].c) ? { kind: 'c', n: a[6].c[0], cp: a[6].c[1] } : {}) }) })), !data.v);
    nextId = tables.length + 1;
    sel = new Set();
    history.replaceState(null, '', location.pathname + location.search);
    save();
    toast('S’ha carregat la distribució compartida');
  }

  function loadInitial() {
    try {
      const data = JSON.parse(localStorage.getItem(LS_STATE) || 'null');
      if (data) {
        const saved = fixSettings(data.S);
        delete saved.doorHinge; // doors used to be flippable; they're fixed now
        delete saved.snap; delete saved.snapDist; // snapping was removed
        S = { ...DEFAULTS, ...saved };
        tables = sanitizeTables(data.tables, !(data.v >= 4));
      } else {
        tables = sanitizeTables(DEFAULT_LAYOUT); // first visit
      }
    } catch (e) { /* ignore */ }
    nextId = tables.length + 1;
  }

  const getLayouts = () => { try { return JSON.parse(localStorage.getItem(LS_LAYOUTS) || '{}'); } catch (e) { return {}; } };
  const setLayouts = (l) => localStorage.setItem(LS_LAYOUTS, JSON.stringify(l));

  // Layouts committed to the repo, in the layouts/ folder: { file: { name, S, tables, seats } }.
  // Everyone sees them, on every device. Browser-saved layouts are listed apart.
  let repoLayouts = {};

  function refreshLayoutList(keep) {
    const list = $('#layoutList');
    const prev = keep !== undefined ? keep : list.value;
    const local = getLayouts();
    const lnames = Object.keys(local).sort((a, b) => a.localeCompare(b));
    const rfiles = Object.keys(repoLayouts).sort((a, b) => repoLayouts[a].name.localeCompare(repoLayouts[b].name));
    const opt = (v, n) => `<option value="${esc(v)}">${esc(n)}</option>`;
    list.innerHTML = '<option value="">Desades…</option>' +
      (rfiles.length ? `<optgroup label="Al repositori">${rfiles.map((f) => opt('r:' + f, repoLayouts[f].name)).join('')}</optgroup>` : '') +
      (lnames.length ? `<optgroup label="En aquest navegador">${lnames.map((n) => opt('l:' + n, n)).join('')}</optgroup>` : '');
    list.value = [...list.options].some((o) => o.value === prev) ? prev : '';
  }

  // The file names in layouts/: from the GitHub API on GitHub Pages, or from
  // the folder listing of a local server.
  // The repo the site is published from: from the github.io address, or this
  // one when the page runs elsewhere (e.g. locally).
  function ghRepo() {
    const gh = location.hostname.match(/^([^.]+)\.github\.io$/i);
    if (!gh) return { owner: 'mapama247', repo: 'taules_sant_esteve', pages: false };
    const first = location.pathname.split('/').filter(Boolean)[0];
    return { owner: gh[1], repo: first && !first.includes('.') ? first : `${gh[1]}.github.io`, pages: true };
  }

  async function listRepoFiles() {
    const { owner, repo, pages } = ghRepo();
    if (pages) {
      const r = await fetch(`https://api.github.com/repos/${owner}/${repo}/contents/layouts`);
      if (!r.ok) return [];
      return (await r.json()).filter((f) => f.type === 'file' && /\.json$/i.test(f.name)).map((f) => f.name);
    }
    const r = await fetch('layouts/');
    if (!r.ok) return [];
    const html = await r.text();
    return [...new Set([...html.matchAll(/href="([^"?#/]+\.json)"/gi)].map((m) => decodeURIComponent(m[1])))];
  }

  async function loadRepoLayouts() {
    try {
      const files = await listRepoFiles();
      const found = {};
      await Promise.all(files.map(async (f) => {
        try {
          const r = await fetch(`layouts/${encodeURIComponent(f)}`, { cache: 'no-cache' });
          if (!r.ok) return;
          const d = await r.json();
          if (!d || !Array.isArray(d.tables)) return;
          found[f] = { name: String(d.name || f.replace(/\.json$/i, '')), v: d.v, S: d.S || {}, tables: d.tables, seats: d.seats };
        } catch (e) { /* skip a broken file */ }
      }));
      repoLayouts = found;
      refreshLayoutList();
    } catch (e) { console.warn('Could not read layouts/', e); }
  }

  /* ---------- saving straight to the repo ----------
     With a GitHub token (fine-grained, this repo only, Contents: read and write)
     kept in this browser, Desa commits the layout to layouts/<name>.json through
     the GitHub API. Without one, Desa only saves in this browser. */
  const LS_GH = 'taules.github.token';
  const ghToken = () => localStorage.getItem(LS_GH) || '';

  async function ghApi(path, opts = {}) {
    const { owner, repo } = ghRepo();
    const r = await fetch(`https://api.github.com/repos/${owner}/${repo}${path}`, {
      ...opts,
      headers: { Accept: 'application/vnd.github+json', Authorization: `Bearer ${ghToken()}`, ...(opts.headers || {}) },
    });
    return r;
  }

  // UTF-8 text -> base64, as the contents API wants
  const b64 = (text) => { let bin = ''; new TextEncoder().encode(text).forEach((b) => { bin += String.fromCharCode(b); }); return btoa(bin); };

  async function saveToRepo(name, data) {
    const file = slug(name) + '.json';
    const path = `/contents/layouts/${encodeURIComponent(file)}`;
    const cur = await ghApi(path); // an existing file needs its sha to be replaced
    const sha = cur.ok ? (await cur.json()).sha : undefined;
    if (!cur.ok && cur.status !== 404) throw new Error(cur.status);
    const r = await ghApi(path, {
      method: 'PUT',
      body: JSON.stringify({ message: `${sha ? 'Actualitza' : 'Afegeix'} la distribució «${name}»`, content: b64(JSON.stringify(data, null, 2) + '\n'), ...(sha ? { sha } : {}) }),
    });
    if (!r.ok) throw new Error(r.status);
    return { file, updated: !!sha };
  }

  function refreshGhStatus() {
    const el = $('#ghStatus');
    if (!el) return;
    el.innerHTML = ghToken()
      ? '✔ <b>Desa</b> guarda al repositori de GitHub · <a href="#" id="ghOff">desconnecta</a>'
      : '<b>Desa</b> guarda només al navegador · <a href="#" id="ghOn">connecta amb GitHub</a>';
  }

  async function connectGitHub() {
    const t = (prompt('Enganxa un token de GitHub amb permís d’escriptura a aquest repositori (Contents: Read and write). Es guarda només en aquest navegador.') || '').trim();
    if (!t) return;
    localStorage.setItem(LS_GH, t);
    try {
      const r = await ghApi('');
      const info = r.ok ? await r.json() : null;
      if (!info || !(info.permissions && info.permissions.push)) throw new Error(r.status);
      toast('Connectat: ara Desa guarda al repositori');
    } catch (e) {
      localStorage.removeItem(LS_GH);
      toast('Aquest token no pot escriure al repositori');
    }
    refreshGhStatus();
  }

  // file name for an exported layout: "Nadal 2026" -> "nadal-2026.json"
  const slug = (n) => (n.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'distribucio');

  /* ---------- table operations ---------- */

  const find = (id) => tables.find((t) => t.id === id);
  const selected = () => tables.filter((t) => sel.has(t.id));

  // spec: { rot } for a table, { kind: 'f', w, h, rot } for furniture
  function addTable(spec, pos) {
    const p = pos || findFreeSpot(spec);
    const t = { id: nextId++, x: round1(p.x), y: round1(p.y), rot: spec.rot ? 1 : 0 };
    if (isFurn(spec)) Object.assign(t, { kind: 'f', w: spec.w, h: spec.h });
    if (isRound(spec)) Object.assign(t, { kind: 'c', n: spec.n, cp: spec.cp });
    if (spec.nm) t.nm = spec.nm;
    if (spec.a) t.a = spec.a;
    if (spec.nc && spec.nc.length) t.nc = [...spec.nc];
    if (isCustom(spec)) Object.assign(t, customOf(spec));
    tables.push(t);
    sel = new Set([t.id]);
    return t;
  }

  // Rotate the selection by 90° around the centre of its bounding box
  // (a single table just turns in place).
  function rotateSel() {
    const list = selected();
    if (!list.length) return;
    const before = snapshot();
    const b = bbox(list);
    const gx = b.x + b.w / 2, gy = b.y + b.h / 2;
    for (const t of list) {
      const { x: cx, y: cy } = frame(t).c; // the tilt (t.a) is kept: only the 90° turn changes
      const nx = gx - (cy - gy), ny = gy + (cx - gx);
      if (t.nc) t.nc = turnChairs(t.nc, t.rot, 1, t);
      t.rot = t.rot ? 0 : 1;
      const d = dims(t);
      t.x = Math.round(nx - d.w / 2);
      t.y = Math.round(ny - d.h / 2);
    }
    commit(before); render();
  }

  function duplicateSel() {
    const list = selected();
    if (!list.length) return;
    const before = snapshot();
    if (list.length === 1) {
      addTable(specOf(list[0]));
    } else {
      let gid = tables.reduce((m, t) => Math.max(m, t.g || 0), 0);
      const map = {};
      const copies = list.map((t) => {
        const c = { ...specOf(t), id: nextId++, x: t.x + 20, y: t.y + 20 };
        if (t.g) c.g = map[t.g] || (map[t.g] = ++gid);
        return c;
      });
      tables.push(...copies);
      sel = new Set(copies.map((t) => t.id));
    }
    commit(before); render();
  }

  function removeSel() {
    if (chairSel) { // take away just the picked chair
      const t = find(chairSel.id);
      if (t) {
        const before = snapshot();
        t.nc = [...new Set([...(t.nc || []), chairSel.key])];
        chairSel = null;
        commit(before); render();
      }
      return;
    }
    if (!sel.size) return;
    const before = snapshot();
    tables = tables.filter((o) => !sel.has(o.id));
    sel = new Set();
    commit(before); render();
  }

  /* ---------- rendering ---------- */

  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const rectPath = (r) => `M${r.x},${r.y}h${r.w}v${r.h}h${-r.w}Z`;

  function roomPolygon() {
    const W = S.roomW, L = S.roomL, nw = S.nicheW, nf = S.nicheFrom;
    if (nw <= 0 || nf >= L) return `M0,0H${W}V${L}H0Z`;
    return `M0,0H${W}V${nf}H${W - nw}V${L}H0Z`;
  }

  // Measurement chains outside each wall, like on the paper plan: every
  // door, window and the fireplace splits the wall into measured pieces.
  function dimChains() {
    const W = S.roomW, L = S.roomL;
    const hasNiche = S.nicheW > 0 && S.nicheFrom < L;
    const cuts = { left: [0, L], right: [0, L] }; // only the side walls: the plan's long axis
    if (hasNiche) cuts.right.push(S.nicheFrom);
    for (const o of [...DOORS, ...WINDOWS]) if (cuts[o.wall]) cuts[o.wall].push(o.from, o.to);
    let out = '';
    for (const wall of ['left', 'right']) {
      const len = wall === 'top' || wall === 'bottom' ? W : L;
      const pts = [...new Set(cuts[wall].map((v) => Math.max(0, Math.min(len, v))))].sort((a, b) => a - b);
      if (pts.length < 2) continue;
      const vert = wall === 'left' || wall === 'right';
      const off = WALL + DIM_OFF;
      const line = wall === 'top' ? -off : wall === 'bottom' ? L + off : wall === 'left' ? -off : W + off;
      const out1 = wall === 'top' || wall === 'left' ? -1 : 1; // which way is "outside"
      const P = (along, across) => (vert ? { x: across, y: along } : { x: along, y: across });
      const a = P(pts[0], line), b = P(pts[pts.length - 1], line);
      out += `<line class="dimline" x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}"/>`;
      for (const v of pts) {
        const p1 = P(v, line - 5), p2 = P(v, line + 5);
        out += `<line class="dimtick" x1="${p1.x}" y1="${p1.y}" x2="${p2.x}" y2="${p2.y}"/>`;
      }
      for (let i = 0; i + 1 < pts.length; i++) {
        const d = pts[i + 1] - pts[i];
        if (d < 1) continue;
        const t = P((pts[i] + pts[i + 1]) / 2, line + out1 * 9);
        const rot = vert ? ` transform="rotate(-90 ${t.x} ${t.y})"` : '';
        out += `<text class="dimtxt${d < 30 ? ' small' : ''}" x="${t.x}" y="${t.y}"${rot}>${round1(d)}</text>`;
      }
    }
    return `<g class="dims">${out}</g>`;
  }

  /* ---------- two-finger zoom (touch screens) ----------
     Pinch to zoom in on the map and move two fingers to pan. It never zooms
     out past the whole room (the default view), nor pans beyond it. */
  let view = null; // the visible part of the plan { x, y, w, h } in cm; null = the whole room
  const MAX_ZOOM = 5;
  const fullView = () => ({ x: -PADX, y: -PAD, w: S.roomW + 2 * PADX, h: S.roomL + 2 * PAD });
  const touches = new Map(); // fingers on the map: pointerId -> { x, y }
  let pinch = null;

  // the plan point under a screen point, for a given view (the SVG keeps its aspect ratio, centred)
  function fit(v) {
    const R = svg.getBoundingClientRect();
    const k = Math.min(R.width / v.w, R.height / v.h);
    return { k, ox: R.left + (R.width - v.w * k) / 2, oy: R.top + (R.height - v.h * k) / 2 };
  }
  const fingers = () => [...touches.values()];
  const midOf = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
  const gap = (a, b) => Math.hypot(a.x - b.x, a.y - b.y) || 1;

  function startPinch() {
    cancelLongPress();
    // a second finger: whatever the first one started is undone
    if (drag) { restore(drag.before); drag = null; }
    if (spin) { restore(spin.before); spin = null; }
    marquee = null; dragCTM = null; lastTap = { id: null, time: 0 };
    const [a, b] = fingers();
    const v = view || fullView(), f = fit(v), m = midOf(a, b);
    pinch = { d0: gap(a, b), w0: v.w, P: { x: v.x + (m.x - f.ox) / f.k, y: v.y + (m.y - f.oy) / f.k } };
    render();
  }

  function movePinch() {
    const [a, b] = fingers();
    const full = fullView(), m = midOf(a, b);
    const w = Math.min(full.w, Math.max(full.w / MAX_ZOOM, pinch.w0 * pinch.d0 / gap(a, b)));
    if (w >= full.w - 0.5) { view = null; render(); return; }
    const h = w * full.h / full.w;
    const f = fit({ x: 0, y: 0, w, h });
    // keep the plan point that was under the fingers' midpoint under it
    const x = pinch.P.x - (m.x - f.ox) / f.k, y = pinch.P.y - (m.y - f.oy) / f.k;
    view = {
      x: Math.min(full.x + full.w - w, Math.max(full.x, x)),
      y: Math.min(full.y + full.h - h, Math.max(full.y, y)),
      w, h,
    };
    render();
  }

  svg.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'touch') return;
    touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (touches.size === 2) { e.stopImmediatePropagation(); e.preventDefault(); startPinch(); }
    else if (touches.size > 2) e.stopImmediatePropagation();
  }, true);
  window.addEventListener('pointermove', (e) => {
    if (!touches.has(e.pointerId)) return;
    touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinch) { e.stopImmediatePropagation(); if (touches.size >= 2) movePinch(); }
  }, true);
  const liftFinger = (e) => {
    if (!touches.delete(e.pointerId)) return;
    if (pinch) {
      e.stopImmediatePropagation();
      if (touches.size < 2) pinch = null; // the finger left on the screen does nothing until lifted
    }
  };
  window.addEventListener('pointerup', liftFinger, true);
  window.addEventListener('pointercancel', liftFinger, true);
  // printing / saving as PDF always shows the whole room
  let viewBeforePrint = null;
  window.addEventListener('beforeprint', () => { viewBeforePrint = view; view = null; render(); });
  window.addEventListener('afterprint', () => { view = viewBeforePrint; render(); });

  // A piece of furniture's name, as large as fits (up to 14 px), turned
  // upright along a tall narrow piece when it fits better that way.
  function nameText(name, r, upright, cls) {
    const cx = r.x + r.w / 2, cy = r.y + r.h / 2, len = Math.max(2, [...name].length) * 0.6;
    const flat = Math.min(14, (r.w - 6) / len, r.h * 0.6), tall = Math.min(14, (r.h - 6) / len, r.w * 0.6);
    const turn = tall > flat * 1.2, fs = Math.max(6, Math.round((turn ? tall : flat) * 10) / 10);
    const tf = turn ? ` transform="rotate(-90 ${cx} ${cy})"` : '';
    const inner = `<text class="${cls}" x="${cx}" y="${cy}" font-size="${fs}"${tf}>${esc(name)}</text>`;
    return upright ? `<g${upright}>${inner}</g>` : inner;
  }

  function render() {
    const W = S.roomW, L = S.roomL;
    const A = analyse();
    const vb = view || fullView();
    svg.setAttribute('viewBox', `${vb.x} ${vb.y} ${vb.w} ${vb.h}`);

    const parts = [];
    parts.push(`<defs>
      <pattern id="hatch" width="12" height="12" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
        <rect width="12" height="12" fill="#f3d9d3"/><line x1="0" y1="0" x2="0" y2="12" stroke="#e5aea3" stroke-width="5"/>
      </pattern>
      <pattern id="hatch2" width="10" height="10" patternUnits="userSpaceOnUse" patternTransform="rotate(-45)">
        <rect width="10" height="10" fill="#bfb3a4"/><line x1="0" y1="0" x2="0" y2="10" stroke="#a39686" stroke-width="3"/>
      </pattern>
      <clipPath id="roomClip"><path d="${roomPolygon()}"/></clipPath>
    </defs>`);

    // walls
    parts.push(`<rect x="${-WALL}" y="${-WALL}" width="${W + 2 * WALL}" height="${L + 2 * WALL}" fill="#4a443d" rx="2"/>`);
    // floor
    parts.push(`<path d="${roomPolygon()}" fill="#fbf7f0"/>`);
    // fireplace / built-in block
    if (S.nicheW > 0 && S.nicheFrom < L) {
      const nx = W - S.nicheW;
      parts.push(`<rect x="${nx}" y="${S.nicheFrom}" width="${S.nicheW}" height="${L - S.nicheFrom}" fill="url(#hatch2)" stroke="#4a443d" stroke-width="2"/>`);
    }

    // grid (50 cm), clipped to the room
    let g = '';
    for (let x = 50; x < W; x += 50) g += `<line x1="${x}" y1="0" x2="${x}" y2="${L}" stroke="${x % 100 ? '#efe8dd' : '#e4dace'}" stroke-width="1"/>`;
    for (let y = 50; y < L; y += 50) g += `<line x1="0" y1="${y}" x2="${W}" y2="${y}" stroke="${y % 100 ? '#efe8dd' : '#e4dace'}" stroke-width="1"/>`;
    parts.push(`<g clip-path="url(#roomClip)">${g}</g>`);

    // walkway margin band (floor minus inner region)
    const inner = regionRects(S.margin);
    if (S.margin > 0 && S.showMargin) {
      parts.push(`<path d="${roomPolygon()} ${inner.map(rectPath).join(' ')}" fill="url(#hatch)" fill-rule="evenodd" opacity=".75"/>`);
    }

    // doors: gap in the wall + clearance zone
    for (const [i, d] of DOORS.entries()) {
      const len = d.to - d.from;
      let gap;
      if (d.wall === 'left') gap = { x: -WALL - 1, y: d.from, w: WALL + 1, h: len };
      else if (d.wall === 'right') gap = { x: W, y: d.from, w: WALL + 1, h: len };
      else if (d.wall === 'top') gap = { x: d.from, y: -WALL - 1, w: len, h: WALL + 1 };
      else gap = { x: d.from, y: L, w: len, h: WALL + 1 };
      parts.push(`<rect x="${gap.x}" y="${gap.y}" width="${gap.w}" height="${gap.h}" fill="#e9c94a"/>`);
      const z = doorZones()[i];
      if (doorOn(d)) {
        const dp = doorPath(z);
        parts.push(`<g class="door">` +
          `<path d="${dp.area}" fill="#f2d34f" fill-opacity=".35" stroke="#c9a520" stroke-dasharray="5 4"/>` +
          `<line x1="${z.cx}" y1="${z.cy}" x2="${dp.leaf.x}" y2="${dp.leaf.y}" stroke="#a88a12" stroke-width="3" stroke-linecap="round"/></g>`);
      }
      const lx = d.wall === 'left' ? -WALL - 6 : W + WALL + 15; // rotated text grows towards the wall: on the right the baseline sits further out
      if (d.wall === 'left' || d.wall === 'right') {
        const ly = d.from + len / 2;
        parts.push(`<text x="${lx}" y="${ly}" font-size="12" fill="#8a7414" text-anchor="middle" transform="rotate(-90 ${lx} ${ly})">porta</text>`);
      }
    }
    // windows
    for (const w of WINDOWS) {
      const len = w.to - w.from, mid = (w.from + w.to) / 2;
      const glass = `fill="#a9d3f0" stroke="#5d9cc8"`, lbl = `font-size="12" fill="#5d7f99" text-anchor="middle"`;
      if (w.wall === 'bottom' || w.wall === 'top') {
        const y = w.wall === 'bottom' ? L + 3 : -WALL + 3;
        const ty = w.wall === 'bottom' ? L + WALL + 16 : -WALL - 6;
        parts.push(`<rect x="${w.from}" y="${y}" width="${len}" height="${WALL - 6}" ${glass}/><text x="${mid}" y="${ty}" ${lbl}>finestra</text>`);
      } else {
        const x = w.wall === 'left' ? -WALL + 3 : W + 3;
        const tx = w.wall === 'left' ? -WALL - 6 : W + WALL + 15;
        parts.push(`<rect x="${x}" y="${w.from}" width="${WALL - 6}" height="${len}" ${glass}/><text x="${tx}" y="${mid}" ${lbl} transform="rotate(-90 ${tx} ${mid})">finestra</text>`);
      }
    }

    // rulers
    let rul = '';
    for (let x = 0; x <= W; x += 100) rul += `<line x1="${x}" y1="${-WALL - 8}" x2="${x}" y2="${-WALL - 2}" stroke="#8b8177"/><text x="${x}" y="${-WALL - 13}" font-size="12" fill="#8b8177" text-anchor="middle">${x / 100} m</text>`;
    for (let y = 100; y <= L; y += 100) rul += `<line x1="${-WALL - 8}" y1="${y}" x2="${-WALL - 2}" y2="${y}" stroke="#8b8177"/><text x="${-WALL - 13}" y="${y}" font-size="12" fill="#8b8177" text-anchor="end" dominant-baseline="central">${y / 100}</text>`;
    rul += `<text x="${W + WALL}" y="${L + WALL + 16}" font-size="12" fill="#8b8177" text-anchor="end">${W} × ${L} cm</text>`;
    parts.push(rul);
    parts.push(dimChains()); // the measurements along the walls are always shown

    // tables (selected one last so it draws on top)
    const ordered = [...A.info].sort((a, b) => sel.has(a.t.id) - sel.has(b.t.id));
    for (const a of ordered) {
      const { t, r } = a;
      const cls = ['tbl'];
      if (isFurn(t)) cls.push('furn');
      if (sel.has(t.id)) cls.push('sel');
      if (a.warn.size) cls.push('warn');
      if (drag && drag.moving.has(t)) cls.push('dragging');
      let chairs = '';
      if (S.showChairs) {
        for (const s of a.seats) {
          if (s.state === 'joined') continue; // that side is pushed against another table: no chair
          if (s.state === 'removed' && !sel.has(t.id)) continue; // taken away: shown only while its table is selected
          const cc = s.state === 'removed' ? ' gone' : s.state === 'touch' ? ' tight' : '';
          const picked = chairSel && chairSel.id === t.id && chairSel.key === s.key ? ' csel' : '';
          let shape;
          if (s.side === 'c') { // round table: the chair faces the centre
            const m = roundChairCentre(s, r), cs = S.chairSize;
            shape = `x="${m.x - cs / 2}" y="${m.y - cs / 2}" width="${cs}" height="${cs}" transform="rotate(${s.ang} ${m.x} ${m.y})"`;
          } else {
            const c = chairRect(s, r);
            shape = `x="${c.x}" y="${c.y}" width="${c.w}" height="${c.h}"`;
          }
          chairs += `<rect class="chair${cc}${picked}" data-seat="${s.key}" ${shape} rx="4">` +
            `<title>${s.state === 'removed' ? 'Cadira treta: fes-hi doble clic per tornar-la a posar' : 'Fes doble clic per escollir aquesta cadira i després Esborrar per treure-la'}</title></rect>`;
        }
      }
      const WARN_TEXT = { overlap: 'se solapa amb un altre element', outside: 'és fora de la sala', margin: 'és dins el marge de pas', door: 'tapa una porta' };
      const what = t.nm ? `${labelOf(t)} (${isFurn(t) ? `${t.w} × ${t.h}` : `${t.tl} × ${t.tw}`} cm)`
        : isFurn(t) ? `Moble de ${t.w} × ${t.h} cm` : isCustom(t) ? `Taula de ${t.tl} × ${t.tw} cm`
        : isRound(t) ? `Taula rodona de Ø ${r.w} cm (${t.n} persones, ${t.cp} cm cadascuna)` : 'Aquesta taula';
      const tip = a.warn.size ? `<title>${what} ${[...a.warn].map((k) => WARN_TEXT[k]).join(', ')}</title>` : isFurn(t) ? `<title>${what} (doble clic per canviar-ne la mida)</title>` : isCustom(t) || isRound(t) ? `<title>${what}</title>` : '';
      const halo = sel.has(t.id) ? `<rect class="halo" x="${r.x - 7}" y="${r.y - 7}" width="${r.w + 14}" height="${r.h + 14}" rx="${isRound(t) ? r.w / 2 + 7 : 8}"/>` : '';
      const tilt = a.f.a ? ` transform="rotate(${a.f.a} ${a.f.c.x} ${a.f.c.y})"` : '';
      const upright = a.f.a ? ` transform="rotate(${-a.f.a} ${a.f.c.x} ${a.f.c.y})"` : ''; // keep the numbers level
      parts.push(`<g class="${cls.join(' ')}" data-id="${t.id}"${tilt}>${tip}${halo}${chairs}` +
        (isRound(t) ? `<circle class="top" cx="${r.x + r.w / 2}" cy="${r.y + r.h / 2}" r="${r.w / 2}"/>`
          : `<rect class="top" x="${r.x}" y="${r.y}" width="${r.w}" height="${r.h}" rx="3"/>`) +
        (isFurn(t)
          ? (t.nm ? nameText(t.nm, r, upright, 'fname')
            : Math.min(r.w, r.h) >= 30 ? `<text class="dim" x="${r.x + r.w / 2}" y="${r.y + r.h / 2}" font-size="${Math.min(14, r.w / 5)}"${upright}>${t.w}×${t.h}</text>` : '')
          : isRound(t) // round table: the people count, and its diameter below
            ? `<g${upright}><text class="cnt" x="${r.x + r.w / 2}" y="${r.y + r.h / 2 - 7}">${a.count}</text>` +
              `<text class="diam" x="${r.x + r.w / 2}" y="${r.y + r.h / 2 + 11}">Ø ${r.w} cm</text></g>`
            : labelOf(t) // a table of the house: the count, and its name below (as wide as fits)
              ? `<g${upright}><text class="cnt" x="${r.x + r.w / 2}" y="${r.y + r.h / 2 - 7}">${a.count}</text>` +
                `<text class="tname" x="${r.x + r.w / 2}" y="${r.y + r.h / 2 + 11}">${esc(labelOf(t, r.w))}</text></g>`
              : `<text class="cnt" x="${r.x + r.w / 2}" y="${r.y + r.h / 2}"${upright}>${a.count}</text>`) + `</g>`);
    }

    // dashed outline around each group, so you can see what belongs together
    const gids = [...new Set(tables.filter((t) => t.g).map((t) => t.g))];
    for (const gid of gids) {
      const members = tables.filter((t) => t.g === gid);
      const { f0, b } = selBox(members);
      const on = members.some((t) => sel.has(t.id));
      parts.push(`<rect class="grp${on ? ' on' : ''}" x="${b.x - 3}" y="${b.y - 3}" width="${b.w + 6}" height="${b.h + 6}" rx="5"${f0.a ? ` transform="rotate(${f0.a} ${f0.c.x} ${f0.c.y})"` : ''}/>`);
    }

    // rotate handle above the selection: drag it to turn the selection to any angle
    const selList = selected();
    if (selList.length && !(drag && drag.moved) && !(marquee && marquee.moved)) {
      const { f0, b } = selBox(selList);
      // a small grey knob just over the top edge
      const R = 9, hx = b.x + b.w / 2, hy = b.y - R - 3;
      const tf = f0.a ? ` transform="rotate(${f0.a} ${f0.c.x} ${f0.c.y})"` : '';
      const k = R / 12; // icon drawn for r = 12, scaled down
      parts.push(`<g class="rot-handle" data-rot-handle="1"${tf}><title>Arrossega per girar a qualsevol angle (Maj: de 15° en 15°)</title>` +
        `<circle cx="${hx}" cy="${hy}" r="${R}"/>` +
        `<g transform="translate(${hx} ${hy}) scale(${k}) translate(${-hx} ${-hy})"><path class="ic" d="M${hx + 6},${hy - 3}A6.5,6.5 0 1 0 ${hx + 6.3},${hy + 2.5}"/><path class="ar" d="M${hx + 2.5},${hy - 4.5}L${hx + 7.5},${hy - 1.5}L${hx + 8.5},${hy - 7.5}Z"/></g></g>`);
      if (spin) {
        const hp = toGlobal(f0, { x: hx, y: hy });
        const d = Math.round(spin.delta);
        parts.push(`<g class="rot-label"><rect x="${hp.x + 16}" y="${hp.y - 12}" width="46" height="22" rx="5"/><text x="${hp.x + 39}" y="${hp.y}">${d > 0 ? '+' : ''}${d}°</text></g>`);
      }
    }

    if (marquee && marquee.moved) {
      const r = marqueeRect();
      parts.push(`<rect class="marquee" x="${r.x}" y="${r.y}" width="${r.w}" height="${r.h}"/>`);
    }

    svg.innerHTML = parts.join('');

    // counter
    $('#seatCount').textContent = A.total;
    const defInfo = $('#defTableInfo');
    if (defInfo) defInfo.textContent = `${S.tableL}\u00a0×\u00a0${S.tableW}\u00a0cm`;
    const defSeats = $('#defTableSeats');
    if (defSeats) defSeats.textContent = `${2 * (S.seatsLong + S.seatsShort)}\u00a0places`;
    $('#seatLbl').textContent = A.total === 1 ? 'persona' : 'persones';
    if (lastTotal !== null && lastTotal !== A.total) {
      const c = $('#counter');
      c.classList.remove('bump'); void c.offsetWidth; c.classList.add('bump');
    }
    lastTotal = A.total;


    // selection panel
    const list = selected();
    $('#btnRotate').disabled = !list.length;
    $('#btnResize').disabled = !(list.length === 1 || list.some((x) => x.id === lastPressed));
    $('#btnDel').disabled = !list.length && !chairSel;
    $('#btnGroup').disabled = list.length < 2 || (list[0].g && list.every((t) => t.g === list[0].g));
    $('#btnUngroup').disabled = !list.some((t) => t.g);
    const info = $('#selInfo');
    if (!info) { /* no selection panel */ } else if (list.length) {
      const r = bbox(list);
      const seats = A.info.filter((x) => sel.has(x.t.id)).reduce((n, x) => n + x.count, 0);
      const right = (r.y + r.h > S.nicheFrom ? W - S.nicheW : W) - (r.x + r.w);
      const what = list.length === 1 ? (list[0].rot ? 'Lengthwise' : 'Crosswise') : `${list.length} tables`;
      info.innerHTML = `${what} · ${seats} seat${seats === 1 ? '' : 's'}<br>` +
        `From walls: left ${Math.round(r.x)} · right ${Math.round(right)} · top ${Math.round(r.y)} · window ${Math.round(L - r.y - r.h)} cm`;
    } else {
      info.textContent = '';
    }
    $('#btnUndo').disabled = !undoStack.length;
    $('#btnRedo').disabled = !redoStack.length;

    if (!drag) save();
  }

  /* ---------- pointer interaction ---------- */

  // While dragging, keep the screen->room mapping from the start of the drag,
  // so a layout change mid-drag (e.g. the warning strip) can't move the table under the pointer.
  let dragCTM = null;
  function toCm(e) {
    const m = dragCTM || svg.getScreenCTM();
    if (!m) return { x: 0, y: 0 };
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
    return { x: p.x, y: p.y };
  }

  function startDrag(e, list, extra = {}) {
    dragCTM = svg.getScreenCTM();
    const p = toCm(e);
    const b = bbox(list);
    drag = {
      moving: new Set(list),
      items: list.map((t) => ({ t, ox: t.x - b.x, oy: t.y - b.y })),
      w: b.w, h: b.h, dx: p.x - b.x, dy: p.y - b.y,
      before: snapshot(), moved: false, sx: e.clientX, sy: e.clientY, ...extra,
    };
  }

  function marqueeRect() {
    const { x0, y0, x1, y1 } = marquee;
    return { x: Math.min(x0, x1), y: Math.min(y0, y1), w: Math.abs(x1 - x0), h: Math.abs(y1 - y0) };
  }

  // Pressing on the plan or on a palette card doesn't move the focus by itself
  // (preventDefault), so take it out of any size box typed into before: else
  // Delete, Backspace, R or the arrows would edit that box instead of the plan.
  function leaveFields() {
    const a = document.activeElement;
    if (a && a !== document.body && a.matches('input, select, textarea') && !feBox.contains(a)) a.blur();
  }

  svg.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    leaveFields();
    const additive = e.ctrlKey || e.metaKey || e.shiftKey;
    if (e.target.closest('[data-rot-handle]')) {
      const list = selected();
      if (!list.length) return;
      dragCTM = svg.getScreenCTM();
      const { f0, b } = selBox(list);
      const C = toGlobal(f0, { x: b.x + b.w / 2, y: b.y + b.h / 2 });
      const p = toCm(e);
      const orient = (t) => t.rot * 90 + angOf(t);
      spin = { C, phi0: Math.atan2(p.y - C.y, p.x - C.x), o0: orient(list[0]), delta: 0, before: snapshot(),
        items: list.map((t) => ({ t, c: frame(t).c, o: orient(t), orig: { rot: t.rot, a: angOf(t), nc: t.nc ? [...t.nc] : null } })) };
      render();
      return;
    }
    const g = e.target.closest('[data-id]');

    closeFurnEdit();
    if (!g) {
      chairSel = null;
      // empty floor (or a door swing): start a box selection
      dragCTM = svg.getScreenCTM();
      const p = toCm(e);
      marquee = { x0: p.x, y0: p.y, x1: p.x, y1: p.y, additive, base: new Set(additive ? sel : []),
        moved: false, sx: e.clientX, sy: e.clientY };
      return;
    }

    const t = find(Number(g.dataset.id));
    if (!t) return;
    lastPressed = t.id;
    const now = performance.now();
    const seatEl = e.target.closest('[data-seat]');
    if (seatEl && !additive) {
      // double-click a chair: pick it (or put a removed one back)
      const key = seatEl.dataset.seat, tap = `${t.id}:${key}`;
      if (lastTap.id === tap && now - lastTap.time < 350) {
        lastTap = { id: null, time: 0 };
        if (seatEl.classList.contains('gone')) {
          const before = snapshot();
          t.nc = t.nc.filter((k) => k !== key);
          if (!t.nc.length) delete t.nc;
          commit(before);
        } else {
          chairSel = { id: t.id, key };
          sel = new Set();
        }
        render();
        return;
      }
      chairSel = null;
      lastTap = { id: tap, time: now };
    } else {
      chairSel = null;
    }
    if (!additive && !seatEl && lastTap.id === t.id && now - lastTap.time < 350) {
      lastTap = { id: null, time: 0 };
      // double-click furniture with a mouse: change its size. On a touch screen a
      // double tap always turns the element 90° (a long press changes the size).
      if (isFurn(t) && e.pointerType !== 'touch') { openFurnEdit(t); return; }
      if (!sel.has(t.id)) sel = new Set(groupIds(t));
      rotateSel();
      return;
    }
    if (!seatEl) lastTap = { id: t.id, time: now };

    const mine = groupIds(t);
    if (additive) {
      if (sel.has(t.id)) { for (const id of mine) sel.delete(id); render(); return; }
      for (const id of mine) sel.add(id);
    } else if (!sel.has(t.id)) {
      sel = new Set(mine);
    }
    // clicking (without moving) one table/group of a bigger selection selects just that one
    startDrag(e, selected(), { collapseTo: !additive && sel.size > mine.length ? mine : null });
    if (e.pointerType === 'touch' && !seatEl) startLongPress(t);
    render();
  });

  // Touch screens: holding a finger still on an element for a moment opens
  // its size box (what Ajustar does). Moving, lifting early or a second finger
  // cancels it. After the hold a short buzz says it's armed, and the box opens
  // when the finger lifts: phones only open the keyboard from a lifted finger,
  // so this way the box and the keyboard appear together.
  const LONG_PRESS_MS = 500;
  let longPress = null;     // the timer while the finger is held
  let longPressFor = null;  // the element whose size box opens when the finger lifts
  function startLongPress(t) {
    cancelLongPress();
    longPress = setTimeout(() => {
      longPress = null;
      if (!drag || drag.moved || pinch) return;
      drag = null; dragCTM = null; // the element stays put from here on
      lastTap = { id: null, time: 0 };
      longPressFor = t;
      if (navigator.vibrate) navigator.vibrate(15);
    }, LONG_PRESS_MS);
  }
  function cancelLongPress() { if (longPress) { clearTimeout(longPress); longPress = null; } longPressFor = null; }
  // no "copy / save image" menu on the plan while holding a finger on it
  svg.addEventListener('contextmenu', (e) => e.preventDefault());

  // what a palette card adds, with the sizes typed into it
  function paletteSpec(el) {
    const kind = el.dataset.kind, preset = PRESETS[el.dataset.preset];
    return preset ? { ...preset }
      : kind === 'f'
      ? { kind: 'f', w: Math.max(5, S.furnW || 60), h: Math.max(5, S.furnL || 60), rot: 0 }
      : kind === 'rt' // round table
        ? { kind: 'c', n: Math.max(1, Math.min(40, Math.floor(S.rtN || 12))), cp: Math.max(20, Math.min(200, S.rtCP || 60)), rot: 0 }
      : kind === 'ct' // custom table, placed lengthwise (long side top to bottom)
        ? { rot: 1, tl: Math.max(20, S.ctL || 120), tw: Math.max(20, S.ctW || 80), sl: Math.max(0, Math.floor(S.ctSL || 0)), ss: Math.max(0, Math.floor(S.ctSS || 0)) }
        : { rot: 1 }; // the default table, lengthwise
  }

  document.querySelectorAll('.pal-item').forEach((el) => {
    el.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || e.target.closest('input, label')) return; // typing a size, not dragging
      // A finger on a card may be scrolling the panel: let the browser scroll,
      // and add the element only on a plain tap. Mouse and pen can drag it.
      const touch = e.pointerType === 'touch';
      if (!touch) e.preventDefault();
      leaveFields();
      palPending = { spec: paletteSpec(el), sx: e.clientX, sy: e.clientY, touch };
    });
    // Enter in one of the card's size boxes adds the element, like a click on the card
    // (and leaves the box, so Delete or the arrows then act on the new element)
    el.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' || !e.target.matches('input')) return;
      e.preventDefault();
      e.target.blur();
      const before = snapshot();
      addTable(paletteSpec(el));
      commit(before); render();
    });
  });

  window.addEventListener('pointermove', (e) => {
    if (spin) {
      const p = toCm(e);
      const raw = spin.o0 + (Math.atan2(p.y - spin.C.y, p.x - spin.C.x) - spin.phi0) / DEG;
      const step15 = Math.round(raw / 15) * 15;
      // whole degrees, pulled onto multiples of 15° when close (Shift: 15° steps only)
      const o = e.shiftKey || Math.abs(raw - step15) < 3 ? step15 : Math.round(raw);
      spin.delta = o - spin.o0;
      for (const it of spin.items) setOrientation(it.t, rotPt(it.c, spin.C, spin.delta), it.o + spin.delta, it.orig);
      render();
      return;
    }
    if (palPending) {
      if (Math.hypot(e.clientX - palPending.sx, e.clientY - palPending.sy) < 6) return;
      if (palPending.touch) { palPending = null; return; } // the finger is scrolling
      const before = snapshot();
      dragCTM = svg.getScreenCTM();
      const p = toCm(e);
      const t = addTable(palPending.spec, { x: 0, y: 0 });
      const d = dims(t);
      t.x = p.x - d.w / 2; t.y = p.y - d.h / 2;
      startDrag(e, [t], { moved: true });
      drag.before = before;
      palPending = null;
    }
    if (marquee) {
      if (!marquee.moved && Math.hypot(e.clientX - marquee.sx, e.clientY - marquee.sy) < 4) return;
      marquee.moved = true;
      const p = toCm(e);
      marquee.x1 = p.x; marquee.y1 = p.y;
      const r = marqueeRect();
      sel = new Set(marquee.base);
      for (const t of tables) if (inter(r, aabbOf(t)) > 0) sel.add(t.id);
      sel = withGroups(sel);
      render();
      return;
    }
    if (!drag) return;
    if (!drag.moved && Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) < 3) return;
    drag.moved = true;
    cancelLongPress();
    lastTap = { id: null, time: 0 };
    const p = toCm(e);
    const s = dragPosition(p.x - drag.dx, p.y - drag.dy);
    for (const it of drag.items) { it.t.x = round1(s.x + it.ox); it.t.y = round1(s.y + it.oy); }
    render();
  });

  function endDrag(e) {
    const held = longPressFor;
    cancelLongPress();
    if (held) { if (e && e.type === 'pointerup' && find(held.id)) openFurnEdit(held); return; }
    if (e && e.type === 'pointercancel' && palPending) { palPending = null; return; } // the browser took over (scrolling)
    if (spin) {
      const before = spin.before;
      spin = null; dragCTM = null;
      commit(before); render();
      return;
    }
    if (palPending) {
      const before = snapshot();
      addTable(palPending.spec);
      palPending = null;
      commit(before); render();
      return;
    }
    if (marquee) {
      const m = marquee;
      marquee = null;
      dragCTM = null;
      if (!m.moved && !m.additive) sel = new Set();
      render();
      return;
    }
    if (!drag) return;
    const d = drag;
    drag = null;
    dragCTM = null;
    if (!d.moved) {
      if (d.collapseTo) sel = new Set(d.collapseTo);
      render();
      return;
    }
    // tables dropped outside the room are deleted
    const out = d.items.map((it) => it.t).filter((t) => {
      const r = rectOf(t);
      const cx = r.x + r.w / 2, cy = r.y + r.h / 2;
      return cx < -10 || cy < -10 || cx > S.roomW + 10 || cy > S.roomL + 10;
    });
    if (out.length) {
      tables = tables.filter((o) => !out.includes(o));
      for (const t of out) sel.delete(t.id);
    }
    commit(d.before);
    render();
  }
  window.addEventListener('pointerup', endDrag);
  window.addEventListener('pointercancel', endDrag);

  /* ---------- size box (Ajustar button, double-click a piece of furniture, or a long press on a touch screen) ---------- */
  // Furniture: width × length. Rectangular table: width × length and seats
  // (long × short side). Round table: people × cm per person. An IKEA table
  // has the shared IKEA size: changing it here turns that one table into a
  // rectangular table, leaving the others as they are.

  let furnEdit = null; // { id, before, mode: 'f' | 'ct' | 'ikea' | 'c' }
  let lastPressed = null; // the element last pressed: the one Ajustar resizes when a group is selected
  const feBox = $('#furnEdit'), feW = $('#feW'), feL = $('#feL'), feS1 = $('#feS1'), feS2 = $('#feS2');

  const sizeOf = (t) => (isFurn(t) ? [t.w, t.h] : isCustom(t) ? [t.tl, t.tw] : null);

  function openFurnEdit(t) {
    closeFurnEdit();
    sel = new Set([...sel].includes(t.id) ? sel : [t.id]);
    chairSel = null;
    const mode = isFurn(t) ? 'f' : isRound(t) ? 'c' : isCustom(t) ? 'ct' : 'ikea';
    furnEdit = { id: t.id, before: snapshot(), mode, nm: t.nm, size: JSON.stringify(sizeOf(t)) };
    const d = dims(t); // sizes as seen on the plan: width left to right, length top to bottom
    const named = t.nm ? `Si en canvies la mida, deixa de ser «${t.nm}».` : '';
    const set = (title, a, x, b, u, seats, note) => {
      $('#feTitle').textContent = title;
      feW.value = a; $('#feX').textContent = x; feL.value = b; $('#feU').textContent = u;
      $('#feSeats').hidden = !seats;
      $('#feNote').hidden = !note; $('#feNote').textContent = note || '';
    };
    if (mode === 'f') set(t.nm || 'Mida del moble', d.w, '×', d.h, 'cm', false, named);
    else if (mode === 'c') set('Taula rodona', t.n, 'persones ·', t.cp, 'cm/pers');
    else set(mode === 'ikea' ? 'Taula plegable' : t.nm ? `Taula ${t.nm.toLowerCase()}` : 'Taula rectangular', d.w, '×', d.h, 'cm', true,
      mode === 'ikea' ? 'Si la canvies, passa a ser una taula rectangular.' : named);
    if (mode === 'ct') { feS1.value = t.sl; feS2.value = t.ss; }
    if (mode === 'ikea') { feS1.value = S.seatsLong; feS2.value = S.seatsShort; }
    feW.min = mode === 'c' ? 1 : 5; feL.min = mode === 'c' ? 20 : 5;
    feW.step = 1; feL.step = mode === 'c' ? 5 : 1;
    render();
    feBox.hidden = false;
    placeFurnEdit();
    feW.focus(); feW.select();
  }

  // Put the size box next to its element, inside the part of the screen that is
  // visible: on phones the keyboard covers the bottom, so the box moves up.
  // Phones: always the same place, centred near the top of the screen, which
  // the keyboard never covers, so it doesn't jump when the keyboard opens.
  const phone = window.matchMedia('(max-width: 760px)');
  function placeFurnEdit() {
    if (!furnEdit) return;
    if (phone.matches) {
      feBox.style.left = `${Math.max(8, (window.innerWidth - feBox.offsetWidth) / 2)}px`;
      feBox.style.top = '8px';
      return;
    }
    const el = svg.querySelector(`[data-id="${furnEdit.id}"]`);
    const r = el ? el.getBoundingClientRect() : svg.getBoundingClientRect();
    const vv = window.visualViewport;
    const top = vv ? vv.offsetTop : 0, bottom = vv ? vv.offsetTop + vv.height : window.innerHeight;
    const bw = feBox.offsetWidth, bh = feBox.offsetHeight;
    let x = r.left + r.width / 2 - bw / 2, y = r.bottom + 8;
    if (y + bh > bottom - 8) y = r.top - bh - 8; // no room below: show it above
    y = Math.min(y, bottom - bh - 8);            // and never under the keyboard
    feBox.style.left = `${Math.max(8, Math.min(window.innerWidth - bw - 8, x))}px`;
    feBox.style.top = `${Math.max(top + 8, y)}px`;
  }

  function applyFurnEdit() {
    const t = furnEdit && find(furnEdit.id);
    if (!t) return;
    const a = Number(feW.value), b = Number(feL.value), mode = furnEdit.mode;
    const c = frame(t).c; // keep the element centred where it is
    if (mode === 'c') {
      if (!(a >= 1 && b >= 20)) return;
      t.n = Math.min(40, Math.floor(a)); t.cp = Math.min(200, b);
    } else if (mode === 'f') {
      if (!(a >= 5 && b >= 5)) return;
      if (t.rot) { t.h = a; t.w = b; } else { t.w = a; t.h = b; }
    } else {
      const s1 = Number(feS1.value), s2 = Number(feS2.value);
      if (!(a >= 20 && b >= 20) || !(s1 >= 0 && s2 >= 0)) return;
      // the plan's width runs along the table's length unless it is turned
      Object.assign(t, t.rot ? { tl: b, tw: a } : { tl: a, tw: b }, { sl: Math.min(20, Math.floor(s1)), ss: Math.min(20, Math.floor(s2)) });
    }
    // a named piece keeps its name only while it keeps its size (the seats may change)
    if (furnEdit.nm) { if (JSON.stringify(sizeOf(t)) === furnEdit.size) t.nm = furnEdit.nm; else delete t.nm; }
    const d = dims(t);
    t.x = round1(c.x - d.w / 2); t.y = round1(c.y - d.h / 2);
    render();
  }

  function closeFurnEdit() {
    if (!furnEdit) return;
    const { before } = furnEdit;
    furnEdit = null;
    feBox.hidden = true;
    commit(before); // one undo step for the whole edit
    render();
  }

  function resizeSel() {
    const list = selected();
    const t = list.length === 1 ? list[0] : list.find((x) => x.id === lastPressed);
    if (t) openFurnEdit(t);
  }

  feW.addEventListener('input', applyFurnEdit);
  feL.addEventListener('input', applyFurnEdit);
  feS1.addEventListener('input', applyFurnEdit);
  feS2.addEventListener('input', applyFurnEdit);
  $('#feDone').onclick = closeFurnEdit;
  feBox.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === 'Escape') { e.preventDefault(); closeFurnEdit(); }
  });
  // The phone keyboard opening resizes the window: move the box, don't close it.
  window.addEventListener('resize', placeFurnEdit);
  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', placeFurnEdit);
    window.visualViewport.addEventListener('scroll', placeFurnEdit);
  }

  /* ---------- keyboard ---------- */

  window.addEventListener('keydown', (e) => {
    if (e.target instanceof Element && e.target.matches('input, select, textarea')) return;
    const mod = e.ctrlKey || e.metaKey;
    if (mod && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); return; }
    if (mod && e.key.toLowerCase() === 'y') { e.preventDefault(); redo(); return; }
    if (mod && e.key.toLowerCase() === 'a') { e.preventDefault(); sel = new Set(tables.map((t) => t.id)); render(); return; }
    if (e.key === 'Escape') { closeFurnEdit(); sel = new Set(); chairSel = null; render(); return; }
    if (chairSel && (e.key === 'Delete' || e.key === 'Backspace')) { e.preventDefault(); removeSel(); return; }
    const list = selected();
    if (!list.length) return;
    if (mod && e.key.toLowerCase() === 'd') { e.preventDefault(); duplicateSel(); return; }
    if (mod && e.key.toLowerCase() === 'g') { e.preventDefault(); e.shiftKey ? ungroupSel() : groupSel(); return; }
    if (e.key === 'r' || e.key === 'R') { rotateSel(); return; }
    if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); removeSel(); return; }
    const step = e.shiftKey ? 10 : 1;
    const mv = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
    if (mv) {
      e.preventDefault();
      const before = snapshot();
      for (const t of list) { t.x = round1(t.x + mv[0]); t.y = round1(t.y + mv[1]); }
      commit(before); render();
    }
  });

  /* ---------- panel controls ---------- */

  function bindSettings() {
    document.querySelectorAll('[data-key]').forEach((el) => {
      const k = el.dataset.key;
      if (el.type === 'checkbox') el.checked = !!S[k];
      else el.value = S[k];
    });
  }

  document.querySelectorAll('[data-key]').forEach((el) => {
    el.addEventListener(el.type === 'checkbox' ? 'change' : 'input', () => {
      const k = el.dataset.key;
      if (el.type === 'checkbox') S[k] = el.checked;
      else {
        const v = Number(el.value);
        if (el.value === '' || !Number.isFinite(v) || v < Number(el.min || 0)) return;
        S[k] = v;
      }
      render();
    });
  });

  $('#btnRotate').onclick = rotateSel;
  $('#btnResize').onclick = resizeSel;
  $('#btnDel').onclick = removeSel;
  $('#btnGroup').onclick = groupSel;
  $('#btnUngroup').onclick = ungroupSel;
  $('#btnUndo').onclick = undo;
  $('#btnRedo').onclick = redo;
  $('#btnClear').onclick = () => {
    // back to the empty room: everything goes except the usual furniture,
    // which returns to its place (DEFAULT_LAYOUT)
    const start = sanitizeTables(DEFAULT_LAYOUT);
    const same = JSON.stringify(tables.map(specOf).concat(tables.map((t) => [t.x, t.y])))
      === JSON.stringify(start.map(specOf).concat(start.map((t) => [t.x, t.y])));
    if (same || !confirm('Vols treure totes les taules i mobles? Els mobles fixos tornen al seu lloc. (Ho pots desfer.)')) return;
    const before = snapshot();
    tables = start; nextId = tables.length + 1; sel = new Set();
    commit(before); render();
  };

  const layoutFile = (name) => ({ app: 'taules-sant-esteve', v: 4, name, saved: new Date().toISOString().slice(0, 10), seats: analyse().total, S: fixSettings(S), tables });

  $('#btnSave').onclick = async () => {
    const name = $('#layoutName').value.trim();
    if (!name) { $('#layoutName').focus(); toast('Escriu primer un nom per a la distribució'); return; }
    if (ghToken()) {
      const file = slug(name) + '.json';
      if (repoLayouts[file] && !confirm(`Vols sobreescriure «${repoLayouts[file].name}» al repositori?`)) return;
      const btn = $('#btnSave');
      btn.disabled = true;
      toast('Desant al repositori…');
      try {
        const data = layoutFile(name);
        await saveToRepo(name, data);
        repoLayouts[file] = { name, v: 4, S: data.S, tables: JSON.parse(JSON.stringify(tables)), seats: data.seats };
        refreshLayoutList('r:' + file);
        toast(`S’ha desat «${name}» al repositori`);
      } catch (e) {
        toast(String(e.message) === '401' ? 'El token de GitHub ja no és vàlid: torna a connectar' : 'No s’ha pogut desar al repositori');
      } finally { btn.disabled = false; }
      return;
    }
    const layouts = getLayouts();
    if (layouts[name] && !confirm(`Vols sobreescriure la distribució desada «${name}»?`)) return;
    layouts[name] = { v: 4, tables, S, seats: analyse().total, saved: Date.now() };
    setLayouts(layouts);
    refreshLayoutList('l:' + name);
    toast(`S’ha desat «${name}»`);
  };
  const pickedLayout = () => {
    const v = $('#layoutList').value;
    if (v.startsWith('r:')) { const l = repoLayouts[v.slice(2)]; return l && { ...l, repo: true }; }
    if (v.startsWith('l:')) { const name = v.slice(2), l = getLayouts()[name]; return l && { ...l, name }; }
    return null;
  };
  $('#btnLoad').onclick = () => {
    const l = pickedLayout();
    if (!l) return;
    const name = l.name;
    const before = snapshot();
    S = { ...DEFAULTS, ...fixSettings(l.S) };
    tables = sanitizeTables(l.tables, !(l.v >= 4));
    nextId = tables.length + 1;
    sel = new Set();
    $('#layoutName').value = name;
    bindSettings();
    commit(before); render();
    toast(`S’ha carregat «${name}»`);
  };

  // Download the current layout as a file, to keep in the repo's layouts/ folder.
  $('#btnExport').onclick = () => {
    const name = $('#layoutName').value.trim();
    if (!name) { $('#layoutName').focus(); toast('Escriu primer un nom per a la distribució'); return; }
    const data = layoutFile(name); // the room is fixed, so it isn't stored
    const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2) + '\n'], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url; a.download = slug(name) + '.json';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast(`S’ha descarregat ${a.download}: puja’l a la carpeta layouts/ del repositori`);
  };

  $('#btnShare').onclick = async () => {
    const url = `${location.origin}${location.pathname}#${await shareHash()}`;
    try { await navigator.clipboard.writeText(url); toast('Enllaç copiat al porta-retalls'); }
    catch (e) { prompt('Copia aquest enllaç:', url); }
  };
  // Save the plan as a PDF through the browser's print dialog; the layout's
  // name (if any) becomes the suggested file name.
  $('#btnPrint').onclick = () => {
    const name = $('#layoutName').value.trim();
    const title = document.title;
    if (name) document.title = name;
    window.print();
    document.title = title;
  };

  let toastTimer;
  function toast(msg) {
    const el = $('#toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 2200);
  }

  // Every panel section starts folded on each visit (they used to remember their state).
  try { localStorage.removeItem('taules.sections.v1'); localStorage.removeItem('taules.sections.v2'); } catch (e) { /* ignore */ }

  /* ---------- boot ---------- */

  loadInitial();
  bindSettings();
  refreshLayoutList();
  render();
  // a share link in the address replaces the stored layout (read async: it may be compressed)
  const fromLink = async () => {
    const data = await readShareHash();
    if (!data) return;
    const before = snapshot();
    applyShared(data);
    bindSettings();
    commit(before); render(); // undo goes back to what was here before
  };
  fromLink();
  window.addEventListener('hashchange', fromLink);
  loadRepoLayouts();
  refreshGhStatus();
  $('#ghStatus').addEventListener('click', (e) => {
    const a = e.target.closest('a');
    if (!a) return;
    e.preventDefault();
    if (a.id === 'ghOn') connectGitHub();
    else if (a.id === 'ghOff' && confirm('Vols desconnectar GitHub en aquest navegador? Desa tornarà a guardar només aquí.')) { localStorage.removeItem(LS_GH); refreshGhStatus(); }
  });
  window.addEventListener('resize', () => { render(); placeFurnEdit(); });

  // exposed for debugging in the console
  window.planner = { get tables() { return tables; }, get settings() { return S; }, analyse };
})();
