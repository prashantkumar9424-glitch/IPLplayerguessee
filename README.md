# IPL Mind Reader

An Akinator-style IPL player guessing app built with React, Vite, Tailwind CSS, and Framer Motion.

The app:

- works only with IPL players from 2008 to present
- loads a generated IPL player dataset
- asks one question at a time
- uses Bayesian probability updates instead of a hardcoded decision tree
- selects the next question by expected information gain
- ranks question candidates with a lightweight trainable ML model
- stores lightweight local learning feedback after wrong guesses

## Tech Stack

- React
- Vite
- TypeScript
- Tailwind CSS
- Framer Motion
- Gemini API via `@google/genai`
- Firebase Firestore via `firebase`

## Project Structure

- `src/` app UI, animation, and guessing engine
- `scripts/build_ipl_dataset.py` dataset generator
- `public/data/ipl-players.json` generated IPL player dataset
- `data/raw/` downloaded source files used to build the dataset
- `data/extracted/` extracted IPL match data used by the generator

## Setup

Install dependencies:

```bash
npm install
```

Create a local env file from the example and fill in your Google credentials:

```bash
copy .env.example .env
```

Required for Gemini:

- `VITE_GEMINI_API_KEY`
- optional `VITE_GEMINI_MODEL` default is `gemini-2.5-flash`

Required for Firestore:

- `VITE_FIREBASE_API_KEY`
- `VITE_FIREBASE_AUTH_DOMAIN`
- `VITE_FIREBASE_PROJECT_ID`
- `VITE_FIREBASE_STORAGE_BUCKET`
- `VITE_FIREBASE_MESSAGING_SENDER_ID`
- `VITE_FIREBASE_APP_ID`
- optional `VITE_FIREBASE_MEASUREMENT_ID` for Analytics

Generate the IPL dataset:

```bash
python scripts/build_ipl_dataset.py
```

Start the dev server:

```bash
npm run dev
```

Build for production:

```bash
npm run build
```

## Dataset Notes

The generated dataset is built from IPL match archives plus player metadata. The app currently includes:

- player nationality
- role
- batting and bowling style
- IPL teams
- captain flag
- titles
- Orange Cap and Purple Cap flags
- batting position
- finisher and death-overs-specialist signals
- active status
- seasons played
- question cap and confidence threshold configured in code

## Gameplay Logic

The engine starts with a uniform probability distribution across all IPL players.

For each answer:

1. probabilities are soft-updated using Bayesian likelihoods
2. entropy is recalculated
3. candidate questions are featurized and ranked by a local online ML model
4. Gemini optionally rewrites the selected question into a sharper IPL-analyst phrasing
5. the best runtime-generated question is shown to the user

The app guesses when:

- confidence reaches `0.8`, or
- 10 questions have been used

## Brief Alignment

The app currently covers the main requirements from your IPL Akinator brief:

- IPL-only player pool from 2008 onward
- dynamic questioning with runtime information-gain scoring
- live probability updates after every answer
- a lightweight trainable ML ranker for question selection
- optional Gemini-powered question phrasing
- optional Firestore-backed session and feedback persistence
- confidence-based final guessing
- learning from wrong guesses through local persistence
- conversational UI with `Yes`, `No`, `Maybe`, and `Don't Know`

## Google Stack Notes

The Google integrations are designed to fail gracefully:

- if Gemini env vars are missing, the app falls back to local question text
- if Firebase env vars are missing, the app falls back to browser-only storage

For production use, restrict your Gemini API key and configure Firestore security rules before exposing the app publicly.

One spec note:

- the brief conflicts on max questions in different sections (`<= 12` in one place and `8` in another)
- the app is currently set to `10` in [src/config.ts](</c:/Users/dell/OneDrive/Desktop/APL/src/config.ts>) as a middle-ground project setting
- if your evaluation demands `8`, it can be changed in one line

## Cleanup Done

The following temporary/generated files were removed from the workspace:

- `.python-packages/`
- `vendor/`
- `dist/`
- `tsconfig.app.tsbuildinfo`
- `tsconfig.node.tsbuildinfo`
- generated `vite.config.js`
- generated `vite.config.d.ts`
