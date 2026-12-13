export function connectMqtt(onSample) {
    const client = mqtt.connect("ws://localhost:9001");

    client.on("connect", () => {
        console.log("MQTT povezan");
        client.subscribe("safesteps/sensor");
    });
    client.on("error", (e) => console.error("MQTT napaka:", e));
    client.on("message", (topic, message) => {
        console.log("Sporočilo:", topic);
        onSample(JSON.parse(message.toString()));
    });
}