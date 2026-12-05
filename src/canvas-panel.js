/**
 * GelBlot Quant — Interactive Gel & Western Blot Canvas Panel
 * Keeps raw pixel ImageData untouched by display brightness/contrast adjustments.
 */
window.GelCanvasPanel = (function () {
  'use strict';

  const HANDLE_SIZE = 7;

  const ROLE_COLORS = {
    standard: { stroke: '#d97706', fill: 'rgba(245, 158, 11, 0.14)', badge: '#b45309' },
    sample: { stroke: '#0284c7', fill: 'rgba(14, 165, 233, 0.14)', badge: '#0369a1' },
    background: { stroke: '#64748b', fill: 'rgba(100, 116, 139, 0.14)', badge: '#475569' }
  };

  class GelCanvasPanel {
    constructor(config) {
      this.id = config.id; // 'sds' | 'blot'
      this.canvas = config.canvas;
      this.ctx = this.canvas.getContext('2d');
      this.container = config.container;
      this.emptyState = config.emptyState;
      this.onChange = config.onChange || (() => {});
      this.onSelect = config.onSelect || (() => {});

      // Image state
      this.sourceImage = null;
      this.fileName = '';
      this.rawCanvas = document.createElement('canvas');
      this.rawCtx = this.rawCanvas.getContext('2d', { willReadFrequently: true });
      this.rawImageData = null;

      // View & preprocessing state
      this.rotation = 0; // degrees (-180..180)
      this.brightness = 0; // -100..100 (visual only)
      this.contrast = 0; // -100..100 (visual only)
      this.displayInvert = false; // visual only
      this.showSaturation = false;
      this.darkBands = config.defaultDarkBands !== false; // true = Coomassie dark bands
      this.bgMethod = 'local-ring';
      this.zoom = 1;

      // Tool & ROIs
      this.tool = 'select'; // 'select' | 'standard' | 'sample' | 'background'
      this.rois = [];
      this.selectedId = null;
      this.nextIdNum = 1;

      // Pointer interaction state
      this.dragState = null;

      this._bindEvents();
    }

    _bindEvents() {
      this.canvas.addEventListener('pointerdown', (e) => this._onPointerDown(e));
      window.addEventListener('pointermove', (e) => this._onPointerMove(e));
      window.addEventListener('pointerup', (e) => this._onPointerUp(e));

      // Drag-and-drop image upload
      const dropTarget = this.container;
      ['dragenter', 'dragover'].forEach((ev) => {
        dropTarget.addEventListener(ev, (e) => {
          e.preventDefault();
          dropTarget.classList.add('drag-over');
        });
      });
      ['dragleave', 'drop'].forEach((ev) => {
        dropTarget.addEventListener(ev, (e) => {
          e.preventDefault();
          dropTarget.classList.remove('drag-over');
        });
      });
      dropTarget.addEventListener('drop', (e) => {
        const file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
        if (file && file.type.startsWith('image/')) {
          this.loadFile(file);
        }
      });
    }

    loadFile(file) {
      const reader = new FileReader();
      reader.onload = () => {
        this.loadImageSrc(reader.result, file.name);
      };
      reader.readAsDataURL(file);
    }

    loadImageSrc(src, fileName, onLoaded) {
      const img = new Image();
      img.onload = () => {
        this.sourceImage = img;
        this.fileName = fileName || 'gel-image.png';
        this.rotation = 0;
        this.brightness = 0;
        this.contrast = 0;
        this.displayInvert = false;
        this.zoom = 1;
        this._rebuildRawCanvas();
        if (this.emptyState) this.emptyState.style.display = 'none';
        this.canvas.style.display = 'block';
        this.render();
        this.onChange('image');
        if (onLoaded) onLoaded();
      };
      img.src = src;
    }

    setTool(tool) {
      this.tool = tool;
      this.canvas.style.cursor = tool === 'select' ? 'default' : 'crosshair';
    }

    setRotation(deg) {
      this.rotation = deg;
      if (this.sourceImage) {
        this._rebuildRawCanvas();
        this.render();
        this.onChange('measure');
      }
    }

    setDisplaySettings({ brightness, contrast, displayInvert, showSaturation, zoom }) {
      if (typeof brightness === 'number') this.brightness = brightness;
      if (typeof contrast === 'number') this.contrast = contrast;
      if (typeof displayInvert === 'boolean') this.displayInvert = displayInvert;
      if (typeof showSaturation === 'boolean') this.showSaturation = showSaturation;
      if (typeof zoom === 'number') this.zoom = zoom;
      this._applyZoomStyle();
      this.render();
    }

    setQuantSettings({ darkBands, bgMethod }) {
      if (typeof darkBands === 'boolean') this.darkBands = darkBands;
      if (typeof bgMethod === 'string') this.bgMethod = bgMethod;
      this.render();
      this.onChange('measure');
    }

    _rebuildRawCanvas() {
      if (!this.sourceImage) return;
      const img = this.sourceImage;
      const rad = (this.rotation * Math.PI) / 180;
      const sin = Math.abs(Math.sin(rad));
      const cos = Math.abs(Math.cos(rad));

      // Cap internal dimension at 1400px for smooth live analysis while retaining full band detail
      const maxDim = 1400;
      const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
      const sw = Math.round(img.width * scale);
      const sh = Math.round(img.height * scale);

      const cw = Math.max(1, Math.round(sw * cos + sh * sin));
      const ch = Math.max(1, Math.round(sw * sin + sh * cos));

      this.rawCanvas.width = cw;
      this.rawCanvas.height = ch;
      this.canvas.width = cw;
      this.canvas.height = ch;

      // Fill background with edge color before rotating so corners don't create fake bands
      this.rawCtx.save();
      this.rawCtx.fillStyle = this.darkBands ? '#f8fafc' : '#0f172a';
      this.rawCtx.fillRect(0, 0, cw, ch);
      this.rawCtx.translate(cw / 2, ch / 2);
      this.rawCtx.rotate(rad);
      this.rawCtx.drawImage(img, -sw / 2, -sh / 2, sw, sh);
      this.rawCtx.restore();

      this.rawImageData = this.rawCtx.getImageData(0, 0, cw, ch);
      this._applyZoomStyle();
    }

    _applyZoomStyle() {
      if (!this.rawCanvas.width) return;
      if (this.zoom === 1) {
        this.canvas.style.width = '100%';
        this.canvas.style.height = 'auto';
      } else {
        this.canvas.style.width = `${Math.round(this.zoom * 100)}%`;
        this.canvas.style.height = 'auto';
      }
    }

    getCanvasCoords(e) {
      const rect = this.canvas.getBoundingClientRect();
      const scaleX = this.canvas.width / rect.width;
      const scaleY = this.canvas.height / rect.height;
      return {
        x: (e.clientX - rect.left) * scaleX,
        y: (e.clientY - rect.top) * scaleY
      };
    }

    _hitHandle(pt, roi) {
      const hs = HANDLE_SIZE * (this.canvas.width / Math.max(300, this.canvas.getBoundingClientRect().width));
      const corners = [
        { name: 'nw', x: roi.x, y: roi.y },
        { name: 'ne', x: roi.x + roi.w, y: roi.y },
        { name: 'sw', x: roi.x, y: roi.y + roi.h },
        { name: 'se', x: roi.x + roi.w, y: roi.y + roi.h }
      ];
      for (const c of corners) {
        if (Math.abs(pt.x - c.x) <= hs && Math.abs(pt.y - c.y) <= hs) {
          return c.name;
        }
      }
      return null;
    }

    _hitROI(pt) {
      for (let i = this.rois.length - 1; i >= 0; i--) {
        const r = this.rois[i];
        if (pt.x >= r.x && pt.x <= r.x + r.w && pt.y >= r.y && pt.y <= r.y + r.h) {
          return r;
        }
      }
      return null;
    }

    _onPointerDown(e) {
      if (!this.sourceImage) return;
      const pt = this.getCanvasCoords(e);

      // Check resize handle of currently selected ROI first
      const sel = this.getSelectedROI();
      if (sel) {
        const handle = this._hitHandle(pt, sel);
        if (handle) {
          this.dragState = {
            mode: 'resize',
            handle,
            roi: sel,
            startPt: pt,
            orig: { x: sel.x, y: sel.y, w: sel.w, h: sel.h }
          };
          return;
        }
      }

      if (this.tool === 'select') {
        const hit = this._hitROI(pt);
        this.selectedId = hit ? hit.id : null;
        this.onSelect(this.selectedId);
        if (hit) {
          this.dragState = {
            mode: 'move',
            roi: hit,
            startPt: pt,
            orig: { x: hit.x, y: hit.y }
          };
        }
        this.render();
      } else {
        // Creating a new ROI
        this.dragState = {
          mode: 'create',
          role: this.tool,
          startPt: pt,
          currentPt: pt
        };
      }
    }

    _onPointerMove(e) {
      if (!this.dragState || !this.sourceImage) return;
      const pt = this.getCanvasCoords(e);
      const cw = this.canvas.width;
      const ch = this.canvas.height;

      if (this.dragState.mode === 'move') {
        const { roi, startPt, orig } = this.dragState;
        const dx = pt.x - startPt.x;
        const dy = pt.y - startPt.y;
        roi.x = Math.max(0, Math.min(cw - roi.w, orig.x + dx));
        roi.y = Math.max(0, Math.min(ch - roi.h, orig.y + dy));
        this.render();
        this.onChange('measure');
      } else if (this.dragState.mode === 'resize') {
        const { roi, handle, startPt, orig } = this.dragState;
        const dx = pt.x - startPt.x;
        const dy = pt.y - startPt.y;
        const minSize = 10;
        let x = orig.x, y = orig.y, w = orig.w, h = orig.h;

        if (handle.includes('e')) w = Math.max(minSize, Math.min(cw - x, orig.w + dx));
        if (handle.includes('s')) h = Math.max(minSize, Math.min(ch - y, orig.h + dy));
        if (handle.includes('w')) {
          const nx = Math.max(0, Math.min(orig.x + orig.w - minSize, orig.x + dx));
          w = orig.x + orig.w - nx;
          x = nx;
        }
        if (handle.includes('n')) {
          const ny = Math.max(0, Math.min(orig.y + orig.h - minSize, orig.y + dy));
          h = orig.y + orig.h - ny;
          y = ny;
        }
        roi.x = x;
        roi.y = y;
        roi.w = w;
        roi.h = h;
        this.render();
        this.onChange('measure');
      } else if (this.dragState.mode === 'create') {
        this.dragState.currentPt = pt;
        this.render();
      }
    }

    _onPointerUp() {
      if (!this.dragState) return;
      if (this.dragState.mode === 'create') {
        const { startPt, currentPt, role } = this.dragState;
        let x = Math.min(startPt.x, currentPt.x);
        let y = Math.min(startPt.y, currentPt.y);
        let w = Math.abs(currentPt.x - startPt.x);
        let h = Math.abs(currentPt.y - startPt.y);

        // Quick click-to-place: reuse last ROI size for consistent densitometry boxes!
        if (w < 8 || h < 8) {
          const ref = this.getSelectedROI() || this.rois[this.rois.length - 1];
          w = ref ? ref.w : Math.max(40, Math.round(this.canvas.width * 0.075));
          h = ref ? ref.h : Math.max(24, Math.round(this.canvas.height * 0.065));
          x = Math.max(0, Math.min(this.canvas.width - w, startPt.x - w / 2));
          y = Math.max(0, Math.min(this.canvas.height - h, startPt.y - h / 2));
        }

        const roi = this.addROI({ role, x, y, w, h });
        this.selectedId = roi.id;
        this.onSelect(roi.id);
        this.onChange('rois');
      }
      this.dragState = null;
      this.render();
    }

    addROI({ role, x, y, w, h, label, knownMass, volumeUl, dilution }) {
      const sameRoleCount = this.rois.filter((r) => r.role === role).length;
      const defaultBsaSeries = [0.25, 0.5, 1.0, 2.0, 4.0, 8.0];

      let autoLabel = label;
      if (!autoLabel) {
        if (role === 'standard') autoLabel = `BSA ${sameRoleCount + 1}`;
        else if (role === 'sample') autoLabel = `Sample ${sameRoleCount + 1}`;
        else autoLabel = `BG ${sameRoleCount + 1}`;
      }

      const roi = {
        id: `${this.id}_roi_${this.nextIdNum++}`,
        role,
        label: autoLabel,
        x: Math.round(x),
        y: Math.round(y),
        w: Math.round(w),
        h: Math.round(h),
        knownMass:
          typeof knownMass === 'number'
            ? knownMass
            : role === 'standard'
            ? defaultBsaSeries[sameRoleCount] || Number(((sameRoleCount + 1) * 0.5).toFixed(2))
            : null,
        volumeUl: typeof volumeUl === 'number' ? volumeUl : 10,
        dilution: typeof dilution === 'number' ? dilution : 1
      };

      this.rois.push(roi);
      this.render();
      return roi;
    }

    cloneSelectedRight() {
      const sel = this.getSelectedROI();
      if (!sel || !this.sourceImage) return null;
      const step = Math.round(sel.w + Math.max(12, sel.w * 0.35));
      let nx = sel.x + step;
      if (nx + sel.w > this.canvas.width) {
        nx = Math.max(0, this.canvas.width - sel.w - 4);
      }
      const cloned = this.addROI({
        role: sel.role,
        x: nx,
        y: sel.y,
        w: sel.w,
        h: sel.h,
        volumeUl: sel.volumeUl,
        dilution: sel.dilution
      });
      this.selectedId = cloned.id;
      this.onSelect(cloned.id);
      this.onChange('rois');
      return cloned;
    }

    matchAllSizesToSelected() {
      const sel = this.getSelectedROI();
      if (!sel || !this.sourceImage) return false;
      const targetW = sel.w;
      const targetH = sel.h;
      for (const r of this.rois) {
        if (r.role === 'background' || r.id === sel.id) continue;
        const cx = r.x + r.w / 2;
        const cy = r.y + r.h / 2;
        r.w = targetW;
        r.h = targetH;
        r.x = Math.max(0, Math.min(this.canvas.width - targetW, Math.round(cx - targetW / 2)));
        r.y = Math.max(0, Math.min(this.canvas.height - targetH, Math.round(cy - targetH / 2)));
      }
      this.render();
      this.onChange('measure');
      return true;
    }

    deleteROI(id) {
      this.rois = this.rois.filter((r) => r.id !== id);
      if (this.selectedId === id) {
        this.selectedId = this.rois.length ? this.rois[this.rois.length - 1].id : null;
        this.onSelect(this.selectedId);
      }
      this.render();
      this.onChange('rois');
    }

    clearROIs() {
      this.rois = [];
      this.selectedId = null;
      this.onSelect(null);
      this.render();
      this.onChange('rois');
    }

    getSelectedROI() {
      return this.rois.find((r) => r.id === this.selectedId) || null;
    }

    selectROI(id) {
      this.selectedId = id;
      this.render();
    }

    /**
     * Quantify all ROIs using raw (un-altered) pixel values.
     */
    quantifyAll() {
      if (!this.rawImageData) return { rois: [], globalBg: null };
      const bgRois = this.rois.filter((r) => r.role === 'background');
      const globalBg = window.GelBlotMath.computeGlobalBackground(
        this.rawImageData,
        bgRois,
        this.darkBands
      );
      const results = this.rois.map((roi) => {
        const metrics = window.GelBlotMath.quantifyROI(this.rawImageData, roi, {
          darkBands: this.darkBands,
          bgMethod: this.bgMethod,
          globalBgSignal: globalBg
        });
        return { ...roi, metrics };
      });
      return { rois: results, globalBg };
    }

    /**
     * Render visually adjusted image + optional saturation heatmap + ROI overlays
     */
    render() {
      if (!this.rawImageData) return;
      const cw = this.canvas.width;
      const ch = this.canvas.height;
      const ctx = this.ctx;

      // Apply display-only brightness/contrast/invert + optional saturation overlay
      const src = this.rawImageData.data;
      const out = ctx.createImageData(cw, ch);
      const dst = out.data;

      const bOff = this.brightness * 2.0;
      const cFactor = (259 * (this.contrast * 2 + 255)) / (255 * (259 - this.contrast * 2));
      const inv = this.displayInvert;
      const showSat = this.showSaturation;
      const darkBands = this.darkBands;

      for (let i = 0; i < src.length; i += 4) {
        let r = src[i];
        let g = src[i + 1];
        let b = src[i + 2];

        if (showSat) {
          const gray = 0.299 * r + 0.587 * g + 0.114 * b;
          const sig = darkBands ? 255 - gray : gray;
          if (sig >= 252) {
            dst[i] = 239;
            dst[i + 1] = 68;
            dst[i + 2] = 68;
            dst[i + 3] = 255;
            continue;
          }
        }

        if (inv) {
          r = 255 - r;
          g = 255 - g;
          b = 255 - b;
        }
        if (this.brightness !== 0 || this.contrast !== 0) {
          r = Math.max(0, Math.min(255, cFactor * (r - 128) + 128 + bOff));
          g = Math.max(0, Math.min(255, cFactor * (g - 128) + 128 + bOff));
          b = Math.max(0, Math.min(255, cFactor * (b - 128) + 128 + bOff));
        }

        dst[i] = r;
        dst[i + 1] = g;
        dst[i + 2] = b;
        dst[i + 3] = 255;
      }

      ctx.putImageData(out, 0, 0);

      // Draw ROIs
      const uiScale = Math.max(1, cw / 720);
      for (const roi of this.rois) {
        const palette = ROLE_COLORS[roi.role] || ROLE_COLORS.sample;
        const isSel = roi.id === this.selectedId;

        ctx.save();
        ctx.fillStyle = palette.fill;
        ctx.fillRect(roi.x, roi.y, roi.w, roi.h);

        ctx.strokeStyle = palette.stroke;
        ctx.lineWidth = (isSel ? 2.5 : 1.75) * uiScale;
        if (roi.role === 'background') ctx.setLineDash([5 * uiScale, 4 * uiScale]);
        ctx.strokeRect(roi.x, roi.y, roi.w, roi.h);
        ctx.setLineDash([]);

        // Draw subtle local perimeter ring when selected & bgMethod is local-ring
        if (isSel && this.bgMethod === 'local-ring' && roi.role !== 'background') {
          ctx.strokeStyle = 'rgba(100, 116, 139, 0.55)';
          ctx.lineWidth = 1 * uiScale;
          ctx.setLineDash([3 * uiScale, 3 * uiScale]);
          ctx.strokeRect(roi.x - 4, roi.y - 4, roi.w + 8, roi.h + 8);
          ctx.setLineDash([]);
        }

        // Label tag above box
        const fontSize = Math.round(11 * uiScale);
        ctx.font = `600 ${fontSize}px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
        const tag = roi.role === 'standard' && roi.knownMass !== null
          ? `${roi.label} (${roi.knownMass})`
          : roi.label;
        const textW = ctx.measureText(tag).width;
        const padX = 5 * uiScale;
        const tagH = fontSize + 6 * uiScale;
        const tagY = roi.y - tagH - 2 > 0 ? roi.y - tagH - 2 : roi.y + 2;

        ctx.fillStyle = isSel ? palette.stroke : palette.badge;
        ctx.fillRect(roi.x, tagY, textW + padX * 2, tagH);
        ctx.fillStyle = '#ffffff';
        ctx.textBaseline = 'middle';
        ctx.fillText(tag, roi.x + padX, tagY + tagH / 2);

        // Resize handles if selected
        if (isSel) {
          const hs = HANDLE_SIZE * uiScale;
          const corners = [
            [roi.x, roi.y],
            [roi.x + roi.w, roi.y],
            [roi.x, roi.y + roi.h],
            [roi.x + roi.w, roi.y + roi.h]
          ];
          ctx.fillStyle = '#ffffff';
          ctx.strokeStyle = palette.stroke;
          ctx.lineWidth = 1.8 * uiScale;
          for (const [cx, cy] of corners) {
            ctx.fillRect(cx - hs / 2, cy - hs / 2, hs, hs);
            ctx.strokeRect(cx - hs / 2, cy - hs / 2, hs, hs);
          }
        }
        ctx.restore();
      }

      // Draw active rubber-band box while dragging new ROI
      if (this.dragState && this.dragState.mode === 'create') {
        const { startPt, currentPt, role } = this.dragState;
        const palette = ROLE_COLORS[role] || ROLE_COLORS.sample;
        const x = Math.min(startPt.x, currentPt.x);
        const y = Math.min(startPt.y, currentPt.y);
        const w = Math.abs(currentPt.x - startPt.x);
        const h = Math.abs(currentPt.y - startPt.y);
        ctx.save();
        ctx.fillStyle = palette.fill;
        ctx.fillRect(x, y, w, h);
        ctx.strokeStyle = palette.stroke;
        ctx.lineWidth = 2 * uiScale;
        ctx.setLineDash([4 * uiScale, 3 * uiScale]);
        ctx.strokeRect(x, y, w, h);
        ctx.restore();
      }
    }
  }

  return GelCanvasPanel;
})();
