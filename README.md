# GelBlot Quant

[![DOI](https://zenodo.org/badge/DOI/10.5281/zenodo.25276165.svg)](https://doi.org/10.5281/zenodo.25276165)

**SDS-PAGE (BSA Standard Curve) & Western Blot Protein Quantification Studio**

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

## Screenshot

<img width="1192" height="772" alt="UI_User interface" src="https://github.com/user-attachments/assets/9772c0da-87f7-408a-86f4-a246b5551956" />
User Interface

---

<img width="1202" height="718" alt="UI_Measurement table" src="https://github.com/user-attachments/assets/849bf610-d4cb-410d-b980-87977bd32b70" />
Result Table

---

<img width="1208" height="720" alt="UI_Comparison plot" src="https://github.com/user-attachments/assets/d951a7fc-54cb-4c6e-b840-e47e4927613b" />
Comparison Plot

---
## Project Structure

```text
Gel-Blot-Quant/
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

## Live on Github

- https://Winnie-Hsiung.github.io/Gel-Blot-Quant/
 

## Download to your computer

No build step or external dependencies required.

1. **Direct open**: Double-click `index.html` to open the app in your browser.
2. **Or run a local server**:
   ```bash
   git clone https://github.com/Winnie-Hsiung/Gel-Blot-Quant.git
   cd Gel-Blot-Quant
   npm start
   # or: python3 -m http.server 8080
   ```
   Then open `http://localhost:8080`.

## Running Tests

```bash
npm test
```


## License

Created by **Shih-Yi Winnie Hsiung**

MIT — see [LICENSE](LICENSE).
