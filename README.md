<div align="center">
  <img src="./public/S.svg" alt="Memory Sphere logo" width="120" />

  # Memory Sphere

  **A zero-backend spatial 3D photo vault controlled with hand gestures, mouse, or keyboard.**

  [![React](https://img.shields.io/badge/React-19-61DAFB.svg)](https://react.dev/)
  [![Vite](https://img.shields.io/badge/Vite-6-646CFF.svg)](https://vite.dev/)
  [![Three.js](https://img.shields.io/badge/Three.js-3D-black.svg)](https://threejs.org/)
  [![MediaPipe](https://img.shields.io/badge/MediaPipe-Hand%20Tracking-orange.svg)](https://ai.google.dev/edge/mediapipe/solutions/vision/hand_landmarker)
  [![Tailwind CSS](https://img.shields.io/badge/Tailwind-v4-38bdf8.svg)](https://tailwindcss.com/)

  <p align="center">
    <a href="#features">Features</a> •
    <a href="#hand-controls">Hand Controls</a> •
    <a href="#storage-modes">Storage Modes</a> •
    <a href="#getting-started">Getting Started</a> •
    <a href="#configuration">Configuration</a>
  </p>
</div>

---

## Overview

Memory Sphere turns photo collections into an interactive 3D gallery. Memories float around the viewer on a spherical canvas with mouse, keyboard, and webcam-based hand controls.

The app is **100% zero-backend**: it runs completely in the browser with IndexedDB local storage, plus optional Google Drive (BYOS) sync using a `sphere.json` manifest inside each Drive folder. Hand tracking runs locally via MediaPipe; camera frames never leave your device.

## Features

- **3D memory spheres** rendered with Three.js and React Three Fiber, preserving natural photo aspect ratios.
- **Hand tracking** powered by lazy-loaded MediaPipe Hands, with scale-normalized one-hand rotation and two-hand zoom.
- **Multiple viewing controls**, including mouse move/wheel, arrow keys + `+`/`-` zoom, gesture sensitivity, and Look/Drag mode inversion.
- **Browser-local spheres** stored in IndexedDB with zero accounts, databases, or servers required.
- **Optional Google Drive (BYOS) spheres** storing private photos alongside a `sphere.json` manifest directly in your own Drive folder, cached locally for fast re-opens.
- **Photo management** for uploading (JPG, PNG, WebP, GIF up to 25 MB), renaming spheres, editing titles/descriptions, and deleting spheres or photos.
- **Light and dark themes** with FOUC-free initialization and persistent browser preferences.
- **Accessible dialogs & non-blocking toasts** with Escape-to-close support and error boundaries around the 3D scene.

## Hand Controls

Hand tracking requires camera permission and works best in a well-lit room with a clear view of both hands.

| Gesture | Action |
| --- | --- |
| Open hand | Safe idle state; no interaction |
| Pinch with one hand | Rotate or manipulate the sphere |
| Pinch with both hands | Scale the view — move hands apart to zoom in and together to zoom out |

You can also navigate with the mouse pointer/wheel or keyboard (`Arrow` keys to rotate, `+`/`-` to zoom). Use the controls bar in the viewer to enable the camera, adjust sensitivity, switch between Look and Drag modes, or toggle the mirrored camera preview.

> Camera access requires a secure context. `localhost` is supported during development; deployed sites should use HTTPS.

## Storage Modes

| Mode | Persistence | Setup required | Best for |
| --- | --- | --- | --- |
| Browser local | IndexedDB on the current browser/device | None | Private, offline, device-local spheres |
| Google Drive (BYOS) | Your Google Drive folder + `sphere.json` manifest | `VITE_GOOGLE_CLIENT_ID` | Cross-device sync with user-owned storage |

Clearing IndexedDB or browser site data removes local spheres and cached Drive blobs (your original Drive files remain safe in Google Drive).

## Getting Started

### Prerequisites

- Node.js 20 or newer
- npm
- A webcam and HTTPS or `localhost` for hand tracking
- Optional: Google OAuth credentials for Google Drive (BYOS) spheres

### Installation

```bash
git clone https://github.com/rishabh777dev/memory-sphere.git
cd memory-sphere
npm ci
```

For local-only use, no `.env` file is needed. Start the dev server:

```bash
npm run dev
```

Vite serves the app on `http://localhost:3000`.

### Available Scripts

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start the Vite development server on `localhost:3000` |
| `npm run dev:lan` | Start the dev server exposed on your local network (`--host=0.0.0.0`) |
| `npm run build` | Create a production build in `dist/` with vendor/route code splitting |
| `npm run preview` | Preview the production build locally |
| `npm run lint` | Run strict TypeScript type checking (`tsc --noEmit`) |
| `npm run clean` | Remove `dist/` (cross-platform) |

## Configuration

Google Drive sync is optional. Copy `.env.example` to `.env` and set your Google OAuth Web Client ID:

```env
VITE_GOOGLE_CLIENT_ID=your-google-oauth-client-id.apps.googleusercontent.com
```

### Google Drive setup

1. Create an OAuth 2.0 **Web application** client in Google Cloud Console.
2. Add your app origin (e.g., `http://localhost:3000` and your deployed URL) to **Authorized JavaScript origins**.
3. Enable the **Google Drive API**.
4. Set `VITE_GOOGLE_CLIENT_ID` in `.env`, restart Vite, and click **Connect Drive** on the dashboard.

Each Drive sphere is stored in a `MemorySphere - <name>` folder tagged with `appProperties.memorySphere = "true"` and a `sphere.json` manifest. Photos stay private to your Google account and are downloaded via authenticated requests and cached locally in IndexedDB.

## Architecture

- **Frontend:** React 19, TypeScript (strict), Vite 6
- **3D:** Three.js, React Three Fiber, Drei
- **Hand tracking:** MediaPipe Hands (lazy-loaded)
- **UI:** Tailwind CSS v4 and Motion
- **Local storage & cache:** IndexedDB via `idb`
- **Optional sync:** Google Drive API v3 (`sphere.json` manifests)

## Contributing

Contributions are welcome. For a focused change:

1. Fork the repository and create a feature branch.
2. Install dependencies with `npm ci`.
3. Make and test the change.
4. Run `npm run lint` and `npm run build`.
5. Open a pull request describing the change and testing performed.

## License

See repository metadata for licensing details. (No `LICENSE` file is currently included in the repo.)
