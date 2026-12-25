<div align="center">

![Tea+ galaxy artwork](public/images/brand-galaxy.svg)

# Tea+

**A cinematic home for discovering movies, TV shows, and anime.**

[![Next.js](https://img.shields.io/badge/Next.js-16-black?style=flat-square&logo=next.js)](https://nextjs.org/) [![React](https://img.shields.io/badge/React-19-20232a?style=flat-square&logo=react&logoColor=61dafb)](https://react.dev/) [![TypeScript](https://img.shields.io/badge/TypeScript-5-3178c6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org/) [![MIT](https://img.shields.io/badge/License-MIT-444?style=flat-square)](LICENSE)

[Features](#features) · [Getting started](#getting-started) · [Playback](#playback-and-ffmpeg) · [Project layout](#project-layout)

</div>

---

Tea+ is a Next.js media discovery and playback interface with a dark, cinematic design. Browse titles, search the catalog, manage a local library, and resume watching from your saved position.

## Features

- **Discover** — Browse movies, TV series, anime, and genres with title details and search.
- **Watch** — Play supported direct and HLS sources, switch available sources, and navigate TV episodes.
- **Library** — Save titles and track viewing progress on this device.
- **Extensions** — Manage installed sources, add repositories, and check provider availability.
- **Profile and settings** — Customize your local profile, playback defaults, motion preferences, language, and library view.
- **Help and passes** — Browse support topics and compare locally saved subscription previews.

## Getting started

### Requirements

- Node.js 20.9 or newer
- npm
- FFmpeg and FFprobe for browser transcoding and duration detection

### Install

```bash
git clone https://github.com/Dattebayoolo/TeaPlus.git
cd TeaPlus
npm ci
```

### Configure

Copy `.env.example` to `.env.local` and set the values you need.

```env
# Optional TMDB API v3 key for live catalog data
TMDB_API_KEY=your_tmdb_api_key

# Optional absolute path to the FFmpeg executable
# FFMPEG_PATH=C:/ffmpeg/bin/ffmpeg.exe
```

Without a TMDB key, Tea+ uses its bundled fallback catalog. Get a key from [TMDB](https://www.themoviedb.org/settings/api) if you want live metadata. Keep keys in your local environment file.

### Run

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). Restart the development server after changing environment variables.

## Playback and FFmpeg

Tea+ can convert supported sources to fragmented MP4 with H.264 video and AAC audio for browser playback. Install FFmpeg with `libx264` and AAC support, and make sure `ffmpeg` and `ffprobe` are on your PATH. Alternatively, set `FFMPEG_PATH` to the FFmpeg executable with FFprobe in the same directory.

Transcoding uses server CPU. Seeking starts a new conversion at the requested position when duration is available. HDR output is converted to 8-bit without HDR tone mapping. Use only sources you are authorized to access.

Profile, library, preferences, and pass selections are stored in the browser. Subscription passes are free previews and do not process payments.

## Commands

| Command                | Purpose                      |
| ---------------------- | ---------------------------- |
| `npm run dev`          | Start the development server |
| `npm run build`        | Create a production build    |
| `npm run start`        | Serve the production build   |
| `npm run type-check`   | Check TypeScript types       |
| `npm run lint`         | Run ESLint                   |
| `npm run format:check` | Check formatting             |

## Project layout

```text
src/
  app/          Pages and API routes
  components/   Shared UI and landing sections
  context/      Local profile, library, language, and extension state
  services/     Catalog and playback source services
  styles/       Page styles and design tokens
  types/        Shared TypeScript types
public/         Static artwork and assets
```

## License and attribution

Tea+ is released under the [MIT License](LICENSE).

This product uses the TMDB API but is not endorsed or certified by TMDB.
