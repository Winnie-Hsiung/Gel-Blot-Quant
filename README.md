# GelBlot Quant

**SDS-PAGE (BSA Standard Curve) & Western Blot Protein Quantification Studio**

Created by **Shih-Yi Winnie Hsiung**

A zero-dependency, offline-capable web application for quantifying unknown protein concentrations from **SDS-PAGE gels** (using **BSA** or custom protein standards) and comparing them side-by-side against **Western blot** immunodetection signals.

## Key Capabilities

- **Side-by-Side SDS-PAGE & Western Blot Workspace**: Upload or drag-and-drop gel and blot images. Supports both **dark bands on light backgrounds** (Coomassie, Silver, Ponceau, X-ray film) and **bright bands on dark backgrounds** (ECL chemiluminescence, fluorescence, Stain-Free UV). Display brightness, contrast, and view inversion are visual-only so raw pixel densitometry stays accurate.
- **Uniform-Area Band Selection**: Draw or click-to-place **+ Standard (BSA)**, **+ Sample**, and **+ BG** boxes. Use **Clone →** to step across lanes or **Match Sizes** to enforce identical ROI dimensions across all lanes. Toggle **Saturation** to highlight clipped pixels ($\ge 252$) in red and inspect peak shapes in the **1D Band Profile**.
- **Flexible Background Subtraction**: Local perimeter median ring (recommended for uneven gel staining), dedicated background ROI, minimum pixel baseline, or raw signal.
- **BSA Standard Curve & Concentration Readout**:
  - Fits **Linear** ($y = mx + b$), **Forced-Zero Linear** ($y = mx$), or **Quadratic** ($y = ax^2 + bx + c$) curves with $R^2$ and dynamic range badges (`In Range`, `Below Std`, `Above Std`).
  - Calculates sample concentration using:

$$\text{Concentration (mg/mL)} = \frac{\text{Estimated Mass (µg)}}{\text{Loaded Volume (µL)}} \times \text{Dilution Factor}$$

  - Optionally computes molarity (µM) from your target protein's molecular weight (kDa).
- **SDS-PAGE vs. Western Blot Comparison**: Automatically matches samples by name across both panels to compute **Blot / SDS-PAGE Signal Ratio** (relative immunoreactivity/purity) and **Normalized Fold Change** relative to a chosen reference sample (`1.00×`).
- **Export & Project Persistence**: Export full tables to **CSV** and save/load sessions as **JSON**.
- **Built-in Demo Mode**: Includes a synthetic Coomassie SDS-PAGE (BSA 0.25–4.0 µg + 3 samples) and matching chemiluminescent Western blot so you can test the full workflow immediately.

## Project Structure

```text
gel-blot-quant/
├── index.html                   # Dual-panel SDS-PAGE & Western Blot UI
├── styles.css                   # Responsive laboratory dashboard styling
├── src/
│   ├── app.js                   # App controller, editable tables, JSON/CSV export
│   ├── canvas-panel.js          # Interactive gel/blot canvas & ROI tools
│   ├── charts.js                # Live SVG standard curve, 1D profile & fold-change charts
│   ├── demo-generator.js        # Synthetic Coomassie BSA gel & chemiluminescent blot generator
│   └── math.js                  # Raw-pixel densitometry, regression & concentration math
├── test/
│   └── math.test.js             # Automated densitometry & regression unit tests
├── .github/workflows/pages.yml  # CI test + automatic GitHub Pages deployment
├── package.json
├── LICENSE
└── README.md
```

## Quick Start

No build step or external dependencies required.

1. **Direct open**: Double-click `index.html` to open the app in your browser.
2. **Or run a local server**:
   ```bash
   git clone https://github.com/<your-username>/gel-blot-quant.git
   cd gel-blot-quant
   npm start
   # or: python3 -m http.server 8080
   ```
   Then open `http://localhost:8080`.

## Running Tests

```bash
npm test
```

## Deploying to GitHub Pages

This repository includes `.github/workflows/pages.yml`, which automatically runs `npm test` and deploys the app to GitHub Pages on every push to `main`:

1. Push this repository to GitHub.
2. In your GitHub repository, go to **Settings → Pages**.
3. Under **Build and deployment → Source**, select **GitHub Actions**.
4. Your live app will be published at `https://<your-username>.github.io/gel-blot-quant/`.

## License

MIT — see [LICENSE](LICENSE).
