"""Presentation board for v4, Always Refilled."""
import os
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); B = f"{ROOT}/build"
F = os.path.abspath(f"{ROOT}/../../../qr-signs/source/fonts"); S = os.path.abspath(f"{ROOT}/../source/Sacramento-Regular.ttf")
html = f"""<!doctype html><meta charset=utf-8><style>
@font-face{{font-family:M;src:url('file://{F}/Montserrat-600.ttf');font-weight:600}}
@font-face{{font-family:M;src:url('file://{F}/Montserrat-500.ttf');font-weight:500}}
@font-face{{font-family:I;src:url('file://{F}/Inter-400.ttf')}}
@font-face{{font-family:S;src:url('file://{S}')}}
body{{margin:0;width:2400px;background:#F3EFE6;color:#352317;font-family:I}}
.top{{display:flex;justify-content:space-between;align-items:flex-end;padding:70px 90px 0}}
h1{{font:600 30px M;letter-spacing:12px;margin:0}} h2{{font:400 130px S;margin:0;line-height:1.1}}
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
<div class="top"><div><h1>REFILL · VAN WRAP</h1><h2>always refilled.</h2></div>
<div class="idea"><b>THE IDEA</b>Our man, the REFILL line drawing, sits big on the van's own black trim, which carries on along the door as his bench.
He's sipping. Up on the roof a gooseneck kettle tips over and pours straight into his cup, so it's never empty.
All illustration in the brand's own colours and type: no photos.</div></div>
<div class="hero"><img src="mockup-A.jpg"></div>
<div class="jokes">
<div class="j"><b>THE TRIM IS HIS BENCH</b>The black rub strip on the back of the van just keeps going, and he's sitting on it, legs swinging over the door.</div>
<div class="j"><b>NEVER EMPTY</b>The kettle on the roof keeps topping him up, all the way down the side of the van.</div>
<div class="j"><b>NEED A REFILL?</b>On the back, for the car behind: he's still drinking, and the QR code takes you to therefillcafe.com.</div>
<div class="j"><b>JUST THE BRAND</b>Espresso lines on the van's white, the logo on the front doors, REFILL on the roof. Easy to read from across the street.</div></div>
<div class="row"><div><img src="mockup-B.jpg"><div class="cap">THE OTHER SIDE</div></div>
<div><img src="flat-rear.png"><div class="cap">REAR DOOR · SCAN TO ORDER</div></div>
<div><img src="flat-front.png" style="margin-bottom:160px"><div class="cap">FRONT</div></div></div>
<div class="foot">
<div class="sw"><i style="background:#352317"></i>ESPRESSO</div><div class="sw"><i style="background:#F3EFE6"></i>PLASTER (VAN WHITE)</div>
<div class="sw"><i style="background:#A39077"></i>TAUPE</div><div class="sw"><i style="background:#C89F72"></i>CREMA</div>
<div class="note">Partial wrap: line art and lettering on the white van. The man and the stream cross the sliding-door window on one-way vision film. 1:10 layouts are in REFILL-van-refilled-layouts.pdf.</div></div>
</body>"""
open(f"{B}/board.html", "w").write(html); print("board")
