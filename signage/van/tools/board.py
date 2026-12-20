"""The presentation board: both sides on the photo, the rear and front, and the idea in three lines."""
import os
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); B = f"{ROOT}/build"
F = os.path.abspath(f"{ROOT}/../../qr-signs/source/fonts"); S = f"{ROOT}/source/Sacramento-Regular.ttf"
html = f"""<!doctype html><meta charset=utf-8><style>
@font-face{{font-family:M;src:url('file://{F}/Montserrat-600.ttf');font-weight:600}}
@font-face{{font-family:M;src:url('file://{F}/Montserrat-500.ttf');font-weight:500}}
@font-face{{font-family:I;src:url('file://{F}/Inter-400.ttf')}}
@font-face{{font-family:S;src:url('file://{S}')}}
body{{margin:0;width:2400px;background:#F3EFE6;color:#352317;font-family:I}}
.top{{display:flex;justify-content:space-between;align-items:flex-end;padding:70px 90px 10px}}
h1{{font:600 30px M;letter-spacing:12px;margin:0}} h2{{font:400 118px S;margin:-14px 0 0;color:#352317}}
.idea{{max-width:880px;font-size:24px;line-height:1.55;color:#5C4A3C}} .idea b{{font:600 15px M;letter-spacing:4px;color:#A39077;display:block;margin-bottom:8px}}
.hero{{margin:0 40px;}} .hero img{{width:2320px;display:block;mix-blend-mode:multiply}}
.row{{display:grid;grid-template-columns:1.32fr .78fr .78fr;gap:34px;padding:0 90px 30px;align-items:end}}
.row img{{width:100%;display:block;mix-blend-mode:multiply}} .cap{{font:600 14px M;letter-spacing:5px;color:#A39077;margin-top:14px;text-align:center}}
.foot{{display:flex;gap:56px;align-items:center;padding:34px 90px 70px;border-top:1px solid #d9d0c1;margin:0 90px;}}
.sw{{display:flex;align-items:center;gap:14px;font:500 15px M;letter-spacing:2px}} .sw i{{width:46px;height:46px;border-radius:50%;display:block;border:1px solid #0001}}
.note{{margin-left:auto;font-size:18px;color:#7a6a5c;max-width:760px;line-height:1.5}}
</style><body>
<div class="top"><div><h1>REFILL · VAN WRAP</h1><h2>The Refill Line</h2></div>
<div class="idea"><b>THE IDEA</b>The van is a cup, and it is never empty. Espresso fills the body and sloshes back as it drives off,
so it rises up the rear like a measuring jug: shot, cortado, flat white, latte, <i>refill</i>. A giant REFILL floats half in the coffee.
Our man takes a seat on the van's own trim, legs in the espresso, coffee in hand.</div></div>
<div class="hero"><img src="mockup-A.jpg"></div>
<div class="row"><div><img src="mockup-B.jpg"><div class="cap">THE OTHER SIDE</div></div>
<div><img src="flat-rear.png"><div class="cap">REAR DOOR · YOU NEED A REFILL</div></div>
<div><img src="flat-front.png" style="margin-bottom:120px"><div class="cap">FRONT · COFFEE COMING THROUGH</div></div></div>
<div class="foot">
<div class="sw"><i style="background:#352317"></i>ESPRESSO</div><div class="sw"><i style="background:#F3EFE6"></i>PLASTER</div>
<div class="sw"><i style="background:#C89F72"></i>CREMA</div><div class="sw"><i style="background:#A39077"></i>TAUPE</div>
<div class="note">Matte cast vinyl, full wrap below the windows, glass left clear. Print layouts at 1:10 are in REFILL-van-wrap-layouts.pdf; the wrap shop measures the van and fits each panel.</div></div>
</body>"""
open(f"{B}/board.html", "w").write(html); print("board")
