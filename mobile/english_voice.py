"""Generate local English audio with macOS say. Does not execute generated lesson modules."""
import argparse
import concurrent.futures
import hashlib
import json
import math
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile
import wave
from array import array

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'mobile' / '.content' / 'english'
RATE = 22050
DECODER = json.JSONDecoder()
VOICE = 'Samantha'
SPEED = 147


def read_data(lesson):
    if not re.fullmatch(r'[a-zA-Z0-9_-]+', lesson):
        raise ValueError('Invalid lesson identifier')
    path = ROOT / 'src/lessons' / (lesson + '.js')
    if path.is_symlink() or path.resolve().parent != ROOT / 'src/lessons':
        raise ValueError('Unexpected lesson path')
    source = path.read_bytes()
    text = source.decode('utf8')

    def field(name):
        match = re.search(r'\b(?:const|let)\s+' + name + r'\s*=\s*', text)
        return DECODER.raw_decode(text[match.end():])[0]

    block = text.split('const PARA_DATA = {', 1)[1].split('\n};', 1)[0]
    paragraphs = {key: DECODER.raw_decode(raw)[0] for key, raw in
                  re.findall(r'^\s*(p\d+):\s*(\{.+)', block, re.M)}
    if lesson == 'u7stage':
        paragraphs['p5'] = dict(field('WORDS'), sent=field('SENT'), file='p5.m4a')
    index = field('WAUD')
    if not paragraphs or index.keys() != paragraphs.keys():
        raise ValueError('Incomplete pronunciation index: ' + lesson)
    for key, para in paragraphs.items():
        if para['file'] != key + '.m4a' or not index[key]:
            raise ValueError('Unexpected lesson asset')
        if [i for a, b in para['sent'] for i in range(a, b + 1)] != list(range(len(para['words']))):
            raise ValueError('Sentence range mismatch')
    return hashlib.sha256(source).hexdigest(), paragraphs, index


def speech(text):
    text = re.sub(r'\s+', ' ', text.replace('’', "'").replace('—', ', ').replace('–', ' ')).strip()
    text = re.sub(r'\s+([.,;:!?])', r'\1', text)
    if not re.search(r'[a-zA-Z0-9]', text) or re.search(r'\[\[|\]\]|://|\x00', text):
        raise ValueError('Invalid speech input')
    return text


def sentence(para, a, b):
    return speech(' '.join(w['w'] for w in para['words'][a:b+1]))


def pcm(path):
    with wave.open(str(path), 'rb') as inp:
        if inp.getparams()[:3] != (1, 2, RATE):
            raise ValueError('Unexpected voice sample format')
        result = array('h', inp.readframes(inp.getnframes()))
    if not result or max(result) < 150:
        raise ValueError('No speech signal')
    return result


def utterance(text):
    key = hashlib.sha256((VOICE + ':' + str(SPEED) + ':' + text).encode()).hexdigest()
    path = OUT.parent / 'voice-cache' / (key + '.wav')
    if path.is_symlink():
        raise ValueError('Unexpected local cache link')
    if not path.is_file():
        with tempfile.TemporaryDirectory(dir=str(path.parent)) as work:
            dest = Path(work) / 'speech.wav'
            # Text stays on stdin. Only the system voice writes a temporary file.
            for retry in range(3):
                try:
                    subprocess.run(['/usr/bin/say', '-v', VOICE, '-r', str(SPEED), '-o', str(dest),
                                    '--data-format=LEI16@22050', '-f', '-'],
                                   input=text.encode('utf8'), stdout=subprocess.DEVNULL,
                                   stderr=subprocess.DEVNULL, timeout=40, check=True)
                    pcm(dest)
                    dest.replace(path)
                    break
                except (subprocess.SubprocessError, wave.Error, ValueError, EOFError):
                    if retry == 2:
                        raise RuntimeError('System voice failed for item ' + key[:10]) from None
                    dest.unlink(missing_ok=True)
    return path


def trim(path):
    samples = pcm(path)
    limit = max(90, max(samples)//150)
    start = next(i for i, s in enumerate(samples) if abs(s) >= limit)
    last = next(i for i, s in enumerate(reversed(samples)) if abs(s) >= limit)
    return samples[max(0, start - int(.025*RATE)):min(len(samples), len(samples)-last+int(.05*RATE))].tobytes()


def silence(seconds):
    return bytes(round(seconds * RATE) * 2)


def emit(path, data):
    if path.is_symlink():
        raise ValueError('Refusing to write to link')
    with wave.open(str(path), 'wb') as wav:
        wav.setparams((1, 2, RATE, 0, 'NONE', 'NONE'))
        wav.writeframes(data)
    return round(len(data)/(RATE*2), 4)


def create_lesson(name, lesson, cache):
    digest, paragraphs, words = lesson
    dest = OUT / name
    dest.mkdir(exist_ok=True)
    if dest.is_symlink():
        raise ValueError('Unexpected audio folder link')
    result = {'source': digest, 'timings': {}, 'wordAudio': {}, 'durations': {}}
    for key, para in paragraphs.items():
        raw = bytearray(silence(.12))
        timing = []
        for a, b in para['sent']:
            wave_data = trim(cache[sentence(para, a, b)])
            start = len(raw) / (2*RATE)
            span = len(wave_data) / (2*RATE)
            raw += wave_data
            # Anchor every sentence to its measured duration. Rescale the lesson's
            # existing per-word alignment within that sentence, repairing empty spans.
            ws = para['words'][a:b+1]
            lo, hi = ws[0]['s'], ws[-1]['e']
            last = 0
            for j, w in enumerate(ws):
                def pos(t):
                    return (t - lo)/(hi - lo) if hi > lo else j / len(ws)
                s = max(last, min(span - .003 * (len(ws)-j), span*pos(w['s'])))
                e = min(span - .003*(len(ws)-j-1), max(s+.003, span*pos(w['e'])))
                if j + 1 == len(ws):
                    e = span
                timing.append([round(start+s, 4), round(start+e, 4)])
                last = e
            raw += silence(.45 if b == len(para['words'])-1 else .32)
        result['timings'][key] = timing
        result['durations'][key] = emit(dest / (key + '.wav'), raw)
        offsets = {}
        raw = bytearray(silence(.12))
        for word in words[key]:
            sound = trim(cache[speech(word)])
            start = len(raw)/(2*RATE)
            raw += sound
            offsets[word] = [round(start, 4), round(len(raw)/(2*RATE), 4)]
            raw += silence(.35)
        result['wordAudio'][key] = offsets
        result['durations']['words_'+key] = emit(dest / ('words_'+key+'.wav'), raw)
    return result


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--jobs', type=int, default=5)
    opts = parser.parse_args()
    if sys.byteorder != 'little' or not Path('/usr/bin/say').is_file():
        raise SystemExit('Requires macOS with a locally available Samantha voice')
    js = '''import {visibleBooks,lessonsOf} from "./tools/release-books.mjs";
    console.log(JSON.stringify(visibleBooks.filter(b=>b.id.startsWith("yingyu-")).flatMap(lessonsOf)));'''
    ids = json.loads(subprocess.check_output(['node', '--input-type=module', '-e', js], cwd=ROOT))
    catalog = {name:read_data(name) for name in ids}
    targets = set()
    for _, paras, words in catalog.values():
        for key, para in paras.items():
            targets.update(sentence(para,a,b) for a,b in para['sent'])
            targets.update(speech(t) for t in words[key])
    if not targets:
        raise ValueError('No eligible audio found')
    cache = {}
    for d in [OUT.parent, OUT, OUT.parent/'voice-cache']:
        if d.is_symlink():
            raise ValueError('No symlinks allowed in output')
        d.mkdir(exist_ok=True)
    print('plan',len(ids),'lessons',len(targets),'unique speech clips',flush=True)
    with concurrent.futures.ThreadPoolExecutor(max_workers=min(max(opts.jobs,1),8)) as pool:
        futures = {pool.submit(utterance,t):t for t in sorted(targets)}
        for n, f in enumerate(concurrent.futures.as_completed(futures),1):
            cache[futures[f]] = f.result()
            if n % 200 == 0:
                print('synthesized',n,flush=True)
    manifest = {name:create_lesson(name, lesson, cache) for name, lesson in catalog.items()}
    temp = OUT/'index.json.tmp'
    if temp.is_symlink():
        raise ValueError('No link allowed')
    temp.write_text(json.dumps(manifest,separators=(',',':'),ensure_ascii=False), encoding='utf8')
    temp.replace(OUT/'index.json')
    print('completed',sum(len(v['durations']) for v in manifest.values()),'tracks',flush=True)


if __name__=='__main__':
    main()
