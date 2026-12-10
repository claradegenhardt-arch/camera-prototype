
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
let tracks = [];
let audio, master;
let enabled = false;
let last = 0;
let serial = 0;

const W = 160;
const small = document.createElement("canvas");
const sc = small.getContext("2d", {
    willReadFrequently: true
});

// 1. FARBEN

function hsv(r, g, b) {
    r /= 255;
    g /= 255;
    b /= 255;

    let v = Math.max(r, g, b);
    let d = v - Math.min(r, g, b);
    let h = 0;

    if (d) {
        h = v === r ? (g-b)/d :
            v === g ? 2+(b-r)/d :
            4+(r-g)/d;

        h = (h * 60 + 360) % 360;
    }

    return [h, v ? d/v : 0, v];
}

function distance(a, b) {
    let h = Math.abs(a[0] - b[0]);
    h = Math.min(h, 360-h);

    if (a[1] < 0.16 && b[1] < 0.16) {
        return Math.abs(a[2]-b[2])/0.16;
    }

    return Math.sqrt(
        (h/19)**2 +
        ((a[1]-b[1])/0.25)**2 +
        ((a[2]-b[2])/0.32)**2
    );
}

// 2. SPEICHERN

function save() {
    try {
        localStorage.setItem(
            "camera-prototype-colors",
            JSON.stringify(colors)
        );
    } catch(e) {}
}

try {
    colors = JSON.parse(
        localStorage.getItem(
            "camera-prototype-colors"
        ) || "[]"
    );
} catch(e) {}

document.getElementById("colors").textContent =
    colors.length;

document.querySelectorAll(".version")
    .forEach((e,i) => {
        if(i) e.textContent =
            "Development build · v0.3";
    });

// 3. KAMERA

document.getElementById("start").onclick =
async () => {
    if (running) return;

    try {
        video.srcObject =
            await navigator.mediaDevices.getUserMedia({
                video: {
                    facingMode: {
                        ideal: "environment"
                    },
                    width: { ideal: 640 }
                },
                audio: false
            });

        await video.play();

        canvas.width = 480;
        canvas.height = Math.round(
            480 * video.videoHeight /
            video.videoWidth
        );

        small.width = W;
        small.height = Math.round(
            W * canvas.height / canvas.width
        );

        running = true;
        status.textContent =
            "Camera active - calibrate first";

        requestAnimationFrame(update);

    } catch(e) {
        status.textContent =
            "Camera error: " + e.message;
    }
};

// 4. KALIBRIERUNG

document.getElementById("calibrate").onclick =
() => {
    tracks.forEach(stop);
    tracks = [];
    corners = [];
    mode = "calibrate";

    status.textContent =
        "Tap top left, top right, bottom right, bottom left";
};

document.getElementById("learn").onclick =
() => {
    mode = "learn";
    status.textContent =
        "Tap the center of a colored piece";
};

canvas.addEventListener("pointerdown", e => {
    if (!running) return;

    const r = canvas.getBoundingClientRect();

    const x = Math.max(0, Math.min(
        canvas.width-1,
        Math.floor(
            (e.clientX-r.left)*canvas.width/r.width
        )
    ));

    const y = Math.max(0, Math.min(
        canvas.height-1,
        Math.floor(
            (e.clientY-r.top)*canvas.height/r.height
        )
    ));

    if (mode === "calibrate") {
        corners.push({x,y});

        if (corners.length === 4) {
            mode = "";
            status.textContent =
                "Calibration complete";
        }

    } else if (mode === "learn") {

        ctx.drawImage(
            video, 0, 0,
            canvas.width, canvas.height
        );

        const p = ctx.getImageData(
            Math.max(0, Math.min(canvas.width-7,x-3)),
            Math.max(0, Math.min(canvas.height-7,y-3)),
            7, 7
        ).data;

        let a = [0,0,0];

        for (let i=0; i<p.length; i+=4) {
            for (let k=0; k<3; k++) {
                a[k] += p[i+k]/49;
            }
        }

        colors.push(hsv(...a));
        save();

        document.getElementById("colors")
            .textContent = colors.length;

        mode = "";
        status.textContent = "Color learned";
    }
});

// 5. ERKENNUNGSBEREICH

function inside(x,y) {
    if (corners.length !== 4) return false;

    let yes = false;

    for (let i=0,j=3; i<4; j=i++) {
        const a = corners[i];
        const b = corners[j];

        if (
            (a.y>y) !== (b.y>y) &&
            x < (b.x-a.x)*(y-a.y)/
                (b.y-a.y)+a.x
        ) {
            yes = !yes;
        }
    }

    return yes;
}

// 6. MUSIKALISCHE POSITION

function musicalPosition(t) {

    const left = Math.min(
        ...corners.map(p => p.x)
    );

    const right = Math.max(
        ...corners.map(p => p.x)
    );

    const top = Math.min(
        ...corners.map(p => p.y)
    );

    const bottom = Math.max(
        ...corners.map(p => p.y)
    );

    const x = Math.max(0, Math.min(1,
        (t.cx-left)/Math.max(1,right-left)
    ));

    const y = Math.max(0, Math.min(1,
        1-(t.cy-top)/Math.max(1,bottom-top)
    ));

    const scale = [
        130.81, 146.83, 164.81,
        196, 220, 261.63,
        293.66, 329.63, 392
    ];

    const note = Math.round(
        y*(scale.length-1)
    );

    return {
        frequency: scale[note],
        movement: x
    };
}

// 7. AUDIO

function stop(t) {

    if (!t.voice) return;

    const {o, o2, g} = t.voice;
    const now = audio.currentTime;

    g.gain.setTargetAtTime(
        0, now, 0.25
    );

    o.stop(now + 1.5);
    o2.stop(now + 1.5);

    o.onended = () => g.disconnect();

    t.voice = null;
}

function sound(t) {

    if (!enabled || corners.length !== 4) {
        return;
    }

    const pos = musicalPosition(t);
    const now = audio.currentTime;

    // Bestehenden Klang verändern

    if (t.voice) {

        t.voice.o.frequency.setTargetAtTime(
            pos.frequency, now, 0.4
        );

        t.voice.o2.frequency.setTargetAtTime(
            pos.frequency * 2, now, 0.4
        );

        t.voice.texture.gain.setTargetAtTime(
            0.015 + pos.movement * 0.08,
            now, 0.5
        );

        t.voice.filter.frequency.setTargetAtTime(
            350 + pos.movement * 1800,
            now, 0.5
        );

        return;
    }

    // Neuen Klang erzeugen

    const o = audio.createOscillator();
    const o2 = audio.createOscillator();
    const g = audio.createGain();
    const texture = audio.createGain();
    const filter = audio.createBiquadFilter();

    o.type = "sine";
    o2.type = "triangle";

    o.frequency.value = pos.frequency;
    o2.frequency.value = pos.frequency * 2;

    filter.type = "lowpass";

    filter.frequency.value =
        350 + pos.movement * 1800;

    g.gain.value = 0;

    texture.gain.value =
        0.015 + pos.movement * 0.08;

    o.connect(filter);
    o2.connect(texture);
    texture.connect(filter);

    filter.connect(g);
    g.connect(master);

    o.start();
    o2.start();

    g.gain.setTargetAtTime(
        0.08, now, 0.6
    );

    t.voice = {
        o, o2, g, texture, filter
    };
}

document.getElementById("audio").onclick =
async () => {

    try {
        if (!audio) {

            audio = new (
                window.AudioContext ||
                window.webkitAudioContext
            )();

            master = audio.createGain();

            master.gain.value = Number(
                document.getElementById("volume").value
            );

            const compressor =
                audio.createDynamicsCompressor();

            master.connect(compressor);
            compressor.connect(audio.destination);
        }

        await audio.resume();

        enabled = !enabled;

        document.getElementById("audio")
            .textContent = enabled ?
                "Stop audio" : "Start audio";

        if (!enabled) tracks.forEach(stop);

    } catch(e) {
        status.textContent =
            "Audio error: " + e.message;
    }
};

document.getElementById("volume").oninput =
e => {
    if (master) {
        master.gain.setTargetAtTime(
            Number(e.target.value),
            audio.currentTime,
            0.1
        );
    }
};

// 8. OBJEKTERKENNUNG

function detect() {

    const H = small.height;
    const sx = canvas.width/W;
    const sy = canvas.height/H;

    sc.drawImage(video,0,0,W,H);

    const p = sc.getImageData(0,0,W,H).data;

    const mask = new Uint16Array(W*H);
    const seen = new Uint8Array(W*H);
    const out = [];

    if (corners.length !== 4 || !colors.length) {
        return out;
    }

    for (let y=0; y<H; y++) {
        for (let x=0; x<W; x++) {

            if (!inside(x*sx,y*sy)) continue;

            let i = y*W+x;
            let k = i*4;

            let a = hsv(p[k],p[k+1],p[k+2]);
            let best = 1.15;

            for (let c=0; c<colors.length; c++) {

                let d = distance(a,colors[c]);

                if (d<best) {
                    best = d;
                    mask[i] = c+1;
                }
            }
        }
    }

    for (let i=0; i<mask.length; i++) {

        if (!mask[i] || seen[i]) continue;

        let c = mask[i];
        let q = [i];

        let minX=W, minY=H;
        let maxX=0, maxY=0;
        let sumX=0, sumY=0;

        seen[i] = 1;

        for (let j=0; j<q.length; j++) {

            let k=q[j];
            let x=k%W;
            let y=Math.floor(k/W);

            minX=Math.min(minX,x);
            maxX=Math.max(maxX,x);
            minY=Math.min(minY,y);
            maxY=Math.max(maxY,y);

            sumX+=x;
            sumY+=y;

            for (const n of [
                x>0 ? k-1 : -1,
                x<W-1 ? k+1 : -1,
                y>0 ? k-W : -1,
                y<H-1 ? k+W : -1
            ]) {
                if (
                    n>=0 &&
                    !seen[n] &&
                    mask[n]===c
                ) {
                    seen[n]=1;
                    q.push(n);
                }
            }
        }

        let w=maxX-minX+1;
        let h=maxY-minY+1;

        if (q.length<45 || w<5 || h<5) {
            continue;
        }

        let fill=q.length/(w*h);
        let ratio=Math.max(w/h,h/w);

        let shape =
            ratio>2.5 ? "Line?" :
            fill>0.84 ? "Rectangle?" :
            fill>0.65 && ratio<1.35 ? "Circle?" :
            fill<0.58 ? "Triangle / ring?" :
            "Unknown";

        out.push({
            color:c-1,
            x:minX*sx,
            y:minY*sy,
            w:w*sx,
            h:h*sy,
            cx:sumX/q.length*sx,
            cy:sumY/q.length*sy,
            shape
        });
    }

    return out;
}

// 9. OBJEKTE VERFOLGEN

function update(now) {

    if (!running) return;

    requestAnimationFrame(update);

    if (now-last<100) return;

    last=now;

    ctx.drawImage(
        video,0,0,canvas.width,canvas.height
    );

    const found=detect();

    tracks.forEach(t=>t.used=false);

    for (const d of found) {

        let t=tracks.filter(t=>
            !t.used &&
            t.color===d.color &&
            Math.hypot(
                t.cx-d.cx,t.cy-d.cy
            )<65
        ).sort((a,b)=>
            Math.hypot(a.cx-d.cx,a.cy-d.cy) -
            Math.hypot(b.cx-d.cx,b.cy-d.cy)
        )[0];

        if (!t) {
            t={id:++serial,hits:0};
            tracks.push(t);
        }

        Object.assign(t,d,{
            used:true,
            seen:now
        });

        t.hits++;

        if (t.hits>=3) sound(t);
    }

    tracks=tracks.filter(t=>{

        if (now-t.seen>500) {
            stop(t);
            return false;
        }

        return true;
    });

    let active=tracks.filter(t=>t.hits>=3);

    document.getElementById("count")
        .textContent=active.length;

    // Lautstärke ausgleichen

    if (master && enabled) {

        const volume = Number(
            document.getElementById("volume").value
        );

        master.gain.setTargetAtTime(
            volume / Math.sqrt(
                Math.max(1,active.length)
            ),
            audio.currentTime,
            0.5
        );
    }

    // Kalibrierung zeichnen

    ctx.strokeStyle="#ffffff";
    ctx.lineWidth=2;
    ctx.beginPath();

    corners.forEach((p,i)=>
        i ? ctx.lineTo(p.x,p.y) :
            ctx.moveTo(p.x,p.y)
    );

    if (corners.length===4) ctx.closePath();

    ctx.stroke();
    ctx.font="12px monospace";

    corners.forEach((p,i)=>{
        ctx.fillStyle="#ffffff";
        ctx.fillRect(p.x-3,p.y-3,6,6);
        ctx.fillText(i+1,p.x+7,p.y);
    });

    // Erkannte Objekte zeichnen

    for (const t of active) {

        ctx.strokeStyle="#00ff88";
        ctx.fillStyle="#00ff88";

        ctx.strokeRect(t.x,t.y,t.w,t.h);

        ctx.fillText(
            "#"+t.id+" C"+(t.color+1)+" "+t.shape,
            t.x,
            Math.max(12,t.y-5)
        );

        if (corners.length===4) {

            const pos=musicalPosition(t);

            ctx.fillText(
                Math.round(pos.frequency)+" Hz",
                t.x,
                t.y+t.h+12
            );

            ctx.fillText(
                "Texture: "+
                Math.round(pos.movement*100)+"%",
                t.x,
                t.y+t.h+25
            );
        }
    }
}

// 10. RESET

document.getElementById("reset").onclick =
() => {

    tracks.forEach(stop);

    tracks=[];
    corners=[];
    colors=[];

    save();

    mode="";

    document.getElementById("count")
        .textContent="0";

    document.getElementById("colors")
        .textContent="0";

    status.textContent="Reset complete";
};
