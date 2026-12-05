/**
 * GelBlot Quant — Publication-Grade SVG Charts
 * 1. BSA Standard Curve + Sample Overlay
 * 2. 1D Band Intensity Profile with Background Baseline
 * 3. SDS-PAGE vs Western Blot Comparison Chart
 */
window.GelBlotCharts = (function () {
  'use strict';

  const SVG_NS = 'http://www.w3.org/2000/svg';

  function el(tag, attrs, text) {
    const node = document.createElementNS(SVG_NS, tag);
    if (attrs) {
      for (const [k, v] of Object.entries(attrs)) {
        node.setAttribute(k, String(v));
      }
    }
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function niceTicks(maxVal, count) {
    if (!Number.isFinite(maxVal) || maxVal <= 0) return [0, 1];
    const rough = maxVal / count;
    const pow10 = Math.pow(10, Math.floor(Math.log10(rough)));
    const frac = rough / pow10;
    let step;
    if (frac <= 1.2) step = 1 * pow10;
    else if (frac <= 2.5) step = 2 * pow10;
    else if (frac <= 5.5) step = 5 * pow10;
    else step = 10 * pow10;

    const ticks = [];
    for (let v = 0; v <= maxVal + step * 0.5; v += step) {
      ticks.push(Number(v.toPrecision(6)));
      if (ticks.length > 10) break;
    }
    return ticks;
  }

  function formatAxisNum(v) {
    if (v === 0) return '0';
    if (Math.abs(v) >= 1e6) return (v / 1e6).toFixed(1) + 'M';
    if (Math.abs(v) >= 1e3) return (v / 1e3).toFixed(v >= 1e4 ? 0 : 1) + 'k';
    if (Math.abs(v) < 0.01) return v.toExponential(1);
    return Number(v.toFixed(2)).toString();
  }

  /**
   * Render Standard Curve SVG
   */
  function renderStandardCurve(svg, { curve, standards, samples, massUnit }) {
    svg.innerHTML = '';
    const W = 540;
    const H = 285;
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);

    const pad = { top: 24, right: 24, bottom: 46, left: 64 };
    const plotW = W - pad.left - pad.right;
    const plotH = H - pad.top - pad.bottom;

    if (!curve || !curve.valid) {
      svg.appendChild(
        el(
          'text',
          {
            x: W / 2,
            y: H / 2,
            'text-anchor': 'middle',
            fill: '#64748b',
            'font-size': 13
          },
          (curve && curve.reason) || 'Add at least 2 BSA standard bands to generate a curve.'
        )
      );
      return;
    }

    const validStds = standards.filter((s) => Number.isFinite(s.knownMass) && s.knownMass >= 0);
    const validSamples = samples.filter((s) => s.estMass !== null && Number.isFinite(s.estMass));

    const maxXData = Math.max(
      ...validStds.map((s) => s.knownMass),
      ...validSamples.map((s) => s.estMass),
      0.1
    );
    const maxYData = Math.max(
      ...validStds.map((s) => s.metrics.netIntDen),
      ...validSamples.map((s) => s.metrics.netIntDen),
      10
    );

    const xTicks = niceTicks(maxXData * 1.12, 5);
    const yTicks = niceTicks(maxYData * 1.15, 5);
    const xMax = xTicks[xTicks.length - 1];
    const yMax = yTicks[yTicks.length - 1];

    const sx = (x) => pad.left + (Math.max(0, x) / xMax) * plotW;
    const sy = (y) => pad.top + plotH - (Math.max(0, y) / yMax) * plotH;

    // Gridlines & Y-ticks
    for (const yv of yTicks) {
      const yy = sy(yv);
      svg.appendChild(
        el('line', {
          x1: pad.left,
          y1: yy,
          x2: W - pad.right,
          y2: yy,
          stroke: '#e2e8f0',
          'stroke-width': 1
        })
      );
      svg.appendChild(
        el(
          'text',
          {
            x: pad.left - 8,
            y: yy + 4,
            'text-anchor': 'end',
            fill: '#64748b',
            'font-size': 11
          },
          formatAxisNum(yv)
        )
      );
    }

    // X-ticks
    for (const xv of xTicks) {
      const xx = sx(xv);
      svg.appendChild(
        el('line', {
          x1: xx,
          y1: pad.top,
          x2: xx,
          y2: pad.top + plotH,
          stroke: '#f1f5f9',
          'stroke-width': 1
        })
      );
      svg.appendChild(
        el(
          'text',
          {
            x: xx,
            y: pad.top + plotH + 17,
            'text-anchor': 'middle',
            fill: '#64748b',
            'font-size': 11
          },
          formatAxisNum(xv)
        )
      );
    }

    // Axes
    svg.appendChild(
      el('line', {
        x1: pad.left,
        y1: pad.top,
        x2: pad.left,
        y2: pad.top + plotH,
        stroke: '#94a3b8',
        'stroke-width': 1.25
      })
    );
    svg.appendChild(
      el('line', {
        x1: pad.left,
        y1: pad.top + plotH,
        x2: W - pad.right,
        y2: pad.top + plotH,
        stroke: '#94a3b8',
        'stroke-width': 1.25
      })
    );

    // Axis Labels
    const unitLabel = massUnit === 'ng' ? 'ng' : 'µg';
    svg.appendChild(
      el(
        'text',
        {
          x: pad.left + plotW / 2,
          y: H - 8,
          'text-anchor': 'middle',
          fill: '#334155',
          'font-size': 11.5,
          'font-weight': 600
        },
        `Standard Protein Load (${unitLabel})`
      )
    );
    svg.appendChild(
      el(
        'text',
        {
          x: 15,
          y: pad.top + plotH / 2,
          'text-anchor': 'middle',
          fill: '#334155',
          'font-size': 11.5,
          'font-weight': 600,
          transform: `rotate(-90 15 ${pad.top + plotH / 2})`
        },
        'Net Integrated Density'
      )
    );

    // Shaded standard dynamic range [minX, maxX]
    const rx1 = sx(curve.minX);
    const rx2 = sx(curve.maxX);
    svg.appendChild(
      el('rect', {
        x: rx1,
        y: pad.top,
        width: Math.max(0, rx2 - rx1),
        height: plotH,
        fill: 'rgba(245, 158, 11, 0.06)'
      })
    );

    // Fitted curve path
    const steps = 60;
    let d = '';
    for (let i = 0; i <= steps; i++) {
      const xv = (xMax * i) / steps;
      const yv = curve.predict(xv);
      if (yv < -yMax * 0.05 || yv > yMax * 1.15) continue;
      const px = sx(xv);
      const py = sy(Math.max(0, Math.min(yMax, yv)));
      d += (d ? ' L ' : 'M ') + `${px.toFixed(1)} ${py.toFixed(1)}`;
    }
    if (d) {
      svg.appendChild(
        el('path', {
          d,
          fill: 'none',
          stroke: '#d97706',
          'stroke-width': 2.2,
          'stroke-linecap': 'round'
        })
      );
    }

    // Sample drop-lines & diamonds
    for (const s of validSamples) {
      const px = sx(s.estMass);
      const py = sy(s.metrics.netIntDen);
      svg.appendChild(
        el('line', {
          x1: px,
          y1: py,
          x2: px,
          y2: pad.top + plotH,
          stroke: '#0284c7',
          'stroke-width': 1,
          'stroke-dasharray': '3,3',
          opacity: 0.7
        })
      );
      const r = 5.5;
      const diamond = el('polygon', {
        points: `${px},${py - r} ${px + r},${py} ${px},${py + r} ${px - r},${py}`,
        fill: '#0284c7',
        stroke: '#ffffff',
        'stroke-width': 1.5
      });
      diamond.appendChild(
        el(
          'title',
          {},
          `${s.label}: ${s.estMass.toFixed(3)} ${unitLabel} (Net IntDen: ${Math.round(
            s.metrics.netIntDen
          ).toLocaleString()})`
        )
      );
      svg.appendChild(diamond);

      svg.appendChild(
        el(
          'text',
          {
            x: px + 7,
            y: py - 6,
            fill: '#0369a1',
            'font-size': 10,
            'font-weight': 600
          },
          s.label
        )
      );
    }

    // Standard circles
    for (const s of validStds) {
      const px = sx(s.knownMass);
      const py = sy(s.metrics.netIntDen);
      const circle = el('circle', {
        cx: px,
        cy: py,
        r: 4.8,
        fill: '#f59e0b',
        stroke: '#ffffff',
        'stroke-width': 1.5
      });
      circle.appendChild(
        el(
          'title',
          {},
          `${s.label}: ${s.knownMass} ${unitLabel} (Net IntDen: ${Math.round(
            s.metrics.netIntDen
          ).toLocaleString()})`
        )
      );
      svg.appendChild(circle);
    }

    // Legend in top-left of plot area
    const legX = pad.left + 10;
    const legY = pad.top + 8;
    svg.appendChild(el('circle', { cx: legX + 5, cy: legY + 5, r: 4, fill: '#f59e0b' }));
    svg.appendChild(
      el('text', { x: legX + 14, y: legY + 9, fill: '#475569', 'font-size': 10.5 }, 'Standards')
    );
    svg.appendChild(
      el('polygon', {
        points: `${legX + 78},${legY + 1} ${legX + 82},${legY + 5} ${legX + 78},${legY + 9} ${
          legX + 74
        },${legY + 5}`,
        fill: '#0284c7'
      })
    );
    svg.appendChild(
      el('text', { x: legX + 87, y: legY + 9, fill: '#475569', 'font-size': 10.5 }, 'Samples')
    );
  }

  /**
   * Render 1D Band Intensity Profile for selected ROI
   */
  function renderBandProfile(svg, roiResult) {
    svg.innerHTML = '';
    const W = 420;
    const H = 138;
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);

    if (!roiResult || !roiResult.metrics || !roiResult.metrics.profile.length) {
      svg.appendChild(
        el(
          'text',
          {
            x: W / 2,
            y: H / 2,
            'text-anchor': 'middle',
            fill: '#64748b',
            'font-size': 12
          },
          'Select any ROI band to inspect its vertical intensity profile & baseline.'
        )
      );
      return;
    }

    const { profile, bgSignal } = roiResult.metrics;
    const pad = { top: 14, right: 16, bottom: 26, left: 42 };
    const plotW = W - pad.left - pad.right;
    const plotH = H - pad.top - pad.bottom;

    const maxVal = Math.max(255, ...profile);
    const sx = (i) =>
      pad.left + (profile.length > 1 ? (i / (profile.length - 1)) * plotW : plotW / 2);
    const sy = (v) => pad.top + plotH - (Math.max(0, Math.min(255, v)) / maxVal) * plotH;

    // Y grid (0, 128, 255)
    for (const v of [0, 128, 255]) {
      const yy = sy(v);
      svg.appendChild(
        el('line', {
          x1: pad.left,
          y1: yy,
          x2: W - pad.right,
          y2: yy,
          stroke: v === 255 ? '#fecaca' : '#e2e8f0',
          'stroke-width': 1,
          'stroke-dasharray': v === 255 ? '3,2' : ''
        })
      );
      svg.appendChild(
        el(
          'text',
          {
            x: pad.left - 6,
            y: yy + 3.5,
            'text-anchor': 'end',
            fill: '#64748b',
            'font-size': 10
          },
          String(v)
        )
      );
    }

    // Shaded net signal area above bgSignal
    const bgY = sy(bgSignal);
    let areaD = `M ${sx(0).toFixed(1)} ${bgY.toFixed(1)}`;
    let lineD = '';
    for (let i = 0; i < profile.length; i++) {
      const px = sx(i);
      const py = sy(profile[i]);
      const pyNet = sy(Math.max(bgSignal, profile[i]));
      areaD += ` L ${px.toFixed(1)} ${pyNet.toFixed(1)}`;
      lineD += (i === 0 ? 'M ' : ' L ') + `${px.toFixed(1)} ${py.toFixed(1)}`;
    }
    areaD += ` L ${sx(profile.length - 1).toFixed(1)} ${bgY.toFixed(1)} Z`;

    const color = roiResult.role === 'standard' ? '#d97706' : '#0284c7';
    svg.appendChild(
      el('path', {
        d: areaD,
        fill: roiResult.role === 'standard' ? 'rgba(245,158,11,0.22)' : 'rgba(14,165,233,0.22)'
      })
    );
    svg.appendChild(
      el('path', {
        d: lineD,
        fill: 'none',
        stroke: color,
        'stroke-width': 2
      })
    );

    // Background baseline
    svg.appendChild(
      el('line', {
        x1: pad.left,
        y1: bgY,
        x2: W - pad.right,
        y2: bgY,
        stroke: '#64748b',
        'stroke-width': 1.25,
        'stroke-dasharray': '4,3'
      })
    );

    svg.appendChild(
      el(
        'text',
        {
          x: pad.left + plotW / 2,
          y: H - 6,
          'text-anchor': 'middle',
          fill: '#475569',
          'font-size': 10.5
        },
        `Vertical Scan (${roiResult.label}) — Baseline: ${bgSignal.toFixed(1)}`
      )
    );
  }

  /**
   * Render SDS-PAGE vs Western Blot Comparison Grouped Bar Chart
   */
  function renderComparisonChart(svg, rows) {
    svg.innerHTML = '';
    const W = 540;
    const H = 240;
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);

    const valid = rows.filter(
      (r) => (r.sdsConcMgMl !== null && r.sdsConcMgMl >= 0) || (r.blotRelNorm !== null && r.blotRelNorm >= 0)
    );

    if (!valid.length) {
      svg.appendChild(
        el(
          'text',
          {
            x: W / 2,
            y: H / 2,
            'text-anchor': 'middle',
            fill: '#64748b',
            'font-size': 13
          },
          'Add matching samples on SDS-PAGE and Western Blot to compare side-by-side.'
        )
      );
      return;
    }

    const pad = { top: 28, right: 20, bottom: 44, left: 52 };
    const plotW = W - pad.left - pad.right;
    const plotH = H - pad.top - pad.bottom;

    // Normalize both series relative to max = 100% for visual comparison, or show fold-change!
    // Fold-change relative to reference (or max if no reference) is immediately intuitive on one Y-axis.
    const vals = [];
    for (const r of valid) {
      if (Number.isFinite(r.sdsFold)) vals.push(r.sdsFold);
      if (Number.isFinite(r.blotFold)) vals.push(r.blotFold);
      if (Number.isFinite(r.normFold)) vals.push(r.normFold);
    }
    const maxVal = Math.max(1.2, ...vals);
    const yTicks = niceTicks(maxVal * 1.12, 4);
    const yMax = yTicks[yTicks.length - 1];
    const sy = (v) => pad.top + plotH - (Math.max(0, v) / yMax) * plotH;

    // Gridlines
    for (const yv of yTicks) {
      const yy = sy(yv);
      svg.appendChild(
        el('line', {
          x1: pad.left,
          y1: yy,
          x2: W - pad.right,
          y2: yy,
          stroke: yv === 1 ? '#cbd5e1' : '#f1f5f9',
          'stroke-width': yv === 1 ? 1.2 : 1,
          'stroke-dasharray': yv === 1 ? '4,3' : ''
        })
      );
      svg.appendChild(
        el(
          'text',
          {
            x: pad.left - 8,
            y: yy + 4,
            'text-anchor': 'end',
            fill: '#64748b',
            'font-size': 10.5
          },
          `${yv.toFixed(1)}×`
        )
      );
    }

    // Axes
    svg.appendChild(
      el('line', {
        x1: pad.left,
        y1: pad.top,
        x2: pad.left,
        y2: pad.top + plotH,
        stroke: '#94a3b8',
        'stroke-width': 1.2
      })
    );
    svg.appendChild(
      el('line', {
        x1: pad.left,
        y1: pad.top + plotH,
        x2: W - pad.right,
        y2: pad.top + plotH,
        stroke: '#94a3b8',
        'stroke-width': 1.2
      })
    );

    const groupW = plotW / valid.length;
    const barW = Math.min(26, Math.max(10, (groupW - 22) / 3));

    valid.forEach((r, idx) => {
      const cx = pad.left + groupW * (idx + 0.5);
      const series = [
        { val: r.sdsFold, color: '#2563eb', label: 'SDS-PAGE Protein' },
        { val: r.blotFold, color: '#0d9488', label: 'Western Blot Signal' },
        { val: r.normFold, color: '#7c3aed', label: 'Blot / SDS Ratio' }
      ];
      const startX = cx - (barW * 3 + 6) / 2;

      series.forEach((s, si) => {
        if (!Number.isFinite(s.val)) return;
        const bx = startX + si * (barW + 3);
        const by = sy(s.val);
        const bh = Math.max(0, pad.top + plotH - by);
        const rect = el('rect', {
          x: bx,
          y: by,
          width: barW,
          height: bh,
          rx: 3,
          fill: s.color
        });
        rect.appendChild(
          el('title', {}, `${r.label} — ${s.label}: ${s.val.toFixed(2)}×`)
        );
        svg.appendChild(rect);
      });

      const shortName = r.label.length > 14 ? r.label.slice(0, 13) + '…' : r.label;
      svg.appendChild(
        el(
          'text',
          {
            x: cx,
            y: pad.top + plotH + 17,
            'text-anchor': 'middle',
            fill: '#334155',
            'font-size': 11,
            'font-weight': 500
          },
          shortName
        )
      );
    });

    // Legend
    const legItems = [
      { color: '#2563eb', text: 'SDS-PAGE Load (Fold)' },
      { color: '#0d9488', text: 'Western Blot Signal (Fold)' },
      { color: '#7c3aed', text: 'Normalized Blot/SDS Ratio' }
    ];
    let lx = pad.left + 4;
    for (const item of legItems) {
      svg.appendChild(el('rect', { x: lx, y: 8, width: 10, height: 10, rx: 2, fill: item.color }));
      svg.appendChild(
        el('text', { x: lx + 14, y: 17, fill: '#475569', 'font-size': 10.5 }, item.text)
      );
      lx += item.text.length * 6.1 + 26;
    }

    svg.appendChild(
      el(
        'text',
        {
          x: 15,
          y: pad.top + plotH / 2,
          'text-anchor': 'middle',
          fill: '#334155',
          'font-size': 11,
          'font-weight': 600,
          transform: `rotate(-90 15 ${pad.top + plotH / 2})`
        },
        'Fold Change vs Ref'
      )
    );
  }

  return {
    renderStandardCurve,
    renderBandProfile,
    renderComparisonChart
  };
})();
