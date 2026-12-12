// The Lantern Cartographer — make.fun entry point.
//
// A lantern-bearing moth maps a flooded paper labyrinth across three
// depths, collecting ink-stars to unlock each Dawn Gate while a shade
// patrols the corridors. This script is the make.fun harness entry: it
// copies the static game and its screenshots into the output directory
// and writes dossier.json describing them.
//
// Run locally:  node main.ts            (writes to /output)
//               MAKEFUN_OUTPUT_DIR=./out node main.ts
// Play locally: node serve.ts           (then open http://localhost:8080)
import { cpSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const here = dirname(fileURLToPath(import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
const caps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

try {
  mkdirSync(out, { recursive: true });
  cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
  writeFileSync(join(out, 'dossier.json'), buildDossier(out, caps));
  console.log(`dossier written to ${join(out, 'dossier.json')}`);
} catch (err) {
  console.error(err instanceof Error ? err.message : err);
  process.exitCode = 1;
}
