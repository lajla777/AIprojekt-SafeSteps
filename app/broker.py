import shutil
import subprocess
from pathlib import Path

CONF = (Path(__file__).resolve().parents[1] / 'src' / 'tools'
        / 'threejs_orientation_viewer' / 'mqtt' / 'mosquitto.conf')
_proces: subprocess.Popen | None = None


def zazeni_broker() -> None:
    global _proces
    exe = shutil.which('mosquitto') or r'C:\Program Files\mosquitto\mosquitto.exe'
    _proces = subprocess.Popen([exe, '-c', str(CONF)])


def ustavi_broker() -> None:
    global _proces
    if _proces and _proces.poll() is None:
        _proces.terminate()
    _proces = None
