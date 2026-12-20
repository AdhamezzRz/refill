"""Presentation board for v3, Full of Beans."""
import os
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); B = f"{ROOT}/build"
F = os.path.abspath(f"{ROOT}/../../../qr-signs/source/fonts")
html = f"""<!doctype html><meta charset=utf-8><style>
@font-face{{font-family:M;src:url('file://{F}/Montserrat-600.ttf');font-weight:600}}
@font-face{{font-family:M;src:url('file://{F}/Montserrat-500.ttf');font-weight:500}}
@font-face{{font-family:I;src:url('file://{F}/Inter-400.ttf')}}
body{{margin:0;width:2400px;background:#F3EFE6;color:#352317;font-family:I}}
.top{{display:flex;justify-content:space-between;align-items:flex-end;padding:70px 90px 40px}}
h1{{font:600 30px M;letter-spacing:12px;margin:0}} h2{{font:600 118px M;letter-spacing:6px;margin:8px 0 0;line-height:1}}
.idea{{max-width:930px;font-size:24px;line-height:1.55;color:#5C4A3C}} .idea b{{font:600 15px M;letter-spacing:4px;color:#A39077;display:block;margin-bottom:8px}}
.hero{{padding:0 90px}} .hero img{{width:100%;display:block;border-radius:6px}}
.pair{{display:grid;grid-template-columns:1fr 1fr;gap:40px;padding:40px 90px 0}} .pair img{{width:100%;display:block}}
.cap{{font:600 14px M;letter-spacing:5px;color:#A39077;margin-top:14px;text-align:center}}
.jokes{{display:grid;grid-template-columns:repeat(4,1fr);gap:30px;padding:46px 90px 10px}}
.j{{border-top:2px solid #352317;padding-top:16px;font-size:19px;line-height:1.5;color:#5C4A3C}} .j b{{display:block;font:600 14px M;letter-spacing:4px;color:#352317;margin-bottom:6px}}
.row{{display:grid;grid-template-columns:1.25fr .6fr .95fr;gap:40px;padding:40px 90px 0;align-items:end}} .row img{{width:100%;display:block;mix-blend-mode:multiply}}
.foot{{display:flex;gap:40px;align-items:center;padding:34px 0 70px;border-top:1px solid #d9d0c1;margin:40px 90px 0;font-size:18px;color:#7a6a5c;line-height:1.5}}
</style><body>
<div class="top"><div><h1>REFILL · VAN WRAP</h1><h2>FULL OF BEANS.</h2></div>
<div class="idea"><b>THE IDEA</b>The van looks see-through and packed to the roof with roasted coffee, like a giant bean hopper on wheels.
The beans run over the body and the cargo windows (one-way film, so the driver still sees out). A REFILL coffee-bag label on the sliding door
does the talking. Origin: El Shorouk. Net weight: one van.</div></div>
<div class="hero"><img src="hf-street.jpg"><div class="cap">PARKED IN NEW CAIRO · PHOTOREAL PREVIEW MADE WITH HIGGSFIELD</div></div>
<div class="jokes">
<div class="j"><b>THE BAG LABEL</b>Like a real bag of beans: origin El Shorouk, notes chocolate · caramel · joy, net weight one van.</div>
<div class="j"><b>0% EMPTY</b>The stamp on the front door: 100% Arabica · 0% empty · freshly roasted.</div>
<div class="j"><b>CAUTION: FULL OF BEANS.</b>For the car behind: please don't tailgate, we might spill. With a QR code to order.</div>
<div class="j"><b>OUR MAN</b>He sits on the corner of the label with his coffee, on both sides and on the back.</div></div>
<div class="pair"><div><img src="mockup-A.jpg"><div class="cap">SIDE A · ON YOUR VAN</div></div><div><img src="mockup-B.jpg"><div class="cap">SIDE B</div></div></div>
<div class="row"><div><img src="hf-driving.jpg" style="mix-blend-mode:normal;border-radius:6px"><div class="cap">ON THE MOVE · PHOTOREAL PREVIEW</div></div>
<div><img src="flat-rear.png"><div class="cap">REAR DOOR</div></div><div><img src="flat-front.png" style="margin-bottom:150px"><div class="cap">FRONT</div></div></div>
<div class="foot">The two street photos are AI previews made with Higgsfield, for showing the idea; small text in them can be off. The print artwork is the exact files:
mockup-A/B, flat-rear, flat-front and the 1:10 layouts PDF. The bean photo was made with Higgsfield in 5440 × 3060 for print.</div>
</body>"""
open(f"{B}/board.html", "w").write(html); print("board")
