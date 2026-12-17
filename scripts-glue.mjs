// Copies MediaPipe's wasm glue into src/vendor as an ES module so it can be bundled
// (avoids MediaPipe injecting a <script> tag, which Google Meet's Trusted Types blocks).
import { readFileSync, writeFileSync, copyFileSync } from 'node:fs';
const dir = 'node_modules/@mediapipe/tasks-vision/wasm/';
let glue = readFileSync(dir + 'vision_wasm_internal.js', 'utf8');
// The glue is written for sloppy-mode scripts; as an ES module (strict) a function declared
// inside an if-block isn't visible outside it. Patch that one spot.
// Also: MediaPipe's internal log lines (I.../W... info & warnings) go to console.debug so they
// don't fill chrome://extensions → Errors. Real errors (E.../F...) still show as errors.
glue = glue.replace('custom_dbg(UTF8ToString(str, len));',
  '(function (m) { (/^[EF]\\d{4}/.test(m) ? console.error : console.debug)("[MediaPipe]", m); })(UTF8ToString(str, len));');
if (!glue.includes('[MediaPipe]')) throw new Error('MediaPipe glue patch did not apply — check scripts-glue.mjs');
writeFileSync('src/vendor/mediapipe-glue.mjs', glue + '\nexport default ModuleFactory;\n');
copyFileSync(dir + 'vision_wasm_internal.wasm', 'ext/wasm/vision_wasm_internal.wasm');
