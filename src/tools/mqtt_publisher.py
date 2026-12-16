import json
import math
import random
import time
from pathlib import Path

import paho.mqtt.client as mqtt

TOPIC = "safesteps/sensor"
TOPIC_TOF = "safesteps/sim/tof"
TOPIC_CAMERA = "safesteps/sim/camera"
DATA_PATH = Path(__file__).resolve().parent / "threejs_orientation_viewer" / "path_data.json"

# koordinate prepisane iz sceneObjects v three-demo.js (pos[0], pos[1])
OVIRE = [
    {"x": 10.0, "y": 2.0, "r": 0.9},   # klopInKos3.glb
]
TOCKE = [
    {"label": "crosswalk",     "text": "Prehod za pešce", "x": 0.0, "y": 0.0},  # popravi - glej oseba v 3d prikazu
    {"label": "traffic light", "text": "Semafor",         "x": 0.0, "y": 0.0},  # popravi - glej oseba v 3d prikazu
]

TOF_MAX = 2.0     # m, doseg ToF senzorja
CAM_MAX = 8.0     # m, doseg kamere
CAM_FOV = 45      # stopinj na vsako stran


def relativni_kot(x, y, yaw, tx, ty):
    """Kot do cilja glede na smer osebe, v območju -180..180 stopinj."""
    kot = math.degrees(math.atan2(ty - y, tx - x)) - yaw
    return (kot + 180) % 360 - 180


def simuliraj_tof(x, y, yaw):
    najblizja = None
    for o in OVIRE:
        d = math.hypot(o["x"] - x, o["y"] - y) - o["r"]
        rel = relativni_kot(x, y, yaw, o["x"], o["y"])
        if d > TOF_MAX or abs(rel) > 90:
            continue
        if najblizja is None or d < najblizja[0]:
            najblizja = (d, rel)

    if najblizja is None:
        return {"razred": "ni ovire", "razdalja": -1}

    d, rel = najblizja
    if abs(rel) < 30:
        razred = "spredaj"
    else:
        razred = "levo" if rel > 0 else "desno"   # če sta zamenjani, obrni predznak
    return {"razred": razred, "razdalja": round(max(d, 0), 2)}


def simuliraj_kamero(x, y, yaw):
    zaznave = []
    for t in TOCKE:
        d = math.hypot(t["x"] - x, t["y"] - y)
        rel = relativni_kot(x, y, yaw, t["x"], t["y"])
        if d < CAM_MAX and abs(rel) < CAM_FOV:
            conf = 1 - 0.6 * d / CAM_MAX + random.uniform(-0.05, 0.05)
            zaznave.append({
                "label": t["label"],
                "text": t["text"],
                "conf": round(max(0.3, min(0.99, conf)), 2),
            })
    return {"inference_ms": round(random.uniform(25, 40), 1), "detections": zaznave}


def main() -> None:
    with open(DATA_PATH, encoding="utf-8") as f:
        data = json.load(f)

    client = mqtt.Client(mqtt.CallbackAPIVersion.VERSION2)
    client.connect_async("localhost", 1883)   # poskuša znova, če broker še ne teče
    client.loop_start()

    delay = 1 / data["sample_rate"]
    print(f"Pošiljam {len(data['points'])} vzorcev, trajanje {data['duration']:.1f} s")

    try:
        while True:
            for i, sample in enumerate(data["points"]):
                # indeks "i" omogoča zanesljiv reset poti ob ponovnem začetku posnetka
                client.publish(TOPIC, json.dumps({**sample, "i": i}))

                x, y = sample["x"], sample["y"]
                yaw = sample.get("yaw", 0)
                client.publish(TOPIC_TOF, json.dumps(simuliraj_tof(x, y, yaw)))
                client.publish(TOPIC_CAMERA, json.dumps(simuliraj_kamero(x, y, yaw)))

                time.sleep(delay)
            print("Konec posnetka, začenjam znova ...")
            time.sleep(1)
    except KeyboardInterrupt:
        pass  # ustavitev s Ctrl+C
    finally:
        client.loop_stop()
        client.disconnect()


if __name__ == "__main__":
    main()