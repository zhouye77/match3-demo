"""Re-render the original 32-beat loop with Python, NumPy and ffmpeg."""
# 项目发起与策划：昼夜（zhouye5277@gmail.com）
import argparse
import subprocess
import tempfile
import wave
from pathlib import Path

import numpy as np

RATE = 32000
BEAT = 0.73
# The first two voices sustain. The remaining three form broken chords.
CHORDS = [
    (50, 57, 62, 65, 69), (46, 53, 58, 62, 65),
    (53, 60, 65, 69, 72), (48, 55, 60, 64, 67),
    (50, 57, 62, 65, 69), (43, 50, 55, 58, 62),
    (46, 53, 58, 62, 65), (45, 52, 57, 64, 67),
]
MELODY = [(1,77),(3,76),(4.75,74),(7,69),(9,72),(11.5,77),(14,76),
          (17,81),(18.5,77),(20.5,74),(23,70),(25,74),(27,77),(29,76),(31,69)]

def render():
    track = np.zeros(round(RATE * 32 * BEAT))

    def note(position, midi, duration, volume, sustain=False):
        freq = 440 * 2 ** ((midi-69)/12)
        t = np.arange(round(RATE*duration)) / RATE
        attack = 0.19 if sustain else 0.013
        envelope = (1-np.exp(-t/attack))*np.exp(-t/(duration*.38))*np.minimum(1,(duration-t)/.12)
        body = np.sin(2*np.pi*freq*t)
        body += .23*np.sin(2*np.pi*freq*2*t)*np.exp(-t*2)
        body += .09*np.sin(2*np.pi*freq*3.01*t)
        for delay, gain in [(0,1),(.218,.19),(.486,.095)]:
            # Wrap reverb tails into the start so the score can repeat.
            samples = (np.arange(len(t))+round((position*BEAT+delay)*RATE)) % len(track)
            track[samples] += body*envelope*volume*gain

    for bar, chord in enumerate(CHORDS):
        for j in (0,1):
            note(bar*4+.04*j,chord[j],3.8,.065,True)
        for step, j in [(0,2),(1.5,3),(2.5,4)]:
            note(bar*4+step,chord[j],1.45,.07)
    for position, midi in MELODY:
        note(position,midi,1.65,.07)
    return np.asarray(np.tanh(track*2.2)*25600, dtype='<i2')

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output",type=Path,help="destination .m4a file")
    args = parser.parse_args()
    with tempfile.TemporaryDirectory() as temp:
        wav = Path(temp)/"soundings.wav"
        with wave.open(str(wav),"wb") as f:
            f.setparams((1,2,RATE,0,"NONE","not compressed"))
            f.writeframes(render().tobytes())
        subprocess.run(["ffmpeg","-hide_banner","-loglevel","error","-y","-i",str(wav),
                        "-c:a","aac","-b:a","66k","-movflags","+faststart",str(args.output)],check=True)

