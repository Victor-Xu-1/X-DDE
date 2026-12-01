"""Submit the fixed real molecule in Chromium and inspect the model's exact results."""

import json
import os
from pathlib import Path
from time import monotonic, sleep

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
        page.get_by_role("button", name="使用此模板" if zh else "Use this template").click()
        run = page.get_by_role("button", name="预测小鼠药代" if zh else "Predict mouse PK")
        expect(run).to_be_disabled()
        page.screenshot(path=evidence / f"{language}-{width}-input.png")
        switch.click()
        expect(switch).to_have_attribute("aria-checked", "true", timeout=30000)
        expect(run).to_be_enabled(timeout=30000)
        with page.expect_response(
            lambda response: (
                response.url.endswith("/api/jobs") and response.request.method == "POST"
            ),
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
        result = page.get_by_role("region", name="小鼠药代结果" if zh else "Mouse PK results")
        expect(result).to_be_visible(timeout=120000)
        rows = result.locator("tbody tr")
        expect(rows).to_have_count(3)
        expect(rows.last).to_be_in_viewport()
        expect(result.locator(".molecule-image")).to_have_attribute(
            "data-drawing-state", "ready", timeout=45000
        )
        expect(result.get_by_text("F%", exact=False)).to_be_visible()
        download = result.get_by_role("link", name="下载 CSV" if zh else "Download CSV")
        csv = page.request.get(base + download.get_attribute("href"))
        assert csv.ok and "Vss_1_reference_value" in csv.text()
        native = page.request.get(base + f"/api/jobs/{identifier}/result").json()
        assert native["rows"][0]["status"] == "predicted"
        assert native["source"]["version_id"]
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth + 1")
        page.screenshot(path=evidence / f"{language}-{width}-result.png")
        browser.close()
    assert not errors, errors
