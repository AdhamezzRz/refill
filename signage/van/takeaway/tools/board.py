"""Presentation board for v2, The Takeaway."""
import os
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); B = f"{ROOT}/build"
F = os.path.abspath(f"{ROOT}/../../../qr-signs/source/fonts"); M = os.path.abspath(f"{ROOT}/../source/PermanentMarker-Regular.ttf")
html = f"""<!doctype html><meta charset=utf-8><style>
@font-face{{font-family:M;src:url('file://{F}/Montserrat-600.ttf');font-weight:600}}
@font-face{{font-family:M;src:url('file://{F}/Montserrat-500.ttf');font-weight:500}}
@font-face{{font-family:I;src:url('file://{F}/Inter-400.ttf')}}
@font-face{{font-family:K;src:url('file://{M}')}}
body{{margin:0;width:2400px;background:#F3EFE6;color:#352317;font-family:I}}
.top{{display:flex;justify-content:space-between;align-items:flex-end;padding:70px 90px 0}}
h1{{font:600 30px M;letter-spacing:12px;margin:0}} h2{{font:400 104px K;margin:6px 0 0;transform:rotate(-2deg);transform-origin:left}}
.idea{{max-width:900px;font-size:24px;line-height:1.55;color:#5C4A3C}} .idea b{{font:600 15px M;letter-spacing:4px;color:#A39077;display:block;margin-bottom:8px}}
.hero img{{width:2320px;display:block;margin:0 40px;mix-blend-mode:multiply}}
.row{{display:grid;grid-template-columns:1.3fr .72fr .9fr;gap:40px;padding:0 90px 20px;align-items:end}}
.row img{{width:100%;display:block;mix-blend-mode:multiply}} .cap{{font:600 14px M;letter-spacing:5px;color:#A39077;margin-top:14px;text-align:center}}
.jokes{{display:grid;grid-template-columns:repeat(4,1fr);gap:30px;padding:30px 90px 10px}}
.j{{border-top:2px solid #352317;padding-top:16px;font-size:19px;line-height:1.5;color:#5C4A3C}} .j b{{display:block;font:600 14px M;letter-spacing:4px;color:#352317;margin-bottom:6px}}
.foot{{display:flex;gap:50px;align-items:center;padding:34px 0 70px;border-top:1px solid #d9d0c1;margin:30px 90px 0}}
.sw{{display:flex;align-items:center;gap:14px;font:500 15px M;letter-spacing:2px}} .sw i{{width:46px;height:46px;border-radius:50%;display:block;border:1px solid #0001}}
.note{{margin-left:auto;font-size:18px;color:#7a6a5c;max-width:820px;line-height:1.5}}
</style><body>
<div class="top"><div><h1>REFILL · VAN WRAP</h1><h2>the takeaway</h2></div>
<div class="idea"><b>THE IDEA</b>The van is a REFILL takeaway cup. Its white paint is the cup, the high roof is the lid,
and a kraft sleeve wraps the middle, with the van's own black trim as its top edge. Our man sits on the sleeve, coffee in hand.
Little vinyl, one big readable word, and a few jokes for people who look twice.</div></div>
<div class="hero"><img src="mockup-A.jpg"></div>
<div class="jokes">
<div class="j"><b>THE TICK-BOXES</b>Like on a real cup: espresso, cortado, flat white… and REFILL, ticked and circled in marker.</div>
<div class="j"><b>FOR YOU ♡</b>The barista's scribble on the front door, as if the van were somebody's order.</div>
<div class="j"><b>TOO CLOSE? YOU'LL SPILL IT.</b>For the car behind. The cup's own warning is underneath: careful, contents hot.</div>
<div class="j"><b>READ IT IN YOUR MIRROR</b>COFFEE COMING THROUGH is written backwards on the front, like an ambulance, so it reads right in the mirror of the car ahead.</div></div>
<div class="row"><div><img src="mockup-B.jpg"><div class="cap">THE OTHER SIDE</div></div>
<div><img src="flat-rear.png"><div class="cap">REAR DOOR · SCAN TO ORDER</div></div>
<div><img src="flat-front.png" style="margin-bottom:160px"><div class="cap">FRONT · BACKWARDS ON PURPOSE</div></div></div>
<div class="foot">
<div class="sw"><i style="background:#352317"></i>ESPRESSO LID</div><div class="sw"><i style="background:#F3EFE6"></i>THE CUP (VAN WHITE)</div>
<div class="sw"><i style="background:#C49A6C"></i>KRAFT SLEEVE</div>
<div class="note">Partial wrap: only the lid, the sleeve band and a few small decals are printed, so it costs less and fits faster. 1:10 layouts are in REFILL-van-takeaway-layouts.pdf.</div></div>
</body>"""
open(f"{B}/board.html", "w").write(html); print("board")
