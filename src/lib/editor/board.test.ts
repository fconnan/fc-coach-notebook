import assert from 'node:assert/strict';
import { canonicalPoint, coverScale, displayPoint, fieldLength, fileFrame, fitCamera, fitExtent, fitView, formatMeter, limitPan, panByScreen, perspectiveDepth, planeOnLens, projectView, reframeCamera, schemaAxes, schemaFrame, showsSolid, svgPoint, unprojectView, viewOf, wheelPixels, worldOnPlane, worldPoint, zoomAbout } from './board';

const flatFrame = schemaFrame({
  hasAttribute: () => true,
  dataset: { left: '2', top: '3', length: '10' }
} as unknown as SVGSVGElement);
assert.ok(flatFrame);
const schema = flatFrame;
assert.deepEqual(svgPoint(schema, 4, 6), { x: 6, y: 7 });
assert.deepEqual(worldPoint(schema, 6, 7), { x: 4, y: 6 });

const camera = { worldX: 4, worldY: 6, ppm: 10 };
const box = viewOf(schema, camera, 100, 80);
assert.equal(box.width, 10);
assert.equal(box.height, 8);
assert.equal(box.x, 1);
assert.equal(box.y, 3);

// Canonical field: 70×40 m with left/top/bottom margins 2/3/5.
const rotatedRoot = {
  hasAttribute: (name: string) => name === 'data-left',
  dataset: { left: '5', top: '2', width: '40', length: '70', fieldTurn: '90' }
} as unknown as SVGSVGElement;
const rotated = schemaFrame(rotatedRoot);
const axes = schemaAxes(rotatedRoot);
assert.ok(rotated && axes);
assert.equal(fieldLength(axes), 40);
assert.deepEqual(svgPoint(rotated, 0, 0), { x: 5, y: 72 });
assert.deepEqual(svgPoint(rotated, 40, 70), { x: 45, y: 2 });
for (const at of [{ x: 0, y: 0 }, { x: 14, y: 31 }, { x: 70, y: 40 }, { x: -3, y: 42 }]) {
  const display = displayPoint(axes, at);
  const svg = svgPoint(rotated, display.x, display.y);
  // The canonical SVG point is (2 + x, 43 - y); the outer turn is (48 - svgY, svgX).
  assert.deepEqual(svg, { x: 5 + at.y, y: 2 + at.x });
  assert.deepEqual(canonicalPoint(axes, worldPoint(rotated, svg.x, svg.y)), at);
}
const defaultAxes = { width: 70, length: 40, turn: 0 } as const;
const rotatedCamera = reframeCamera({ worldX: 14, worldY: 31, ppm: 10 }, defaultAxes, axes);
assert.deepEqual(rotatedCamera, { worldX: 31, worldY: 56, ppm: 10 });
assert.deepEqual(reframeCamera(rotatedCamera, axes, defaultAxes), { worldX: 14, worldY: 31, ppm: 10 });
assert.deepEqual(reframeCamera(rotatedCamera, axes, { ...axes, length: 80 }), { worldX: 31, worldY: 66, ppm: 10 });

const file = fileFrame({
  getAttribute(name: string) {
    if (name === 'data-frame') return '-100 -100 200 200';
    if (name === 'data-real-w') return '0.22';
    return null;
  }
} as SVGSVGElement);
assert.ok(file);
assert.deepEqual(worldPoint(file, 0, 0), { x: 0, y: 0 });
assert.ok(Math.abs(worldPoint(file, 100, 0).x - 0.11) < 1e-9);
assert.ok(Math.abs(worldPoint(file, 0, -100).y - 0.11) < 1e-9);

const fitted = fitCamera(file, { x: -110, y: -110, width: 220, height: 220 }, 400, 400);
assert.ok(Math.abs(fitted.worldX) < 1e-9);
assert.ok(Math.abs(fitted.worldY) < 1e-9);

const tight = fitExtent(schema, { minX: 0, minY: 0, maxX: 10, maxY: 4 }, 200, 100, 0);
assert.ok(tight);
assert.ok(Math.abs(tight.worldX - 5) < 1e-9);
assert.ok(Math.abs(tight.worldY - 2) < 1e-9);
assert.ok(Math.abs(tight.ppm - 20) < 1e-9);
const shown = viewOf(schema, tight, 200, 100);
assert.ok(Math.abs(shown.width - 10) < 1e-9);
assert.ok(Math.abs(shown.height - 5) < 1e-9);

const field = [{ kind: 'box' as const, minX: 0, minY: 0, maxX: 10, maxY: 6 }];
const kept = limitPan({ worldX: 5, worldY: 3, ppm: 10 }, { worldX: 100, worldY: -40, ppm: 10 }, 100, 80, field, 0.5);
assert.ok(Math.abs(kept.worldX - 14.5) < 0.02);
assert.ok(Math.abs(kept.worldY - -1.3) < 0.02);
assert.equal(showsSolid(kept, 100, 80, field, 0.5), true);
assert.deepEqual(limitPan({ worldX: 4, worldY: 3, ppm: 10 }, { worldX: 4, worldY: 3, ppm: 10 }, 100, 80, field, 0.5), { worldX: 4, worldY: 3, ppm: 10 });
const disk = [{ kind: 'disk' as const, cx: 0, cy: 0, rx: 1, ry: 1 }];
const round = limitPan({ worldX: 0, worldY: 0, ppm: 10 }, { worldX: 30, worldY: 40, ppm: 10 }, 100, 80, disk, 0);
assert.ok(Math.abs(round.worldX - 3.75) < 0.05);
assert.ok(Math.abs(round.worldY - 5) < 0.05);
assert.equal(showsSolid(round, 100, 80, disk, 0), true);
assert.equal(showsSolid({ worldX: 6.2, worldY: 5.2, ppm: 10 }, 100, 80, disk, 0), false);

assert.equal(formatMeter(-0), '0');
assert.deepEqual(wheelPixels({ deltaX: 0, deltaY: 40, deltaMode: 0, shiftKey: true }, 100, 80), { x: 40, y: 0 });
assert.deepEqual(wheelPixels({ deltaX: 0, deltaY: 40, deltaMode: 0, shiftKey: false }, 100, 80), { x: 0, y: 40 });

const pose = { tilt: 0, depth: perspectiveDepth(200, 100) };
const projected = projectView(40, 70, 200, 100, pose);
const back = unprojectView(projected.x, projected.y, 200, 100, pose);
assert.ok(Math.abs(back.x - 40) < 1e-6);
assert.ok(Math.abs(back.y - 70) < 1e-6);
const tilted = { tilt: 40, depth: perspectiveDepth(200, 100) };
const tiltedSpot = projectView(40, 70, 200, 100, tilted);
const tiltedBack = unprojectView(tiltedSpot.x, tiltedSpot.y, 200, 100, tilted);
assert.ok(Math.abs(tiltedBack.x - 40) < 1e-6);
assert.ok(Math.abs(tiltedBack.y - 70) < 1e-6);

// The same projection pipeline serves title anchors and pointer edits under perspective.
const anchor = { x: 16, y: 27 };
const display = displayPoint(axes, anchor);
const cover = coverScale(200, 100, tilted);
const rotatedBox = viewOf(rotated, rotatedCamera, 200 * cover, 100 * cover);
const plane = planeOnLens(rotated, rotatedBox, 200, 100, display.x, display.y, cover);
const pixel = projectView(plane.x, plane.y, 200, 100, tilted);
const unprojected = unprojectView(pixel.x, pixel.y, 200, 100, tilted);
const pointer = canonicalPoint(axes, worldOnPlane(rotated, rotatedBox, 200, 100, unprojected.x, unprojected.y, cover));
assert.ok(Math.abs(pointer.x - anchor.x) < 1e-6);
assert.ok(Math.abs(pointer.y - anchor.y) < 1e-6);

const turned = fitView(schema, { minX: 0, minY: 0, maxX: 10, maxY: 4 }, 200, 100, pose, 0);
assert.ok(turned);
assert.ok(Math.abs(turned.worldX - 5) < 0.05);
assert.ok(Math.abs(turned.worldY - 2) < 0.05);
assert.ok(Math.abs(turned.ppm - 20) < 0.15);

const panned = panByScreen({ worldX: 0, worldY: 0, ppm: 10 }, schema, 200, 100, 20, 0, { tilt: 0, depth: 1 });
assert.ok(Math.abs(panned.worldX - 2) < 1e-9);
assert.ok(Math.abs(panned.worldY - 0) < 1e-9);
const zoomed = zoomAbout({ worldX: 0, worldY: 0, ppm: 10 }, schema, 200, 100, 150, 40, { x: 4, y: 6 }, 20, { tilt: 0, depth: 1 });
assert.ok(Math.abs(zoomed.worldX - 1.5) < 1e-9);
assert.ok(Math.abs(zoomed.worldY - 5.5) < 1e-9);

const wide = { tilt: 60, depth: perspectiveDepth(844, 454) };
const grown = coverScale(844, 454, wide);
assert.equal(coverScale(844, 454, { tilt: 0, depth: wide.depth }), 1);
assert.ok(grown > 1);
for (const [x, y] of [[0, 0], [844, 0], [0, 454], [844, 454], [422, 0], [422, 454]]) {
  const spot = unprojectView(x, y, 844, 454, wide);
  const left = (1 - grown) * 844 / 2;
  const top = (1 - grown) * 454 / 2;
  assert.ok(spot.x >= left - 0.01 && spot.x <= left + grown * 844 + 0.01);
  assert.ok(spot.y >= top - 0.01 && spot.y <= top + grown * 454 + 0.01);
}
const plain = viewOf(schema, camera, 200, 100);
const over = viewOf(schema, camera, 200 * grown, 100 * grown);
const here = worldInLensSafe(plain, 100, 50);
const there = worldOnPlane(schema, over, 200, 100, 100, 50, grown);
assert.ok(Math.abs(here.x - there.x) < 1e-6);
assert.ok(Math.abs(here.y - there.y) < 1e-6);
const backOnLens = planeOnLens(schema, over, 200, 100, there.x, there.y, grown);
assert.ok(Math.abs(backOnLens.x - 100) < 1e-6);
assert.ok(Math.abs(backOnLens.y - 50) < 1e-6);

function worldInLensSafe(box: { x: number; y: number; width: number; height: number }, x: number, y: number) {
  return worldOnPlane(schema, box, 200, 100, x, y, 1);
}

console.log('board ok');
