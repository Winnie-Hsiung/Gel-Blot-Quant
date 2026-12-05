'use strict';

const assert = require('node:assert/strict');
const path = require('node:path');

// Load browser-style global module in Node
global.window = {};
require(path.join(__dirname, '..', 'src', 'math.js'));
const M = global.window.GelBlotMath;

// 1. Test quantifyROI on a synthetic 40x40 gel image (light bg=240, dark band=100)
{
  const w = 40;
  const h = 40;
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const inBand = x >= 12 && x < 28 && y >= 15 && y < 25;
      const v = inBand ? 100 : 240;
      const p = (y * w + x) * 4;
      data[p] = v;
      data[p + 1] = v;
      data[p + 2] = v;
      data[p + 3] = 255;
    }
  }

  const res = M.quantifyROI(
    { width: w, height: h, data },
    { x: 10, y: 12, w: 20, h: 16 },
    { darkBands: true, bgMethod: 'local-ring' }
  );

  // Expected bgSignal = 255 - 240 = 15; band signal = 255 - 100 = 155; diff = 140 * 160 px = 22400
  assert.ok(Math.abs(res.bgSignal - 15) < 0.01, `bgSignal mismatch: ${res.bgSignal}`);
  assert.ok(Math.abs(res.netIntDen - 22400) < 0.01, `netIntDen mismatch: ${res.netIntDen}`);
}

// 2. Test linear, forced-zero, and quadratic BSA standard curves
{
  const pts = [
    { x: 0.25, y: 2600 },
    { x: 0.5, y: 5100 },
    { x: 1.0, y: 10100 },
    { x: 2.0, y: 20100 },
    { x: 4.0, y: 40100 }
  ];

  const lin = M.fitStandardCurve(pts, 'linear');
  assert.equal(lin.valid, true);
  assert.ok(lin.r2 > 0.9999);
  assert.ok(Math.abs(lin.invert(15100) - 1.5) < 1e-6);

  const zero = M.fitStandardCurve(pts, 'linear-zero');
  assert.equal(zero.valid, true);
  assert.ok(zero.r2 > 0.999);

  const quadLin = M.fitStandardCurve(pts, 'quadratic');
  assert.equal(quadLin.valid, true);
  assert.ok(Math.abs(quadLin.invert(15100) - 1.5) < 1e-4);

  // Curved quadratic test (y = -500 x^2 + 12000 x + 100)
  const curvedPts = [0.25, 0.5, 1.0, 2.0, 4.0].map((x) => ({
    x,
    y: -500 * x * x + 12000 * x + 100
  }));
  const quad = M.fitStandardCurve(curvedPts, 'quadratic');
  assert.equal(quad.valid, true);
  assert.ok(quad.r2 > 0.9999);
  const yAt15 = -500 * 1.5 * 1.5 + 12000 * 1.5 + 100;
  assert.ok(Math.abs(quad.invert(yAt15) - 1.5) < 1e-4);
}

// 3. Test concentration & molarity math
{
  // 1.5 ug in 10 uL with 2x dilution => 0.3 mg/mL = 300 ug/mL; at 50 kDa => 6 uM
  const conc = M.computeConcentration(1.5, 'ug', 10, 2, 50);
  assert.ok(Math.abs(conc.mgPerMl - 0.3) < 1e-9);
  assert.ok(Math.abs(conc.ugPerMl - 300) < 1e-9);
  assert.ok(Math.abs(conc.uM - 6) < 1e-9);
}

console.log('All GelBlot Quant math & densitometry tests passed.');
