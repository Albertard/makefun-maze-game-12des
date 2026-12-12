// main.ts — hands the Ink & Ember entry in.
// Copies game/ and screenshots/ from this repository to the output
// directory (MAKEFUN_OUTPUT_DIR, or /output in the grader) and writes
// /output/dossier.json with buildDossier from vendor/makefun-game.ts.
// Runs on Node 22 with nothing to install.

import { cpSync, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError } from './vendor/makefun-game.ts';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)));
const outDir = resolve(process.env.MAKEFUN_OUTPUT_DIR ?? '/output');

const CAPS = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

function main(): void {
  const gameDir = join(repoRoot, 'game');
  const shotsDir = join(repoRoot, 'screenshots');
  if (!existsSync(gameDir)) {
    console.error(`main.ts: no game/ directory in ${repoRoot}`);
    process.exit(1);
  }
  if (!existsSync(join(gameDir, 'index.html'))) {
    console.error('main.ts: game/index.html is missing');
    process.exit(1);
  }
  if (!existsSync(shotsDir)) {
    console.error('main.ts: no screenshots/ directory in the repository');
    process.exit(1);
  }

  mkdirSync(outDir, { recursive: true });
  rmSync(join(outDir, 'game'), { recursive: true, force: true });
  rmSync(join(outDir, 'screenshots'), { recursive: true, force: true });
  cpSync(gameDir, join(outDir, 'game'), { recursive: true });
  cpSync(shotsDir, join(outDir, 'screenshots'), { recursive: true });

  let dossier: Uint8Array;
  try {
    dossier = buildDossier(outDir, CAPS);
  } catch (err) {
    if (err instanceof DossierError) {
      console.error(`main.ts: dossier failed (${err.limit ?? 'input'}): ${err.message}`);
    } else {
      console.error(`main.ts: dossier failed: ${(err as Error).message}`);
    }
    process.exit(1);
  }
  writeFileSync(join(outDir, 'dossier.json'), dossier);
  console.log(`main.ts: wrote ${join(outDir, 'dossier.json')} (${dossier.length} bytes)`);
}

main();
