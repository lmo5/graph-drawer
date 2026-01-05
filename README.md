# 🎨 Mermaid C4 Diagram Generator

A powerful, browser-based tool for generating and graphically editing C4 model diagrams using Mermaid syntax.

![License](https://img.shields.io/badge/license-MIT-blue.svg)

## 🌟 Features

*   **Text-to-Diagram**: Paste your standard Mermaid C4 syntax to generate diagrams instantly.
*   **Interactive Editing**:
    *   **Drag & Drop**: Move any component or boundary freely.
    *   **Visual Styling**: Click any component to change colors, borders, and styles.
    *   **Boundary Management**: Drag boundaries to move all contained components.
    *   **Auto-Distribution**: Automatically distribute components horizontally within boundaries.
*   **Export Options**:
    *   📥 **Export as SVG**: High-quality vector output, perfect for editing in tools like Inkscape or Illustrator.
    *   📥 **Export as PNG**: High-resolution raster image for presentations and docs.
*   **Layout Controls**:
    *   Auto-layout algorithm.
    *   Grid view for alignment.
    *   Canvas resizing.

## 🚀 How to Use

### 1. Online (GitHub Pages)
*(If you have enabled GitHub Pages for this repository)*
Visit the published URL (usually `https://<your-username>.github.io/<repo-name>/`).

### 2. Local Usage
Simply clone the repository and open `index.html` in your web browser. No build process or server required!

```bash
git clone <repository-url>
cd graph-drawer
# Open index.html in your browser
```

## 📝 Supported Syntax

The tool supports standard Mermaid C4 syntax:

*   **Person**: `Person(alias, "Label", "Description")`
*   **External System**: `System_Ext(alias, "Label", "Description")`
*   **Container**: `Container(alias, "Label", "Technology", "Description")`
*   **Database**: `ContainerDb(alias, "Label", "Technology", "Description")`
*   **Queue**: `ContainerQueue(alias, "Label", "Technology", "Description")`
*   **Relationships**: `Rel(from, to, "Label", "Technology")`
    *   Directional hints: `Rel_D`, `Rel_U`, `Rel_R`, `Rel_L`

## 📂 Project Structure

```
/
├── index.html          # Main entry point
├── css/
│   └── style.css       # Application styling
├── js/
│   ├── app.js          # Core application logic & event handling
│   └── parser.js       # Mermaid syntax parser & auto-layout algorithms
└── archive/            # Old single-file prototypes
```

## 🛠️ Technologies

*   **HTML5 / CSS3**: Modern Grid & Flexbox layout.
*   **JavaScript (ES6+)**: Vanilla JS, no framework dependencies.
*   **html2canvas**: Used for PNG export functionality.

## 📄 License

This project is open source and available under the [MIT License](LICENSE).
