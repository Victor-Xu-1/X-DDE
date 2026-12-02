"""Submit the fixed real molecule in Chromium and inspect the model's exact results."""

import json
import os
from pathlib import Path
from time import monotonic, sleep
from uuid import uuid4

import pytest
from playwright.sync_api import expect, sync_playwright

from server_tests.browser_platform import platform


@pytest.mark.parametrize("language,width", [("en", 1440), ("zh", 1024)])
def test_browser_runs_mouse_pk_from_the_loaded_template(language, width):
    zh = language == "zh"
    state = Path(os.environ["WB_STATE_DIR"])
    evidence = Path("outputs/protac-pk-browser")
    evidence.mkdir(parents=True, exist_ok=True)
    errors = []
    with platform(state, evidence / f"{language}.log") as base, sync_playwright() as driver:
        browser = driver.chromium.launch()
        page = browser.new_page(viewport={"width": width, "height": 1000})
        page.add_init_script(
            "localStorage.setItem('opendde-workbench.language', " + json.dumps(language) + ");"
        )
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.goto(base + "/#view=utilities")
        page.get_by_role(
            "button", name="小鼠药代动力学" if zh else "Mouse pharmacokinetics", exact=True
        ).click()
        switch = page.get_by_role("switch", name="EGFR-PROPK", exact=True)
        expect(switch).to_have_attribute("aria-checked", "false", timeout=30000)
        expect(switch).to_be_enabled(timeout=30000)
        source = page.get_by_role("region", name="图片输入" if zh else "Image input", exact=True)
        expect(source).to_be_visible()
        current_result = page.get_by_role("region", name="本次结果" if zh else "Current results")
        expect(current_result).to_have_count(0)
        page.get_by_role("button", name="使用此模板" if zh else "Use this template").click()
        run = page.get_by_role("button", name="预测小鼠药代" if zh else "Predict mouse PK")
        expect(run).to_be_disabled()
        if not zh:
            assert_api_rejects_disabled_backend(page, base)
        page.screenshot(path=evidence / f"{language}-{width}-input.png")
        switch.click()
        expect(switch).to_have_attribute("aria-checked", "true", timeout=30000)
        identifier = submit_pk(page, base, run)
        result = page.get_by_role("region", name="小鼠药代结果" if zh else "Mouse PK results")
        expect(result).to_be_visible(timeout=120000)
        expect(source).to_have_count(0)
        expect(run).to_have_count(0)
        rows = result.locator("tr[data-pk-endpoint]")
        expect(rows).to_have_count(10)
        expect(result.locator("[data-model-score]")).to_have_count(3)
        structure_tab = result.get_by_role(
            "tab", name="分子结构" if zh else "Molecular structure",
        )
        structure_tab.click()
        drawing = result.locator(".molecule-image")
        drawing.scroll_into_view_if_needed()
        expect(drawing).to_have_attribute("data-drawing-state", "ready", timeout=45000)
        result.get_by_role("tab", name="药代指标" if zh else "PK endpoints").click()
        clearance = result.locator('[data-pk-endpoint="iv_cl_l_h_kg"]')
        clearance.scroll_into_view_if_needed()
        expect(clearance).to_be_in_viewport()
        workspace = result.locator(".protac-pk-workspace")
        assert workspace.evaluate(
            "node => getComputedStyle(node).gridTemplateColumns.split(' ').length"
        ) == 1
        expect(result.locator('[data-pk-endpoint="po_f_pct"]')).to_contain_text("F")
        current_result.get_by_role("button", name="编辑输入" if zh else "Edit inputs").click()
        expect(source).to_be_visible()
        expect(current_result).to_have_count(0)
        page.get_by_role("button", name="查看本次结果" if zh else "View current results").click()
        expect(result).to_be_visible()
        result.get_by_role("tab", name="药时曲线" if zh else "Concentration–time").click()
        expect(result.locator(".protac-pk-curve-empty")).to_have_count(2)
        result.get_by_role("tab", name="药代指标" if zh else "PK endpoints").click()
        download = result.get_by_role("link", name="下载 CSV" if zh else "Download CSV")
        csv = page.request.get(base + download.get_attribute("href"))
        assert csv.ok and "Vss_1_reference_value" in csv.text()
        native = page.request.get(base + f"/api/jobs/{identifier}/result").json()
        assert native["rows"][0]["status"] == "predicted"
        assert native["source"]["version_id"]
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth + 1")
        page.screenshot(path=evidence / f"{language}-{width}-result.png")
        if not zh:
            expect(switch).to_be_enabled(timeout=30000)
            switch.click()
            expect(switch).to_have_attribute("aria-checked", "false", timeout=30000)
            assert post_task(page, base, f"/api/jobs/{identifier}/retry", {}).status == 409
        browser.close()
    assert not errors, errors


def assert_api_rejects_disabled_backend(page, base):
    task = {"operation": "protac_pk_predict", "smiles": "CCO"}
    for path, data, status in (("/api/jobs", task, 409), ("/api/batches", {"tasks": [task]}, 422)):
        response = post_task(page, base, path, data)
        assert response.status == status, response.text()

    plan = post_task(
        page,
        base,
        "/api/workflows/plans",
        {"name": "Disabled PK check", "steps": [{"id": "pk", "request": task}]},
    )
    assert plan.status == 201, plan.text()
    spec = plan.json()
    started = post_task(
        page,
        base,
        f"/api/workflows/plans/{spec['id']}/runs",
        {"plan_sha256": spec["sha256"]},
    )
    assert started.status == 201, started.text()
    url = base + "/api/workflows/runs/" + started.json()["id"]
    deadline = monotonic() + 20
    while monotonic() < deadline:
        run = page.request.get(url).json()
        if run["state"] != "running":
            break
        sleep(0.2)
    assert run["state"] == "blocked" and not run["attempts"], run
    assert "Enable EGFR-PROPK" in run["reason"]


def post_task(page, base, path, data):
    session = page.request.get(base + "/api/session").json()
    return page.request.post(
        base + path,
        data=data,
        headers={"Idempotency-Key": str(uuid4()), "X-Workbench-CSRF": session["csrf_token"]},
    )


def submit_pk(page, base, run):
    expect(run).to_be_enabled(timeout=30000)
    with page.expect_response(
        lambda response: response.url.endswith("/api/jobs") and response.request.method == "POST",
        timeout=30000,
    ) as submitted:
        run.click()
    assert submitted.value.ok, submitted.value.text()
    identifier = submitted.value.json()["id"]
    deadline = monotonic() + 60
    while monotonic() < deadline:
        task = page.request.get(base + f"/api/jobs/{identifier}").json()
        if task["status"] not in {"queued", "running"}:
            break
        sleep(0.25)
    assert task["status"] == "succeeded", (
        task.get("error"),
        page.request.get(base + f"/api/jobs/{identifier}/logs").text(),
    )
    return identifier


@pytest.mark.parametrize("source", ["smiles", "table"])
def test_browser_accepts_text_sources_and_displays_uploaded_curves(source):
    state = Path(os.environ["WB_STATE_DIR"])
    evidence = Path("outputs/protac-pk-browser")
    evidence.mkdir(parents=True, exist_ok=True)
    manifest = Path("src/opendde_workbench/examples/stat6/manifest.json")
    molecule = next(
        row
        for row in json.loads(manifest.read_bytes())["molecules"]
        if row["name"] == "STAT6-user-PROTAC"
    )
    smiles = molecule["canonical_isomeric_smiles"]
    with platform(state, evidence / f"{source}.log") as base, sync_playwright() as driver:
        browser = driver.chromium.launch()
        page = browser.new_page(viewport={"width": 1440, "height": 1000})
        page.goto(base + "/#view=utilities")
        page.get_by_role("button", name="Mouse pharmacokinetics", exact=True).click()
        page.get_by_role("combobox", name="Input format").select_option(source)
        if source == "smiles":
            page.get_by_role("textbox", name="SMILES", exact=True).fill(smiles)
        else:
            # Test-only measurements exercise the graph and are never saved as a research example.
            content = (
                "compound_id,smiles,po_f_pct,species,matrix,route,dose_mg_kg,time_h,concentration_ng_ml\n"
                f"CSV integration fixture,{smiles},23,mouse,plasma,IV,1,0.5,120\n"
                f"CSV integration fixture,{smiles},,mouse,plasma,IV,1,3,32\n"
                f"CSV integration fixture,{smiles},,mouse,plasma,PO,10,1,27\n"
                f"CSV integration fixture,{smiles},,mouse,plasma,PO,10,3,20\n"
            )
            page.get_by_label("Upload Molecule and PK CSV").set_input_files(
                {
                    "name": "pk-integration-test.csv",
                    "mimeType": "text/csv",
                    "buffer": content.encode(),
                }
            )
        switch = page.get_by_role("switch", name="EGFR-PROPK", exact=True)
        expect(switch).to_be_enabled(timeout=30000)
        switch.click()
        identifier = submit_pk(page, base, page.get_by_role("button", name="Predict mouse PK"))
        report = page.request.get(base + f"/api/jobs/{identifier}/result").json()
        assert report["rows"][0]["status"] == "predicted"
        if source == "table":
            result = page.get_by_role("region", name="Mouse PK results")
            expect(result.locator('[data-pk-endpoint="po_f_pct"]')).to_contain_text("23")
            result.get_by_role("tab", name="Concentration–time").click()
            for route, time, concentration in (
                ("IV · 1 mg/kg", [0.5, 3], [120, 32]),
                ("PO · 10 mg/kg", [1, 3], [27, 20]),
            ):
                plot = result.get_by_role("region", name=route).locator(".js-plotly-plot")
                expect(plot.locator(".scatterlayer .trace")).to_have_count(1, timeout=45000)
                assert plot.evaluate("node => node.data.map(s => [s.x, s.y])") == [
                    [time, concentration],
                ]
                assert plot.evaluate("node => node.data[0].mode") == "markers"
                assert plot.evaluate("node => node.layout.xaxis.range[1]") >= 24
            page.screenshot(path=evidence / "csv-interactive-curves.png")
        browser.close()
