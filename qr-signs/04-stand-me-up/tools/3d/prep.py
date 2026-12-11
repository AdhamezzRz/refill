"""Write scene.json (part outlines in mm) and copy one table's face PNGs next to scene.html.
Usage: python3 tools/3d/prep.py [table]   (default: the config's sample table; run build + render first)"""
import json, os, sys, shutil
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(os.path.dirname(HERE))
sys.path.insert(0, os.path.dirname(HERE)); import geom as g
CFG = json.load(open(f"{ROOT}/config.json")); table = (sys.argv[1:] or [CFG["sample"]])[0]
P = g.parts(); M = json.load(open(f"{ROOT}/build/_manifest.json"))
poly = lambda p: dict(ext=[[round(x, 3), round(y, 3)] for x, y in p.exterior.coords],
                      holes=[[[round(x, 3), round(y, 3)] for x, y in r.coords] for r in p.interiors])
jobs = {j["name"]: dict(x0=j["x0"], y0=j["y0"], w=j["w_mm"], h=j["h_mm"]) for j in M["jobs"] if f"/table-{table}/" in j["html"]}
json.dump(dict(parts={k: poly(P[k]) for k in ["front", "backing", "figure", "lid", "base_top", "base"]},
               plinth=P["info"]["plinth"], lid_x0=P["lid_x0"], plate_y0=P["plate_y0"], stand_x=P["stand_x"],
               fig_xy=[g.FIG_X, g.FIG_Y], jobs=jobs, W=g.W, H=g.H, BASE_W=g.BASE_W, BASE_D=g.BASE_D),
          open(f"{HERE}/scene.json", "w"))
for n in jobs: shutil.copy(f"{ROOT}/build/tables/table-{table}/png/{n}.png", HERE)
print("table", table, "ready:", ", ".join(jobs))
