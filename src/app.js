/**
 * GelBlot Quant — Main Application Controller
 */
(function () {
  'use strict';

  const MathLib = window.GelBlotMath;
  const Charts = window.GelBlotCharts;
  const Demo = window.GelBlotDemo;
  const GelCanvasPanel = window.GelCanvasPanel;

  const state = {
    standardName: 'BSA',
    massUnit: 'ug', // 'ug' | 'ng'
    fitModel: 'linear', // 'linear' | 'linear-zero' | 'quadratic'
    mwKda: 55,
    activeCurvePanel: 'sds', // 'sds' | 'blot'
    activeSamplePanel: 'sds', // 'sds' | 'blot'
    selectedPanel: 'sds',
    selectedRoiId: null,
    refSampleName: ''
  };

  // Instantiate both interactive panels
  const sdsPanel = new GelCanvasPanel({
    id: 'sds',
    canvas: document.getElementById('sds-canvas'),
    container: document.getElementById('sds-canvas-wrap'),
    emptyState: document.getElementById('sds-empty'),
    defaultDarkBands: true,
    onChange: () => recomputeAndRender(),
    onSelect: (id) => {
      if (id) {
        state.selectedPanel = 'sds';
        state.selectedRoiId = id;
      }
      recomputeAndRender();
    }
  });

  const blotPanel = new GelCanvasPanel({
    id: 'blot',
    canvas: document.getElementById('blot-canvas'),
    container: document.getElementById('blot-canvas-wrap'),
    emptyState: document.getElementById('blot-empty'),
    defaultDarkBands: false,
    onChange: () => recomputeAndRender(),
    onSelect: (id) => {
      if (id) {
        state.selectedPanel = 'blot';
        state.selectedRoiId = id;
      }
      recomputeAndRender();
    }
  });

  const panels = { sds: sdsPanel, blot: blotPanel };

  // Latest computed snapshot (for CSV export)
  let latestSnapshot = null;

  /**
   * Wire up per-panel controls (upload, tools, polarity, bg, sliders)
   */
  function wirePanelControls(panelKey) {
    const panel = panels[panelKey];
    const $ = (suffix) => document.getElementById(`${panelKey}-${suffix}`);

    $('file-input').addEventListener('change', (e) => {
      const file = e.target.files && e.target.files[0];
      if (file) {
        panel.loadFile(file);
        e.target.value = '';
      }
    });

    // Tool buttons
    const toolGroup = document.querySelector(`.tool-group[data-panel="${panelKey}"]`);
    toolGroup.querySelectorAll('.tool-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        toolGroup.querySelectorAll('.tool-btn').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        panel.setTool(btn.dataset.tool);
      });
    });

    // Quick ROI actions
    $('clone-right').addEventListener('click', () => panel.cloneSelectedRight());
    $('match-size').addEventListener('click', () => panel.matchAllSizesToSelected());
    $('delete-roi').addEventListener('click', () => {
      if (panel.selectedId) panel.deleteROI(panel.selectedId);
    });
    $('clear-rois').addEventListener('click', () => {
      if (panel.rois.length && confirm(`Clear all ROIs on ${panelKey.toUpperCase()}?`)) {
        panel.clearROIs();
      }
    });

    // Polarity & background method
    $('polarity').addEventListener('change', (e) => {
      panel.setQuantSettings({ darkBands: e.target.value === 'dark' });
    });
    $('bg-method').addEventListener('change', (e) => {
      panel.setQuantSettings({ bgMethod: e.target.value });
    });

    // Display-only checkboxes
    $('invert').addEventListener('change', (e) => {
      panel.setDisplaySettings({ displayInvert: e.target.checked });
    });
    $('sat').addEventListener('change', (e) => {
      panel.setDisplaySettings({ showSaturation: e.target.checked });
    });

    // Sliders
    $('rot').addEventListener('input', (e) => {
      const val = parseFloat(e.target.value);
      $('rot-val').textContent = `${val}°`;
      panel.setRotation(val);
    });
    $('contrast').addEventListener('input', (e) => {
      panel.setDisplaySettings({ contrast: parseFloat(e.target.value) });
    });
    $('brightness').addEventListener('input', (e) => {
      panel.setDisplaySettings({ brightness: parseFloat(e.target.value) });
    });
    $('zoom').addEventListener('input', (e) => {
      const z = parseFloat(e.target.value);
      $('zoom-val').textContent = `${Math.round(z * 100)}%`;
      panel.setDisplaySettings({ zoom: z });
    });
  }

  wirePanelControls('sds');
  wirePanelControls('blot');

  // Keyboard delete shortcut for selected ROI (only when not editing an input)
  window.addEventListener('keydown', (e) => {
    const tag = (document.activeElement && document.activeElement.tagName) || '';
    if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
    if (e.key === 'Delete' || e.key === 'Backspace') {
      const panel = panels[state.selectedPanel];
      if (panel && panel.selectedId) {
        e.preventDefault();
        panel.deleteROI(panel.selectedId);
      }
    }
  });

  // Assay bar controls
  document.getElementById('cfg-std-name').addEventListener('input', (e) => {
    state.standardName = e.target.value.trim() || 'Standard';
    recomputeAndRender();
  });
  document.getElementById('cfg-mass-unit').addEventListener('change', (e) => {
    state.massUnit = e.target.value;
    recomputeAndRender();
  });
  document.getElementById('cfg-fit-model').addEventListener('change', (e) => {
    state.fitModel = e.target.value;
    recomputeAndRender();
  });
  document.getElementById('cfg-mw-kda').addEventListener('input', (e) => {
    const v = parseFloat(e.target.value);
    state.mwKda = Number.isFinite(v) && v > 0 ? v : null;
    recomputeAndRender();
  });

  // Layout switcher
  document.querySelectorAll('.seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.seg-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      const grid = document.getElementById('panels-grid');
      grid.className = `panels-grid layout-${btn.dataset.layout}`;
    });
  });

  // Standard curve panel switcher
  document.querySelectorAll('.tab-pill[data-curve-panel]').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.tab-pill[data-curve-panel]').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      state.activeCurvePanel = btn.dataset.curvePanel;
      recomputeAndRender();
    });
  });

  // Sample table panel switcher (allows renaming & editing Western Blot ROIs too)
  document.querySelectorAll('.tab-pill[data-smp-panel]').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.tab-pill[data-smp-panel]').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      state.activeSamplePanel = btn.dataset.smpPanel;
      recomputeAndRender();
    });
  });

  // Reference sample selector
  document.getElementById('cfg-ref-sample').addEventListener('change', (e) => {
    state.refSampleName = e.target.value;
    recomputeAndRender();
  });

  // Demo loader
  function loadDemo() {
    const demo = Demo.generateDemoDataset();
    state.standardName = 'BSA';
    state.massUnit = 'ug';
    state.fitModel = 'linear';
    state.mwKda = 55;
    document.getElementById('cfg-std-name').value = 'BSA';
    document.getElementById('cfg-mass-unit').value = 'ug';
    document.getElementById('cfg-fit-model').value = 'linear';
    document.getElementById('cfg-mw-kda').value = '55';

    // Reset polarity selectors to match demo images
    document.getElementById('sds-polarity').value = 'dark';
    document.getElementById('blot-polarity').value = 'bright';
    sdsPanel.darkBands = true;
    blotPanel.darkBands = false;

    sdsPanel.clearROIs();
    blotPanel.clearROIs();

    let loadedCount = 0;
    const onBothLoaded = () => {
      loadedCount++;
      if (loadedCount < 2) return;
      demo.sdsRois.forEach((r) => sdsPanel.addROI(r));
      demo.blotRois.forEach((r) => blotPanel.addROI(r));
      const firstSample = sdsPanel.rois.find((r) => r.role === 'sample');
      if (firstSample) {
        sdsPanel.selectROI(firstSample.id);
        state.selectedPanel = 'sds';
        state.selectedRoiId = firstSample.id;
      }
      recomputeAndRender();
    };

    sdsPanel.loadImageSrc(demo.sdsImage, 'demo-coomassie-bsa.png', onBothLoaded);
    blotPanel.loadImageSrc(demo.blotImage, 'demo-western-ecl.png', onBothLoaded);
  }

  document.getElementById('btn-load-demo').addEventListener('click', loadDemo);

  /**
   * Core recomputation & full UI update
   */
  function analyzePanel(panel) {
    const q = panel.quantifyAll();
    const standards = q.rois.filter((r) => r.role === 'standard');
    const samples = q.rois.filter((r) => r.role === 'sample');

    const curvePoints = standards
      .filter((s) => typeof s.knownMass === 'number' && Number.isFinite(s.knownMass))
      .map((s) => ({ x: s.knownMass, y: s.metrics.netIntDen }));

    const curve = MathLib.fitStandardCurve(curvePoints, state.fitModel);

    const enrichedSamples = samples.map((s) => {
      const estMass = curve.valid ? curve.invert(s.metrics.netIntDen) : null;
      const conc = MathLib.computeConcentration(
        estMass,
        state.massUnit,
        s.volumeUl,
        s.dilution,
        state.mwKda
      );
      const range = MathLib.rangeStatus(estMass, curve);
      return { ...s, estMass, conc, range };
    });

    return {
      rois: q.rois,
      standards,
      samples: enrichedSamples,
      curve
    };
  }

  function buildComparison(sdsData, blotData) {
    const map = new Map();
    const normKey = (name) => (name || '').trim().toLowerCase();

    for (const s of sdsData.samples) {
      const k = normKey(s.label);
      if (!map.has(k)) map.set(k, { key: k, label: s.label, sds: null, blot: null });
      map.get(k).sds = s;
    }
    for (const b of blotData.samples) {
      const k = normKey(b.label);
      if (!map.has(k)) map.set(k, { key: k, label: b.label, sds: null, blot: null });
      map.get(k).blot = b;
    }

    const rows = Array.from(map.values()).map((entry) => {
      const sdsMass = entry.sds ? entry.sds.estMass : null;
      const sdsConcMgMl = entry.sds ? entry.sds.conc.mgPerMl : null;
      const sdsNet = entry.sds ? entry.sds.metrics.netIntDen : null;

      const blotNet = entry.blot ? entry.blot.metrics.netIntDen : null;
      const blotConcMgMl = entry.blot ? entry.blot.conc.mgPerMl : null;

      // Specific immunoreactivity / purity ratio: Blot Net IntDen per µg protein on SDS-PAGE
      // Falls back to Blot Net IntDen / SDS Net IntDen if no BSA standard curve yet
      let blotPerSds = null;
      if (blotNet !== null) {
        if (sdsMass !== null && sdsMass > 0) {
          blotPerSds = blotNet / sdsMass;
        } else if (sdsNet !== null && sdsNet > 0) {
          blotPerSds = blotNet / sdsNet;
        }
      }

      return {
        key: entry.key,
        label: entry.label,
        sdsMass,
        sdsConcMgMl,
        sdsNet,
        blotNet,
        blotConcMgMl,
        blotPerSds,
        sdsFold: null,
        blotFold: null,
        normFold: null
      };
    });

    // Update Reference Sample dropdown options
    const refSelect = document.getElementById('cfg-ref-sample');
    const prevRef = state.refSampleName;
    refSelect.innerHTML = '';
    rows.forEach((r) => {
      const opt = document.createElement('option');
      opt.value = r.key;
      opt.textContent = r.label;
      refSelect.appendChild(opt);
    });

    if (rows.length) {
      const match = rows.find((r) => r.key === prevRef);
      state.refSampleName = match ? match.key : rows[0].key;
      refSelect.value = state.refSampleName;
    } else {
      state.refSampleName = '';
    }

    const refRow = rows.find((r) => r.key === state.refSampleName) || rows[0];
    if (refRow) {
      const refSdsMetric =
        refRow.sdsMass !== null && refRow.sdsMass > 0 ? refRow.sdsMass : refRow.sdsNet;
      const refBlotMetric = refRow.blotNet;
      const refRatio = refRow.blotPerSds;

      for (const r of rows) {
        const curSds = r.sdsMass !== null && r.sdsMass > 0 ? r.sdsMass : r.sdsNet;
        if (curSds !== null && refSdsMetric && refSdsMetric > 0) {
          r.sdsFold = curSds / refSdsMetric;
        }
        if (r.blotNet !== null && refBlotMetric && refBlotMetric > 0) {
          r.blotFold = r.blotNet / refBlotMetric;
        }
        if (r.blotPerSds !== null && refRatio && refRatio > 0) {
          r.normFold = r.blotPerSds / refRatio;
        }
      }
    }

    return rows;
  }

  function recomputeAndRender() {
    // Update filenames & unit spans
    document.getElementById('sds-filename').textContent = sdsPanel.fileName || 'No image loaded';
    document.getElementById('blot-filename').textContent = blotPanel.fileName || 'No image loaded';
    const unitTxt = state.massUnit === 'ng' ? 'ng' : 'µg';
    document.querySelectorAll('.unit-mass').forEach((el) => (el.textContent = unitTxt));
    document.getElementById('curve-std-title').textContent = state.standardName;
    document.getElementById('tbl-smp-std-name').textContent = state.standardName;
    document.getElementById('tbl-std-panel-label').textContent =
      state.activeCurvePanel === 'sds' ? 'SDS-PAGE' : 'Western Blot';
    document.getElementById('tbl-smp-panel-label').textContent =
      state.activeSamplePanel === 'sds' ? 'SDS-PAGE' : 'Western Blot';

    const sdsData = analyzePanel(sdsPanel);
    const blotData = analyzePanel(blotPanel);
    const comparisonRows = buildComparison(sdsData, blotData);

    latestSnapshot = { sdsData, blotData, comparisonRows };

    // 1. Standard Curve SVG + Meta
    const activeData = state.activeCurvePanel === 'sds' ? sdsData : blotData;
    const curveMeta = document.getElementById('curve-meta');
    if (activeData.curve.valid) {
      const r2 = activeData.curve.r2;
      const r2Class = r2 >= 0.98 ? 'badge-ok' : r2 >= 0.94 ? 'badge-warn' : 'badge-err';
      curveMeta.innerHTML =
        `<code>${activeData.curve.equation}</code> &nbsp; ` +
        `<span class="status-badge ${r2Class}">R² = ${r2.toFixed(4)}</span> &nbsp; ` +
        `<span>Range: ${activeData.curve.minX}–${activeData.curve.maxX} ${unitTxt}</span>`;
    } else {
      curveMeta.textContent = activeData.curve.reason;
    }

    Charts.renderStandardCurve(document.getElementById('svg-std-curve'), {
      curve: activeData.curve,
      standards: activeData.standards,
      samples: activeData.samples,
      massUnit: state.massUnit
    });

    // 2. Selected Band Inspector & 1D Profile
    const selData = state.selectedPanel === 'sds' ? sdsData : blotData;
    const selRoi = selData.rois.find((r) => r.id === state.selectedRoiId) || null;
    renderInspector(selRoi, state.selectedPanel);

    // 3. Standards Table (for activeCurvePanel)
    renderStandardsTable(
      state.activeCurvePanel === 'sds' ? sdsPanel : blotPanel,
      activeData.standards
    );

    // 4. Sample Concentration Table (for activeSamplePanel)
    const activeSmpPanel = state.activeSamplePanel === 'sds' ? sdsPanel : blotPanel;
    const activeSmpData = state.activeSamplePanel === 'sds' ? sdsData : blotData;
    renderSamplesTable(activeSmpPanel, activeSmpData.samples);

    // 5. SDS-PAGE vs Western Blot Comparison Table & Chart
    renderComparisonTable(comparisonRows);
    Charts.renderComparisonChart(document.getElementById('svg-comparison'), comparisonRows);
  }

  function renderInspector(roi, panelKey) {
    const badge = document.getElementById('inspector-badge');
    const sub = document.getElementById('inspector-sub');
    const mArea = document.getElementById('m-area');
    const mBg = document.getElementById('m-bg');
    const mNet = document.getElementById('m-net');
    const mSat = document.getElementById('m-sat');

    if (!roi) {
      badge.className = 'status-badge badge-neutral';
      badge.textContent = 'No Selection';
      sub.textContent = 'Click any ROI box on either image to inspect peak shape and saturation.';
      mArea.textContent = '—';
      mBg.textContent = '—';
      mNet.textContent = '—';
      mSat.textContent = '—';
      Charts.renderBandProfile(document.getElementById('svg-band-profile'), null);
      return;
    }

    const pLabel = panelKey === 'sds' ? 'SDS-PAGE' : 'Western Blot';
    sub.textContent = `${pLabel} • ${roi.label} (${roi.w} × ${roi.h} px)`;
    const sat = roi.metrics.saturatedPct;
    if (sat >= 2) {
      badge.className = 'status-badge badge-err';
      badge.textContent = `Saturated (${sat.toFixed(1)}%)`;
    } else {
      badge.className = 'status-badge badge-ok';
      badge.textContent = 'Signal OK';
    }

    mArea.textContent = `${roi.metrics.area.toLocaleString()} px²`;
    mBg.textContent = roi.metrics.bgSignal.toFixed(1);
    mNet.textContent = Math.round(roi.metrics.netIntDen).toLocaleString();
    mSat.textContent = `${sat.toFixed(1)}%`;
    mSat.style.color = sat >= 2 ? 'var(--danger)' : '';

    Charts.renderBandProfile(document.getElementById('svg-band-profile'), roi);
  }

  function renderStandardsTable(panel, standards) {
    const tbody = document.getElementById('tbody-standards');
    tbody.innerHTML = '';

    if (!standards.length) {
      tbody.innerHTML =
        '<tr><td colspan="7" class="empty-row">No standard bands yet. Click "+ Standard" on the panel toolbar to add BSA bands.</td></tr>';
      return;
    }

    for (const s of standards) {
      const tr = document.createElement('tr');
      if (s.id === state.selectedRoiId) tr.classList.add('row-selected');
      tr.addEventListener('click', () => {
        state.selectedPanel = panel.id;
        state.selectedRoiId = s.id;
        panel.selectROI(s.id);
        recomputeAndRender();
      });

      const satWarn = s.metrics.saturatedPct >= 2 ? 'color:var(--danger);font-weight:700;' : '';

      tr.innerHTML = `
        <td><input class="cell-input" type="text" value="${escapeHtml(s.label)}" data-field="label" /></td>
        <td><input class="cell-input cell-input-num" type="number" min="0" step="any" value="${s.knownMass ?? ''}" data-field="knownMass" /></td>
        <td class="num">${s.metrics.area.toLocaleString()}</td>
        <td class="num">${s.metrics.bgSignal.toFixed(1)}</td>
        <td class="num"><strong>${Math.round(s.metrics.netIntDen).toLocaleString()}</strong></td>
        <td class="num" style="${satWarn}">${s.metrics.saturatedPct.toFixed(1)}%</td>
        <td><button class="row-del-btn" title="Delete ROI">&times;</button></td>
      `;

      const origRoi = panel.rois.find((r) => r.id === s.id);
      tr.querySelectorAll('input').forEach((inp) => {
        inp.addEventListener('click', (e) => e.stopPropagation());
        inp.addEventListener('change', (e) => {
          if (!origRoi) return;
          if (inp.dataset.field === 'label') {
            origRoi.label = e.target.value.trim() || origRoi.label;
          } else if (inp.dataset.field === 'knownMass') {
            const v = parseFloat(e.target.value);
            origRoi.knownMass = Number.isFinite(v) && v >= 0 ? v : 0;
          }
          panel.render();
          recomputeAndRender();
        });
      });

      tr.querySelector('.row-del-btn').addEventListener('click', (e) => {
        e.stopPropagation();
        panel.deleteROI(s.id);
      });

      tbody.appendChild(tr);
    }
  }

  function renderSamplesTable(panel, samples) {
    const tbody = document.getElementById('tbody-sds-samples');
    tbody.innerHTML = '';

    if (!samples.length) {
      const pName = panel.id === 'sds' ? 'SDS-PAGE' : 'Western Blot';
      tbody.innerHTML =
        `<tr><td colspan="9" class="empty-row">No sample bands on ${pName} yet. Click "+ Sample" on the ${pName} toolbar.</td></tr>`;
      return;
    }

    for (const s of samples) {
      const tr = document.createElement('tr');
      if (s.id === state.selectedRoiId) tr.classList.add('row-selected');
      tr.addEventListener('click', () => {
        state.selectedPanel = panel.id;
        state.selectedRoiId = s.id;
        panel.selectROI(s.id);
        recomputeAndRender();
      });

      const badgeCls =
        s.range.code === 'ok'
          ? 'badge-ok'
          : s.range.code === 'none'
          ? 'badge-neutral'
          : 'badge-warn';

      const estStr = s.estMass !== null ? s.estMass.toFixed(3) : '—';
      const mgMlStr = s.conc.mgPerMl !== null ? s.conc.mgPerMl.toFixed(3) : '—';
      const uMStr = s.conc.uM !== null ? s.conc.uM.toFixed(2) : '—';

      tr.innerHTML = `
        <td><input class="cell-input" type="text" value="${escapeHtml(s.label)}" data-field="label" /></td>
        <td><input class="cell-input cell-input-num" type="number" min="0.1" step="any" value="${s.volumeUl}" data-field="volumeUl" /></td>
        <td><input class="cell-input cell-input-num" type="number" min="0.1" step="any" value="${s.dilution}" data-field="dilution" /></td>
        <td class="num">${Math.round(s.metrics.netIntDen).toLocaleString()}</td>
        <td class="num">${estStr}</td>
        <td class="num conc-highlight">${mgMlStr}</td>
        <td class="num">${uMStr}</td>
        <td><span class="status-badge ${badgeCls}">${s.range.label}</span></td>
        <td><button class="row-del-btn" title="Delete ROI">&times;</button></td>
      `;

      const origRoi = panel.rois.find((r) => r.id === s.id);
      tr.querySelectorAll('input').forEach((inp) => {
        inp.addEventListener('click', (e) => e.stopPropagation());
        inp.addEventListener('change', (e) => {
          if (!origRoi) return;
          if (inp.dataset.field === 'label') {
            origRoi.label = e.target.value.trim() || origRoi.label;
          } else if (inp.dataset.field === 'volumeUl') {
            const v = parseFloat(e.target.value);
            origRoi.volumeUl = Number.isFinite(v) && v > 0 ? v : 10;
          } else if (inp.dataset.field === 'dilution') {
            const v = parseFloat(e.target.value);
            origRoi.dilution = Number.isFinite(v) && v > 0 ? v : 1;
          }
          panel.render();
          recomputeAndRender();
        });
      });

      tr.querySelector('.row-del-btn').addEventListener('click', (e) => {
        e.stopPropagation();
        panel.deleteROI(s.id);
      });

      tbody.appendChild(tr);
    }
  }

  function renderComparisonTable(rows) {
    const tbody = document.getElementById('tbody-comparison');
    tbody.innerHTML = '';

    if (!rows.length) {
      tbody.innerHTML =
        '<tr><td colspan="9" class="empty-row">Add Sample ROIs with matching names on SDS-PAGE and Western Blot to compare.</td></tr>';
      return;
    }

    for (const r of rows) {
      const tr = document.createElement('tr');
      const isRef = r.key === state.refSampleName;

      tr.innerHTML = `
        <td><strong>${escapeHtml(r.label)}</strong> ${isRef ? '<span class="status-badge badge-neutral">Ref</span>' : ''}</td>
        <td class="num">${r.sdsMass !== null ? r.sdsMass.toFixed(3) : '—'}</td>
        <td class="num conc-highlight">${r.sdsConcMgMl !== null ? r.sdsConcMgMl.toFixed(3) : '—'}</td>
        <td class="num">${r.sdsFold !== null ? r.sdsFold.toFixed(2) + '×' : '—'}</td>
        <td class="num">${r.blotNet !== null ? Math.round(r.blotNet).toLocaleString() : '—'}</td>
        <td class="num">${r.blotConcMgMl !== null ? r.blotConcMgMl.toFixed(3) : '—'}</td>
        <td class="num">${r.blotFold !== null ? r.blotFold.toFixed(2) + '×' : '—'}</td>
        <td class="num">${r.blotPerSds !== null ? MathLib.formatSci(r.blotPerSds) : '—'}</td>
        <td class="num ratio-highlight">${r.normFold !== null ? r.normFold.toFixed(2) + '×' : '—'}</td>
      `;
      tbody.appendChild(tr);
    }
  }

  /**
   * CSV Export
   */
  document.getElementById('btn-export-csv').addEventListener('click', () => {
    if (!latestSnapshot) return;
    const { sdsData, blotData, comparisonRows } = latestSnapshot;
    const unit = state.massUnit === 'ng' ? 'ng' : 'ug';
    const lines = [];

    lines.push(['GelBlot Quant Report', new Date().toISOString()].join(','));
    lines.push(['Standard Protein', csvCell(state.standardName), 'Fit Model', state.fitModel, 'Target MW (kDa)', state.mwKda || ''].join(','));
    if (sdsData.curve.valid) {
      lines.push(['SDS-PAGE Curve', csvCell(sdsData.curve.equation), 'R^2', sdsData.curve.r2.toFixed(5)].join(','));
    }
    lines.push('');

    lines.push(`SDS-PAGE STANDARDS (${state.standardName})`);
    lines.push(['Label', `Known Mass (${unit})`, 'Area (px^2)', 'BG Level', 'Net IntDen', 'Saturation (%)'].join(','));
    for (const s of sdsData.standards) {
      lines.push([
        csvCell(s.label),
        s.knownMass ?? '',
        s.metrics.area,
        s.metrics.bgSignal.toFixed(2),
        s.metrics.netIntDen.toFixed(2),
        s.metrics.saturatedPct.toFixed(2)
      ].join(','));
    }
    lines.push('');

    lines.push('SDS-PAGE SAMPLE PROTEIN CONCENTRATION');
    lines.push(['Sample', 'Loaded Vol (uL)', 'Dilution (x)', 'Net IntDen', `Est Mass (${unit})`, 'Conc (mg/mL)', 'Conc (ug/mL)', 'Molarity (uM)', 'Range Status'].join(','));
    for (const s of sdsData.samples) {
      lines.push([
        csvCell(s.label),
        s.volumeUl,
        s.dilution,
        s.metrics.netIntDen.toFixed(2),
        s.estMass !== null ? s.estMass.toFixed(4) : '',
        s.conc.mgPerMl !== null ? s.conc.mgPerMl.toFixed(4) : '',
        s.conc.ugPerMl !== null ? s.conc.ugPerMl.toFixed(2) : '',
        s.conc.uM !== null ? s.conc.uM.toFixed(3) : '',
        csvCell(s.range.label)
      ].join(','));
    }
    lines.push('');

    lines.push('SDS-PAGE VS WESTERN BLOT COMPARISON');
    lines.push(['Sample', `SDS Mass (${unit})`, 'SDS Conc (mg/mL)', 'SDS Fold', 'Blot Net IntDen', 'Blot Conc (mg/mL)', 'Blot Fold', 'Blot/SDS Ratio', 'Normalized Fold'].join(','));
    for (const r of comparisonRows) {
      lines.push([
        csvCell(r.label),
        r.sdsMass !== null ? r.sdsMass.toFixed(4) : '',
        r.sdsConcMgMl !== null ? r.sdsConcMgMl.toFixed(4) : '',
        r.sdsFold !== null ? r.sdsFold.toFixed(3) : '',
        r.blotNet !== null ? r.blotNet.toFixed(2) : '',
        r.blotConcMgMl !== null ? r.blotConcMgMl.toFixed(4) : '',
        r.blotFold !== null ? r.blotFold.toFixed(3) : '',
        r.blotPerSds !== null ? r.blotPerSds.toFixed(4) : '',
        r.normFold !== null ? r.normFold.toFixed(3) : ''
      ].join(','));
    }

    if (blotData.standards.length) {
      lines.push('');
      lines.push('WESTERN BLOT STANDARDS');
      lines.push(['Label', `Known Mass (${unit})`, 'Net IntDen'].join(','));
      for (const b of blotData.standards) {
        lines.push([csvCell(b.label), b.knownMass ?? '', b.metrics.netIntDen.toFixed(2)].join(','));
      }
    }

    downloadBlob(lines.join('\n'), 'gelblot-quant-report.csv', 'text/csv;charset=utf-8;');
  });

  /**
   * Project Save / Load (JSON including ROIs & settings, plus image DataURLs)
   */
  document.getElementById('btn-save-project').addEventListener('click', () => {
    const payload = {
      version: 1,
      savedAt: new Date().toISOString(),
      settings: {
        standardName: state.standardName,
        massUnit: state.massUnit,
        fitModel: state.fitModel,
        mwKda: state.mwKda,
        refSampleName: state.refSampleName
      },
      sds: {
        fileName: sdsPanel.fileName,
        darkBands: sdsPanel.darkBands,
        bgMethod: sdsPanel.bgMethod,
        rotation: sdsPanel.rotation,
        rois: sdsPanel.rois,
        imageSrc: sdsPanel.sourceImage ? sdsPanel.sourceImage.src : null
      },
      blot: {
        fileName: blotPanel.fileName,
        darkBands: blotPanel.darkBands,
        bgMethod: blotPanel.bgMethod,
        rotation: blotPanel.rotation,
        rois: blotPanel.rois,
        imageSrc: blotPanel.sourceImage ? blotPanel.sourceImage.src : null
      }
    };
    downloadBlob(JSON.stringify(payload, null, 2), 'gelblot-project.json', 'application/json');
  });

  document.getElementById('input-load-project').addEventListener('change', (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const data = JSON.parse(reader.result);
        if (data.settings) {
          state.standardName = data.settings.standardName || 'BSA';
          state.massUnit = data.settings.massUnit || 'ug';
          state.fitModel = data.settings.fitModel || 'linear';
          state.mwKda = data.settings.mwKda || null;
          state.refSampleName = data.settings.refSampleName || '';
          document.getElementById('cfg-std-name').value = state.standardName;
          document.getElementById('cfg-mass-unit').value = state.massUnit;
          document.getElementById('cfg-fit-model').value = state.fitModel;
          document.getElementById('cfg-mw-kda').value = state.mwKda ?? '';
        }

        const restorePanel = (panel, key, cfg) => {
          if (!cfg) return;
          panel.darkBands = cfg.darkBands !== false;
          panel.bgMethod = cfg.bgMethod || 'local-ring';
          document.getElementById(`${key}-polarity`).value = panel.darkBands ? 'dark' : 'bright';
          document.getElementById(`${key}-bg-method`).value = panel.bgMethod;
          panel.clearROIs();
          const applyRois = () => {
            if (cfg.rotation) {
              panel.setRotation(cfg.rotation);
              document.getElementById(`${key}-rot`).value = cfg.rotation;
              document.getElementById(`${key}-rot-val`).textContent = `${cfg.rotation}°`;
            }
            (cfg.rois || []).forEach((r) => panel.addROI(r));
            recomputeAndRender();
          };
          if (cfg.imageSrc) {
            panel.loadImageSrc(cfg.imageSrc, cfg.fileName || `${key}.png`, applyRois);
          } else {
            applyRois();
          }
        };

        restorePanel(sdsPanel, 'sds', data.sds);
        restorePanel(blotPanel, 'blot', data.blot);
      } catch (err) {
        alert('Could not load project JSON: ' + err.message);
      }
      e.target.value = '';
    };
    reader.readAsText(file);
  });

  function csvCell(val) {
    const s = String(val ?? '');
    return s.includes(',') || s.includes('"') || s.includes('\n')
      ? `"${s.replace(/"/g, '""')}"`
      : s;
  }

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function downloadBlob(content, filename, mime) {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  // Auto-load demo dataset on initial visit so the user can explore immediately
  loadDemo();
})();
