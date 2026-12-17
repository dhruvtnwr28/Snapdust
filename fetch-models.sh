#!/bin/sh
# Downloads the two MediaPipe models into ext/models (Chrome Web Store forbids loading them remotely).
cd "$(dirname "$0")/ext/models"
curl -L -o selfie_segmenter.tflite https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/latest/selfie_segmenter.tflite
curl -L -o hand_landmarker.task https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/latest/hand_landmarker.task
