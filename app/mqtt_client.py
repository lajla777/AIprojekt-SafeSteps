import json
import paho.mqtt.client as mqtt
from state import state

sim = {
    'tof': {'razred': None, 'razdalja': -1},
    'camera': {'inference_ms': 0, 'detections': []},
}

def on_message(client, userdata, msg):
    try:
        podatki = json.loads(msg.payload)
    except ValueError:
        return
    if msg.topic == 'safesteps/sim/tof':
        sim['tof'] = podatki
    elif msg.topic == 'safesteps/sim/camera':
        sim['camera'] = podatki
    elif msg.topic == 'safesteps/tof':
        state.tof_prediction = podatki.get('razred')
        state.tof_distance_m = podatki.get('razdalja')

        
def zazeni_mqtt() -> None:
    c = mqtt.Client(mqtt.CallbackAPIVersion.VERSION2)
    c.on_connect = lambda c, *a: (c.subscribe('safesteps/#'), setattr(state, 'mqtt_connected', True))
    c.on_disconnect = lambda *a: setattr(state, 'mqtt_connected', False)
    c.on_message = on_message
    c.connect_async('localhost', 1883)
    c.loop_start()
