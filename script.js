
const video = document.getElementById("video");
const canvas = document.getElementById("canvas");
const ctx = canvas.getContext("2d", {
    willReadFrequently: true
});

const status = document.getElementById("status");

let running = false;
let mode = "";
let corners = [];
let colors = [];

let audioContext;
let master;
let audioActive = false;
let voices = [];

const notes = [130.81, 164.81, 196, 261.63, 329.63, 392];


// KAMERA STARTEN

document.getElementById("start").onclick = async () => {
    if (running) return;

    try {
        video.srcObject =
            await navigator.mediaDevices.getUserMedia({
                video: {
                    facingMode: "environment",
                    width: { ideal: 640 }
                },
                audio: false
            });

        await video.play();

        canvas.width = 480;
        canvas.height = Math.round(
            480 * video.videoHeight / video.videoWidth
        );

        running = true;
        status.textContent = "Camera active";
        update();

    } catch (error) {
        status.textContent = "Camera error: " + error.message;
    }
};


// KALIBRIERUNG

document.getElementById("calibrate").onclick = () => {
    corners = [];
    mode = "calibrate";
    status.textContent = "Tap the four corners clockwise";
};


// FARBEN LERNEN

document.getElementById("learn").onclick = () => {
    mode = "learn";
    status.textContent = "Tap a colored object";
};

canvas.addEventListener("pointerdown", event => {
    if (!running) return;

    const rect = canvas.getBoundingClientRect();

    const x = Math.floor(
        (event.clientX - rect.left) *
        canvas.width / rect.width
    );

    const y = Math.floor(
        (event.clientY - rect.top) *
        canvas.height / rect.height
    );

    if (mode === "calibrate") {
        corners.push({ x, y });

        if (corners.length === 4) {
            mode = "";
            status.textContent = "Calibration complete";
        }
    }

    if (mode === "learn") {
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

        const pixel = ctx.getImageData(x, y, 1, 1).data;

        colors.push([pixel[0], pixel[1], pixel[2]]);

        document.getElementById("colors").textContent =
            colors.length;

        mode = "";
        status.textContent = "Color learned";
    }
});


// AUDIO

document.getElementById("audio").onclick = async () => {
    if (!audioContext) {
        audioContext = new AudioContext();

        master = audioContext.createGain();
        master.gain.value = 0.3;
        master.connect(audioContext.destination);
    }

    await audioContext.resume();

    audioActive = !audioActive;

    document.getElementById("audio").textContent =
        audioActive ? "Stop audio" : "Start audio";

    if (!audioActive) stopSounds();
};

document.getElementById("volume").oninput = event => {
    if (master) {
        master.gain.value = Number(event.target.value);
    }
};

function playSound(index) {
    if (!audioActive || voices[index]) return;

    const oscillator = audioContext.createOscillator();
    const gain = audioContext.createGain();

    oscillator.type = "sine";
    oscillator.frequency.value = notes[index % notes.length];

    gain.gain.value = 0;

    oscillator.connect(gain);
    gain.connect(master);

    oscillator.start();

    gain.gain.setTargetAtTime(
        0.12, audioContext.currentTime, 0.3
    );

    voices[index] = { oscillator, gain };
}

function stopSound(index) {
    const voice = voices[index];

    if (!voice) return;

    voice.gain.gain.setTargetAtTime(
        0, audioContext.currentTime, 0.2
    );

    voice.oscillator.stop(audioContext.currentTime + 1);

    voices[index] = null;
}

function stopSounds() {
    voices.forEach((voice, index) => stopSound(index));
}


// ERKENNUNGSBEREICH

function inside(x, y) {
    if (corners.length !== 4) return true;

    let result = false;

    for (let i = 0, j = 3; i < 4; j = i++) {
        const a = corners[i];
        const b = corners[j];

        if (
            ((a.y > y) !== (b.y > y)) &&
            (x < (b.x - a.x) * (y - a.y) /
            (b.y - a.y) + a.x)
        ) {
            result = !result;
        }
    }

    return result;
}


// BILDERKENNUNG

function update() {
    if (!running) return;

    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

    const image = ctx.getImageData(
        0, 0, canvas.width, canvas.height
    );

    const data = image.data;

    let detected = 0;

    colors.forEach((color, index) => {
        let count = 0;
        let minX = canvas.width;
        let minY = canvas.height;
        let maxX = 0;
        let maxY = 0;

        for (let y = 0; y < canvas.height; y += 4) {
            for (let x = 0; x < canvas.width; x += 4) {

                if (!inside(x, y)) continue;

                const i = (y * canvas.width + x) * 4;

                const distance = Math.sqrt(
                    (data[i] - color[0]) ** 2 +
                    (data[i + 1] - color[1]) ** 2 +
                    (data[i + 2] - color[2]) ** 2
                );

                if (distance < 45) {
                    count++;

                    minX = Math.min(minX, x);
                    minY = Math.min(minY, y);
                    maxX = Math.max(maxX, x);
                    maxY = Math.max(maxY, y);
                }
            }
        }

        if (count > 35) {
            detected++;

            ctx.strokeStyle = "#00ff88";
            ctx.lineWidth = 2;

            ctx.strokeRect(
                minX, minY,
                maxX - minX,
                maxY - minY
            );

            ctx.fillStyle = "#00ff88";
            ctx.font = "12px monospace";

            ctx.fillText(
                "Color " + (index + 1),
                minX, Math.max(12, minY - 5)
            );

            playSound(index);

        } else {
            stopSound(index);
        }
    });

    document.getElementById("count").textContent = detected;

    // Kalibrierung anzeigen

    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 2;

    if (corners.length > 0) {
        ctx.beginPath();

        corners.forEach((point, index) => {
            if (index === 0) ctx.moveTo(point.x, point.y);
            else ctx.lineTo(point.x, point.y);
        });

        if (corners.length === 4) ctx.closePath();

        ctx.stroke();
    }

    corners.forEach((point, index) => {
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(point.x - 3, point.y - 3, 6, 6);
        ctx.fillText(index + 1, point.x + 8, point.y);
    });

    requestAnimationFrame(update);
}


// RESET

document.getElementById("reset").onclick = () => {
    corners = [];
    colors = [];
    mode = "";

    stopSounds();

    document.getElementById("colors").textContent = "0";
    document.getElementById("count").textContent = "0";

    status.textContent = "Reset complete";
};
