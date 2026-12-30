import json
import math
import os
import struct
import uuid

import folder_paths
import numpy as np
import torch


# ---------------------------------------------------------------------------
# Minimal WAV writer (16-bit PCM) for browser live preview
# ---------------------------------------------------------------------------
def _write_wav_16bit(path: str, waveform_ct: np.ndarray, sample_rate: int) -> None:
    """Write (C, T) float32 array in [-1, 1] as 16-bit PCM WAV (broad browser support)."""
    channels, _ = waveform_ct.shape
    pcm = np.clip(np.nan_to_num(waveform_ct, nan=0.0, posinf=1.0, neginf=-1.0), -1.0, 1.0)
    interleaved = (pcm.T * 32767.0).round().astype("<i2").tobytes()

    data_size = len(interleaved)
    pad = b"\x00" if (data_size % 2 == 1) else b""
    byte_rate = sample_rate * channels * 2
    block_align = channels * 2

    header = struct.pack(
        "<4sI4s4sIHHIIHH4sI",
        b"RIFF",
        36 + data_size + len(pad),
        b"WAVE",
        b"fmt ",
        16,
        1,  # PCM
        channels,
        sample_rate,
        byte_rate,
        block_align,
        16,
        b"data",
        data_size,
    )
    with open(path, "wb") as f:
        f.write(header)
        f.write(interleaved)
        if pad:
            f.write(pad)


# ---------------------------------------------------------------------------
# RBJ Audio EQ Cookbook Biquad Filter Coefficients
# ---------------------------------------------------------------------------
def _biquad_coeffs(filter_type: str, fs: float, freq: float, gain_db: float, q: float):
    freq = max(10.0, min(freq, fs * 0.495))
    q = max(0.1, min(q, 20.0))
    A = 10.0 ** (gain_db / 40.0)
    w0 = 2.0 * math.pi * freq / fs
    cos_w0 = math.cos(w0)
    sin_w0 = math.sin(w0)
    alpha = sin_w0 / (2.0 * q)

    if filter_type == "highpass":
        b0 = (1.0 + cos_w0) * 0.5
        b1 = -(1.0 + cos_w0)
        b2 = (1.0 + cos_w0) * 0.5
        a0 = 1.0 + alpha
        a1 = -2.0 * cos_w0
        a2 = 1.0 - alpha
    elif filter_type == "lowpass":
        b0 = (1.0 - cos_w0) * 0.5
        b1 = 1.0 - cos_w0
        b2 = (1.0 - cos_w0) * 0.5
        a0 = 1.0 + alpha
        a1 = -2.0 * cos_w0
        a2 = 1.0 - alpha
    elif filter_type == "lowshelf":
        sqrt_a = math.sqrt(A)
        two_sqrt_a_alpha = 2.0 * sqrt_a * alpha
        b0 = A * ((A + 1.0) - (A - 1.0) * cos_w0 + two_sqrt_a_alpha)
        b1 = 2.0 * A * ((A - 1.0) - (A + 1.0) * cos_w0)
        b2 = A * ((A + 1.0) - (A - 1.0) * cos_w0 - two_sqrt_a_alpha)
        a0 = (A + 1.0) + (A - 1.0) * cos_w0 + two_sqrt_a_alpha
        a1 = -2.0 * ((A - 1.0) + (A + 1.0) * cos_w0)
        a2 = (A + 1.0) + (A - 1.0) * cos_w0 - two_sqrt_a_alpha
    elif filter_type == "highshelf":
        sqrt_a = math.sqrt(A)
        two_sqrt_a_alpha = 2.0 * sqrt_a * alpha
        b0 = A * ((A + 1.0) + (A - 1.0) * cos_w0 + two_sqrt_a_alpha)
        b1 = -2.0 * A * ((A - 1.0) + (A + 1.0) * cos_w0)
        b2 = A * ((A + 1.0) + (A - 1.0) * cos_w0 - two_sqrt_a_alpha)
        a0 = (A + 1.0) - (A - 1.0) * cos_w0 + two_sqrt_a_alpha
        a1 = 2.0 * ((A - 1.0) - (A + 1.0) * cos_w0)
        a2 = (A + 1.0) - (A - 1.0) * cos_w0 - two_sqrt_a_alpha
    elif filter_type == "peaking":
        b0 = 1.0 + alpha * A
        b1 = -2.0 * cos_w0
        b2 = 1.0 - alpha * A
        a0 = 1.0 + alpha / A
        a1 = -2.0 * cos_w0
        a2 = 1.0 - alpha / A
    else:
        return (1.0, 0.0, 0.0, 0.0, 0.0)

    inv_a0 = 1.0 / a0
    return (b0 * inv_a0, b1 * inv_a0, b2 * inv_a0, a1 * inv_a0, a2 * inv_a0)


def _apply_eq_fft(x: np.ndarray, bands: list, sample_rate: int) -> np.ndarray:
    """Apply active RBJ biquad bands in frequency domain with complex response (minimum phase)."""
    active_coeffs = []
    for band in bands:
        if not band["enabled"]:
            continue
        if band["type"] not in ("highpass", "lowpass") and abs(band["gain"]) < 1e-4:
            continue
        active_coeffs.append(
            _biquad_coeffs(
                band["type"],
                float(sample_rate),
                band["freq"],
                band["gain"],
                band["q"],
            )
        )

    if not active_coeffs:
        return x

    _, frames = x.shape
    # Zero-pad tail to prevent circular wrap-around
    pad_len = min(sample_rate, max(2048, frames // 2))
    target_len = frames + pad_len
    n_fft = 1 << (target_len - 1).bit_length()

    w = 2.0 * np.pi * np.fft.rfftfreq(n_fft, d=1.0)
    z1 = np.exp(-1j * w)
    z2 = z1 * z1

    h_total = np.ones_like(z1, dtype=np.complex128)
    for b0, b1, b2, a1, a2 in active_coeffs:
        num = b0 + b1 * z1 + b2 * z2
        den = 1.0 + a1 * z1 + a2 * z2
        h_total *= num / np.where(np.abs(den) < 1e-18, 1e-18, den)

    spec = np.fft.rfft(x, n=n_fft, axis=-1)
    spec *= h_total
    out = np.fft.irfft(spec, n=n_fft, axis=-1)[..., :frames]
    return out


DEFAULT_EQ_STATE = {
    "bypass": False,
    "output_gain_db": 0.0,
    "soft_clip": True,
    "bands": [
        {"id": "hpf", "label": "HPF", "type": "highpass", "enabled": False, "freq": 80.0, "gain": 0.0, "q": 0.707},
        {"id": "low", "label": "Low", "type": "lowshelf", "enabled": True, "freq": 120.0, "gain": 0.0, "q": 0.707},
        {"id": "mid1", "label": "Mid 1", "type": "peaking", "enabled": True, "freq": 300.0, "gain": 0.0, "q": 1.0},
        {"id": "mid2", "label": "Mid 2", "type": "peaking", "enabled": True, "freq": 800.0, "gain": 0.0, "q": 1.0},
        {"id": "mid3", "label": "Mid 3", "type": "peaking", "enabled": True, "freq": 2200.0, "gain": 0.0, "q": 1.0},
        {"id": "mid4", "label": "Mid 4", "type": "peaking", "enabled": True, "freq": 5000.0, "gain": 0.0, "q": 1.0},
        {"id": "high", "label": "High", "type": "highshelf", "enabled": True, "freq": 10000.0, "gain": 0.0, "q": 0.707},
        {"id": "lpf", "label": "LPF", "type": "lowpass", "enabled": False, "freq": 16000.0, "gain": 0.0, "q": 0.707},
    ],
}


def _parse_eq_state(raw: str) -> dict:
    try:
        data = json.loads(raw) if raw else {}
    except Exception:
        data = {}

    if not isinstance(data, dict):
        data = {}

    bands_in = data.get("bands")
    if not isinstance(bands_in, list) or len(bands_in) != 8:
        bands_in = DEFAULT_EQ_STATE["bands"]

    bands = []
    for default_band, item in zip(DEFAULT_EQ_STATE["bands"], bands_in):
        if not isinstance(item, dict):
            item = {}
        bands.append(
            {
                "id": default_band["id"],
                "label": default_band["label"],
                "type": default_band["type"],
                "enabled": bool(item.get("enabled", default_band["enabled"])),
                "freq": float(item.get("freq", default_band["freq"])),
                "gain": float(item.get("gain", default_band["gain"])),
                "q": float(item.get("q", default_band["q"])),
            }
        )

    return {
        "bypass": bool(data.get("bypass", False)),
        "output_gain_db": float(data.get("output_gain_db", 0.0)),
        "soft_clip": bool(data.get("soft_clip", True)),
        "bands": bands,
    }


def _normalize_audio_tensor(waveform: torch.Tensor) -> torch.Tensor:
    if waveform.ndim == 1:
        return waveform.unsqueeze(0).unsqueeze(0)
    if waveform.ndim == 2:
        return waveform.unsqueeze(0)
    if waveform.ndim == 3:
        return waveform
    raise ValueError(f"Unsupported audio waveform shape: {tuple(waveform.shape)}")


class AudioParametricEQ:
    @classmethod
    def INPUT_TYPES(cls):
        return {
            "required": {
                "audio": ("AUDIO",),
                "eq_state": (
                    "STRING",
                    {
                        "default": json.dumps(DEFAULT_EQ_STATE),
                        "multiline": False,
                    },
                ),
            }
        }

    RETURN_TYPES = ("AUDIO",)
    RETURN_NAMES = ("audio",)
    FUNCTION = "process"
    CATEGORY = "audio/effects"
    OUTPUT_NODE = True

    def process(self, audio, eq_state: str):
        state = _parse_eq_state(eq_state)
        waveform = _normalize_audio_tensor(audio["waveform"]).detach().cpu().float()
        sample_rate = int(audio["sample_rate"])

        # Save dry preview WAV (first item in batch) for browser live A/B listening
        temp_dir = folder_paths.get_temp_directory()
        os.makedirs(temp_dir, exist_ok=True)
        dry_filename = f"eq_preview_{uuid.uuid4().hex}.wav"
        dry_path = os.path.join(temp_dir, dry_filename)
        _write_wav_16bit(dry_path, waveform[0].numpy(), sample_rate)

        if state["bypass"]:
            out_waveform = waveform.clone()
        else:
            batch_size = waveform.shape[0]
            processed_batches = []
            gain_lin = 10.0 ** (state["output_gain_db"] / 20.0)

            for b in range(batch_size):
                x = waveform[b].numpy().astype(np.float64, copy=False)
                x = _apply_eq_fft(x, state["bands"], sample_rate)
                x = x * gain_lin

                if state["soft_clip"]:
                    if np.max(np.abs(x)) > 1.0:
                        x = np.tanh(x)
                else:
                    x = np.clip(x, -1.0, 1.0)

                processed_batches.append(torch.from_numpy(x.astype(np.float32)))

            out_waveform = torch.stack(processed_batches, dim=0)

        return {
            "ui": {
                "eq_preview": [
                    {
                        "filename": dry_filename,
                        "subfolder": "",
                        "type": "temp",
                        "sample_rate": sample_rate,
                    }
                ]
            },
            "result": ({"waveform": out_waveform, "sample_rate": sample_rate},),
        }


NODE_CLASS_MAPPINGS = {
    "AudioParametricEQ": AudioParametricEQ,
}

NODE_DISPLAY_NAME_MAPPINGS = {
    "AudioParametricEQ": "Audio Parametric EQ (8-Band)",
}
