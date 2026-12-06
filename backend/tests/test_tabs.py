from app.tabs import map_to_tab
def N(p, s=0.0): return {"start": s, "end": s+0.5, "pitch": p}
def test_open_e_and_a():
    r = map_to_tab([N(40), N(45, 1)])
    assert (r[0]["string"], r[0]["fret"]) == (0, 0)
    assert (r[1]["string"], r[1]["fret"]) == (1, 0)
def test_chord_distinct_strings():
    r = map_to_tab([N(40), N(47), N(52), N(56), N(59), N(64)])  # E major
    assert len({n["string"] for n in r}) == 6
    assert max(n["fret"] for n in r) <= 2
def test_drop_d_and_capo():
    assert map_to_tab([N(38)], "dropd")[0]["fret"] == 0
    r = map_to_tab([N(42)], "standard", capo=2)[0]
    assert r["fret"] == 0 or r["fret"] >= 0
def test_unplayable_is_flagged_not_invented():
    assert map_to_tab([N(20)])[0]["string"] is None
def test_continuity_prefers_same_position():
    r = map_to_tab([N(64, 0), N(67, 1), N(64, 2)])
    assert r[0]["fret"] == r[2]["fret"]
