"""Rebuild the public address index from REB dataset 15106861 (2026-08-31)."""
import csv, hashlib, io, json, sys, urllib.request
from pathlib import Path
from collections import defaultdict

url='https://www.data.go.kr/cmm/cmm/fileDownload.do?atchFileId=FILE_000000007644006&fileDetailSn=1'
raw=Path(sys.argv[1]).read_bytes() if len(sys.argv)>1 else urllib.request.urlopen(url,timeout=180).read()
if hashlib.sha256(raw).hexdigest() != '87272863d9c2edcd69d1a5319eb5755c288f13e8d0525dafb92c10a54c3cb00d':
    raise ValueError('Unexpected REB release or incomplete download')
def digest(s):
    return hashlib.sha256(' '.join(s.split()).encode()).hexdigest()[:24] if s else ''
regions=defaultdict(list)
for row in csv.DictReader(io.StringIO(raw.decode('cp949'))):
    if row['단지종류']!='1' or not row['세대수'].isdigit() or int(row['세대수'])<=0: continue
    address=row['주소'].split()
    if len(address)<3: continue
    province=address[0]
    if province.startswith('전북'): code='전북'
    elif province.startswith('전라'): code='전'+province[2]
    elif province.startswith(('경상','충청')): code=province[0]+province[2]
    else: code=province[:2]
    area=[] if code=='세종' else address[1:2]
    if area and area[0].endswith('시') and address[2].endswith('구'): area.append(address[2])
    road=row['도로명주소'].strip()
    regions[code].append([digest(' '.join(address[1:])),digest(' '.join(area+[road])) if road else '',int(row['세대수'])])
out=Path(__file__).resolve().parents[1]/'public/households'
out.mkdir(exist_ok=True)
assert len(regions)==17, list(regions)
for name,rows in regions.items():
    (out/(name+'.json')).write_text(json.dumps(rows,ensure_ascii=False,separators=(',',':')),encoding='utf8')
print(sum(map(len,regions.values())),list(regions))
