"""Smoke the compiled hosted entry with no provider calls or persistent keys."""
from playwright.sync_api import expect, sync_playwright

with sync_playwright() as driver:
    browser = driver.chromium.launch()
    page = browser.new_page(viewport={"width": 1440, "height": 960})
    job = dict(id="00000000-0000-4000-8000-000000000001", name="demo", remote="remote-1",
               status="Submitted", length=3, created=1700000000000)
    state = {"configured": False, "jobs": []}

    def respond(route):
        req = route.request
        path = req.url.split("/")[-1]
        if path == "key":
            state["configured"] = True
        elif path == "jobs" and req.method == "POST":
            assert req.post_data_json == {"name": "demo", "sequence": "ACD"}
            assert req.headers["idempotency-key"]
            state["jobs"] = [job]
            return route.fulfill(json=job)
        elif path == "status":
            return route.fulfill(json={**job, "status": "Finished"})
        elif path == "preview":
            return route.fulfill(json=["demo.pdb"])
        elif path.startswith("structure?"):
            return route.fulfill(body="ATOM      1  CA  ALA A   1       1.000   2.000   3.000  1.00 10.00           C  \nEND\n",
                                 headers={"X-Structure-Format": "pdb"})
        route.fulfill(json=state)

    page.route("**/api/models/anewfold/**", respond)
    page.goto("http://127.0.0.1:49218/")
    page.get_by_text("Model APIs", exact=True).click()
    dialog = page.get_by_role("dialog")
    submit = dialog.get_by_text("Submit prediction", exact=True)
    expect(submit).to_be_disabled()
    dialog.get_by_label("AnewFold API key").fill("test-only")
    dialog.get_by_text("Verify and encrypt").click()
    expect(dialog.get_by_text("Check quota")).to_be_visible()
    dialog.get_by_label("Task name").fill("demo")
    sequence = dialog.get_by_role("textbox", name="Single protein sequence")
    sequence.fill(">invalid")
    expect(submit).to_be_disabled()
    sequence.fill("a cd")
    with page.expect_response("**/structure?index=0", timeout=30000):
        submit.click()
    expect(dialog.get_by_text("Download original ZIP")).to_be_visible()
    expect(dialog.locator(".viewer-panel")).to_be_visible()
    browser.close()
