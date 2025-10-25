#!/bin/bash

# Navigate to project root
cd "$(dirname "$0")/.."

# Check if virtual environment exists
if [ ! -d "venv_jetson" ]; then
    echo "ERROR: Virtual environment not found."
    echo "Please run ./scripts/run_native_setup.sh first"
    exit 1
fi

# Activate virtual environment
source venv_jetson/bin/activate

# Check if YOLOv8n model exists
if [ ! -f "yolov8n.pt" ]; then
    echo "Downloading YOLOv8n model..."
    python3 -c "from ultralytics import YOLO; YOLO('yolov8n.pt')"
fi

# Run inference with all arguments passed through
echo "Starting inference..."
python3 python_core/infer_yolo.py "$@"
