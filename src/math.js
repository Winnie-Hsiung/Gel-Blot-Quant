/**
 * GelBlot Quant — Densitometry, Regression & Protein Quantification Math
 */
window.GelBlotMath = (function () {
  'use strict';

  /**
   * Convert RGB pixel to luminance (0..255)
   */
  function rgbToGray(r, g, b) {
    return 0.299 * r + 0.587 * g + 0.114 * b;
  }

  /**
   * Compute signal intensity from raw pixel luminance (0..255).
   * - darkBands=true  (Coomassie SDS-PAGE, colorimetric blot): darker pixel = higher signal (255 - gray)
   * - darkBands=false (Chemiluminescence / fluorescence on dark bg): brighter pixel = higher signal (gray)
   */
  function pixelSignal(gray, darkBands) {
    return darkBands ? 255 - gray : gray;
  }

  /**
   * Compute median of a numeric array
   */
  function median(values) {
    if (!values.length) return 0;
    const sorted = values.slice().sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    return sorted.length % 2 === 0
      ? (sorted[mid - 1] + sorted[mid]) / 2
      : sorted[mid];
  }

  /**
   * Quantify a single ROI box on an ImageData buffer.
   *
   * @param {ImageData} imageData - Raw pixel data of the transformed (rotated) image
   * @param {{x:number, y:number, w:number, h:number}} roi - Box in image pixel coordinates
   * @param {Object} options
   * @param {boolean} options.darkBands - true if bands are darker than background
   * @param {string} options.bgMethod - 'local-ring' | 'bg-roi' | 'min-pixel' | 'none'
   * @param {number|null} options.globalBgSignal - Mean signal from user-drawn background ROI(s)
   */
  function quantifyROI(imageData, roi, options) {
    const { width, height, data } = imageData;
    const darkBands = options.darkBands !== false;
    const bgMethod = options.bgMethod || 'local-ring';

    const x0 = Math.max(0, Math.min(width - 1, Math.round(roi.x)));
    const y0 = Math.max(0, Math.min(height - 1, Math.round(roi.y)));
    const x1 = Math.max(x0 + 1, Math.min(width, Math.round(roi.x + roi.w)));
    const y1 = Math.max(y0 + 1, Math.min(height, Math.round(roi.y + roi.h)));

    const area = (x1 - x0) * (y1 - y0);
    if (area <= 0) {
      return {
        area: 0,
        rawIntDen: 0,
        meanSignal: 0,
        bgSignal: 0,
        netIntDen: 0,
        netMean: 0,
        peakSignal: 0,
        saturatedPct: 0,
        profile: []
      };
    }

    const signals = new Float32Array(area);
    let idx = 0;
    let rawSum = 0;
    let minSignal = 255;
    let maxSignal = 0;
    let saturatedCount = 0;

    // Also compute 1D vertical profile (average signal per row across ROI)
    const rowCount = y1 - y0;
    const colCount = x1 - x0;
    const rowSums = new Float32Array(rowCount);

    for (let y = y0; y < y1; y++) {
      let rSum = 0;
      for (let x = x0; x < x1; x++) {
        const p = (y * width + x) * 4;
        const gray = rgbToGray(data[p], data[p + 1], data[p + 2]);
        const sig = pixelSignal(gray, darkBands);
        signals[idx++] = sig;
        rawSum += sig;
        rSum += sig;
        if (sig < minSignal) minSignal = sig;
        if (sig > maxSignal) maxSignal = sig;
        if (sig >= 252) saturatedCount++;
      }
      rowSums[y - y0] = rSum / colCount;
    }

    // Determine background signal level
    let bgSignal = 0;
    if (bgMethod === 'local-ring') {
      const pad = 4;
      const rx0 = Math.max(0, x0 - pad);
      const ry0 = Math.max(0, y0 - pad);
      const rx1 = Math.min(width, x1 + pad);
      const ry1 = Math.min(height, y1 + pad);
      const ringValues = [];
      for (let y = ry0; y < ry1; y++) {
        for (let x = rx0; x < rx1; x++) {
          if (x >= x0 && x < x1 && y >= y0 && y < y1) continue;
          const p = (y * width + x) * 4;
          const gray = rgbToGray(data[p], data[p + 1], data[p + 2]);
          ringValues.push(pixelSignal(gray, darkBands));
        }
      }
      bgSignal = ringValues.length ? median(ringValues) : minSignal;
    } else if (bgMethod === 'bg-roi' && typeof options.globalBgSignal === 'number') {
      bgSignal = options.globalBgSignal;
    } else if (bgMethod === 'min-pixel') {
      bgSignal = minSignal;
    } else {
      bgSignal = 0;
    }

    // Net Integrated Density = sum of positive background-subtracted signal across ROI
    let netSum = 0;
    for (let i = 0; i < signals.length; i++) {
      const diff = signals[i] - bgSignal;
      if (diff > 0) netSum += diff;
    }

    const profile = Array.from(rowSums);

    return {
      area,
      rawIntDen: rawSum,
      meanSignal: rawSum / area,
      bgSignal,
      netIntDen: netSum,
      netMean: netSum / area,
      peakSignal: Math.max(0, maxSignal - bgSignal),
      saturatedPct: (saturatedCount / area) * 100,
      profile
    };
  }

  /**
   * Compute mean signal across one or more dedicated background ROIs
   */
  function computeGlobalBackground(imageData, bgRois, darkBands) {
    if (!imageData || !bgRois || !bgRois.length) return null;
    let totalSignal = 0;
    let totalPixels = 0;
    for (const roi of bgRois) {
      const m = quantifyROI(imageData, roi, { darkBands, bgMethod: 'none' });
      totalSignal += m.rawIntDen;
      totalPixels += m.area;
    }
    return totalPixels > 0 ? totalSignal / totalPixels : null;
  }

  /**
   * Fit standard curve: x = known mass (µg or ng), y = Net Integrated Density
   *
   * @param {Array<{x:number, y:number}>} points
   * @param {'linear'|'linear-zero'|'quadratic'} model
   */
  function fitStandardCurve(points, model) {
    const valid = points.filter(
      (p) => Number.isFinite(p.x) && Number.isFinite(p.y) && p.x >= 0
    );
    const n = valid.length;
    if (n < 2) {
      return { valid: false, reason: 'Add at least 2 standard bands with known amounts.' };
    }

    const xs = valid.map((p) => p.x);
    const ys = valid.map((p) => p.y);
    const minX = Math.min(...xs);
    const maxX = Math.max(...xs);
    const meanY = ys.reduce((a, b) => a + b, 0) / n;
    const ssTot = ys.reduce((acc, y) => acc + (y - meanY) ** 2, 0);

    if (model === 'linear-zero') {
      let sxx = 0;
      let sxy = 0;
      for (let i = 0; i < n; i++) {
        sxx += xs[i] * xs[i];
        sxy += xs[i] * ys[i];
      }
      if (sxx === 0) {
        return { valid: false, reason: 'Standard amounts cannot all be zero.' };
      }
      const m = sxy / sxx;
      const predict = (x) => m * x;
      const ssRes = valid.reduce((acc, p) => acc + (p.y - predict(p.x)) ** 2, 0);
      const r2 = ssTot > 0 ? Math.max(0, 1 - ssRes / ssTot) : 1;
      const invert = (y) => (m > 0 ? Math.max(0, y / m) : null);
      return {
        valid: true,
        model: 'linear-zero',
        coeffs: { m, b: 0 },
        r2,
        minX,
        maxX,
        equation: `y = ${formatSci(m)}·x`,
        predict,
        invert
      };
    }

    if (model === 'quadratic' && n >= 3) {
      // Solve 3x3 normal equations for y = a*x^2 + b*x + c
      let s0 = n, s1 = 0, s2 = 0, s3 = 0, s4 = 0;
      let sy = 0, sxy = 0, sx2y = 0;
      for (let i = 0; i < n; i++) {
        const x = xs[i];
        const y = ys[i];
        const x2 = x * x;
        s1 += x;
        s2 += x2;
        s3 += x2 * x;
        s4 += x2 * x2;
        sy += y;
        sxy += x * y;
        sx2y += x2 * y;
      }
      const sol = solve3x3(
        [
          [s4, s3, s2],
          [s3, s2, s1],
          [s2, s1, s0]
        ],
        [sx2y, sxy, sy]
      );
      if (sol) {
        const [a, b, c] = sol;
        const predict = (x) => a * x * x + b * x + c;
        const ssRes = valid.reduce((acc, p) => acc + (p.y - predict(p.x)) ** 2, 0);
        const r2 = ssTot > 0 ? Math.max(0, 1 - ssRes / ssTot) : 1;

        const invert = (y) => {
          // Solve a*x^2 + b*x + (c - y) = 0 with numerically stable fallback for near-linear fits
          const scaleX = Math.max(1, maxX);
          if (Math.abs(a) * scaleX <= 1e-7 * Math.max(1, Math.abs(b))) {
            return Math.abs(b) > 1e-12 ? Math.max(0, (y - c) / b) : null;
          }
          const cTerm = c - y;
          const disc = b * b - 4 * a * cTerm;
          if (disc < 0) {
            // Clamped at vertex if slightly beyond peak due to saturation
            const vertexX = -b / (2 * a);
            return vertexX >= 0 ? vertexX : null;
          }
          const sqrtD = Math.sqrt(disc);
          // Numerically stable quadratic roots (avoids catastrophic cancellation when |a| is small)
          const q = -0.5 * (b + (b >= 0 ? sqrtD : -sqrtD));
          const r1 = Math.abs(a) > 1e-15 ? q / a : null;
          const r2Root = Math.abs(q) > 1e-15 ? cTerm / q : null;
          const candidates = [r1, r2Root].filter(
            (r) => r !== null && Number.isFinite(r) && r >= -0.05 * scaleX
          );
          if (!candidates.length) return null;
          const mid = (minX + maxX) / 2;
          candidates.sort((u, v) => Math.abs(u - mid) - Math.abs(v - mid));
          return Math.max(0, candidates[0]);
        };

        const signB = b >= 0 ? '+' : '−';
        const signC = c >= 0 ? '+' : '−';
        return {
          valid: true,
          model: 'quadratic',
          coeffs: { a, b, c },
          r2,
          minX,
          maxX,
          equation: `y = ${formatSci(a)}·x² ${signB} ${formatSci(Math.abs(b))}·x ${signC} ${formatSci(Math.abs(c))}`,
          predict,
          invert
        };
      }
    }

    // Default: Linear regression y = m*x + b
    const meanX = xs.reduce((a, b) => a + b, 0) / n;
    let num = 0;
    let den = 0;
    for (let i = 0; i < n; i++) {
      num += (xs[i] - meanX) * (ys[i] - meanY);
      den += (xs[i] - meanX) ** 2;
    }
    if (den === 0) {
      return { valid: false, reason: 'Standards must have at least 2 distinct amounts.' };
    }
    const m = num / den;
    const b = meanY - m * meanX;
    const predict = (x) => m * x + b;
    const ssRes = valid.reduce((acc, p) => acc + (p.y - predict(p.x)) ** 2, 0);
    const r2 = ssTot > 0 ? Math.max(0, 1 - ssRes / ssTot) : 1;
    const invert = (y) => (Math.abs(m) > 1e-12 ? Math.max(0, (y - b) / m) : null);
    const signB = b >= 0 ? '+' : '−';

    return {
      valid: true,
      model: 'linear',
      coeffs: { m, b },
      r2,
      minX,
      maxX,
      equation: `y = ${formatSci(m)}·x ${signB} ${formatSci(Math.abs(b))}`,
      predict,
      invert
    };
  }

  /**
   * Solve 3x3 linear system via Gaussian elimination with partial pivoting
   */
  function solve3x3(A, B) {
    const M = A.map((row, i) => [...row, B[i]]);
    for (let col = 0; col < 3; col++) {
      let pivot = col;
      for (let row = col + 1; row < 3; row++) {
        if (Math.abs(M[row][col]) > Math.abs(M[pivot][col])) pivot = row;
      }
      if (Math.abs(M[pivot][col]) < 1e-12) return null;
      [M[col], M[pivot]] = [M[pivot], M[col]];
      for (let row = col + 1; row < 3; row++) {
        const factor = M[row][col] / M[col][col];
        for (let j = col; j < 4; j++) M[row][j] -= factor * M[col][j];
      }
    }
    const x = [0, 0, 0];
    for (let i = 2; i >= 0; i--) {
      let sum = M[i][3];
      for (let j = i + 1; j < 3; j++) sum -= M[i][j] * x[j];
      x[i] = sum / M[i][i];
    }
    return x;
  }

  /**
   * Calculate protein concentration from estimated band mass.
   *
   * @param {number|null} mass - Estimated mass in massUnit ('ug' or 'ng')
   * @param {string} massUnit - 'ug' | 'ng'
   * @param {number} volumeUl - Loaded volume in µL
   * @param {number} dilutionFactor - e.g. 1 for undiluted, 10 for 1:10 dilution
   * @param {number|null} mwKda - Optional protein molecular weight in kDa
   */
  function computeConcentration(mass, massUnit, volumeUl, dilutionFactor, mwKda) {
    if (mass === null || !Number.isFinite(mass) || volumeUl <= 0) {
      return {
        massUg: null,
        mgPerMl: null,
        ugPerMl: null,
        uM: null
      };
    }
    const dil = dilutionFactor > 0 ? dilutionFactor : 1;
    const massUg = massUnit === 'ng' ? mass / 1000 : mass;
    // µg / µL == mg / mL
    const mgPerMl = (massUg / volumeUl) * dil;
    const ugPerMl = mgPerMl * 1000;
    // µM = (mg/mL * 1000) / MW(kDa) = (µg/mL) / MW(kDa)
    const uM = mwKda && mwKda > 0 ? ugPerMl / mwKda : null;

    return {
      massUg,
      mgPerMl,
      ugPerMl,
      uM
    };
  }

  /**
   * Determine whether a sample's estimated mass lies inside the standard curve range.
   */
  function rangeStatus(mass, curve) {
    if (!curve || !curve.valid || mass === null || !Number.isFinite(mass)) {
      return { code: 'none', label: 'No Curve' };
    }
    if (mass < curve.minX * 0.98) {
      return { code: 'low', label: 'Below Std' };
    }
    if (mass > curve.maxX * 1.02) {
      return { code: 'high', label: 'Above Std' };
    }
    return { code: 'ok', label: 'In Range' };
  }

  function formatSci(val) {
    if (!Number.isFinite(val)) return '0';
    const abs = Math.abs(val);
    if (abs === 0) return '0';
    if (abs >= 10000 || abs < 0.01) {
      return val.toExponential(2);
    }
    if (abs >= 100) return val.toFixed(1);
    return val.toFixed(3);
  }

  return {
    rgbToGray,
    pixelSignal,
    quantifyROI,
    computeGlobalBackground,
    fitStandardCurve,
    computeConcentration,
    rangeStatus,
    formatSci
  };
})();
