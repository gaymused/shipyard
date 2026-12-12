"""Package UTF-8 Python sources in the executor 0.4 canonical STORE ZIP layout.

Usage: python scripts/package-contract.py SOURCE_DIRECTORY OUTPUT.zip
The source directory must contain __init__.py. The runner is pinned from the
repository's reviewed manifest. This reads files and writes a ZIP; it never runs
Python source, contacts a network, signs, or deploys a contract.
"""
import argparse
import json
from pathlib import Path
import re
import zipfile

MAX_BYTES=524_288
MAX_FILE_BYTES=262_144
MAX_FILES=64

def build(directory:Path, output:Path):
    root=directory.resolve(strict=True)
    if not root.is_dir() or not (root/'__init__.py').is_file():
        raise ValueError('Choose a source directory containing __init__.py.')
    manifest_source=(Path(__file__).resolve().parents[1]/'lib/genlayer/runners.ts').read_text()
    current=re.search(r"'executor-0\.4':\s*\{(.*?)\n\s*\},",manifest_source,re.S)
    runner=re.search(r"multi:\s*'([0-9a-z]{52})'",current[1] if current else '')
    if not runner:raise ValueError('The reviewed multi-file runner was not found.')
    entries=[('runner.json',json.dumps({'Depends':'py-genlayer-multi:'+runner[1]},separators=(',',':')).encode())]
    for path in sorted(root.rglob('*')):
        relative=path.relative_to(root)
        if any(part in ['__pycache__','.git','.venv','node_modules'] for part in relative.parts):continue
        if path.is_symlink():raise ValueError('Package sources must not contain symbolic links.')
        if not path.is_file():continue
        name='contract/'+relative.as_posix()
        if path.suffix not in ['.py','.json','.txt','.md'] or len(name)>180 or any(ord(c)<32 or ord(c)>126 for c in name):
            raise ValueError('Use bounded printable ASCII Python/text paths only.')
        data=path.read_bytes()
        data.decode('utf-8',errors='strict')
        if len(data)>MAX_FILE_BYTES:raise ValueError('A source file exceeds 256 KiB.')
        entries.append((name,data))
    if len(entries)>MAX_FILES:raise ValueError('A package supports at most 64 files including its manifest.')
    predicted=22+sum(76+2*len(name.encode('ascii'))+len(data) for name,data in entries)
    if predicted>MAX_BYTES:raise ValueError('The full ZIP would exceed 512 KiB.')
    output=output.resolve()
    if output.exists():raise FileExistsError('Choose a new output path; existing files are not overwritten.')
    output.parent.mkdir(parents=True,exist_ok=True)
    with zipfile.ZipFile(output,'x',compression=zipfile.ZIP_STORED,allowZip64=False) as archive:
        for name,data in sorted(entries):
            info=zipfile.ZipInfo(name,date_time=(1980,1,1,0,0,0))
            info.create_system=3
            info.create_version=20
            info.extract_version=20
            info.external_attr=0o100644<<16
            archive.writestr(info,data,compress_type=zipfile.ZIP_STORED)
    print(json.dumps({'files':len(entries),'bytes':output.stat().st_size,'runner':'py-genlayer-multi:'+runner[1]}))

if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source',type=Path)
    parser.add_argument('output',type=Path)
    args=parser.parse_args()
    build(args.source,args.output)
