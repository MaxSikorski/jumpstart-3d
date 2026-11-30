#!/usr/bin/env python3
# Motion capture: the pose model, built into the app so it works offline.
#  - TensorFlow.js (browser build: CPU and WebGL) -> src/tfjs_esm.txt (loaded only when motion capture starts)
#  - MoveNet SinglePose Lightning (Google, Apache-2.0) -> src/pose_model.txt: the model's graph and
#    its weights (16-bit floats, as the model ships; 8-bit versions were tried and lose the pose)
#    in one JSON file, read with tf.io.fromMemory.
import json, base64, os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TP = os.environ.get('THIRD_PARTY') or os.path.join(ROOT, '..', 'third_party')

def main():
    js = json.load(open(os.path.join(TP, 'movenet', 'movenet-lightning.json')))
    raw = open(os.path.join(TP, 'movenet', 'movenet-lightning.bin'), 'rb').read()
    model = {'modelTopology': js['modelTopology'], 'format': js['format'], 'signature': js.get('signature'),
             'weightSpecs': js['weightsManifest'][0]['weights'], 'weights': base64.b64encode(raw).decode()}
    open(os.path.join(ROOT, 'src', 'pose_model.txt'), 'w').write(json.dumps(model, separators=(',', ':')))
    tf = open(os.path.join(TP, 'tfjs', 'tfjs.esm.js')).read()
    open(os.path.join(ROOT, 'src', 'tfjs_esm.txt'), 'w').write(tf)
    if os.environ.get('POSE_EXTERNAL'):
        # a build for a web page with a size limit: the two files go next to the page instead
        os.makedirs(os.path.join(ROOT, 'dist'), exist_ok=True)
        os.replace(os.path.join(ROOT, 'src', 'pose_model.txt'), os.path.join(ROOT, 'dist', 'pose_model.json'))
        os.replace(os.path.join(ROOT, 'src', 'tfjs_esm.txt'), os.path.join(ROOT, 'dist', 'tfjs_esm.js'))
        open(os.path.join(ROOT, 'src', 'pose_model.txt'), 'w').write('@external')
        open(os.path.join(ROOT, 'src', 'tfjs_esm.txt'), 'w').write('@external')
    print('pose model', len(raw), 'bytes; tfjs', len(tf))

main()
