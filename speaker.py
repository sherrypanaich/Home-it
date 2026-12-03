"""Home it's "only my voice": a voice print, offline.

A small speaker-recognition model (WeSpeaker ResNet34, ONNX, about 26 MB, from the WeSpeaker project, Apache 2.0)
turns a few seconds of speech into 256 numbers that are close together for the same person and far apart for
different people. Home it keeps the numbers from five sentences you say, and answers only when a new sentence
sounds close enough to them. Nothing leaves the laptop, and no recording is kept: only the numbers.

voice-setup.sh downloads the model to data/voice/speaker.onnx and installs kaldi-native-fbank (the sound features
the model reads). Without them, voice simply works for everyone, as before.
"""
import os

import numpy as np

_session = None


def load(path):
    """The model, or None when it (or its helpers) isn't installed."""
    global _session
    if _session is not None:
        return _session or None
    try:
        import onnxruntime as ort
        import kaldi_native_fbank  # noqa: F401
        if not os.path.exists(path):
            raise FileNotFoundError(path)
        so = ort.SessionOptions()
        so.intra_op_num_threads = 2
        _session = ort.InferenceSession(path, so, providers=['CPUExecutionProvider'])
    except Exception:
        _session = False
    return _session or None


def features(pcm, rate=16000):
    """80 log-mel filterbank values every 10 ms (the same as Kaldi's), with the average taken out."""
    import kaldi_native_fbank as knf
    opts = knf.FbankOptions()
    opts.frame_opts.samp_freq = rate
    opts.frame_opts.dither = 0
    opts.frame_opts.snip_edges = True
    opts.mel_opts.num_bins = 80
    opts.energy_floor = 0.0
    fb = knf.OnlineFbank(opts)
    fb.accept_waveform(rate, np.frombuffer(pcm, dtype=np.int16).astype(np.float32).tolist())   # Kaldi works on 16-bit sized numbers
    fb.input_finished()
    f = np.array([fb.get_frame(i) for i in range(fb.num_frames_ready)], dtype=np.float32)
    return f - f.mean(axis=0, keepdims=True) if len(f) else f


def embed(pcm, model, rate=16000):
    """The voice print of a clip of 16-bit mono audio, as a plain list of 256 numbers of length 1. None if too short."""
    if model is None or len(pcm) < rate * 2 * 0.6:   # under 0.6 s says too little about a voice
        return None
    f = features(pcm, rate)
    if len(f) < 50:
        return None
    name = model.get_inputs()[0].name
    v = model.run(None, {name: f[None, :, :]})[0][0].astype(np.float64)
    n = np.linalg.norm(v)
    return [round(float(x), 5) for x in v / n] if n else None


def similarity(a, b):
    a, b = np.asarray(a), np.asarray(b)
    return float(a @ b / (np.linalg.norm(a) * np.linalg.norm(b) + 1e-9))
