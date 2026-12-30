import { Easing, interpolate } from 'remotion';
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';

const project = path => new URL('../../' + path, import.meta.url);
const {sourcePath, sceneCutsSeconds} = JSON.parse(readFileSync(project('studio/references/cinema/source.json')));
const curve = (frame, times, values, easing = Easing.linear) =>
  interpolate(frame, times, values, { easing, extrapolateLeft:'clamp', extrapolateRight:'clamp' });
// Fit to the centre, apparent width and angle of the cabinet at each key pose.
const poses = Array.from({length:87}, (_, i) => {
  const f = i + 360;
  const x = curve(f,[360,365,371,381,436,446],[0,162,475,640,640,788],Easing.bezier(.34,.03,.66,1));
  const yaw = curve(f,[380,390,399,409,418],[180,135,90,54,0]);
  const distance = curve(f,[360,375,390,400,420,430,439,445,446],[1.86,1.86,1.29,1.18,1.52,1,0.82,0.51,0.28]);
  return [x,yaw,1/distance].map(v=>+v.toFixed(4));
});
// Only horizontal colour distributions, averaged over a thin central strip.
// The renderer builds full-height streaks from these palettes.
const columns = 480;
const bands = execFileSync('ffmpeg',['-v','error','-i',process.argv[2] || sourcePath,'-vf',
  'trim=start_frame=70:end_frame=120,crop=1280:16:0:352,scale=480:1:flags=area,format=rgb24',
  '-fps_mode','passthrough','-an','-f','rawvideo','-']);
if (bands.length !== 50*columns*3) throw Error('Unexpected reference length');
const lights = Array.from({length:50},(_,i)=>bands.subarray(i*columns*3,(i+1)*columns*3).toString('hex'));
// Three lower-contrast cuts confirmed separately with scene threshold 0.115.
const cuts = [446,507,577,865,...sceneCutsSeconds.filter(s=>s>17).map(s=>Math.round(s*30))].sort((a,b)=>a-b);
writeFileSync(project('src/templates/cinema-motion.json'),JSON.stringify({poses,lights,cuts})+'\n');
