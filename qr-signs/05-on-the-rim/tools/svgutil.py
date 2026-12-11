from shapely.geometry import Polygon, MultiPolygon

def d(geom, prec=3):
    """Shapely (Multi)Polygon -> SVG path data (evenodd)."""
    polys = geom.geoms if isinstance(geom, MultiPolygon) else [geom]
    out = []
    for p in polys:
        for ring in [p.exterior, *p.interiors]:
            pts = list(ring.coords)
            out.append("M" + " L".join(f"{x:.{prec}f} {y:.{prec}f}" for x, y in pts[:-1]) + "Z")
    return " ".join(out)
