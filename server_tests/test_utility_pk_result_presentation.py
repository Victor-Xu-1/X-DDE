"""Exercise the PK display with the existing CSV integration measurement fixture."""

import json
from math import exp
from pathlib import Path
from urllib.request import urlopen

import pytest
from playwright.sync_api import expect, sync_playwright

from server_tests.browser_platform import platform

JOB_ID = "23da3dd9-480c-4ac1-a911-fcea760c2a34"


@pytest.mark.parametrize(("width", "theme"), [(1440, "warm"), (540, "dark")])
def test_mouse_pk_rendering_preserves_csv_measurements(tmp_path, monkeypatch, width, theme):
    monkeypatch.setenv("WB_HOME", str(tmp_path))
    state = tmp_path / "state"
    evidence = Path("outputs/utility-result-desktop") / f"pk-{width}"
    evidence.mkdir(parents=True, exist_ok=True)
    with platform(state, evidence / "server.log") as base, sync_playwright() as driver:
        info = fetch_pk_example(base)
        browser = driver.chromium.launch(channel="chrome")
        page = browser.new_page(viewport={"width": width, "height": 850})
        page.add_init_script(f"localStorage.setItem('x-dde-theme', '{theme}');")
        writes = []

        def preserve_runtime(route):
            request = route.request
            if request.method not in {"GET", "HEAD"}:
                writes.append(request.url)
                route.abort()
            elif request.url == f"{base}/api/examples/protac.pk":
                route.fulfill(json=info)
            elif request.url == f"{base}/api/jobs/{JOB_ID}":
                route.fulfill(json=job())
            elif request.url == f"{base}/api/jobs/{JOB_ID}/result":
                route.fulfill(json={"rows": records()})
            else:
                route.continue_()

        page.route("**/api/**", preserve_runtime)
        page.goto(f"{base}/#view=utilities")
        page.get_by_role("button", name="Mouse pharmacokinetics", exact=True).click()
        page.get_by_role("button", name="Example results", exact=True).click()
        result = page.get_by_role("region", name="Mouse PK results", exact=True)
        f = result.get_by_role("region", name="Oral bioavailability", exact=True)
        expect(f).to_contain_text("23%")
        expect(f).to_contain_text("Imported measurement")
        expect(result.get_by_role("table", name="Mouse PK endpoints")).to_be_visible()
        expect(result.locator("tr[data-pk-endpoint]")).to_have_count(10)
        expect(result.locator('[data-pk-endpoint="po_f_pct"] td')).to_have_text(["—", "23"])
        expect(result.locator('[data-pk-endpoint="iv_cl_l_h_kg"] td')).to_have_text(["1.2", "—"])
        expect(result.get_by_role("link", name="Download CSV")).to_have_attribute(
            "href", f"/api/jobs/{JOB_ID}/download?name=predictions.csv",
        )
        page.screenshot(path=evidence / "endpoints.png", full_page=True)
        result.get_by_role("tab", name="Concentration–time").click()
        iv = result.get_by_role("region", name="IV · 1 mg/kg", exact=True)
        po = result.get_by_role("region", name="PO · 10 mg/kg", exact=True)
        inspect_samples(iv, [0.5, 3], [120, 32], [0, 30])
        inspect_samples(po, [1, 3], [27, 20], [0, 40])
        iv_box, po_box = iv.bounding_box(), po.bounding_box()
        if width == 1440:
            assert po_box["x"] >= iv_box["x"] + iv_box["width"] - 1
        else:
            assert po_box["y"] >= iv_box["y"] + iv_box["height"] - 1
        iv.get_by_text("View sampled concentrations", exact=True).click()
        expect(iv.get_by_role("table")).to_be_visible()
        expect(po.get_by_role("table")).to_be_hidden()
        page.screenshot(path=evidence / "curves.png", full_page=True)

        record = result.get_by_role("combobox", name="Molecule record")
        record.select_option("1")
        expect(f).to_contain_text("0%")
        result.get_by_role("tab", name="Concentration–time").click()
        inspect_samples(iv, [35], [0], [0, 35])
        expect(po).to_contain_text("Time window 0–24 h")
        expect(po.locator(".js-plotly-plot")).to_have_count(0)
        record.select_option("2")
        expect(f).to_contain_text("No measured value")
        result.get_by_role("tab", name="Concentration–time").click()
        expect(iv).to_contain_text("Time window 0–24 h")
        expect(po).to_contain_text("No observed concentrations for this route")
        expect(result.locator(".js-plotly-plot")).to_have_count(0)
        record.select_option("3")
        result.get_by_role("tab", name="Concentration–time").click()
        validate_fit(iv, "IV")
        validate_fit(po, "PO")
        expect(po).to_contain_text("Fitted F")
        page.screenshot(path=evidence / "fitted-curves.png", full_page=True)
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth + 1")
        assert not writes
        browser.close()


def inspect_samples(route, hours, concentrations, time_range):
    plot = route.locator(".js-plotly-plot")
    expect(plot.locator(".scatterlayer .trace")).to_have_count(1, timeout=45000)
    assert plot.evaluate(
        "node => node.data.map(s => [s.x, s.y, s.mode])"
    ) == [[hours, concentrations, "markers"]]
    assert plot.evaluate("node => node.layout.xaxis.range") == time_range


def validate_fit(region, route):
    plot = region.locator(".js-plotly-plot")
    expect(plot.locator(".scatterlayer .trace")).to_have_count(3, timeout=45000)
    observed, fit, extrapolated = plot.evaluate("node => node.data")
    assert observed["mode"] == "markers"
    assert fit["line"]["dash"] == "solid" and len(fit["x"]) == 161
    assert extrapolated["line"]["dash"] == "dot"
    assert extrapolated["x"][0] == observed["x"][-1] == fit["x"][-1] == 24
    assert extrapolated["x"][-1] == (30 if route == "IV" else 40)
    assert extrapolated["y"][0] == fit["y"][-1]
    model = fit["y"]
    if route == "IV":
        assert model[0] > model[len(model) // 4] > model[-1]
    else:
        assert model[0] == 0 and max(model) > max(model[0], model[-1])


def reference_profiles():
    """Analytical test data with independently specified rates and F."""
    times = (0.083, 0.25, 0.5, 1, 2, 4, 8, 12, 24)
    components = ((450, 2.8), (90, 0.18))
    ka = 0.09
    return {
        "IV": [[time, sum(c * exp(-k * time) for c, k in components)] for time in times],
        "PO": [
            [time, sum(
                0.30 * 10 * c * ka * (exp(-k * time) - exp(-ka * time)) / (ka - k)
                for c, k in components
            )]
            for time in times
        ],
    }


def fetch_pk_example(base):
    with urlopen(base + "/api/examples/protac.pk", timeout=10) as response:
        info = json.load(response)
    return {**info, "pin": {"job_id": JOB_ID, "supporting_evidence": []},
            "computed_result_available": True}


def job():
    return {
        "id": JOB_ID,
        "status": "succeeded",
        "request": {"operation": "protac_pk_predict", "name": "PK display fixture"},
        "created_at": "2026-01-01T00:00:00Z",
    }


def records():
    base = {
        "smiles": None,
        "status": "predicted",
        "reason": None,
        "predictions": {"CL_1_reference_value": 20, "CL_1_score": 0.4},
    }
    return [
        {
            **base,
            "record": 0,
            "name": "CSV integration fixture",
            "observations": {"po_f_pct": 23, "iv_t_half_h": 6, "po_t_half_h": 2},
            "predictions": {**base["predictions"], "t0.5_10_reference_value": 8},
            "curves": {"IV": [[0.5, 120], [3, 32]], "PO": [[1, 27], [3, 20]]},
        },
        {
            **base,
            "record": 1,
            "name": "Zero F display fixture",
            "observations": {"po_f_pct": 0},
            "curves": {"IV": [[35, 0]]},
        },
        {**base, "record": 2, "name": "Model-only display fixture"},
        {
            **base,
            "record": 3,
            "name": "Analytical model validation fixture",
            "predictions": {"t0.5_10_reference_value": 8},
            "observations": {"iv_t_half_h": 6},
            "curves": reference_profiles(),
        },
    ]
