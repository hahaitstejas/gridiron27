// Keeps the repo small (owner, Dec 24). If this fails, delete or shrink the file; don't just raise the number.
import { test, expect } from 'vitest';
import { execSync } from 'node:child_process';
import { readFileSync, statSync, existsSync } from 'node:fs';

const files = execSync('git ls-files', { encoding: 'utf8' }).split('\n').filter((f) => f && existsSync(f));
const MB = 1024 * 1024;
// sources the model build scripts read; they are already big, nothing new joins them without a reason
const BIG = ['art/sketchfab/american_football_player.zip', 'art/blendswap/American Football Helmet.zip',
  'art/model/player_base.blend', 'src/assets/face_landmarker.task', 'src/assets/human_b.json',
  'src/data/playbooks/offense.json', 'src/data/playbooks/routes.json'];

test('no big new files, repo stays under 60 MB', () => {
  expect(files.filter((f) => !BIG.includes(f) && statSync(f).size > 1.8 * MB)).toEqual([]);
  expect(files.reduce((t, f) => t + statSync(f).size, 0) / MB).toBeLessThan(60);
});

test('no forgotten scripts: every tool is named somewhere else', () => {
  const text = files.filter((f) => /\.(js|mjs|cjs|json|md|sh|py)$/.test(f) && statSync(f).size < MB / 2)
    .map((f) => [f, readFileSync(f, 'utf8')]);
  const lost = files.filter((f) => f.startsWith('tools/') && !text.some(([g, s]) => g !== f && s.includes(f.split('/').pop())));
  expect(lost).toEqual([]);
});
