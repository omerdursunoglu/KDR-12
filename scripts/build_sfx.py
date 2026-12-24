"""Generate studio-grade, physically modeled shooting range foley SFX in public/sfx/."""

import os
import wave
import subprocess
import numpy as np

SR = 44100
OUT_DIR = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "public", "sfx")
os.makedirs(OUT_DIR, exist_ok=True)
RNG = np.random.default_rng(42)


def make_room_ir(duration=0.45, early_reflections=True, decay=6.5, brightness=0.5):
    """Realistic concrete indoor shooting range impulse response."""
    n = int(SR * duration)
    t = np.arange(n) / SR
    noise = RNG.standard_normal(n)
    # Darken tail over time (concrete walls absorb highs slightly)
    env = np.exp(-decay * t)
    ir = noise * env * 0.22
    # Simple one-pole lowpass smoothing
    alpha = 0.12 + 0.5 * brightness
    for i in range(1, n):
        ir[i] = ir[i - 1] * (1 - alpha) + ir[i] * alpha
    if early_reflections:
        # Slapback echoes from concrete side walls & armored backstop
        taps = [(0.011, 0.52), (0.021, 0.42), (0.036, 0.31), (0.058, 0.25), (0.089, 0.18), (0.132, 0.12)]
        for delay_s, amp in taps:
            idx = int(delay_s * SR)
            if idx < n:
                ir[idx] += amp
    ir[0] = 1.0
    return ir


def convolve_reverb(sig, ir, wet=0.28):
    # FFT convolution via numpy
    n = len(sig) + len(ir) - 1
    n_fft = 1 << (n - 1).bit_length()
    out = np.fft.irfft(np.fft.rfft(sig, n_fft) * np.fft.rfft(ir, n_fft), n_fft)[: len(sig)]
    max_dry = np.max(np.abs(sig)) + 1e-8
    max_wet = np.max(np.abs(out)) + 1e-8
    return sig * (1.0 - wet) + (out / max_wet) * max_dry * wet


def bandpass_noise(n, low_hz, high_hz):
    noise = RNG.standard_normal(n)
    freqs = np.fft.rfftfreq(n, 1.0 / SR)
    spec = np.fft.rfft(noise)
    mask = (freqs >= low_hz) & (freqs <= high_hz)
    # Soft rolloff edges
    filt = np.zeros_like(freqs)
    filt[mask] = 1.0
    if low_hz > 20:
        lo_band = (freqs >= low_hz * 0.5) & (freqs < low_hz)
        filt[lo_band] = (freqs[lo_band] - low_hz * 0.5) / (low_hz * 0.5)
    hi_band = (freqs > high_hz) & (freqs <= high_hz * 1.6)
    filt[hi_band] = 1.0 - (freqs[hi_band] - high_hz) / (high_hz * 0.6)
    return np.fft.irfft(spec * filt, n)


def soft_limit(x, drive=1.4):
    y = np.tanh(x * drive) / np.tanh(drive)
    peak = np.max(np.abs(y)) + 1e-8
    return (y / peak) * 0.92


def save_audio(name, sig):
    wav_path = os.path.join(OUT_DIR, f"{name}.wav")
    mp3_path = os.path.join(OUT_DIR, f"{name}.mp3")
    pcm = np.clip(sig * 32767.0, -32768, 32767).astype(np.int16)
    with wave.open(wav_path, "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(SR)
        wf.writeframes(pcm.tobytes())
    # Encode crisp compact MP3 via ffmpeg for fast PWA loading
    res = subprocess.run(
        ["ffmpeg", "-y", "-i", wav_path, "-b:a", "128k", "-ar", "44100", mp3_path],
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    if res.returncode == 0:
        os.remove(wav_path)
        print(f"SFX: {name}.mp3 ({os.path.getsize(mp3_path)} bytes)")
    else:
        print(f"SFX: {name}.wav ({os.path.getsize(wav_path)} bytes)")


def gen_steel_ping():
    """AR500 steel silhouette impact: supersonic crack + inharmonic plate modes + ricochet ring + range reverb."""
    dur = 1.15
    n = int(SR * dur)
    t = np.arange(n) / SR
    ir = make_room_ir(0.55, decay=5.8, brightness=0.55)

    # 1. Supersonic jacket smack transient ("TAK!")
    crack = bandpass_noise(n, 900, 9500) * np.exp(-t * 140) * 1.4
    punch = np.sin(2 * np.pi * (240 * np.exp(-t * 35) + 85) * t) * np.exp(-t * 48) * 0.7

    # 2. Inharmonic AR500 steel plate modal ring (authentic gong/silhouette resonances)
    modes = [
        (612, 0.24, 5.2),
        (984, 0.34, 4.4),
        (1348, 0.42, 3.8),
        (1792, 0.32, 3.5),
        (2215, 0.45, 3.9),
        (2790, 0.36, 4.6),
        (3410, 0.28, 5.8),
        (4180, 0.22, 6.8),
        (5120, 0.14, 8.2),
    ]
    ring = np.zeros(n)
    for freq, amp, dec in modes:
        # Slight pitch bend on impact gives physical steel slam realism
        f_inst = freq * (1.0 + 0.012 * np.exp(-t * 28))
        phase = 2 * np.pi * np.cumsum(f_inst) / SR + RNG.uniform(0, 2 * np.pi)
        ring += np.sin(phase) * amp * np.exp(-t * dec) * (1.0 - np.exp(-t * 900))

    # 3. Subtle metallic splash/shrapnel hiss
    splash = bandpass_noise(n, 2400, 8200) * np.exp(-t * 28) * 0.26

    sig = crack + punch + ring * 0.85 + splash
    sig = convolve_reverb(sig, ir, wet=0.34)
    save_audio("steel_ping", soft_limit(sig, drive=1.55))


def gen_steel_knockdown():
    """Heavy steel AR500 impact ('TAK!') followed by hinge fall & floor clank ('KLANK-TUK!')."""
    dur = 1.25
    n = int(SR * dur)
    t = np.arange(n) / SR
    ir = make_room_ir(0.48, decay=6.4, brightness=0.45)

    sig = np.zeros(n)
    # Initial bullet strike at 0.0s
    crack = bandpass_noise(n, 1100, 8500) * np.exp(-t * 125) * 1.25
    ping = (
        np.sin(2 * np.pi * 1240 * t) * np.exp(-t * 6.5) * 0.35
        + np.sin(2 * np.pi * 2110 * t) * np.exp(-t * 7.8) * 0.3
        + np.sin(2 * np.pi * 2890 * t) * np.exp(-t * 9.0) * 0.2
    )
    sig += crack + ping

    # Heavy hinge slam onto steel stop at 0.26s
    def add_clank(offset_s, amp, f0):
        idx = int(offset_s * SR)
        m = n - idx
        if m <= 0:
            return
        tl = np.arange(m) / SR
        body = np.sin(2 * np.pi * (f0 * np.exp(-tl * 18) + f0 * 0.45) * tl) * np.exp(-tl * 26) * 0.9
        rattle = bandpass_noise(m, 350, 3200) * np.exp(-tl * 38) * 0.65
        metal = np.sin(2 * np.pi * (f0 * 3.1) * tl) * np.exp(-tl * 16) * 0.3
        sig[idx:] += (body + rattle + metal) * amp

    add_clank(0.24, 1.0, 210)
    add_clank(0.32, 0.55, 290)
    add_clank(0.39, 0.25, 340)

    sig = convolve_reverb(sig, ir, wet=0.36)
    save_audio("steel_knockdown", soft_limit(sig, drive=1.6))


def gen_paper_hit():
    """Crisp tactical rifle/pistol snap through cardboard silhouette + muffled backstop thump."""
    dur = 0.55
    n = int(SR * dur)
    t = np.arange(n) / SR
    ir = make_room_ir(0.38, decay=7.5, brightness=0.38)

    snap = bandpass_noise(n, 700, 7200) * np.exp(-t * 115) * 1.1
    cardboard = bandpass_noise(n, 220, 1400) * np.exp(-t * 52) * 0.95
    thump = np.sin(2 * np.pi * (145 * np.exp(-t * 28) + 52) * t) * np.exp(-t * 24) * 0.9
    # Distant berm echo thud at 0.055s
    d = int(0.055 * SR)
    berm = np.zeros(n)
    if d < n:
        tl = np.arange(n - d) / SR
        berm[d:] = bandpass_noise(n - d, 90, 620) * np.exp(-tl * 22) * 0.42

    sig = snap + cardboard + thump + berm
    sig = convolve_reverb(sig, ir, wet=0.28)
    save_audio("paper_hit", soft_limit(sig, drive=1.45))


def gen_target_popup():
    """Automated Army range pneumatic target pop-up: 'TSSS-KLAK!'"""
    dur = 0.42
    n = int(SR * dur)
    t = np.arange(n) / SR
    ir = make_room_ir(0.32, decay=8.0, brightness=0.45)

    # Pneumatic hiss rising quickly
    hiss_env = np.clip(t / 0.03, 0, 1) * np.exp(-np.maximum(0, t - 0.03) * 15)
    hiss = bandpass_noise(n, 1800, 7800) * hiss_env * 0.48
    # Electric/pneumatic actuator hum
    motor = np.sin(2 * np.pi * (95 + 180 * t) * t) * hiss_env * 0.25
    # Mechanical upright lock clack at 0.16s
    sig = hiss + motor
    idx = int(0.16 * SR)
    tl = np.arange(n - idx) / SR
    clack = bandpass_noise(n - idx, 500, 4200) * np.exp(-tl * 95) * 0.95
    latch = np.sin(2 * np.pi * 380 * tl) * np.exp(-tl * 40) * 0.55
    sig[idx:] += clack + latch

    sig = convolve_reverb(sig, ir, wet=0.24)
    save_audio("target_popup", soft_limit(sig, drive=1.35))


def gen_target_drop():
    """Motorized silhouette hinging flat down onto the range track: 'VUUP-TAK!'"""
    dur = 0.36
    n = int(SR * dur)
    t = np.arange(n) / SR
    ir = make_room_ir(0.3, decay=8.2, brightness=0.4)

    whoosh = bandpass_noise(n, 300, 2200) * np.exp(-((t - 0.08) / 0.055) ** 2) * 0.55
    sig = whoosh
    idx = int(0.14 * SR)
    tl = np.arange(n - idx) / SR
    slam = np.sin(2 * np.pi * (160 * np.exp(-tl * 26) + 60) * tl) * np.exp(-tl * 30) * 1.1
    clack = bandpass_noise(n - idx, 350, 3200) * np.exp(-tl * 65) * 0.75
    sig[idx:] += slam + clack
    sig = convolve_reverb(sig, ir, wet=0.26)
    save_audio("target_drop", soft_limit(sig, drive=1.45))


def gen_brass_clink():
    """Subtle spent brass casing tinkling twice on concrete floor."""
    dur = 0.55
    n = int(SR * dur)
    sig = np.zeros(n)

    def bounce(offset, amp, fbase):
        idx = int(offset * SR)
        m = n - idx
        if m <= 0:
            return
        tl = np.arange(m) / SR
        modes = [(fbase, 0.5, 42), (fbase * 1.41, 0.35, 50), (fbase * 2.13, 0.25, 62)]
        b = np.zeros(m)
        for f, a, d in modes:
            b += np.sin(2 * np.pi * f * tl) * np.exp(-tl * d) * a
        sig[idx:] += b * amp

    bounce(0.0, 0.9, 5420)
    bounce(0.11, 0.52, 5680)
    bounce(0.19, 0.25, 5310)
    bounce(0.24, 0.12, 5890)
    save_audio("brass_clink", soft_limit(sig, drive=1.15))


def gen_shot_timer_beep():
    """Authentic PACT/CED competition shot timer buzzer with tight range room acoustics."""
    dur = 0.32
    n = int(SR * dur)
    t = np.arange(n) / SR
    ir = make_room_ir(0.28, decay=9.0, brightness=0.55)
    env = np.clip(t / 0.004, 0, 1) * np.clip((0.18 - t) / 0.008, 0, 1)
    # Piezo shot timer harmonic stack
    tone = (
        np.sin(2 * np.pi * 2480 * t) * 0.72
        + np.sin(2 * np.pi * 4960 * t) * 0.22
        + np.sin(2 * np.pi * 1240 * t) * 0.18
    ) * env
    sig = convolve_reverb(tone, ir, wet=0.22)
    save_audio("shot_timer_beep", soft_limit(sig, drive=1.35))


def gen_range_horn():
    """US Army automated range tower horn ('CEASE FIRE' / 'COMMENCE FIRE')."""
    dur = 0.65
    n = int(SR * dur)
    t = np.arange(n) / SR
    ir = make_room_ir(0.5, decay=5.5, brightness=0.45)
    env = np.clip(t / 0.015, 0, 1) * np.clip((0.52 - t) / 0.05, 0, 1)
    # Dual-tone industrial horn
    horn = (
        np.sin(2 * np.pi * 415 * t) * 0.55
        + np.sin(2 * np.pi * 523 * t) * 0.45
        + np.sin(2 * np.pi * 830 * t) * 0.22
        + np.sin(2 * np.pi * 1046 * t) * 0.16
    ) * env
    horn = np.tanh(horn * 1.9)
    sig = convolve_reverb(horn, ir, wet=0.35)
    save_audio("range_horn", soft_limit(sig, drive=1.25))


def gen_error_buzz():
    """Sharp double warning buzz for friendly-fire or missed par time."""
    dur = 0.44
    n = int(SR * dur)
    t = np.arange(n) / SR
    env1 = np.clip(t / 0.008, 0, 1) * np.clip((0.14 - t) / 0.015, 0, 1)
    env2 = np.clip((t - 0.18) / 0.008, 0, 1) * np.clip((0.36 - t) / 0.02, 0, 1)
    env = np.maximum(env1, env2)
    buzz = (np.sin(2 * np.pi * 185 * t) + 0.55 * np.sin(2 * np.pi * 277 * t) + 0.28 * np.sin(2 * np.pi * 370 * t)) * env
    buzz = np.tanh(buzz * 1.8)
    ir = make_room_ir(0.26, decay=9.0, brightness=0.35)
    sig = convolve_reverb(buzz, ir, wet=0.22)
    save_audio("error_buzz", soft_limit(sig, drive=1.3))


def gen_countdown_tick():
    """Mechanical relay click for 3-2-1 tower countdown."""
    dur = 0.14
    n = int(SR * dur)
    t = np.arange(n) / SR
    click = bandpass_noise(n, 900, 5200) * np.exp(-t * 140) * 0.8
    body = np.sin(2 * np.pi * 780 * t) * np.exp(-t * 58) * 0.55
    save_audio("countdown_tick", soft_limit(click + body, drive=1.2))


if __name__ == "__main__":
    gen_steel_ping()
    gen_steel_knockdown()
    gen_paper_hit()
    gen_target_popup()
    gen_target_drop()
    gen_brass_clink()
    gen_shot_timer_beep()
    gen_range_horn()
    gen_error_buzz()
    gen_countdown_tick()
    print("ALL_SFX_DONE")
