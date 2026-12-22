"""Start an offline, loopback-only SuryaSatya instance."""
import argparse
import threading
import time
import urllib.request
import webbrowser

import uvicorn

from surya.data import store_dir


def launch(port):
    url = f"http://127.0.0.1:{port}"
    for _ in range(60):
        time.sleep(.5)
        try:
            with urllib.request.urlopen(url + "/api/model", timeout=1) as response:
                if response.status == 200:
                    webbrowser.open(url)
                    break
        except OSError:
            pass


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--open", action="store_true", help="Open in your browser when ready")
    parser.add_argument("--port", type=int, default=8765)
    args = parser.parse_args()
    if not all((store_dir() / file).is_file() for file in ("metrics.json", "evidence.json")):
        parser.error("Train first with python reproduce.py --data PATH_TO_ZIP")
    if args.open:
        threading.Thread(target=launch, args=(args.port,), daemon=True).start()
    uvicorn.run("surya.web:create_app", factory=True, host="127.0.0.1", port=args.port, access_log=False)
