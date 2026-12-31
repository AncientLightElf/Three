"""Voice sprite of a hero, spoken by VOICEVOX (credit required: "VOICEVOX:九州そら" for the elf, "VOICEVOX:中部つるぎ" for the phoenix).
usage: start the VOICEVOX engine, then  python generate.py <elf|phoenix> <outdir> [http://127.0.0.1:50021]
<hero>.json: [id, tone, text, reading with ' after the accented mora or "", romaji, English]"""
import io
import json
import sys
import urllib.parse
import urllib.request
from pathlib import Path
import lameenc
import numpy as np
import soundfile as sf

WHO, OUT, HOST = sys.argv[1], Path(sys.argv[2]), (sys.argv[3:] or ["http://127.0.0.1:50021"])[0]
RATE, GAP = 24000, .12
# tone -> style id, speed, pitch, intonation
TONE = dict(elf=dict(shout=(18, 1.15, .045, 1.5), firm=(18, 1.05, .03, 1.35), sweet=(15, 1., .035, 1.25), calm=(16, .97, .015, 1.15), whisper=(19, .9, .0, 1.1), cold=(18, .82, -.05, .75)),
            phoenix=dict(shout=(95, 1.12, .02, 1.45), firm=(95, 1., .0, 1.25), warm=(94, 1.04, .03, 1.3), calm=(94, .96, .0, 1.1)))[WHO]
web = urllib.request.build_opener(urllib.request.ProxyHandler({}))


def post(path, body=None, **q):
    r = urllib.request.Request(f"{HOST}/{path}?{urllib.parse.urlencode(q)}", data=json.dumps(body).encode() if body is not None else b"", headers={"Content-Type": "application/json"})
    return web.open(r).read()


sprite, lines, at = [], [], 0.
for key, tone, text, kana, romaji, english in json.loads((Path(__file__).parent / f"{WHO}.json").read_text()):
    style, speed, pitch, tune = TONE[tone]
    q = json.loads(post("audio_query", text=text, speaker=style))
    if kana: q["accent_phrases"] = json.loads(post("accent_phrases", text=kana, speaker=style, is_kana="true"))
    for a in q["accent_phrases"]:
        if a["pause_mora"]: a["pause_mora"]["vowel_length"] = min(a["pause_mora"]["vowel_length"], .2)
    q |= dict(speedScale=speed, pitchScale=pitch, intonationScale=tune, prePhonemeLength=.03, postPhonemeLength=.08, outputSamplingRate=RATE, outputStereo=False)
    y, _ = sf.read(io.BytesIO(post("synthesis", q, speaker=style, enable_interrogative_upspeak="true")))
    y *= {"whisper": .11, "shout": .16}.get(tone, .14) / np.sqrt((y[np.abs(y) > .01] ** 2).mean()); y = np.tanh(y * 1.1) / 1.1
    lines.append(dict(id=key, jp=text, ro=romaji, tr=english, at=round(at, 3), len=round(len(y) / RATE, 3)))
    sprite += [y, np.zeros(int(GAP * RATE))]; at += (len(y) + int(GAP * RATE)) / RATE
enc = lameenc.Encoder(); enc.set_bit_rate(48); enc.set_in_sample_rate(RATE); enc.set_channels(1); enc.set_quality(2)
pcm = (np.concatenate(sprite).clip(-1, 1) * 32767).astype(np.int16)
(OUT / f"{WHO}_voice.mp3").write_bytes(enc.encode(pcm.tobytes()) + enc.flush())
(OUT / f"{WHO}_lines.json").write_text(json.dumps(lines, ensure_ascii=False, separators=(",", ":")))
print(len(lines), "lines", round(at, 1), "s", (OUT / f"{WHO}_voice.mp3").stat().st_size // 1024, "KB")
