import os
import sys
from pathlib import Path
from collections import Counter
import matplotlib.pyplot as plt

BASE_DIR = Path(__file__).resolve().parent
SRC_DIR = BASE_DIR.parent
PROJECT_ROOT = SRC_DIR.parent

if str(SRC_DIR) not in sys.path:
    sys.path.insert(0, str(SRC_DIR))

from decoder.decode import decode_file
from tools.visualization import sestavi_podatke, v_pakete
from tools.label_tool import LabelTool

LABELS_DIR = PROJECT_ROOT / "labels"


def get_bin_path():
    if len(sys.argv) > 1:
        path = sys.argv[1]
    else:
        path = input("Enter path to .bin file: ").strip()

    path = path.strip('"').strip("'")
    bin_path = Path(path)

    if not bin_path.is_absolute():
        bin_path = Path.cwd() / bin_path
    if not bin_path.is_file():
        print(f"File not found: {bin_path}")
        sys.exit(1)
    return bin_path.resolve()

def make_save_path(bin_path):
    LABELS_DIR.mkdir(parents=True, exist_ok=True)
    filename = f"labels_{bin_path.stem}.json"
    return LABELS_DIR / filename

if __name__ == "__main__":
    bin_path = get_bin_path()
    save_path = make_save_path(bin_path)

    print(f"Loading:   {bin_path}")
    print(f"Saving to: {save_path}")

    packets = decode_file(str(bin_path))

    if not packets:
        print("Error: No packets could be parsed from the file")
        sys.exit(1)

    try:
        seznam = v_pakete(packets)

        Fvz, tof_matrix = sestavi_podatke(seznam, 0x05)

    except ValueError as e:
        print(f"\nERROR loading sensor data: {e}")
        
        counts = Counter(p.id for p in packets)

        print("\nPacket IDs found:")
        for pid, cnt in sorted(counts.items()):
            print(f"  ID 0x{pid:02X}: {cnt} packets")

        sys.exit(1)

    if Fvz <= 0 or len(tof_matrix) == 0:
        print("ERROR: Invalid ToF sampling frequency or empty data.")
        sys.exit(1)

    tof_duration = len(tof_matrix) / Fvz

    print(
        f"ToF: {len(tof_matrix)} samples @ "
        f"{Fvz:.2f} Hz ({tof_duration:.2f}s)"
    )

    signals = {"ToF (mm)": (tof_matrix, Fvz) }
    imu_signals = {}



    for sid, key, name in [
        (0x01, "gyro", "Gyro (°/s)"),
        (0x02, "accel", "Accel (g)"),
        (0x03, "mag", "Mag (Gauss)"),
    ]:
        try:
            fvz_s, mat = sestavi_podatke(seznam, sid)

            signals[name] = (mat, fvz_s)
            imu_signals[key] = (mat, fvz_s)

            print(
                f"{name}: {len(mat)} samples @ "
                f"{fvz_s:.2f} Hz "
                f"({len(mat) / fvz_s:.2f}s)"
            )

        except ValueError as e:
            print(f"{name}: not available — {e}")

    tool = LabelTool(
        signals,
        save_path,
        imu_signals=imu_signals
    )

    plt.show()

    tool.save()
