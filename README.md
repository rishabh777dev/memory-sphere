<div align="center">
  <img src="./public/S.svg" alt="Memory Sphere logo" width="120" />

  # Memory Sphere

  **A spatial 3D photo vault controlled with hand gestures.**

  [![React](https://img.shields.io/badge/React-19-61DAFB.svg)](https://react.dev/)
  [![Vite](https://img.shields.io/badge/Vite-6-646CFF.svg)](https://vite.dev/)
  [![Three.js](https://img.shields.io/badge/Three.js-3D-black.svg)](https://threejs.org/)
  [![MediaPipe](https://img.shields.io/badge/MediaPipe-Hand%20Tracking-orange.svg)](https://ai.google.dev/edge/mediapipe/solutions/vision/hand_landmarker)
  [![Supabase](https://img.shields.io/badge/Supabase-Optional-3FCF8E.svg)](https://supabase.com/)

  <p align="center">
    <a href="#features">Features</a> •
    <a href="#hand-controls">Hand Controls</a> •
    <a href="#getting-started">Getting Started</a> •
    <a href="#configuration">Configuration</a>
  </p>
</div>

---

## Overview

Memory Sphere turns photo collections into an interactive 3D gallery. Memories float around the viewer on a spherical canvas, with mouse, touch, and webcam-based hand controls for exploration.

The app supports fully local browser storage or Supabase-backed accounts. Only hand tracking is processed in the browser; camera frames are not uploaded by the app.

## Features

- **3D memory spheres** rendered with Three.js and React Three Fiber.
- **Hand tracking** powered by MediaPipe, with support for one-hand rotation and two-hand zoom.
- **Multiple viewing controls**, including mouse/touch dragging and gesture sensitivity settings.
- **Browser-local albums** stored in IndexedDB, with no account or cloud configuration required.
- **Supabase accounts and albums**, including email/password authentication and shared album membership.
- **Google Drive integration** for creating Drive-backed spheres after OAuth authorization.
- **Public and invite sharing** for cloud albums.
- **Light and dark themes** with persistent browser preferences.
- **Local photo management** for uploads, renaming, metadata updates, and deletion.

## Hand Controls

Hand tracking requires camera permission and works best in a well-lit room with a clear view of both hands.

| Gesture | Action |
| --- | --- |
| Open hand | Safe idle state; no interaction |
| Pinch with one hand | Rotate or manipulate the sphere |
| Pinch with both hands | Scale the view—move hands apart to zoom in and together to zoom out |

The viewer also supports pointer and touch controls. Use the controls panel in the viewer to enable the camera, adjust gesture sensitivity, invert controls, or display hand-tracking landmarks.

> Camera access requires a secure context. `localhost` is supported during development; deployed sites should use HTTPS.

## Storage Modes

| Mode | Persistence | Account required | Best for |
| --- | --- | --- | --- |
| Browser local | IndexedDB on the current browser/device | No | Private, device-local albums |
| Supabase | Supabase database and Storage | Yes | Synced albums and account-based sharing |
| Google Drive | Google Drive folder plus app album metadata | Yes | Drive-connected cloud spheres |

Clearing IndexedDB or browser site data removes local spheres and photos. Cloud configuration is required for account authentication, public albums, sharing, and Drive-backed spheres.

## Getting Started

### Prerequisites

- Node.js 18 or newer
- npm
- A webcam and HTTPS or `localhost` for hand tracking
- Optional: a Supabase project
- Optional: Google OAuth credentials for Google Drive access

### Installation

```bash
git clone https://github.com/rishabh777dev/memory-sphere.git
cd memory-sphere
npm ci
```

Copy the example environment file:

```bash
cp .env.example .env
```

For local-only use, no environment values are required. To enable cloud features, complete the configuration below and start the app:

```bash
npm run dev
```

Vite serves the app on `http://localhost:3000`.

### Available Scripts

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start the Vite development server on port 3000 |
| `npm run build` | Create a production build in `dist/` |
| `npm run preview` | Preview the production build locally |
| `npm run lint` | Run the TypeScript type check |

## Configuration

Create a `.env` file in the project root. Vite exposes variables beginning with `VITE_` to the browser.

```env
VITE_SUPABASE_URL=https://your-project.supabase.co
VITE_SUPABASE_ANON_KEY=your_supabase_anon_or_publishable_key
VITE_GOOGLE_CLIENT_ID=your_google_o_oauth_client_id.apps.googleusercontent.com
```

- `VITE_SUPABASE_URL` is your Supabase project URL.
- `VITE_SUPABASE_ANON_KEY` or `VITE_SUPABASE_PUBLISHABLE_KEY` is the public client key for Supabase.
- `VITE_GOOGLE_CLIENT_ID` enables Google OAuth for Drive-backed spheres.

### Supabase setup

The app uses the following Supabase resources:

- `albums` table
- `album_members` table
- `photos` table
- `memory-sphere-images` Storage bucket
- Email/password authentication
- Row Level Security appropriate for account owners and album members

The app should also have public-read access only where sharing is intentionally enabled. Because this repository does not include an SQL migration, create or migrate these resources to match `src/services/supabase.ts` and `src/lib/supabase.ts`.

To prevent placeholder configuration errors, restart the Vite server after changing environment variables.

### Google Drive setup

Google Drive is optional. Configure an OAuth 2.0 Web application in Google Cloud and add the app's origin to the authorized JavaScript origins. Set `VITE_GOOGLE_CLIENT_ID`, then connect Drive from the dashboard.

## Architecture

- **Frontend:** React 19, TypeScript, Vite
- **3D:** Three.js, React Three Fiber, Drei
- **Hand tracking:** MediaPipe Hands
- **UI:** Tailwind CSS and Motion
- **Authentication and cloud data:** Supabase
- **Local data:** IndexedDB via `idb`
- **Optional Drive storage:** Google Drive API

## Contributing

Contributions are welcome. For a focused change:

1. Fork the repository and create a feature branch.
2. Install dependencies with `npm ci`.
3. Make and test the change.
4. Run `npm run lint` and `npm run build`.
5. Open a pull request with the behavior change and testing performed.
