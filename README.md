# SnapDust

Snap your fingers on a Google Meet call and turn to dust. Snap again and you come back.

A Chrome extension (Manifest V3) that swaps your Meet camera for a processed feed:
MediaPipe finds you and your hand, a detector trained on a real snap video spots the snap,
and a WebGL renderer crumbles you into ash grains (animated with GSAP) and shows the empty
room where you were.

## Install (developer mode)

1. Open `chrome://extensions` and turn on **Developer mode**.
2. Click **Load unpacked** and pick the `ext` folder.

Everything is prebuilt, MediaPipe models included (Apache-2.0). To change code, run
`npm install` and then `npm run build`.

## Use it

1. Click the SnapDust icon, then **Open Studio**.
2. **Capture background**: after the countdown, step out of view for a couple of seconds.
   This is what makes you vanish cleanly: SnapDust then shows the real empty room
   (chair included) where you were.
3. Practise the snap. The **Ready pose** bar lights up when your thumb is pressed on your
   middle finger. Snap so the middle finger hits your palm.
4. Join a Meet call. The SnapDust panel appears bottom-left. Snap to vanish and snap again
   to come back. You can also use **Alt + S** or the panel's Snap button.

## How it works

| Piece | File |
|---|---|
| Page hook: swaps Meet's camera track for ours, keeps its label and deviceId | `src/main-world.js` |
| Isolated content script: runs the engine and the panel (immune to Meet's CSP / Trusted Types) | `src/content.js` |
| Engine: segmentation at 256 px, hand tracking, background capture/learning, exposure match | `src/engine.js` |
| GPU renderer: invisibility composite, dissolve front, 45k dust grains as point sprites | `src/gl.js` |
| Snap detector trained from video | `src/snap.js` + `src/snap-model.json` |
| UI | `src/panel.js` (Meet), `ext/studio.html`, `ext/popup.html` |

**Lag fix.** All per-pixel work runs in WebGL shaders. The CPU only handles a 256×144 mask.
Frames are driven by `requestVideoFrameCallback`, and hand tracking drops to every other
frame if a machine falls behind.

**Clean invisibility.** A captured empty-room plate is matched to the live exposure every
few frames. Without a capture, the room is learned only from pixels that have been empty
for 10+ frames, and any area never seen is filled from the surrounding room.

## Train the snap detector on your own snaps

Record short clips that each contain one snap (the click on the audio labels the moment), then run:

```bash
pip install mediapipe numpy
python3 training/train_snap.py ext/models/hand_landmarker.task training/videos/*.MOV
npm run build
```

The script extracts hand landmarks from every frame and splits them into
**ready** (before the click) and **snapped** (after it). It then fits a small
logistic-regression model on scale-invariant finger distances and writes
`src/snap-model.json`. It's currently trained on one snap clip (98 labelled frames). Your clips in `training/videos/` stay out of git.
