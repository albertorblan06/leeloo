"""Dump D and layout(D) from hardware/enclosure/build_enclosure.py to presentation/layout.json.

The script imports adsk (Fusion only), so a stub module stands in for it: only D and the
pure-math layout() are used, which keeps the 3D slide on the same numbers as the CAD.
Run from anywhere: python3 presentation/tools/dump_layout.py
"""
import json
import sys
import types
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
SCRIPT = ROOT / "hardware" / "enclosure" / "build_enclosure.py"
OUT = ROOT / "presentation" / "layout.json"

REQUIRED_D = ["pcb_w", "pcb_h", "pcb_t", "oled_y", "oled_z", "esp_w", "esp_y0", "esp_len", "case_w"]
REQUIRED_L = ["hw", "length", "y_top_out", "y_bot_out", "z_rim", "z_cell0", "z_cell1", "z_in", "z_cov0",
              "cell_x0", "cell_x1", "cell_y1", "bst_x0", "bst_x1", "bst_y0", "bst_y1",
              "tp_x0", "tp_x1", "tp_y0", "tp_y1", "tp_zc", "posts"]


class _Stub(types.ModuleType):
    # Any attribute (adsk.core.Point3D.create, adsk.fusion.FeatureOperations.NewBodyFeatureOperation, ...) resolves to another stub.
    def __getattr__(self, name):
        if name.startswith("__"):
            raise AttributeError(name)
        child = _Stub(f"{self.__name__}.{name}")
        setattr(self, name, child)
        return child

    def __call__(self, *a, **k):
        return _Stub("call")


def main():
    for name in ("adsk", "adsk.core", "adsk.fusion"):
        sys.modules[name] = _Stub(name)
    ns = {"__name__": "build_enclosure_dump"}
    exec(compile(SCRIPT.read_text(), str(SCRIPT), "exec"), ns)
    d = ns["D"]
    lay = ns["layout"](d)  # raises AssertionError if the CAD layout no longer fits
    for key in REQUIRED_D:
        assert key in d, f"D is missing {key}"
    for key in REQUIRED_L:
        assert key in lay, f"layout() is missing {key}"
    out = {"D": {k: v for k, v in d.items() if isinstance(v, (int, float, list, tuple))}, "L": lay}
    OUT.write_text(json.dumps(out, indent=1, default=list))
    print("wrote", OUT, "length", round(lay["length"], 2), "hw*2", round(lay["hw"] * 2, 2))


if __name__ == "__main__":
    main()
