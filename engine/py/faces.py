"""Where is the speaker? Samples frames and prints the median face centre and size (0..1)."""
import json, sys
import cv2, numpy as np
video, model = sys.argv[1:3]
cap = cv2.VideoCapture(video)
n, fps = int(cap.get(7)), cap.get(5) or 30
w, h = int(cap.get(3)), int(cap.get(4))
det = cv2.FaceDetectorYN.create(model, "", (w, h), 0.7)
hits, looked = [], 0
for f in np.linspace(0, max(0, n - 2), min(40, max(4, int(n / fps)))).astype(int):
    cap.set(cv2.CAP_PROP_POS_FRAMES, int(f)); ok, im = cap.read()
    if not ok: continue
    looked += 1
    det.setInputSize((im.shape[1], im.shape[0])); _, r = det.detect(im)
    if r is not None and len(r):
        b = max(r, key=lambda q: q[2] * q[3]); hits.append([(b[0] + b[2] / 2) / im.shape[1], (b[1] + b[3] / 2) / im.shape[0], b[3] / im.shape[0]])
m = np.median(hits, 0).tolist() if hits else None
print(json.dumps(dict(sampled=looked, found=len(hits), x=m and round(m[0], 4), y=m and round(m[1], 4), size=m and round(m[2], 4))))
