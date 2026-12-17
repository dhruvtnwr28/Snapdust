// Copies MediaPipe's wasm glue into src/vendor as an ES module so it can be bundled
// (avoids MediaPipe injecting a <script> tag, which Google Meet's Trusted Types blocks).
import { readFileSync, writeFileSync, copyFileSync } from 'node:fs';
const dir = 'node_modules/@mediapipe/tasks-vision/wasm/';
let glue = readFileSync(dir + 'vision_wasm_internal.js', 'utf8');
// The glue is written for sloppy-mode scripts; as an ES module (strict) a function declared
// inside an if-block isn't visible outside it. Patch that one spot.
glue = glue.replace('custom_dbg(UTF8ToString(str, len));', 'console.warn(UTF8ToString(str, len));');
writeFileSync('src/vendor/mediapipe-glue.mjs', glue + '\nexport default ModuleFactory;\n');
copyFileSync(dir + 'vision_wasm_internal.wasm', 'ext/wasm/vision_wasm_internal.wasm');
