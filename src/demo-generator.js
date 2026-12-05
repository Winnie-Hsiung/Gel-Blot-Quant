/**
 * GelBlot Quant — Realistic Synthetic SDS-PAGE (Coomassie + BSA Standards)
 * and Chemiluminescent Western Blot Generator for Immediate Demo & Testing.
 */
window.GelBlotDemo = (function () {
  'use strict';

  // Seeded PRNG so demo gels are crisp and reproducible
  function mulberry32(seed) {
    let a = seed;
    return function () {
      let t = (a += 0x6d2b79f5);
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /**
   * Draw a realistic Gaussian-blurred protein band onto a canvas
   */
  function drawBand(ctx, cx, cy, width, height, intensity, rgbColor) {
    const [r, g, b] = rgbColor;
    // Layer multiple soft ellipses to mimic gel diffusion
    const layers = 5;
    for (let i = layers; i >= 1; i--) {
      const f = i / layers;
      const rx = (width / 2) * (0.65 + 0.5 * f);
      const ry = (height / 2) * (0.45 + 0.7 * f);
      const alpha = Math.min(0.92, (intensity / layers) * (1.45 - 0.55 * f));
      const grad = ctx.createRadialGradient(cx, cy, ry * 0.1, cx, cy, rx);
      grad.addColorStop(0, `rgba(${r},${g},${b},${alpha.toFixed(3)})`);
      grad.addColorStop(0.65, `rgba(${r},${g},${b},${(alpha * 0.65).toFixed(3)})`);
      grad.addColorStop(1, `rgba(${r},${g},${b},0)`);

      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(1, ry / rx);
      ctx.beginPath();
      ctx.arc(0, 0, rx, 0, Math.PI * 2);
      ctx.fillStyle = grad;
      ctx.fill();
      ctx.restore();
    }
  }

  function addNoise(ctx, w, h, amplitude, rand) {
    const img = ctx.getImageData(0, 0, w, h);
    const d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      const n = (rand() - 0.5) * amplitude;
      d[i] = Math.max(0, Math.min(255, d[i] + n));
      d[i + 1] = Math.max(0, Math.min(255, d[i + 1] + n));
      d[i + 2] = Math.max(0, Math.min(255, d[i + 2] + n));
    }
    ctx.putImageData(img, 0, 0);
  }

  function generateDemoDataset() {
    const W = 760;
    const H = 430;
    const rand = mulberry32(20261205);

    // Shared lane X centers (9 lanes: Ladder, 5 BSA Standards, 3 Samples)
    const laneX = [68, 146, 218, 290, 362, 434, 522, 602, 682];
    const bsaY = 174; // ~66.5 kDa
    const targetY = 216; // ~55 kDa target protein

    // ========================================================
    // 1. Coomassie Blue SDS-PAGE Gel (Dark bands on light bg)
    // ========================================================
    const sdsCanvas = document.createElement('canvas');
    sdsCanvas.width = W;
    sdsCanvas.height = H;
    const sctx = sdsCanvas.getContext('2d');

    // Subtle uneven Coomassie destained gel background
    const bgGrad = sctx.createLinearGradient(0, 0, 0, H);
    bgGrad.addColorStop(0, '#dbeafe');
    bgGrad.addColorStop(0.5, '#e8f0fe');
    bgGrad.addColorStop(1, '#d6e4f7');
    sctx.fillStyle = bgGrad;
    sctx.fillRect(0, 0, W, H);

    // Subtle well indentations at top
    sctx.fillStyle = 'rgba(30, 64, 175, 0.08)';
    for (const lx of laneX) {
      sctx.fillRect(lx - 24, 18, 48, 20);
    }

    // Subtle lane labels in top margin
    sctx.font = '600 11px -apple-system, sans-serif';
    sctx.fillStyle = '#334155';
    sctx.textAlign = 'center';
    const laneNames = ['M', '0.25', '0.5', '1.0', '2.0', '4.0', 'WT', 'Ind.', 'Pur.'];
    laneX.forEach((lx, i) => sctx.fillText(laneNames[i], lx, 13));

    // Lane 0: Prestained MW Marker Ladder
    const ladderBands = [
      { y: 74, kda: '250', col: [30, 64, 175] },
      { y: 108, kda: '150', col: [30, 64, 175] },
      { y: 140, kda: '100', col: [30, 64, 175] },
      { y: 165, kda: '75', col: [190, 24, 93] }, // Pink 75 kDa reference band
      { y: 224, kda: '50', col: [30, 64, 175] },
      { y: 274, kda: '37', col: [30, 64, 175] },
      { y: 325, kda: '25', col: [190, 24, 93] }, // Pink 25 kDa reference band
      { y: 368, kda: '20', col: [30, 64, 175] }
    ];
    for (const lb of ladderBands) {
      drawBand(sctx, laneX[0], lb.y, 44, 10, 0.82, lb.col);
    }
    sctx.font = '600 10px -apple-system, sans-serif';
    sctx.fillStyle = '#475569';
    sctx.textAlign = 'right';
    for (const lb of ladderBands) {
      sctx.fillText(lb.kda, 34, lb.y + 3);
    }

    // Lanes 1..5: BSA Standard Dilution Series (0.25, 0.5, 1.0, 2.0, 4.0 µg)
    // Intensity scaled monotonically with mild realistic Beer-Lambert curvature
    const bsaStds = [
      { label: 'BSA 0.25', mass: 0.25, strength: 0.16, h: 11 },
      { label: 'BSA 0.5', mass: 0.5, strength: 0.30, h: 12 },
      { label: 'BSA 1.0', mass: 1.0, strength: 0.54, h: 14 },
      { label: 'BSA 2.0', mass: 2.0, strength: 0.88, h: 16 },
      { label: 'BSA 4.0', mass: 4.0, strength: 1.32, h: 20 }
    ];
    const coomassieRgb = [28, 63, 148];

    bsaStds.forEach((b, idx) => {
      const lx = laneX[idx + 1];
      drawBand(sctx, lx, bsaY, 46, b.h, b.strength, coomassieRgb);
      // Very faint BSA dimer band at ~133 kDa for realism
      drawBand(sctx, lx, 118, 42, 8, b.strength * 0.08, coomassieRgb);
    });

    // Lanes 6..8: 3 Unknown Samples (target at ~55 kDa + faint lysate background for WT/Induced)
    const sampleConfigs = [
      {
        label: 'Sample A (WT)',
        sdsStrength: 0.42, // ~0.75 µg
        sdsH: 13,
        lysate: 0.26,
        blotStrength: 0.38,
        blotH: 14,
        vol: 10,
        dil: 1
      },
      {
        label: 'Sample B (Induced)',
        sdsStrength: 0.84, // ~1.9 µg
        sdsH: 16,
        lysate: 0.28,
        blotStrength: 1.08,
        blotH: 18,
        vol: 10,
        dil: 2
      },
      {
        label: 'Sample C (Purified)',
        sdsStrength: 1.06, // ~2.8 µg
        sdsH: 18,
        lysate: 0.04,
        blotStrength: 1.36,
        blotH: 20,
        vol: 10,
        dil: 5
      }
    ];

    sampleConfigs.forEach((sc, idx) => {
      const lx = laneX[idx + 6];
      // Background E. coli / cell lysate bands
      if (sc.lysate > 0.05) {
        const bgPositions = [95, 132, 162, 258, 294, 338, 376];
        bgPositions.forEach((py, j) => {
          drawBand(sctx, lx, py, 44, 9, sc.lysate * (0.45 + (j % 3) * 0.22), coomassieRgb);
        });
      }
      // Target band at ~55 kDa
      drawBand(sctx, lx, targetY, 48, sc.sdsH, sc.sdsStrength, coomassieRgb);
    });

    addNoise(sctx, W, H, 8, rand);

    // ========================================================
    // 2. Chemiluminescent Western Blot (Bright bands on dark bg)
    // ========================================================
    const blotCanvas = document.createElement('canvas');
    blotCanvas.width = W;
    blotCanvas.height = H;
    const bctx = blotCanvas.getContext('2d');

    const blotBg = bctx.createLinearGradient(0, 0, W, H);
    blotBg.addColorStop(0, '#111827');
    blotBg.addColorStop(0.5, '#172033');
    blotBg.addColorStop(1, '#0f172a');
    bctx.fillStyle = blotBg;
    bctx.fillRect(0, 0, W, H);

    // Subtle membrane border
    bctx.strokeStyle = 'rgba(148, 163, 184, 0.16)';
    bctx.lineWidth = 2;
    bctx.strokeRect(18, 22, W - 36, H - 38);

    // Faint chemiluminescent marker ticks on lane 0
    bctx.font = '600 10px -apple-system, sans-serif';
    bctx.fillStyle = 'rgba(148, 163, 184, 0.55)';
    bctx.textAlign = 'right';
    [75, 50, 37].forEach((kda) => {
      const match = ladderBands.find((l) => l.kda === String(kda));
      if (match) {
        drawBand(bctx, laneX[0], match.y, 26, 7, 0.22, [203, 213, 225]);
        bctx.fillText(String(kda), 34, match.y + 3);
      }
    });

    // Optional recombinant target standard curve on Western Blot?
    // Keep BSA lanes blank on blot (authentic antibody specificity!) and show crisp target bands in sample lanes
    const eclRgb = [235, 248, 255];
    sampleConfigs.forEach((sc, idx) => {
      const lx = laneX[idx + 6];
      drawBand(bctx, lx, targetY, 50, sc.blotH, sc.blotStrength, eclRgb);
      // Tiny non-specific faint band at 37 kDa in crude lysate lanes
      if (sc.lysate > 0.1) {
        drawBand(bctx, lx, 286, 40, 8, 0.12, eclRgb);
      }
    });

    addNoise(bctx, W, H, 10, rand);

    // Pre-placed ROI definitions (identical box size 56 x 34 for clean densitometry!)
    const boxW = 56;
    const boxH = 34;

    const sdsRois = [
      ...bsaStds.map((b, idx) => ({
        role: 'standard',
        label: b.label,
        knownMass: b.mass,
        x: laneX[idx + 1] - boxW / 2,
        y: bsaY - boxH / 2,
        w: boxW,
        h: boxH,
        volumeUl: 10,
        dilution: 1
      })),
      ...sampleConfigs.map((sc, idx) => ({
        role: 'sample',
        label: sc.label,
        x: laneX[idx + 6] - boxW / 2,
        y: targetY - boxH / 2,
        w: boxW,
        h: boxH,
        volumeUl: sc.vol,
        dilution: sc.dil
      }))
    ];

    const blotRois = sampleConfigs.map((sc, idx) => ({
      role: 'sample',
      label: sc.label,
      x: laneX[idx + 6] - boxW / 2,
      y: targetY - boxH / 2,
      w: boxW,
      h: boxH,
      volumeUl: sc.vol,
      dilution: sc.dil
    }));

    return {
      sdsImage: sdsCanvas.toDataURL('image/png'),
      blotImage: blotCanvas.toDataURL('image/png'),
      sdsRois,
      blotRois
    };
  }

  return {
    generateDemoDataset
  };
})();
