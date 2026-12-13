import json
import time
from pathlib import Path

import paho.mqtt.client as mqtt

TOPIC = "safesteps/sensor"
DATA_PATH = Path(__file__).resolve().parent / "threejs_orientation_viewer" / "path_data.json"

with open(DATA_PATH, encoding="utf-8") as f:
    data = json.load(f)

client = mqtt.Client(mqtt.CallbackAPIVersion.VERSION2)
client.connect("localhost", 1883)
client.loop_start()

delay = 1 / data["sample_rate"]
print(f"Pošiljam {len(data['points'])} vzorcev, trajanje {data['duration']:.1f} s")

try:
    while True:
        for sample in data["points"]:
            client.publish(TOPIC, json.dumps(sample))
            time.sleep(delay)
        print("Konec posnetka, začenjam znova ...")
        time.sleep(1)
except KeyboardInterrupt:
    pass  # ustavitev s Ctrl+C
finally:
    client.loop_stop()
    client.disconnect()