# Chrome Web Store submission: SnapDust 1.0.0

Copy each block into the matching field of the Developer Dashboard.

---

## Package
Upload **`SnapDust-1.0.0.zip`**, which is the contents of `ext/` with `manifest.json` at the top level.

## Store listing tab

**Name** (taken from the manifest): SnapDust

**Summary** (taken from the manifest, max 132 characters):
> Snap your fingers on a Google Meet call to crumble into dust and vanish. Snap again to come back.

**Description**
```
Snap your fingers on camera and watch yourself crumble into dust — right in your Google Meet call. Snap again and you come back together, grain by grain.

HOW IT WORKS
• Turn on your camera in Google Meet as usual.
• Press your thumb against your middle finger, then snap.
• You dissolve into ash that drifts off the screen, and everyone sees an empty room where you were sitting.
• Snap again to reappear.

FEATURES
• Real snap detection — a hand-tracking model watches for the actual snap motion (thumb on middle finger → finger hits palm). No buttons needed.
• Clean disappearing act — capture your empty room once in SnapDust Studio and you vanish without a trace. No ghost outline, chair included.
• Cinematic dust — tens of thousands of ash grains rendered on your GPU, smooth even on a laptop.
• Works with your normal Meet camera and layouts — Meet still sees your real camera name.
• On/off switch in the popup and in a small panel inside Meet. Turning it off sends your normal camera instantly, even mid-call.
• SnapDust Studio — practise your snap with a live "ready pose" meter and tune the amount of dust.
• Optional "snap sound too" mode for zero accidental triggers.
• Keyboard shortcut: Alt + S.

PRIVATE BY DESIGN
Everything runs on your own computer. SnapDust makes no network requests. Your video, audio and background picture never leave your device. There are no accounts, no analytics and no tracking.

TIPS
• Good lighting helps hand tracking.
• Capture your background with the camera in the same position you'll use in the call.

SnapDust is an independent project and is not affiliated with Google.
```

**Category:** Just for Fun

**Language:** English

**Graphic assets** (in `store/`)
- Store icon 128×128: `ext/icons/icon128.png`
- Screenshots 1280×800: `screenshot-1-hero.png`, `screenshot-2-studio.png`, plus a **real screenshot of you mid-dust if you can take one.** Real captures convert best and show exactly what users get.
- Small promo tile 440×280: `promo-tile-440x280.png`

## Privacy tab

**Single purpose**
```
SnapDust adds a visual effect to the user's own camera in Google Meet: when the user snaps their fingers, they dissolve into dust and disappear, and a second snap brings them back.
```

**Permission justifications**
- `storage`:
```
Saves the user's settings (on/off, dust amount, optional snap-sound mode, panel visibility) and an optional background picture of the user's empty room, which the user captures to make the disappearing effect clean. Everything is stored locally with chrome.storage.local and never transmitted.
```
- Host permission (content scripts on `https://meet.google.com/*`):
```
The extension must run on Google Meet to apply the dust effect to the user's own camera feed: it processes the camera video locally and hands the processed video to Meet in place of the raw camera. It runs on no other site and reads no Meet content (no chat, participants or meeting data).
```

**Are you using remote code?** No, I am not using remote code. All JavaScript, WebAssembly and ML models are packaged in the extension.

**Data usage:** leave every data type **unchecked**. SnapDust collects and transmits no user data. The camera and microphone are processed in memory on the device, and the optional background picture stays in local extension storage.

Tick all three certifications:
- I do not sell or transfer user data to third parties, outside of the approved use cases
- I do not use or transfer user data for purposes that are unrelated to my item's single purpose
- I do not use or transfer user data to determine creditworthiness or for lending purposes

**Privacy policy URL:** `https://github.com/dhruvtnwr28/Snapdust/blob/main/PRIVACY.md` (once the repo is public)

## Distribution tab
Visibility: **Public** (or **Unlisted** for a soft launch, which means only people with the link can install it).

## Before you submit
- [ ] Don't mention films, characters or franchises in the name, description or images. Trademark complaints are a common rejection reason.
- [ ] Test the exact uploaded zip by loading it unpacked in a fresh Chrome profile.
