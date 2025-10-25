#!/bin/bash
set -e

echo "========================================"
echo "Provenance Camera Inference - Native Setup"
echo "========================================"

# Check if running on Jetson
if [ -f /etc/nv_tegra_release ]; then
    echo "[OK] Detected NVIDIA Jetson platform"
    cat /etc/nv_tegra_release
else
    echo "[WARN] Not running on Jetson. Some features may not work."
fi

# Install system dependencies
echo ""
echo "Installing system dependencies..."
sudo apt-get update
sudo apt-get install -y \
    python3-pip \
    python3-venv \
    gstreamer1.0-tools \
    gstreamer1.0-plugins-base \
    gstreamer1.0-plugins-good \
    gstreamer1.0-plugins-bad \
    gstreamer1.0-libav \
    python3-gst-1.0 \
    libgstreamer1.0-dev \
    v4l-utils \
    nodejs \
    npm

echo ""
echo "Checking GStreamer installation..."
gst-inspect-1.0 --version

# Check for nvarguscamerasrc (Jetson-specific)
if gst-inspect-1.0 nvarguscamerasrc > /dev/null 2>&1; then
    echo "[OK] nvarguscamerasrc plugin found (CSI camera support available)"
else
    echo "[WARN] nvarguscamerasrc plugin not found (CSI camera may not work)"
fi

# Create Python virtual environment
echo ""
echo "Creating Python virtual environment..."
cd "$(dirname "$0")/.."
python3 -m venv venv_jetson

echo ""
echo "Installing Python dependencies..."
source venv_jetson/bin/activate
pip install --upgrade pip
pip install -r python_core/requirements.txt

# Download YOLOv8n model if not present
echo ""
if [ ! -f "yolov8n.pt" ]; then
    echo "Downloading YOLOv8n model..."
    python3 -c "from ultralytics import YOLO; YOLO('yolov8n.pt')"
else
    echo "[OK] YOLOv8n model already present"
fi

# Install Node.js dependencies
echo ""
echo "Installing Node.js dependencies..."
cd node_core
npm install
cd ..

# Create runtime directories
echo ""
echo "Creating runtime directories..."
mkdir -p data images

# Set up permissions for camera access
echo ""
echo "Setting up camera permissions..."
sudo usermod -a -G video $USER

echo ""
echo "========================================"
echo "[OK] Setup complete!"
echo "========================================"
echo ""
echo "Next steps:"
echo ""
echo "1. Maximize Jetson performance:"
echo "   sudo nvpmodel -m 0"
echo "   sudo jetson_clocks"
echo ""
echo "2. Check camera devices:"
echo "   ls -l /dev/video*"
echo "   v4l2-ctl --list-devices"
echo ""
echo "3. Run inference:"
echo "   USB camera:  ./scripts/run_inference_native.sh --usb"
echo "   CSI camera:  ./scripts/run_inference_native.sh --csi"
echo ""
echo "4. In another terminal, start the Node server:"
echo "   cd node_core && node server.js"
echo ""
echo "5. (Optional) Export TensorRT engine for better performance:"
echo "   source venv_jetson/bin/activate"
echo "   yolo export model=yolov8n.pt format=engine half=True imgsz=640"
echo ""
echo "6. Access the API at http://localhost:8080"
echo ""
echo "NOTE: You may need to log out and back in for camera permissions to take effect."
echo "========================================"
