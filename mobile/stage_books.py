"""Stage matching, locally supplied textbooks for a private Android build."""
import ast
import json
import hashlib
import os
from pathlib import Path
import re
import shutil

ROOT = Path(__file__).resolve().parents[1]


def regular(path):
    return (not any(p.is_symlink() for p in (path, *path.parents))
            and path.is_file() and path.stat().st_nlink == 1)


def mapping():
    # Parse only the literal path table. Do not run the script or use environment paths.
    src = ROOT / 'tools' / 'pdf_paths.py'
    if not regular(src):
        return {}
    nodes = ast.walk(ast.parse(src.read_text(encoding='utf8')))
    for node in nodes:
        if isinstance(node, ast.Dict) and len(node.keys) > 5:
            data = ast.literal_eval(node)
            if all(isinstance(v, tuple) and len(v) == 3 and
                   all(isinstance(x, str) and x not in ('', '.', '..') and '/' not in x and '\\' not in x for x in v)
                   for v in data.values()):
                return data
    return {}


def known_files(source):
    # Match only previously verified editions by content, never by a fuzzy title.
    registry = json.loads((ROOT / 'mobile/verified-editions.json').read_text())
    result = {}
    for directory, folders, names in os.walk(source, followlinks=False):
        folders[:] = [d for d in folders if not d.startswith('.') and not (Path(directory) / d).is_symlink()]
        for name in names:
            f = Path(directory) / name
            if name.startswith('.') or f.suffix.lower() != '.pdf' or not regular(f):
                continue
            candidates = [k for k, v in registry.items() if v['bytes'] == f.stat().st_size]
            if candidates:
                sha = hashlib.sha256(f.read_bytes()).hexdigest()
                for key in candidates:
                    if registry[key]['sha256'] == sha:
                        result.setdefault(key, f)
    return result


def stage(source, out):
    if any(p.is_symlink() for p in (source, *source.parents, out, *out.parents)):
        raise ValueError('Use regular directories without symbolic links')
    books = json.loads((ROOT / 'src/content/books.json').read_text(encoding='utf8'))
    table = mapping()
    aliases = known_files(source)
    count = 0
    for key in books:
        if not re.fullmatch('[a-zA-Z0-9_-]+', key):
            raise ValueError('Unexpected book id')
        file = key + '.pdf'
        candidates = [source / file]
        if key in table:
            a, b, c = table[key]
            candidates.append(source / a / b / (c + '.pdf'))
        found = [f for f in candidates if regular(f)]
        if not found and key in aliases:
            found.append(aliases[key])
        if not found:
            continue
        if len(found) != 1:
            raise ValueError('Multiple matches for ' + key)
        path = found[0]
        with path.open('rb') as fp:
            if fp.read(5) != b'%PDF-':
                raise ValueError('Invalid PDF header for ' + key)
        out.mkdir(exist_ok=True, parents=True)
        target = out / file
        if target.exists() or target.is_symlink():
            if not regular(target) or not identical(path, target):
                raise ValueError('Conflicting staged copy for ' + key)
        else:
            with path.open('rb') as src, target.open('xb') as dst:
                shutil.copyfileobj(src, dst)
        count += 1
    print('Matched local textbooks:', count, '/', len(books))


def identical(a, b):
    if a.stat().st_size != b.stat().st_size:
        return False
    with a.open('rb') as left, b.open('rb') as right:
        for block in iter(lambda: left.read(1024 * 1024), b''):
            if block != right.read(len(block)):
                return False
    return True


if __name__ == '__main__':
    stage(ROOT / 'pdf', ROOT / 'mobile/.content/textbooks')
