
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


// 1. FARBEN UMWANDELN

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


// 2. FARBEN SPEICHERN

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
            "Development build · v0.2";
    });


// 3. KAMERA STARTEN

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


// 6. AUDIO

function stop(t) {

    if (!t.voice) return;

    let {o,g} = t.voice;

    g.gain.setTargetAtTime(
        0, audio.currentTime, 0.15
    );

    o.stop(audio.currentTime+0.8);

    t.voice = null;
}

function sound(t) {

    if (!enabled || t.voice) return;

    let o = audio.createOscillator();
    let g = audio.createGain();

    o.type = "sine";

    o.frequency.value = [
        130.81,164.81,196,
        261.63,329.63,392
    ][t.color%6];

    g.gain.value = 0;

    o.connect(g);
    g.connect(master);
    o.start();

    g.gain.setTargetAtTime(
        0.09, audio.currentTime, 0.25
    );

    t.voice = {o,g};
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

            master.connect(audio.destination);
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
        master.gain.value = Number(e.target.value);
    }
};


// 7. EINZELNE OBJEKTE ERKENNEN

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


// 8. OBJEKTE VERFOLGEN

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

        ctx.fillText(
            Math.round(t.cx)+","+
            Math.round(t.cy),
            t.x,
            t.y+t.h+12
        );
    }
}


// 9. RESET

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
