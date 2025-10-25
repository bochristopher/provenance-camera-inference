#!/usr/bin/env python3
"""
YOLOv8n inference for USB or CSI camera with provenance output.
Writes raw frames, annotated frames, and detection JSON to images/ directory.
"""

import argparse
import cv2
import json
import time
from datetime import datetime
from pathlib import Path
from ultralytics import YOLO

# Directories
IMAGES_DIR = Path(__file__).parent.parent / "images"
IMAGES_DIR.mkdir(exist_ok=True)

# GStreamer pipeline for CSI camera (Jetson nvarguscamerasrc)
CSI_PIPELINE = (
    "nvarguscamerasrc ! "
    "video/x-raw(memory:NVMM),width=1280,height=720,framerate=30/1 ! "
    "nvvidconv flip-method=0 ! "
    "video/x-raw,format=BGRx ! "
    "videoconvert ! "
    "appsink"
)


def setup_camera(use_csi: bool) -> cv2.VideoCapture:
    """Initialize camera capture."""
    if use_csi:
        print("Initializing CSI camera via GStreamer...")
        cap = cv2.VideoCapture(CSI_PIPELINE, cv2.CAP_GSTREAMER)
    else:
        print("Initializing USB camera...")
        cap = cv2.VideoCapture(0)

    if not cap.isOpened():
        raise RuntimeError("Failed to open camera")

    # Get actual resolution
    width = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH))
    height = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))
    fps = cap.get(cv2.CAP_PROP_FPS)
    print(f"Camera opened: {width}x{height} @ {fps:.1f} FPS")

    return cap


def load_model(model_path: str, use_trt: bool, imgsz: int):
    """Load YOLO model (PyTorch or TensorRT)."""
    if use_trt:
        engine_path = Path(model_path).with_suffix('.engine')
        if engine_path.exists():
            print(f"Loading TensorRT engine: {engine_path}")
            model = YOLO(str(engine_path))
            return model, "tensorrt"
        else:
            print(f"TensorRT engine not found at {engine_path}")
            print("Falling back to PyTorch model")
            print(f"To create engine: yolo export model={model_path} format=engine half=True imgsz={imgsz}")

    print(f"Loading PyTorch model: {model_path}")
    model = YOLO(model_path)
    return model, "torch"


def run_inference(
    camera_type: str,
    model_name: str = "yolov8n.pt",
    use_trt: bool = False,
    imgsz: int = 640,
    conf: float = 0.25
):
    """Main inference loop."""
    use_csi = camera_type == "csi"
    cap = setup_camera(use_csi)
    model, runtime = load_model(model_name, use_trt, imgsz)

    print(f"\nStarting inference loop...")
    print(f"Model: {model_name} | Runtime: {runtime} | Imgsz: {imgsz} | Conf: {conf}")
    print(f"Output directory: {IMAGES_DIR.absolute()}\n")

    frame_count = 0
    try:
        while True:
            ret, frame = cap.read()
            if not ret:
                print("Failed to grab frame")
                time.sleep(0.1)
                continue

            # Generate timestamp
            timestamp = datetime.utcnow().isoformat(timespec='milliseconds').replace(':', '-')

            # Run inference
            start_time = time.time()
            results = model(frame, imgsz=imgsz, conf=conf, verbose=False)
            latency_ms = (time.time() - start_time) * 1000

            # Extract detections
            detections = []
            annotated_frame = results[0].plot()  # Draw boxes on frame

            for box in results[0].boxes:
                detection = {
                    "class": int(box.cls[0]),
                    "class_name": model.names[int(box.cls[0])],
                    "confidence": float(box.conf[0]),
                    "bbox": box.xyxy[0].tolist()  # [x1, y1, x2, y2]
                }
                detections.append(detection)

            # Save raw frame
            raw_path = IMAGES_DIR / f"{timestamp}.jpg"
            cv2.imwrite(str(raw_path), frame, [cv2.IMWRITE_JPEG_QUALITY, 95])

            # Save annotated frame
            annotated_path = IMAGES_DIR / f"{timestamp}_annotated.jpg"
            cv2.imwrite(str(annotated_path), annotated_frame, [cv2.IMWRITE_JPEG_QUALITY, 95])

            # Save detections JSON
            metadata = {
                "timestamp": timestamp,
                "detections": detections,
                "model": model_name.replace('.pt', '').replace('.engine', ''),
                "runtime": runtime,
                "imgsz": imgsz,
                "conf_threshold": conf,
                "latency_ms": round(latency_ms, 2),
                "frame_shape": frame.shape[:2]  # [height, width]
            }

            json_path = IMAGES_DIR / f"{timestamp}.json"
            with open(json_path, 'w') as f:
                json.dump(metadata, f, indent=2)

            frame_count += 1
            fps = 1000.0 / latency_ms if latency_ms > 0 else 0
            print(f"Frame {frame_count} | {len(detections)} detections | "
                  f"{latency_ms:.1f}ms ({fps:.1f} FPS)")

            # Small delay to prevent overwhelming the system
            time.sleep(0.01)

    except KeyboardInterrupt:
        print("\n\nStopping inference...")
    finally:
        cap.release()
        print(f"Processed {frame_count} frames")


def main():
    parser = argparse.ArgumentParser(description="YOLOv8n inference with provenance")
    parser.add_argument(
        "--usb",
        action="store_true",
        help="Use USB camera (default if neither --usb nor --csi specified)"
    )
    parser.add_argument(
        "--csi",
        action="store_true",
        help="Use CSI camera with GStreamer (Jetson)"
    )
    parser.add_argument(
        "--model",
        default="yolov8n.pt",
        help="Model path (default: yolov8n.pt)"
    )
    parser.add_argument(
        "--trt",
        action="store_true",
        help="Use TensorRT engine (.engine file)"
    )
    parser.add_argument(
        "--imgsz",
        type=int,
        default=640,
        help="Inference image size (default: 640)"
    )
    parser.add_argument(
        "--conf",
        type=float,
        default=0.25,
        help="Confidence threshold (default: 0.25)"
    )

    args = parser.parse_args()

    # Default to USB if neither specified
    if not args.usb and not args.csi:
        args.usb = True

    if args.usb and args.csi:
        parser.error("Cannot specify both --usb and --csi")

    camera_type = "csi" if args.csi else "usb"

    run_inference(
        camera_type=camera_type,
        model_name=args.model,
        use_trt=args.trt,
        imgsz=args.imgsz,
        conf=args.conf
    )


if __name__ == "__main__":
    main()
