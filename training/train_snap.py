"""
Train SnapDust's hand-snap detector from your own snap videos.

  python3 train_snap.py ../ext/models/hand_landmarker.task videos/*.MOV

For each video, the loudest click on the audio track marks the snap moment (auto-labelling).
Frames before it are the "ready" pose (thumb + middle finger pressed), frames after it are
the "snapped" pose (middle finger slammed into the palm). A small logistic-regression model
per pose is fitted on scale-invariant hand features and written to ../src/snap-model.json.
"""
import sys, json, subprocess, tempfile, os, glob, wave
import numpy as np
import mediapipe as mp
from mediapipe.tasks.python import vision, BaseOptions

# Same feature list is implemented in src/snap.js — keep them in sync.
PAIRS = {
    'thumb_middle': (4, 12), 'thumb_index': (4, 8), 'middle_wrist': (12, 0),
    'middle_mcp': (12, 9), 'middle_thumbbase': (12, 2), 'index_wrist': (8, 0),
    'ring_wrist': (16, 0), 'thumb_wrist': (4, 0),
}
FEATS = list(PAIRS)

def features(lm, w, h):
    P = np.array([[p.x * w, p.y * h] for p in lm])
    size = np.linalg.norm(P[0] - P[9]) or 1
    return [np.linalg.norm(P[a] - P[b]) / size for a, b in PAIRS.values()]

def snap_time_ms(video, tmp):
    wav = os.path.join(tmp, 'a.wav')
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', video, '-map', '0:a:0', '-ac', '1', '-ar', '48000', wav], check=True)
    wf = wave.open(wav); x = np.frombuffer(wf.readframes(wf.getnframes()), np.int16) / 32768
    hop = 480
    e = np.array([np.sqrt((x[i:i + hop] ** 2).mean()) for i in range(0, len(x) - hop, hop)])
    return int(np.argmax(e)) * 10

def landmarks(video, model, tmp):
    for f in glob.glob(os.path.join(tmp, 'f_*.jpg')): os.remove(f)
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', video, '-vf', 'scale=960:-2,fps=30', os.path.join(tmp, 'f_%04d.jpg')], check=True)
    opt = vision.HandLandmarkerOptions(base_options=BaseOptions(model_asset_path=model),
        running_mode=vision.RunningMode.VIDEO, num_hands=1, min_hand_detection_confidence=0.3, min_tracking_confidence=0.3)
    out = []
    with vision.HandLandmarker.create_from_options(opt) as det:
        for i, f in enumerate(sorted(glob.glob(os.path.join(tmp, 'f_*.jpg')))):
            img = mp.Image.create_from_file(f)
            r = det.detect_for_video(img, int(i * 1000 / 30))
            out.append((i * 1000 / 30, features(r.hand_landmarks[0], img.width, img.height) if r.hand_landmarks else None))
    return out

def fit_lr(X, y, l2=1.0, iters=4000, lr=0.1):
    w = np.zeros(X.shape[1]); b = 0.0
    for _ in range(iters):
        p = 1 / (1 + np.exp(-(X @ w + b)))
        w -= lr * (X.T @ (p - y) / len(y) + l2 * w / len(y)); b -= lr * (p - y).mean()
    return w, b

def main():
    model, videos = sys.argv[1], sys.argv[2:]
    ready, snapped = [], []
    with tempfile.TemporaryDirectory() as tmp:
        for v in videos:
            t = snap_time_ms(v, tmp)
            frames = landmarks(v, model, tmp)
            for ts, f in frames:
                if f is None: continue
                if ts < t - 60: ready.append(f)          # before the click: loaded pose
                elif ts > t + 60: snapped.append(f)      # after the click: finger in palm
            print(f'{os.path.basename(v)}: snap at {t} ms, {sum(f is not None for _, f in frames)}/{len(frames)} frames with a hand')
    R, S = np.array(ready), np.array(snapped)
    X = np.vstack([R, S]); mu, sd = X.mean(0), X.std(0) + 1e-6
    Z = (X - mu) / sd
    y_ready = np.r_[np.ones(len(R)), np.zeros(len(S))]
    w_r, b_r = fit_lr(Z, y_ready); w_s, b_s = fit_lr(Z, 1 - y_ready)
    acc = (((Z @ w_r + b_r) > 0) == y_ready).mean()
    out = {
        'features': FEATS, 'mean': mu.round(4).tolist(), 'std': sd.round(4).tolist(),
        'ready': {'w': w_r.round(4).tolist(), 'b': round(b_r, 4)},
        'snapped': {'w': w_s.round(4).tolist(), 'b': round(b_s, 4)},
        # Hard gates from the data (midpoint between the two poses, with margin) so random
        # hand shapes the model never saw can't fire it.
        'gates': {
            'ready_thumb_middle_max': round(float((R[:, 0].max() + S[:, 0].min()) / 2), 3),
            'ready_middle_wrist_min': round(float((R[:, 2].min() + S[:, 2].max()) / 2), 3),
            'snapped_middle_thumbbase_max': round(float((R[:, 4].min() + S[:, 4].max()) / 2), 3),
            'snapped_middle_wrist_max': round(float((R[:, 2].min() + S[:, 2].max()) / 2), 3),
        },
        'window_ms': 900, 'trained_on': [os.path.basename(v) for v in videos],
        'samples': {'ready': len(R), 'snapped': len(S)}, 'train_accuracy': round(float(acc), 3),
    }
    print('ready pose  :', dict(zip(FEATS, R.mean(0).round(2))))
    print('snapped pose:', dict(zip(FEATS, S.mean(0).round(2))))
    print('gates', out['gates'], 'acc', out['train_accuracy'])
    json.dump(out, open(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'src', 'snap-model.json'), 'w'), indent=2)

if __name__ == '__main__':
    main()
