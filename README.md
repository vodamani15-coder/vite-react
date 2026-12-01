# Password Generator

A fast, private, strong random password generator built with React, TypeScript and Vite.

## Features

- Cryptographically secure randomness via the Web Crypto API (`crypto.getRandomValues`) with unbiased rejection sampling
- Length from 4 to 128 characters (slider or numeric input)
- Uppercase, lowercase, numbers and symbols, with at least one character guaranteed from every selected type
- Exclude ambiguous characters (`I l 1 O 0 o |` and quotes) or any custom characters
- Strength meter with entropy (bits) and estimated brute-force time
- One-click copy, show/hide toggle, and an in-memory list of recently copied passwords
- Runs entirely in the browser: nothing is sent to a server or persisted
- Light and dark themes (follows system preference)

## Development

Requires Node.js 18+.

```shell
npm install
npm run dev      # start dev server
npm test         # run unit tests (Vitest)
npm run lint     # lint
npm run build    # type-check and build to dist/
npm run preview  # preview the production build
```

## Deploy to Vercel

The project includes a `vercel.json` (Vite framework preset, `dist` output, SPA rewrite, and security headers such as a strict Content-Security-Policy).

- **Dashboard:** import the repository at [vercel.com/new](https://vercel.com/new); the settings are detected automatically.
- **CLI:**

  ```shell
  npm i -g vercel
  vercel          # preview deployment
  vercel --prod   # production deployment
  ```
