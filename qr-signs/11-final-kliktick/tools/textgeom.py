"""Shape text with HarfBuzz and turn the glyph outlines into shapely geometry (mm, y down)."""
import uharfbuzz as hb
from fontTools.ttLib import TTFont
from fontTools.pens.basePen import BasePen
from shapely.geometry import Polygon
from shapely.ops import unary_union

class _Pen(BasePen):
    def __init__(self, gs, steps=10):
        super().__init__(gs); self.rings = []; self.cur = []; self.steps = steps
    def _moveTo(self, p): self.cur = [p]
    def _lineTo(self, p): self.cur.append(p)
    def _curveToOne(self, p1, p2, p3):
        p0 = self.cur[-1]
        for i in range(1, self.steps + 1):
            t = i / self.steps; u = 1 - t
            self.cur.append((u**3*p0[0] + 3*u*u*t*p1[0] + 3*u*t*t*p2[0] + t**3*p3[0],
                             u**3*p0[1] + 3*u*u*t*p1[1] + 3*u*t*t*p2[1] + t**3*p3[1]))
    def _closePath(self):
        if len(self.cur) > 2: self.rings.append(self.cur)
        self.cur = []
    _endPath = _closePath

def text_shape(font_path, text, height_mm, features=None, tracking=0.0):
    """Returns (geometry, info). height_mm = cap height scale reference (units_per_em -> mm via ascender)."""
    blob = hb.Blob.from_file_path(font_path); face = hb.Face(blob); font = hb.Font(face)
    buf = hb.Buffer(); buf.add_str(text); buf.guess_segment_properties()
    hb.shape(font, buf, features or {"kern": True, "liga": True, "calt": True})
    tt = TTFont(font_path); gs = tt.getGlyphSet(); order = tt.getGlyphOrder(); upm = tt["head"].unitsPerEm
    k = height_mm / upm
    x = 0; polys = []
    for info, pos in zip(buf.glyph_infos, buf.glyph_positions):
        name = order[info.codepoint]; pen = _Pen(gs); gs[name].draw(pen)
        # even-odd: build each ring, then xor them (handles counters)
        g = None
        for r in pen.rings:
            pts = [((x + pos.x_offset + px) * k, -(pos.y_offset + py) * k) for px, py in r]
            p = Polygon(pts).buffer(0)
            g = p if g is None else g.symmetric_difference(p)
        if g is not None: polys.append(g)
        x += pos.x_advance + tracking * upm
    return unary_union(polys), dict(advance_mm=(x - tracking * upm) * k)
