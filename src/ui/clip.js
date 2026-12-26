// Share a clip: record the replay as a short upright video with the game's name on it, then share or save it.
// The game canvas is copied onto a tall one each frame (call frame() right after the draw, while the pixels are there).
import { choose } from './dialog.js';
import { TOUCH } from '../input/touch.js';

const W = 720, H = 1280, VH = 900; // the picture is a 4:5 middle cut of the screen, where the camera keeps the ball
const TYPES = ['video/mp4;codecs=avc1,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm'];

export const canClip = () => typeof MediaRecorder !== 'undefined' && !!HTMLCanvasElement.prototype.captureStream && TYPES.some((t) => MediaRecorder.isTypeSupported(t));

export function startClip(source, line, sound = null) {
  const c = Object.assign(document.createElement('canvas'), { width: W, height: H });
  const g = c.getContext('2d');
  const type = TYPES.find((t) => MediaRecorder.isTypeSupported(t));
  const stream = c.captureStream(30);
  if (sound) stream.addTrack(sound.track);
  const rec = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 5e6 });
  const chunks = [];
  rec.ondataavailable = (e) => chunks.push(e.data);
  const frame = () => {
    draw();
    if (rec.state === 'inactive') rec.start(); // from the first real picture: the video's thumbnail isn't black
  };
  const draw = () => {
    g.fillStyle = '#0b0e16'; g.fillRect(0, 0, W, H);
    const sw = Math.min(source.width, source.height * (W / VH)), sh = sw * (VH / W);
    g.drawImage(source, (source.width - sw) / 2, (source.height - sh) / 2, sw, sh, 0, (H - VH) / 2, W, VH);
    g.fillStyle = '#fff'; g.textAlign = 'center';
    g.font = '700 76px Oswald, sans-serif'; g.fillText('GRIDIRON 27', W / 2, 125);
    g.font = '40px Oswald, sans-serif'; g.fillText(line, W / 2, H - 120);
    g.fillStyle = '#c9a84a'; g.fillText('gridiron27.pages.dev', W / 2, H - 55);
  };
  return {
    frame,
    cancel: () => { rec.stop(); sound?.stop(); },
    finish: () => new Promise((res) => {
      rec.onstop = () => { sound?.stop(); res(new File(chunks, `gridiron27.${type.startsWith('video/mp4') ? 'mp4' : 'webm'}`, { type: type.split(';')[0] })); };
      rec.stop();
    }),
  };
}

export async function offerClip(file) {
  const share = TOUCH && navigator.canShare?.({ files: [file] });
  if (!await choose('Your clip is ready.', [[share ? 'Share' : 'Save', true], ['Delete', false]])) return;
  if (share) { try { await navigator.share({ files: [file] }); return; } catch (e) { if (e.name === 'AbortError') return; } }
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(file), download: file.name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
