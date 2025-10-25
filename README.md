# Provenance Camera Inference

A minimal, tamper-evident computer vision pipeline for edge AI. Captures camera frames on NVIDIA Jetson, runs YOLOv8n inference, and builds a cryptographically-signed provenance chain.

## Features

- USB and CSI camera support (GStreamer pipeline for CSI)
- YOLOv8n inference (PyTorch default, optional TensorRT FP16)
- Ed25519-signed provenance chain per frame
- HTTP API + Server-Sent Events stream
- Docker Compose and native Jetson modes

## Quick Start

### Docker Compose (Recommended)

```bash
docker compose up
```

Access the API at `http://localhost:8080/latest`

### Native Jetson Setup

```bash
# 1. Setup environment
./scripts/run_native_setup.sh

# 2. Maximize Jetson performance
sudo nvpmodel -m 0
sudo jetson_clocks

# 3. Run inference
# USB camera:
./scripts/run_inference_native.sh --usb

# CSI camera:
./scripts/run_inference_native.sh --csi

# 4. In another terminal, start the Node server
cd node_core && npm install && node server.js
```

## Camera Options

### USB Camera
Uses OpenCV `VideoCapture(0)` - automatic USB webcam detection.

### CSI Camera (Jetson native)
Uses GStreamer pipeline via `nvarguscamerasrc`:
```
nvarguscamerasrc ! video/x-raw(memory:NVMM),width=1280,height=720,framerate=30/1 !
nvvidconv flip-method=0 ! video/x-raw,format=BGRx ! videoconvert ! appsink
```

## TensorRT Acceleration (Optional)

Export YOLOv8n to TensorRT FP16 engine:

```bash
# Inside inference container or native venv:
yolo export model=yolov8n.pt format=engine half=True imgsz=640

# Then run with --trt flag:
python python_core/infer_yolo.py --usb --trt
```

## Provenance Chain Format

Each frame produces a chain entry in `data/chain.jsonl`:

```json
{
  "index": 0,
  "timestamp": "2025-10-24T12:34:56.789Z",
  "prevHash": "0000000000000000000000000000000000000000000000000000000000000000",
  "frameHash": "a3b2c1...",
  "inferenceHash": "d4e5f6...",
  "modelInfo": {
    "model": "yolov8n",
    "runtime": "torch",
    "imgsz": 640
  },
  "signature": "ed25519_signature_hex"
}
```

### Hash Computation

- `frameHash` = SHA256 of raw JPEG bytes (`images/<ts>.jpg`)
- `inferenceHash` = SHA256 of canonicalized detections JSON (`images/<ts>.json`)
- Entry hash = SHA256 of entry without signature field
- `signature` = Ed25519 signature over entry hash

## Verification

```bash
node node_core/verify.js
```

Exits with code 0 if chain is valid, non-zero if tampered.

## API Endpoints

- `GET /latest` - Latest chain entry JSON
- `GET /stream` - Server-Sent Events stream of new entries
- `GET /image/raw` - Latest raw frame JPEG
- `GET /image/annotated` - Latest annotated frame JPEG

## Outputs

All outputs stored locally:

```
data/
  chain.jsonl           # Append-only provenance chain
  keys.json             # Ed25519 keypair (generated on first run)
images/
  <timestamp>.jpg            # Raw frame
  <timestamp>_annotated.jpg  # Frame with bounding boxes
  <timestamp>.json           # Detections metadata
```

## Troubleshooting

### Camera Not Found

**USB:** Check `ls /dev/video*` shows device.

**CSI:** Verify camera cable connection, run `v4l2-ctl --list-devices`.

### Low FPS

- Ensure max performance mode: `sudo nvpmodel -m 0 && sudo jetson_clocks`
- Use TensorRT engine (see TensorRT section above)
- Reduce `--imgsz` to 320 or 416

### GStreamer Errors

Install missing plugins:
```bash
sudo apt-get update
sudo apt-get install -y gstreamer1.0-tools gstreamer1.0-plugins-base \
  gstreamer1.0-plugins-good gstreamer1.0-plugins-bad \
  gstreamer1.0-libav python3-gst-1.0
```

### OpenCV Build Without GStreamer

If `cv2.VideoCapture` fails with CSI pipeline, rebuild OpenCV with GStreamer:
```bash
# Check current build:
python3 -c "import cv2; print(cv2.getBuildInformation())" | grep -i gstreamer
```

See NVIDIA docs: https://docs.nvidia.com/jetson/

## Architecture

```
┌─────────────────┐
│  Camera (USB/CSI)│
└────────┬─────────┘
         │
         ▼
┌─────────────────────┐
│ python_core/        │
│ infer_yolo.py       │◄── YOLOv8n (Torch/TRT)
└────────┬────────────┘
         │ writes
         ▼
    images/
    ├── <ts>.jpg
    ├── <ts>_annotated.jpg
    └── <ts>.json
         │
         │ watches
         ▼
┌─────────────────────┐
│ node_core/          │
│ server.js           │◄── HTTP API :8080
│ ingest.js           │◄── Provenance chain builder
└────────┬────────────┘
         │ appends
         ▼
    data/chain.jsonl
```

## License

MIT
