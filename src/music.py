"""Renders assets/bells.mp3: an original winter tune with sleigh bells, chimes and a far-off Santa.
Run: python3 src/music.py   (needs numpy and ffmpeg)"""
import subprocess, sys
from pathlib import Path
import numpy as np

SR, BPM, BARS = 44100, 100, 16
BEAT = 60 / BPM
LOOP = BARS * 4 * BEAT                       # seconds in one pass
N = round(LOOP * SR)
EDGE = 0.25                                  # extra on both ends, so the player can loop inside the file
rng = np.random.default_rng(24)
hz = lambda midi: 440 * 2 ** ((midi - 69) / 12)

dry, wet = np.zeros((N, 2)), np.zeros((N, 2))
def put(sound, at, gain=1.0, pan=0.0, send=0.3):
    """Adds a sound at a time in seconds. Tails wrap round to the start, which makes the loop seamless."""
    i = (np.arange(len(sound)) + round(at * SR)) % N
    sides = np.array([np.cos((pan + 1) * np.pi / 4), np.sin((pan + 1) * np.pi / 4)]) * gain
    both = sound[:, None] * sides
    np.add.at(dry, i, both); np.add.at(wet, i, both * send)
def clock(sec): return np.arange(int(sec * SR)) / SR

def chime(midi, sec=2.2):                    # glockenspiel
    t, f = clock(sec), hz(midi)
    s = sum(a * np.sin(2 * np.pi * f * r * t) * np.exp(-t * d) for r, a, d in [(1, 1, 2.2), (2.76, .34, 5), (5.4, .13, 11), (2, .1, 3)] if f * r < 16000)
    return s * np.minimum(1, t / .002)
def tubular(midi, sec=5):                    # a church bell, far away
    t, f = clock(sec), hz(midi)
    return sum(a * np.sin(2 * np.pi * f * r * t + r) * np.exp(-t * d) for r, a, d in [(.5, .5, .7), (1, 1, 1), (1.19, .45, 1.4), (1.5, .4, 1.6), (2, .6, 1.8), (2.74, .25, 3), (3, .2, 3.4)]) * np.minimum(1, t / .004)
def sleigh(strong):                          # a strap of small bells: many tiny rings, not quite together
    out = np.zeros(int(.4 * SR))
    for _ in range(16 if strong else 10):
        t = clock(.3); f = rng.uniform(4300, 9800)
        ring = (np.sin(2 * np.pi * f * t) + .5 * np.sin(2 * np.pi * f * 1.41 * t)) * np.exp(-t * rng.uniform(16, 40)) * rng.uniform(.4, 1)
        i = int(abs(rng.normal(0, .014)) * SR); i = min(i, len(out) - len(ring)); out[i:i + len(ring)] += ring
    return out / 8
def strings(midi, sec):                      # a soft pad
    t = clock(sec + .9); f = hz(midi); s = 0
    for cents in (-6, 0, 7):
        g = f * 2 ** (cents / 1200)
        s = s + sum(np.sin(2 * np.pi * g * k * t + rng.uniform(0, 6.28)) / k ** 1.9 for k in range(1, 8))
    return s * np.clip(t / .5, 0, 1) * np.clip((sec + .9 - t) / .9, 0, 1) / 3
def pluck(midi, sec=.9):
    t, f = clock(sec), hz(midi)
    return sum(np.sin(2 * np.pi * f * k * t) / k ** 1.5 * np.exp(-t * (3 + k * 1.6)) for k in range(1, 7)) * np.minimum(1, t / .004)
def ho(f0, f1, sec):                         # breath, then an open round vowel, built one harmonic at a time
    t = clock(sec); k = t / sec
    f = f0 + (f1 - f0) * k ** .7 + 1.5 * np.sin(2 * np.pi * 5.5 * t); phase = 2 * np.pi * np.cumsum(f) / SR
    vowel = lambda q, k: sum(a * np.exp(-((q - (c + g * k)) / w) ** 2) for c, g, w, a in [(480, -90, 110, 1), (840, -140, 130, .6), (2350, 0, 220, .1), (3200, 0, 300, .06)]) + .02
    voice = sum(np.sin(phase * n) * vowel(f * n, k) / n ** .35 for n in range(1, 34))
    voice *= np.clip((t - .05) / .06, 0, 1) * np.clip((sec - t) / (sec * .55), 0, 1)
    air = np.fft.rfft(rng.normal(size=len(t))); q = np.fft.rfftfreq(len(t), 1 / SR)
    air = np.fft.irfft(air * (vowel(q, 0) + .15 * np.exp(-((q - 1600) / 900) ** 2)), len(t))
    return voice * .5 + air * 1.1 * np.exp(-((t - .045) / .035) ** 2)

# Four chords a line, in G
CHORDS = {'G': (43, 59, 62, 67), 'Em': (40, 59, 64, 67), 'C': (36, 60, 64, 67), 'D': (38, 57, 62, 66), 'Bm': (47, 59, 62, 66), 'Am': (45, 60, 64, 69)}
PLAN = 'G Em C D  G Bm C D  Em C G D  C Am D G'.split()
# (beat in bar, note) for each bar: a rocking, climbing tune of its own
TUNE = [[(0, 79), (1.5, 78), (2, 74), (3, 71)], [(0, 76), (1.5, 74), (2, 71)], [(0, 72), (1, 76), (2, 79), (3.5, 81)], [(0, 78), (2, 74)],
        [(0, 79), (1.5, 81), (2, 83), (3, 79)], [(0, 78), (1.5, 74), (2, 78)], [(0, 76), (1, 79), (2, 84), (3.5, 83)], [(0, 81), (2, 78), (3, 74)],
        [(0, 83), (1.5, 79), (2, 76), (3, 79)], [(0, 84), (1.5, 79), (2, 76)], [(0, 83), (1, 81), (2, 79), (3, 74)], [(0, 81), (2, 78)],
        [(0, 76), (1, 72), (2, 79), (3, 76)], [(0, 81), (1.5, 76), (2, 72)], [(0, 78), (1, 81), (2, 84), (3, 81)], [(0, 79)]]
for bar, name in enumerate(PLAN):
    at, (low, *tones) = bar * 4 * BEAT, CHORDS[name]
    for n, tone in enumerate(tones): put(strings(tone, 4 * BEAT), at, .05, (n - 1) * .6, .5)
    for beat in (0, 2): put(pluck(low if beat == 0 else low + 7), at + beat * BEAT, .2, 0, .15)
    for n in range(8): put(chime(tones[(0, 1, 2, 1)[n % 4]] + 12, 1.2), at + n * BEAT / 2, .022, .5 if n % 2 else -.5, .5)
    for beat, note in TUNE[bar]: put(chime(note), at + beat * BEAT + rng.normal(0, .004), .13, .12, .45)
    for n in range(8): put(sleigh(n % 2 == 0), at + n * BEAT / 2, (.17 if n % 2 == 0 else .085) * rng.uniform(.9, 1.1), -.25, .25)
    if bar % 4 == 0: put(tubular(55), at, .07, -.4, .8)
for when, f0, f1, sec, loud in [(0, 138, 112, .34, 1), (.43, 128, 104, .34, .95), (.88, 120, 84, .62, 1)]:
    put(ho(f0, f1, sec), 3 * 4 * BEAT + when, .4 * loud, .3, .7)     # "ho, ho, ho" from down the street

# Snowy air: a soft two-second echo, also wrapped round the loop
t = clock(2.2); tail = np.zeros((N, 2)); tail[:len(t)] = rng.normal(size=(len(t), 2)) * np.exp(-t * 3.2)[:, None]
q = np.fft.rfftfreq(N, 1 / SR)[:, None]
room = np.fft.irfft(np.fft.rfft(wet, axis=0) * np.fft.rfft(tail, axis=0) / (1 + (q / 5200) ** 2) * (q > 120), N, axis=0)
mix = dry + room * (.55 * np.sqrt((dry ** 2).mean() / (room ** 2).mean()))
mix = np.tanh(mix / np.percentile(np.abs(mix), 99.95) * .95) * .8

pad = round(EDGE * SR)
out = np.concatenate([mix[-pad:], mix, mix[:pad]]).astype('<f4').tobytes()
target = Path(__file__).resolve().parent.parent / 'assets' / 'bells.mp3'
subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '2', '-i', '-', '-map_metadata', '-1', '-b:a', '96k', str(target)], input=out, check=True)
print(target.name, target.stat().st_size // 1024, 'KB, loop', LOOP, 's', file=sys.stderr)
