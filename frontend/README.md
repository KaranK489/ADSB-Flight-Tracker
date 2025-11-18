# ADS-B Tracking Frontend

React + TypeScript + Vite frontend for the Real-time ADS-B Tracking and Collision Warning System.

## Getting Started

### Install Dependencies

```bash
npm install
```

### Development Server

```bash
npm run dev
```

This will start the development server at `http://localhost:3000`

### Build for Production

```bash
npm run build
```

### Preview Production Build

```bash
npm run preview
```

## Project Structure

```
frontend/
├── src/
│   ├── App.tsx          # Main application component
│   ├── App.css          # Application styles
│   ├── main.tsx         # Entry point
│   └── index.css        # Global styles
├── index.html           # HTML template
├── package.json         # Dependencies
├── tsconfig.json        # TypeScript config
├── vite.config.ts       # Vite config
└── README.md
```

## Features to Implement

- Real-time aircraft tracking with Mapbox/deck.gl
- Collision detection visualization
- Data recording and replay controls
- Interactive 3D map with aircraft markers
- Alert system for collision warnings

## Tech Stack

- **React 18** - UI framework
- **TypeScript** - Type safety
- **Vite** - Build tool and dev server
- **Mapbox GL** - Map rendering
- **deck.gl** - 3D visualization layer
- **Axios** - API requests
