"""Write scene.json (outlines in mm) and copy one table's face PNGs next to scene.html.
Usage: python3 tools/3d/prep.py [table]   (run build + render first)"""
import json, os, sys, shutil
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(os.path.dirname(HERE))
sys.path.insert(0, os.path.dirname(HERE)); import geom as g
CFG = json.load(open(f"{ROOT}/config.json")); table = (sys.argv[1:] or [CFG["sample"]])[0]
P = g.parts(); M = json.load(open(f"{ROOT}/build/_manifest.json"))
poly = lambda p: dict(ext=[[round(x, 3), round(y, 3)] for x, y in p.exterior.coords],
                      holes=[[[round(x, 3), round(y, 3)] for x, y in r.coords] for r in p.interiors])
jobs = {j["name"]: dict(x0=j["x0"], y0=j["y0"], w=j["w_mm"], h=j["h_mm"]) for j in M["jobs"] if f"/table-{table}/" in j["html"]}
a, b = P["plate"].bounds, P["B"].bounds
json.dump(dict(A=poly(P["plate"]), B=poly(P["B"]), jobs=jobs, cx=g.R, yf=P["y_floor"], W=a[0] + a[2],
               bcx=(b[0] + b[2]) / 2, bf=b[3]), open(f"{HERE}/scene.json", "w"))
for n in jobs: shutil.copy(f"{ROOT}/build/tables/table-{table}/png/{n}.png", HERE)
print("table", table, "ready:", ", ".join(jobs))
