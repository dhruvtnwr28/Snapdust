// Build-time patches for MediaPipe (run automatically by `npm run build`).
//  1. Bundle the wasm glue ourselves so MediaPipe never injects a <script> tag (Google Meet's
//     Trusted Types would block it).
//  2. Turn off MediaPipe's built-in usage logging, which otherwise POSTs stats to
//     odml.pa.googleapis.com every 60 s. SnapDust makes no network requests of its own.
//  3. Send MediaPipe's chatty internal log lines to console.debug.
import { readFileSync, writeFileSync, copyFileSync, mkdirSync } from 'node:fs';
const dir = 'node_modules/@mediapipe/tasks-vision/';
mkdirSync('src/vendor', { recursive: true });

function patch(src, from, to, what) {
  if (!src.includes(from)) throw new Error(`MediaPipe patch "${what}" no longer applies — update scripts-glue.mjs for this MediaPipe version`);
  return src.replace(from, to);
}

let glue = readFileSync(dir + 'wasm/vision_wasm_internal.js', 'utf8');
// The glue is written for sloppy-mode scripts; as an ES module a function declared inside an
// if-block isn't visible outside it, so replace that call. Info/warning lines -> console.debug.
glue = patch(glue, 'custom_dbg(UTF8ToString(str, len));',
  '(function (m) { (/^[EF]\\d{4}/.test(m) ? console.error : console.debug)("[MediaPipe]", m); })(UTF8ToString(str, len));', 'quiet logs');
writeFileSync('src/vendor/mediapipe-glue.mjs', glue + '\nexport default ModuleFactory;\n');

let vision = readFileSync(dir + 'vision_bundle.mjs', 'utf8');
vision = patch(vision, 'flush(t,e){if(this.error)e?.("net-send-failed");',
  'flush(t,e){this.i=[];t?.();return;if(this.error)e?.("net-send-failed");', 'no telemetry');
writeFileSync('src/vendor/tasks-vision.mjs', vision);

copyFileSync(dir + 'wasm/vision_wasm_internal.wasm', 'ext/wasm/vision_wasm_internal.wasm');
console.log('MediaPipe patched: bundled glue, telemetry off, quiet logs');
