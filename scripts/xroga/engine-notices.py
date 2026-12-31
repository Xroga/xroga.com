#!/usr/bin/env python3
"""Collect the licence notices that must travel with a Rust program's binary.

Usage: engine-notices.py <cargo metadata json> <output file>
Fails when a dependency is only available under the GPL or AGPL.
"""
import json
import pathlib
import re
import sys

meta = json.load(open(sys.argv[1], encoding='utf-8'))
out, blocked = [], []
for package in sorted(meta['packages'], key=lambda p: (p['name'], p['version'])):
    licence = package.get('license') or 'see licence file'
    choices = re.split(r'\s+OR\s+|/', licence)
    if all(re.search(r'\b(A?GPL)-', choice) for choice in choices):
        blocked.append(f"{package['name']} {package['version']}: {licence}")
    out.append(f"\n{'=' * 72}\n{package['name']} {package['version']} - {licence}\n{package.get('repository') or ''}\n")
    folder = pathlib.Path(package['manifest_path']).parent
    for file in sorted(folder.iterdir()):
        if file.is_file() and re.match(r'(licen[cs]e|notice|copying|copyright)', file.name, re.I):
            out.append(f"\n--- {file.name} ---\n{file.read_text(encoding='utf-8', errors='replace')}")
if blocked:
    sys.exit('GPL-only dependencies, not distributing: ' + '; '.join(blocked))
pathlib.Path(sys.argv[2]).write_text(''.join(out), encoding='utf-8')
