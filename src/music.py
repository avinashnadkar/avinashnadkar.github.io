"""Renders assets/bells.mp3: an original, quiet winter tune played only on bells.
Run: python3 src/music.py [output.mp3] [--sleigh]   (needs numpy and ffmpeg)"""
import subprocess, sys
from pathlib import Path
import numpy as np

SR, BPM, BARS = 44100, 72, 12
BEAT = 60 / BPM
LOOP = BARS * 4 * BEAT                       # 40 seconds in one pass
N = round(LOOP * SR)
EDGE = 0.25                                  # extra on both ends, so the player can loop inside the file
rng = np.random.default_rng(24)
args = [a for a in sys.argv[1:] if a != '--sleigh']
target = Path(args[0]) if args else Path(__file__).resolve().parent.parent / 'assets' / 'bells.mp3'

dry, wet = np.zeros((N, 2)), np.zeros((N, 2))
def put(sound, at, gain, pan=0.0, send=0.5):
    """Adds a sound at a time in seconds. Tails wrap round to the start, which makes the loop seamless."""
    i = (np.arange(len(sound)) + round(at * SR)) % N
    both = sound[:, None] * np.array([np.cos((pan + 1) * np.pi / 4), np.sin((pan + 1) * np.pi / 4)]) * gain
    np.add.at(dry, i, both); np.add.at(wet, i, both * send)
def bell(midi, sec, parts, attack=.007):
    t, f = np.arange(int(sec * SR)) / SR, 440 * 2 ** ((midi - 69) / 12)
    s = sum(a * np.sin(2 * np.pi * f * r * t) * np.exp(-t * d) for r, a, d in parts if f * r < 9000)
    return s * np.sin(np.clip(t / attack, 0, 1) * np.pi / 2) ** 2 * np.clip((sec - t) / .4, 0, 1)
small = lambda m: bell(m, 4, [(1, 1, 1.3), (2, .16, 2.2), (2.76, .1, 4.5), (5.4, .02, 10)])              # struck with a soft mallet
hand = lambda m: bell(m, 6, [(1, 1, .75), (2, .22, 1.3), (3, .1, 2.2), (4.2, .03, 4)], .014)              # a large handbell
def sleigh():
    out = np.zeros(int(.5 * SR))
    for _ in range(9):
        t = np.arange(int(.35 * SR)) / SR; i = min(int(abs(rng.normal(0, .02)) * SR), len(out) - len(t))
        out[i:i + len(t)] += np.sin(2 * np.pi * rng.uniform(3600, 6800) * t) * np.exp(-t * rng.uniform(12, 24)) * np.minimum(1, t / .003)
    return out / 9

CHORDS = {'G': (55, 62, 71), 'Em': (52, 64, 67), 'C': (48, 64, 67), 'D': (50, 62, 66), 'Bm': (59, 62, 66), 'Am': (57, 64, 72)}
PLAN = 'G Em C D  G Bm C D  Em C D G'.split()
TUNE = [[(0, 83), (2, 79)], [(0, 81), (1, 79), (2, 76)], [(0, 79), (2, 84)], [(0, 81)],
        [(0, 83), (2, 86)], [(0, 83), (1, 81), (2, 78)], [(0, 79), (2, 76)], [(0, 78), (2, 81)],
        [(0, 83), (1, 79), (2, 76)], [(0, 84), (2, 79)], [(0, 81), (1, 78), (2, 74)], [(0, 79)]]
for bar, name in enumerate(PLAN):
    at, (low, mid, high) = bar * 4 * BEAT, CHORDS[name]
    put(hand(low), at, .15, 0, .6); put(hand(mid), at + .02, .07, -.3, .6)
    for n, note in enumerate((mid, high, mid + 12, high)): put(small(note), at + (n + .5) * BEAT + rng.normal(0, .008), .055, (-.5, .5)[n % 2])
    for beat, note in TUNE[bar]: put(small(note), at + beat * BEAT + rng.normal(0, .006), .17 * rng.uniform(.88, 1.05), .1, .6)
    if '--sleigh' in sys.argv:
        for beat in range(4): put(sleigh(), at + beat * BEAT, .05 if beat % 2 == 0 else .028, -.2, .4)

# A long, dark echo, like a snowy square at night, also wrapped round the loop
t = np.arange(int(3.5 * SR)) / SR; tail = np.zeros((N, 2)); tail[:len(t)] = rng.normal(size=(len(t), 2)) * (np.exp(-t * 1.9) * np.minimum(1, t / .02))[:, None]
q = np.fft.rfftfreq(N, 1 / SR)[:, None]
room = np.fft.irfft(np.fft.rfft(wet, axis=0) * np.fft.rfft(tail, axis=0) / (1 + (q / 2600) ** 2) * (q > 120), N, axis=0)
mix = dry + room * (.6 * np.sqrt((dry ** 2).mean() / (room ** 2).mean()))
mix *= .6 / np.abs(mix).max()

pad = round(EDGE * SR)
out = np.concatenate([mix[-pad:], mix, mix[:pad]]).astype('<f4').tobytes()
subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '2', '-i', '-', '-map_metadata', '-1', '-b:a', '96k', str(target)], input=out, check=True)
print(target.name, target.stat().st_size // 1024, 'KB, loop', LOOP, 's')
