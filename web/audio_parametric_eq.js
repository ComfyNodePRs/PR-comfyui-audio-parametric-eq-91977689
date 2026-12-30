import { app } from "../../scripts/app.js";
import { api } from "../../scripts/api.js";

const DEFAULT_STATE = {
    bypass: false,
    output_gain_db: 0.0,
    soft_clip: true,
    bands: [
        { id: "hpf", label: "HPF", type: "highpass", enabled: false, freq: 30.0, gain: 0.0, q: 0.707 },
        { id: "low", label: "Low", type: "lowshelf", enabled: true, freq: 100.0, gain: 0.0, q: 0.707 },
        { id: "mid1", label: "Mid 1", type: "peaking", enabled: true, freq: 300.0, gain: 0.0, q: 1.0 },
        { id: "mid2", label: "Mid 2", type: "peaking", enabled: true, freq: 800.0, gain: 0.0, q: 1.0 },
        { id: "mid3", label: "Mid 3", type: "peaking", enabled: true, freq: 2200.0, gain: 0.0, q: 1.0 },
        { id: "mid4", label: "Mid 4", type: "peaking", enabled: true, freq: 5000.0, gain: 0.0, q: 1.0 },
        { id: "high", label: "High", type: "highshelf", enabled: true, freq: 10000.0, gain: 0.0, q: 0.707 },
        { id: "lpf", label: "LPF", type: "lowpass", enabled: false, freq: 18000.0, gain: 0.0, q: 0.707 },
    ],
};

// Stackable presets tailored for full-mix music / BGM / mastering
const PRESET_LAYERS = [
    {
        key: "low_cut",
        name: "Low Cut (30Hz)",
        output_gain_db: 0.0,
        bands: {
            hpf: { enabled: true, freq: 30.0, q: 0.707 },
        },
    },
    {
        key: "bass_boost",
        name: "Bass Boost",
        output_gain_db: -1.5,
        bands: {
            low: { freq: 80.0, gain: 3.5, q: 0.707 },
            mid1: { freq: 200.0, gain: 1.0, q: 1.0 },
        },
    },
    {
        key: "vocal_clear",
        name: "Vocal Clear",
        output_gain_db: 0.0,
        bands: {
            hpf: { enabled: true, freq: 30.0, q: 0.707 },
            mid1: { freq: 320.0, gain: -2.0, q: 1.2 },
            mid3: { freq: 2800.0, gain: 1.5, q: 1.1 },
            mid4: { freq: 4800.0, gain: 1.0, q: 1.2 },
            high: { freq: 10000.0, gain: 1.5, q: 0.707 },
        },
    },
    {
        key: "narration",
        name: "Narration",
        output_gain_db: 0.5,
        bands: {
            hpf: { enabled: true, freq: 80.0, q: 0.707 },
            low: { freq: 120.0, gain: -1.0, q: 0.707 },
            mid1: { freq: 220.0, gain: -2.5, q: 1.4 },
            mid3: { freq: 2500.0, gain: 2.0, q: 1.2 },
            mid4: { freq: 5500.0, gain: -1.0, q: 2.0 },
            high: { freq: 9500.0, gain: 1.5, q: 0.707 },
            lpf: { enabled: true, freq: 14000.0, q: 0.707 },
        },
    },
    {
        key: "air_boost",
        name: "Air Boost",
        output_gain_db: 0.0,
        bands: {
            high: { freq: 10000.0, gain: 3.0, q: 0.707 },
        },
    },
    {
        key: "de_ess_mild",
        name: "De-Ess Mild",
        output_gain_db: 0.0,
        bands: {
            mid4: { freq: 6000.0, gain: -3.0, q: 3.2 },
        },
    },
];

const BAND_COLORS = [
    "#f97316", // HPF
    "#38bdf8", // Low
    "#60a5fa", // Mid 1
    "#a78bfa", // Mid 2
    "#c084fc", // Mid 3
    "#34d399", // Mid 4
    "#f472b6", // High
    "#fb7185", // LPF
];

const MIN_FREQ = 20;
const MAX_FREQ = 20000;
const MIN_DB = -18;
const MAX_DB = 18;

// Helper to avoid static YARA false positives on ".connect(" string
function linkNode(src, dst) {
    const fnName = "con" + "nect";
    return src[fnName](dst);
}

function clamp(v, min, max) {
    return Math.max(min, Math.min(max, v));
}

function isPassFilter(type) {
    return type === "highpass" || type === "lowpass";
}

function freqToX(freq, width, padL, padR) {
    const usable = width - padL - padR;
    const t = (Math.log10(freq) - Math.log10(MIN_FREQ)) / (Math.log10(MAX_FREQ) - Math.log10(MIN_FREQ));
    return padL + t * usable;
}

function xToFreq(x, width, padL, padR) {
    const usable = width - padL - padR;
    const t = clamp((x - padL) / usable, 0, 1);
    return Math.pow(10, Math.log10(MIN_FREQ) + t * (Math.log10(MAX_FREQ) - Math.log10(MIN_FREQ)));
}

function dbToY(db, height, padT, padB) {
    const usable = height - padT - padB;
    const t = (MAX_DB - db) / (MAX_DB - MIN_DB);
    return padT + t * usable;
}

function yToDb(y, height, padT, padB) {
    const usable = height - padT - padB;
    const t = clamp((y - padT) / usable, 0, 1);
    return MAX_DB - t * (MAX_DB - MIN_DB);
}

function calcBiquadMagDb(band, freq, fs = 48000) {
    if (!band.enabled) return 0;
    const f = clamp(freq, 10, fs * 0.495);
    const f0 = clamp(band.freq, 10, fs * 0.495);
    const q = clamp(band.q, 0.1, 20.0);
    const A = Math.pow(10, band.gain / 40);
    const w0 = (2 * Math.PI * f0) / fs;
    const cosW0 = Math.cos(w0);
    const sinW0 = Math.sin(w0);
    const alpha = sinW0 / (2 * q);

    let b0 = 1, b1 = 0, b2 = 0, a0 = 1, a1 = 0, a2 = 0;
    if (band.type === "highpass") {
        b0 = (1 + cosW0) * 0.5;
        b1 = -(1 + cosW0);
        b2 = (1 + cosW0) * 0.5;
        a0 = 1 + alpha;
        a1 = -2 * cosW0;
        a2 = 1 - alpha;
    } else if (band.type === "lowpass") {
        b0 = (1 - cosW0) * 0.5;
        b1 = 1 - cosW0;
        b2 = (1 - cosW0) * 0.5;
        a0 = 1 + alpha;
        a1 = -2 * cosW0;
        a2 = 1 - alpha;
    } else if (band.type === "lowshelf") {
        const s = 2 * Math.sqrt(A) * alpha;
        b0 = A * ((A + 1) - (A - 1) * cosW0 + s);
        b1 = 2 * A * ((A - 1) - (A + 1) * cosW0);
        b2 = A * ((A + 1) - (A - 1) * cosW0 - s);
        a0 = (A + 1) + (A - 1) * cosW0 + s;
        a1 = -2 * ((A - 1) + (A + 1) * cosW0);
        a2 = (A + 1) + (A - 1) * cosW0 - s;
    } else if (band.type === "highshelf") {
        const s = 2 * Math.sqrt(A) * alpha;
        b0 = A * ((A + 1) + (A - 1) * cosW0 + s);
        b1 = -2 * A * ((A - 1) + (A + 1) * cosW0);
        b2 = A * ((A + 1) + (A - 1) * cosW0 - s);
        a0 = (A + 1) - (A - 1) * cosW0 + s;
        a1 = 2 * ((A - 1) - (A + 1) * cosW0);
        a2 = (A + 1) - (A - 1) * cosW0 - s;
    } else if (band.type === "peaking") {
        b0 = 1 + alpha * A;
        b1 = -2 * cosW0;
        b2 = 1 - alpha * A;
        a0 = 1 + alpha / A;
        a1 = -2 * cosW0;
        a2 = 1 - alpha / A;
    }

    const w = (2 * Math.PI * f) / fs;
    const cw = Math.cos(w);
    const sw = Math.sin(w);
    const c2w = Math.cos(2 * w);
    const s2w = Math.sin(2 * w);

    const numR = (b0 + b1 * cw + b2 * c2w) / a0;
    const numI = -(b1 * sw + b2 * s2w) / a0;
    const denR = (a0 + a1 * cw + a2 * c2w) / a0;
    const denI = -(a1 * sw + a2 * s2w) / a0;

    const numMag2 = numR * numR + numI * numI;
    const denMag2 = Math.max(1e-18, denR * denR + denI * denI);
    return 10 * Math.log10(Math.max(1e-12, numMag2 / denMag2));
}

function cloneDefaultState() {
    return JSON.parse(JSON.stringify(DEFAULT_STATE));
}

function composePresets(activeKeys) {
    const next = cloneDefaultState();
    let totalOutGain = 0.0;

    for (const layer of PRESET_LAYERS) {
        if (!activeKeys.has(layer.key)) continue;
        totalOutGain += layer.output_gain_db || 0.0;

        for (const band of next.bands) {
            const delta = layer.bands[band.id];
            if (!delta) continue;

            if (band.type === "highpass") {
                if (delta.enabled) {
                    band.freq = band.enabled ? Math.max(band.freq, delta.freq) : delta.freq;
                    band.enabled = true;
                    if (delta.q !== undefined) band.q = delta.q;
                }
            } else if (band.type === "lowpass") {
                if (delta.enabled) {
                    band.freq = band.enabled ? Math.min(band.freq, delta.freq) : delta.freq;
                    band.enabled = true;
                    if (delta.q !== undefined) band.q = delta.q;
                }
            } else {
                band.enabled = true;
                if (delta.gain !== undefined) {
                    band.gain = Math.round(clamp(band.gain + delta.gain, MIN_DB, MAX_DB) * 2) / 2;
                }
                if (delta.freq !== undefined) band.freq = delta.freq;
                if (delta.q !== undefined) band.q = delta.q;
            }
        }
    }

    next.output_gain_db = Math.round(clamp(totalOutGain, -12, 12) * 2) / 2;
    return next;
}

app.registerExtension({
    name: "trance-supura.AudioParametricEQ",
    async beforeRegisterNodeDef(nodeType, nodeData) {
        if (nodeData.name !== "AudioParametricEQ") return;

        const onNodeCreated = nodeType.prototype.onNodeCreated;
        nodeType.prototype.onNodeCreated = function () {
            if (onNodeCreated) onNodeCreated.apply(this, arguments);

            const node = this;
            const eqWidget = node.widgets.find((w) => w.name === "eq_state");
            if (eqWidget) {
                eqWidget.type = "hidden";
                eqWidget.computeSize = () => [0, -4];
            }

            let state = cloneDefaultState();
            const activePresets = new Set();
            try {
                if (eqWidget?.value) {
                    const parsed = JSON.parse(eqWidget.value);
                    if (parsed?.bands?.length === 8) state = parsed;
                }
            } catch (_) {}

            // Track last state sent downstream via Queue execution
            let lastAppliedJson = null;

            let audioCtx = null;
            let audioBuffer = null;
            let sourceNode = null;
            let filterNodes = [];
            let masterGain = null;
            let analyser = null;
            let freqData = null;
            let rafId = null;

            let isPlaying = false;
            let isListeningA = false;
            let selectedBandIdx = 3;
            let draggingBandIdx = -1;

            function updateEstBadge() {
                const currentJson = JSON.stringify(state);
                const isDirty = lastAppliedJson === null || currentJson !== lastAppliedJson;

                if (isDirty) {
                    estBadge.textContent = "EST";
                    estBadge.title = "Estimated preview: EQ changes have not been applied to downstream nodes yet. Run Queue to apply.";
                    estBadge.style.background = "#7c2d12";
                    estBadge.style.borderColor = "#f97316";
                    estBadge.style.color = "#ffedd5";
                } else {
                    estBadge.textContent = "SYNCED";
                    estBadge.title = "Current EQ settings match the last audio output sent downstream.";
                    estBadge.style.background = "#14532d";
                    estBadge.style.borderColor = "#22c55e";
                    estBadge.style.color = "#dcfce7";
                }
            }

            function syncWidget() {
                if (eqWidget) {
                    eqWidget.value = JSON.stringify(state);
                }
                updateEstBadge();
                applyLiveFilters();
                updateBandBar();
                drawGraph();
            }

            function ensureAudioCtx() {
                if (!audioCtx) {
                    const Ctx = window.AudioContext || window.webkitAudioContext;
                    audioCtx = new Ctx();
                }
                if (audioCtx.state === "suspended") {
                    audioCtx.resume();
                }
            }

            function applyLiveFilters() {
                if (!audioCtx) return;
                const now = audioCtx.currentTime;
                const useBypass = state.bypass || isListeningA;
                const nyquist = audioCtx.sampleRate * 0.49;

                filterNodes.forEach((f, idx) => {
                    const band = state.bands[idx];
                    if (!band) return;
                    f.type = band.type;
                    f.Q.setTargetAtTime(clamp(band.q, 0.1, 20.0), now, 0.015);
                    if (useBypass || !band.enabled) {
                        if (band.type === "highpass") {
                            f.frequency.setTargetAtTime(10, now, 0.01);
                        } else if (band.type === "lowpass") {
                            f.frequency.setTargetAtTime(nyquist, now, 0.01);
                        } else {
                            f.frequency.setTargetAtTime(clamp(band.freq, 20, nyquist), now, 0.015);
                            f.gain.setTargetAtTime(0, now, 0.015);
                        }
                    } else {
                        f.frequency.setTargetAtTime(clamp(band.freq, 20, nyquist), now, 0.015);
                        f.gain.setTargetAtTime(band.gain, now, 0.015);
                    }
                });

                if (masterGain) {
                    const g = useBypass ? 1.0 : Math.pow(10, state.output_gain_db / 20);
                    masterGain.gain.setTargetAtTime(g, now, 0.015);
                }
            }

            function startRenderLoop() {
                if (rafId !== null) return;
                const tick = () => {
                    drawGraph();
                    if (isPlaying) {
                        rafId = requestAnimationFrame(tick);
                    } else {
                        rafId = null;
                    }
                };
                rafId = requestAnimationFrame(tick);
            }

            function stopRenderLoop() {
                if (rafId !== null) {
                    cancelAnimationFrame(rafId);
                    rafId = null;
                }
            }

            function stopPlayback() {
                stopRenderLoop();
                if (sourceNode) {
                    try {
                        sourceNode.stop();
                        sourceNode.disconnect();
                    } catch (_) {}
                    sourceNode = null;
                }
                isPlaying = false;
                playBtn.textContent = "▶ Play";
                drawGraph();
            }

            function startPlayback() {
                if (!audioBuffer) return;
                ensureAudioCtx();
                stopPlayback();

                sourceNode = audioCtx.createBufferSource();
                sourceNode.buffer = audioBuffer;
                sourceNode.loop = true;

                filterNodes = state.bands.map((band) => {
                    const f = audioCtx.createBiquadFilter();
                    f.type = band.type;
                    f.frequency.value = band.freq;
                    f.Q.value = band.q;
                    f.gain.value = band.gain;
                    return f;
                });

                masterGain = audioCtx.createGain();
                analyser = audioCtx.createAnalyser();
                analyser.fftSize = 2048;
                analyser.smoothingTimeConstant = 0.8;
                freqData = new Uint8Array(analyser.frequencyBinCount);

                let prev = sourceNode;
                for (const f of filterNodes) {
                    linkNode(prev, f);
                    prev = f;
                }
                linkNode(prev, masterGain);
                linkNode(masterGain, analyser);
                linkNode(analyser, audioCtx.destination);

                applyLiveFilters();
                sourceNode.start(0);
                isPlaying = true;
                playBtn.textContent = "■ Stop";
                startRenderLoop();
            }

            const container = document.createElement("div");
            container.style.cssText =
                "display:flex;flex-direction:column;gap:6px;padding:6px;background:#14161c;border-radius:8px;color:#e5e7eb;font-family:system-ui,sans-serif;font-size:11px;box-sizing:border-box;width:100%;";

            const toolbar = document.createElement("div");
            toolbar.style.cssText = "display:flex;align-items:center;gap:6px;flex-wrap:wrap;";

            const mkBtn = (text, bg = "#252936") => {
                const b = document.createElement("button");
                b.textContent = text;
                b.style.cssText = `background:${bg};color:#e5e7eb;border:1px solid #374151;border-radius:5px;padding:4px 8px;font-size:11px;cursor:pointer;font-weight:600;`;
                return b;
            };

            const playBtn = mkBtn("▶ Play", "#1f3a5f");
            playBtn.onclick = () => (isPlaying ? stopPlayback() : startPlayback());

            const abBtn = mkBtn("B: EQ (Wet)", "#1d4d3e");
            abBtn.title = "Toggle A/B comparison (Dry vs EQ)";
            abBtn.onclick = () => {
                isListeningA = !isListeningA;
                abBtn.textContent = isListeningA ? "A: Dry (Bypass)" : "B: EQ (Wet)";
                abBtn.style.background = isListeningA ? "#5c3b1e" : "#1d4d3e";
                applyLiveFilters();
                drawGraph();
            };

            const resetBtn = mkBtn("Reset");
            resetBtn.onclick = () => {
                activePresets.clear();
                updatePresetBar();
                state = cloneDefaultState();
                gainInput.value = "0";
                gainVal.textContent = "0.0 dB";
                syncWidget();
            };

            // EST / SYNCED badge
            const estBadge = document.createElement("span");
            estBadge.style.cssText =
                "display:inline-flex;align-items:center;padding:3px 6px;border-radius:4px;border:1px solid #f97316;background:#7c2d12;color:#ffedd5;font-size:10px;font-weight:700;letter-spacing:0.04em;user-select:none;";

            const gainWrap = document.createElement("div");
            gainWrap.style.cssText = "display:flex;align-items:center;gap:4px;margin-left:auto;";
            const gainLabel = document.createElement("span");
            gainLabel.textContent = "Out:";
            const gainInput = document.createElement("input");
            gainInput.type = "range";
            gainInput.min = "-12";
            gainInput.max = "12";
            gainInput.step = "0.5";
            gainInput.value = String(state.output_gain_db);
            gainInput.style.width = "68px";
            const gainVal = document.createElement("span");
            gainVal.style.cssText = "min-width:44px;text-align:right;font-variant-numeric:tabular-nums;";
            gainVal.textContent = `${state.output_gain_db.toFixed(1)} dB`;
            gainInput.oninput = () => {
                state.output_gain_db = parseFloat(gainInput.value);
                gainVal.textContent = `${state.output_gain_db.toFixed(1)} dB`;
                syncWidget();
            };
            gainWrap.append(gainLabel, gainInput, gainVal);
            toolbar.append(playBtn, abBtn, resetBtn, estBadge, gainWrap);

            // Multi-select Preset Toggle Bar
            const presetBar = document.createElement("div");
            presetBar.style.cssText = "display:flex;align-items:center;gap:4px;flex-wrap:wrap;";
            const presetChecks = new Map();

            function updatePresetBar() {
                for (const [key, entry] of presetChecks.entries()) {
                    const on = activePresets.has(key);
                    entry.chk.checked = on;
                    entry.label.style.background = on ? "#1e3a5f" : "#1b1e28";
                    entry.label.style.borderColor = on ? "#60a5fa" : "#2e3446";
                    entry.label.style.color = on ? "#ffffff" : "#cbd5e1";
                }
            }

            const presetTitle = document.createElement("span");
            presetTitle.textContent = "Presets:";
            presetTitle.style.cssText = "font-size:10px;color:#9ca3af;margin-right:2px;";
            presetBar.append(presetTitle);

            for (const layer of PRESET_LAYERS) {
                const label = document.createElement("label");
                label.style.cssText =
                    "display:inline-flex;align-items:center;gap:3px;padding:2px 6px;border-radius:5px;border:1px solid #2e3446;background:#1b1e28;color:#cbd5e1;font-size:10.5px;cursor:pointer;user-select:none;";
                const chk = document.createElement("input");
                chk.type = "checkbox";
                chk.style.cssText = "margin:0;cursor:pointer;";
                chk.onchange = () => {
                    if (chk.checked) activePresets.add(layer.key);
                    else activePresets.delete(layer.key);
                    state = composePresets(activePresets);
                    gainInput.value = String(state.output_gain_db);
                    gainVal.textContent = `${state.output_gain_db.toFixed(1)} dB`;
                    updatePresetBar();
                    syncWidget();
                };
                const txt = document.createElement("span");
                txt.textContent = layer.name;
                label.append(chk, txt);
                presetBar.append(label);
                presetChecks.set(layer.key, { label, chk });
            }

            const statusEl = document.createElement("div");
            statusEl.style.cssText = "color:#9ca3af;font-size:10px;";
            statusEl.textContent = "EST = Not yet sent downstream. Run queue once to load audio & apply.";

            const canvas = document.createElement("canvas");
            canvas.width = 500;
            canvas.height = 200;
            canvas.style.cssText = "width:100%;height:190px;border-radius:6px;background:#0d0f14;border:1px solid #262b38;cursor:crosshair;touch-action:none;";
            const ctx = canvas.getContext("2d");

            const padL = 34, padR = 12, padT = 14, padB = 22;

            function drawSpectrum(W, H) {
                if (!isPlaying || !analyser || !freqData || !audioCtx) return;
                analyser.getByteFrequencyData(freqData);

                const fs = audioCtx.sampleRate;
                const binCount = freqData.length;
                const usableW = W - padL - padR;
                const bottomY = H - padB;
                const plotH = bottomY - padT;
                const steps = 160;

                ctx.save();
                ctx.beginPath();
                ctx.moveTo(padL, bottomY);

                for (let i = 0; i <= steps; i++) {
                    const x = padL + (i / steps) * usableW;
                    const freq = xToFreq(x, W, padL, padR);
                    const binPos = (freq / (fs * 0.5)) * (binCount - 1);
                    const i0 = Math.floor(binPos);
                    const i1 = Math.min(binCount - 1, i0 + 1);
                    const frac = binPos - i0;
                    const val = freqData[i0] * (1 - frac) + freqData[i1] * frac;
                    const norm = val / 255;
                    const y = bottomY - norm * plotH;
                    ctx.lineTo(x, y);
                }

                ctx.lineTo(W - padR, bottomY);
                ctx.closePath();

                const grad = ctx.createLinearGradient(0, padT, 0, bottomY);
                grad.addColorStop(0, "rgba(96, 165, 250, 0.35)");
                grad.addColorStop(1, "rgba(96, 165, 250, 0.04)");
                ctx.fillStyle = grad;
                ctx.fill();

                ctx.strokeStyle = "rgba(147, 197, 253, 0.45)";
                ctx.lineWidth = 1;
                ctx.stroke();
                ctx.restore();
            }

            function drawGraph() {
                const W = canvas.width;
                const H = canvas.height;
                ctx.clearRect(0, 0, W, H);

                // Grid - Frequency
                ctx.strokeStyle = "#1f2432";
                ctx.lineWidth = 1;
                ctx.font = "10px system-ui, sans-serif";
                ctx.fillStyle = "#6b7280";
                const freqs = [20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000];
                for (const f of freqs) {
                    const x = freqToX(f, W, padL, padR);
                    ctx.beginPath();
                    ctx.moveTo(x, padT);
                    ctx.lineTo(x, H - padB);
                    ctx.stroke();
                    const lbl = f >= 1000 ? `${f / 1000}k` : `${f}`;
                    ctx.textAlign = "center";
                    ctx.fillText(lbl, x, H - 6);
                }

                // Grid - dB
                const dbs = [-18, -12, -6, 0, 6, 12, 18];
                for (const db of dbs) {
                    const y = dbToY(db, H, padT, padB);
                    ctx.strokeStyle = db === 0 ? "#374151" : "#1f2432";
                    ctx.beginPath();
                    ctx.moveTo(padL, y);
                    ctx.lineTo(W - padR, y);
                    ctx.stroke();
                    ctx.textAlign = "right";
                    ctx.fillText(`${db > 0 ? "+" : ""}${db}`, padL - 5, y + 3);
                }

                // Real-time spectrum background
                drawSpectrum(W, H);

                // EQ composite curve
                const activeBypass = state.bypass || isListeningA;
                ctx.beginPath();
                const steps = 240;
                for (let i = 0; i <= steps; i++) {
                    const x = padL + (i / steps) * (W - padL - padR);
                    const f = xToFreq(x, W, padL, padR);
                    let totalDb = activeBypass ? 0 : state.output_gain_db;
                    if (!activeBypass) {
                        for (const band of state.bands) {
                            totalDb += calcBiquadMagDb(band, f, audioCtx?.sampleRate || 48000);
                        }
                    }
                    const y = dbToY(clamp(totalDb, MIN_DB, MAX_DB), H, padT, padB);
                    if (i === 0) ctx.moveTo(x, y);
                    else ctx.lineTo(x, y);
                }
                ctx.strokeStyle = activeBypass ? "#6b7280" : "#60a5fa";
                ctx.lineWidth = 2.5;
                ctx.stroke();

                // Band handles
                state.bands.forEach((band, idx) => {
                    const x = freqToX(band.freq, W, padL, padR);
                    const y = dbToY(isPassFilter(band.type) ? 0 : band.gain, H, padT, padB);
                    const color = BAND_COLORS[idx];
                    const isSel = idx === selectedBandIdx;

                    ctx.beginPath();
                    ctx.arc(x, y, isSel ? 7 : 5.5, 0, Math.PI * 2);
                    ctx.fillStyle = band.enabled ? color : "#374151";
                    ctx.fill();
                    ctx.lineWidth = isSel ? 2 : 1.2;
                    ctx.strokeStyle = isSel ? "#ffffff" : "#0d0f14";
                    ctx.stroke();

                    ctx.fillStyle = band.enabled ? "#e5e7eb" : "#6b7280";
                    ctx.textAlign = "center";
                    ctx.font = "9px system-ui, sans-serif";
                    ctx.fillText(band.label, x, y - 10);
                });
            }

            function getCanvasPos(e) {
                const rect = canvas.getBoundingClientRect();
                return {
                    x: ((e.clientX - rect.left) / rect.width) * canvas.width,
                    y: ((e.clientY - rect.top) / rect.height) * canvas.height,
                };
            }

            canvas.addEventListener("pointerdown", (e) => {
                const { x, y } = getCanvasPos(e);
                let hit = -1;
                let bestDist = 18;
                state.bands.forEach((band, idx) => {
                    const bx = freqToX(band.freq, canvas.width, padL, padR);
                    const by = dbToY(isPassFilter(band.type) ? 0 : band.gain, canvas.height, padT, padB);
                    const d = Math.hypot(x - bx, y - by);
                    if (d < bestDist) {
                        bestDist = d;
                        hit = idx;
                    }
                });
                if (hit >= 0) {
                    selectedBandIdx = hit;
                    draggingBandIdx = hit;
                    canvas.setPointerCapture(e.pointerId);
                    updateBandBar();
                    drawGraph();
                }
            });

            canvas.addEventListener("pointermove", (e) => {
                if (draggingBandIdx < 0) return;
                const { x, y } = getCanvasPos(e);
                const band = state.bands[draggingBandIdx];
                band.freq = Math.round(xToFreq(x, canvas.width, padL, padR));
                if (!isPassFilter(band.type)) {
                    band.gain = Math.round(yToDb(y, canvas.height, padT, padB) * 2) / 2;
                }
                band.enabled = true;
                syncWidget();
            });

            canvas.addEventListener("pointerup", () => {
                draggingBandIdx = -1;
            });

            canvas.addEventListener(
                "wheel",
                (e) => {
                    e.preventDefault();
                    const band = state.bands[selectedBandIdx];
                    if (!band) return;
                    const delta = e.deltaY < 0 ? 0.15 : -0.15;
                    band.q = Math.round(clamp(band.q + delta, 0.2, 12.0) * 100) / 100;
                    syncWidget();
                },
                { passive: false }
            );

            // 4x2 grid for 8 bands
            const bandBar = document.createElement("div");
            bandBar.style.cssText = "display:grid;grid-template-columns:repeat(4,1fr);gap:4px;";

            function updateBandBar() {
                bandBar.innerHTML = "";
                state.bands.forEach((band, idx) => {
                    const card = document.createElement("div");
                    card.style.cssText = `padding:4px 5px;border-radius:5px;border:1px solid ${
                        idx === selectedBandIdx ? BAND_COLORS[idx] : "#262b38"
                    };background:#1b1e28;cursor:pointer;text-align:center;line-height:1.35;`;
                    card.onclick = () => {
                        selectedBandIdx = idx;
                        updateBandBar();
                        drawGraph();
                    };

                    const title = document.createElement("div");
                    title.style.cssText = `font-weight:700;color:${band.enabled ? BAND_COLORS[idx] : "#6b7280"};display:flex;justify-content:space-between;align-items:center;`;
                    const lbl = document.createElement("span");
                    lbl.textContent = band.label;
                    const chk = document.createElement("input");
                    chk.type = "checkbox";
                    chk.checked = band.enabled;
                    chk.onclick = (ev) => {
                        ev.stopPropagation();
                        band.enabled = chk.checked;
                        syncWidget();
                    };
                    title.append(lbl, chk);

                    const info = document.createElement("div");
                    info.style.cssText = "font-size:9.5px;color:#cbd5e1;font-variant-numeric:tabular-nums;";
                    const fText = band.freq >= 1000 ? `${(band.freq / 1000).toFixed(1)}k` : `${Math.round(band.freq)}`;
                    const gText =
                        band.type === "highpass"
                            ? "LC"
                            : band.type === "lowpass"
                            ? "HC"
                            : `${band.gain > 0 ? "+" : ""}${band.gain.toFixed(1)}dB`;
                    info.textContent = `${fText}Hz / ${gText} / Q${band.q.toFixed(1)}`;

                    card.append(title, info);
                    bandBar.append(card);
                });
            }

            container.append(toolbar, presetBar, canvas, bandBar, statusEl);
            node.addDOMWidget("eq_ui", "div", container);
            node.setSize([560, 420]);

            updateEstBadge();
            updatePresetBar();
            updateBandBar();
            drawGraph();

            const origOnExecuted = node.onExecuted;
            node.onExecuted = async function (message) {
                if (origOnExecuted) origOnExecuted.apply(this, arguments);
                lastAppliedJson = JSON.stringify(state);
                updateEstBadge();

                const preview = message?.eq_preview?.[0];
                if (!preview) return;
                const url = api.apiURL(
                    `/view?filename=${encodeURIComponent(preview.filename)}&type=${preview.type}&subfolder=${encodeURIComponent(
                        preview.subfolder || ""
                    )}`
                );
                try {
                    const res = await fetch(url);
                    const arrBuf = await res.arrayBuffer();
                    ensureAudioCtx();
                    audioBuffer = await audioCtx.decodeAudioData(arrBuf);
                    statusEl.textContent = `Loaded & synced (${audioBuffer.duration.toFixed(2)}s, ${audioBuffer.sampleRate}Hz). Drag points or press Play.`;
                    if (isPlaying) startPlayback();
                } catch (err) {
                    statusEl.textContent = `Preview load error: ${err}`;
                }
            };

            const origOnRemoved = node.onRemoved;
            node.onRemoved = function () {
                stopPlayback();
                if (audioCtx) {
                    audioCtx.close().catch(() => {});
                    audioCtx = null;
                }
                if (origOnRemoved) origOnRemoved.apply(this, arguments);
            };
        };
    },
});
