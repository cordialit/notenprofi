"""Aufruf: python3 tests/check.py private/export.musicxml"""
from fractions import Fraction
from pathlib import Path
import sys
import xml.etree.ElementTree as ET

root = ET.parse(Path(sys.argv[1])).getroot()
for element in root.iter():
    element.tag = element.tag.split('}')[-1]
opening = 'G2 G2 D3 D3 E3 E3 D3 C3 C3 B2 B2 A2 A2 G2'
middle = 'D3 D3 C3 C3 B2 B2 A2'
expected = list(zip((opening+' '+middle+' '+middle+' '+opening).split(), ([1]*6+[2])*6))
for part in root.findall('part'):
    voices = {}
    divisions = 1
    for bar in part.findall('measure'):
        divisions = int(bar.findtext('attributes/divisions', str(divisions)))
        for note in bar.findall('note'):
            if note.find('grace') is not None:
                continue
            key = note.findtext('staff','1'), note.findtext('voice','1')
            pitch = note.find('pitch')
            name = 'Pause' if pitch is None else pitch.findtext('step') + {'0':'','1':'#','-1':'b'}.get(pitch.findtext('alter','0'),'?') + pitch.findtext('octave')
            voices.setdefault(key, []).append((name,Fraction(note.findtext('duration','0'))/divisions))
    for key, notes in voices.items():
        matches = sum(a == b for a,b in zip(notes,expected))
        print(part.get('id'),key,len(notes),'Ereignisse',matches,'von 42 positionsgleich',notes[:2])
