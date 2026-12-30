import subprocess
import sys
from pathlib import Path

SKRIPTA = Path(__file__).resolve().parents[1] / 'src' / 'tools' / 'mqtt_publisher.py'
_proces: subprocess.Popen | None = None


def zazeni_simulator() -> None:
    global _proces
    _proces = subprocess.Popen([sys.executable, str(SKRIPTA)])


def ustavi_simulator() -> None:
    global _proces
    if _proces and _proces.poll() is None:
        _proces.terminate()
    _proces = None