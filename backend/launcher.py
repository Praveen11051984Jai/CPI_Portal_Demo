"""Standalone Desktop Launcher for Cruise Professionals, Inc (CPI Portal)."""
import multiprocessing
import os
import sys
import threading
import time
import urllib.request
import webbrowser

import uvicorn

from app.config import get_settings
from app.database import Base, engine
from app.main import app
from seed import seed


def init_database():
    settings = get_settings()
    settings.upload_path.mkdir(parents=True, exist_ok=True)
    Base.metadata.create_all(bind=engine)
    seed()


def start_server():
    uvicorn.run(app, host="127.0.0.1", port=8000, log_level="warning")


def wait_for_health(url: str = "http://127.0.0.1:8000/health", timeout: float = 25.0) -> bool:
    deadline = time.time() + timeout
    while time.time() < deadline:
        try:
            with urllib.request.urlopen(url, timeout=1.5) as resp:
                if resp.status == 200:
                    return True
        except Exception:
            time.sleep(0.25)
    return False


def main():
    multiprocessing.freeze_support()
    print("Initializing Cruise Professionals, Inc (CPI Portal)...")
    init_database()

    server_thread = threading.Thread(target=start_server, daemon=True)
    server_thread.start()

    if wait_for_health():
        if os.environ.get("CPI_NO_BROWSER") != "1":
            webbrowser.open("http://127.0.0.1:8000")
        print("")
        print("=================================================================")
        print("CPI Portal is running at http://127.0.0.1:8000 — Close this window to stop.")
        print("=================================================================")
    else:
        print("ERROR: Backend server failed to respond on http://127.0.0.1:8000/health")
        sys.exit(1)

    try:
        while server_thread.is_alive():
            time.sleep(1)
    except KeyboardInterrupt:
        print("\nShutting down CPI Portal...")


if __name__ == "__main__":
    main()
