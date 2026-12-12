"""Run generated test artifacts in isolated, resource-limited containers.

No generated Python is executed on the host. These observations are not GenLayer
VM execution, consensus validation, or an independent security certification.
"""
import json
import argparse
import re
import shutil
import subprocess
import threading
import time
import uuid
from pathlib import Path

HARNESS = '''import ast, json, pathlib, sys, unittest
source = pathlib.Path('/work/contract.py').read_text()
tests = pathlib.Path('/work/test_contract.py').read_text()
ast.parse(source)
tree = ast.parse(tests)
declared = sum(isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)) and node.name.startswith('test_') for node in ast.walk(tree))
print(json.dumps({'syntax':'accepted','declaredTestFunctions':declared}), flush=True)
if declared == 0:
    raise RuntimeError('No declared behavior tests.')
sys.path.insert(0, '/work')
suite = unittest.defaultTestLoader.discover('/work', pattern='test_contract.py')
if suite.countTestCases() == 0:
    raise RuntimeError('No runnable unittest cases.')
result = unittest.TextTestRunner(verbosity=2).run(suite)
sys.exit(0 if result.wasSuccessful() else 1)
'''

def evaluate(contract, tests, output_root=Path('.qualification/generation-sandbox')):
    label = contract.name.removesuffix('.contract.py')
    if not re.fullmatch('[a-z0-9-]+', label):
        raise RuntimeError('Unsupported artifact name.')
    directory = (output_root / label).resolve()
    if not directory.is_relative_to(output_root.resolve()):
        raise RuntimeError('Artifact directory escaped its qualification root.')
    directory.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(contract, directory/'contract.py')
    shutil.copyfile(tests, directory/'test_contract.py')
    shutil.copyfile(Path('public/examples/shipyard_test_host.py'),directory/'shipyard_test_host.py')
    name = 'shipyard-generation-check-' + uuid.uuid4().hex
    command = ['docker','run','--rm','--name',name,'--network','none','--read-only','--cap-drop','ALL','--security-opt','no-new-privileges','--pids-limit','64','--memory','256m','--cpus','1','--user','65534:65534','--tmpfs','/tmp:rw,noexec,nosuid,size=16m','--mount',f'type=bind,source={directory},target=/work,readonly','--workdir','/work','--env','PYTHONDONTWRITEBYTECODE=1','python:3.12-bookworm','python','-I','-c',HARNESS]
    process = subprocess.Popen(command, stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
    chunks = []
    size = 0
    exceeded = threading.Event()
    def read():
        nonlocal size
        while True:
            chunk = process.stdout.read(4096)
            if not chunk: break
            size += len(chunk)
            if size <= 65536: chunks.append(chunk)
            else: exceeded.set(); break
    reader = threading.Thread(target=read, daemon=True)
    reader.start()
    started = time.monotonic()
    timed_out = False
    try:
        while process.poll() is None:
            if time.monotonic()-started > 45 or exceeded.is_set():
                timed_out = not exceeded.is_set()
                subprocess.run(['docker','rm','-f',name], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=15, check=False)
                process.kill()
                break
            time.sleep(0.1)
        process.wait(timeout=15)
        reader.join(timeout=5)
        return {'label':label,'status':'output-limit' if exceeded.is_set() else 'timeout' if timed_out else 'reported-pass' if process.returncode==0 else 'execution-failed','exitCode':process.returncode,'output':b''.join(chunks).decode('utf-8',errors='replace'),'scope':'isolated Python unittest artifacts; no GenLayer VM or consensus certification'}
    finally:
        if process.poll() is None: process.kill()
        subprocess.run(['docker','rm','-f',name], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=15, check=False)

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--artifacts',type=Path,default=Path('.qualification/generation-evaluation'))
    args=parser.parse_args()
    artifacts=args.artifacts.resolve()
    if not artifacts.is_relative_to(Path('.qualification').resolve()):raise RuntimeError('Use qualification artifacts inside the owned workspace.')
    results = []
    for source in sorted(artifacts.glob('*.contract.py')):
        tests = source.with_name(source.name.replace('.contract.py','.tests.py'))
        if tests.is_file(): results.append(evaluate(source,tests,artifacts/'sandbox'))
    (artifacts/'sandbox-results.json').write_text(json.dumps(results,indent=2),encoding='utf-8')
    print(json.dumps([{'label':result['label'],'status':result['status'],'exitCode':result['exitCode']} for result in results]))

if __name__ == '__main__': main()
