"""Record a real, silent, landscape demo of the live Pakistan Rise site.

Requires: pip install playwright imageio-ffmpeg
Run:      python record_demo.py
Output:   demo-video/pakistan-rise-demo.mp4 (1280x720, ~55s, silent)
"""

import asyncio
import subprocess
import sys
from pathlib import Path

from playwright.async_api import async_playwright

BASE = "https://habibacodex7.pythonanywhere.com"
EMAIL = "ahmed@example.com"
PASSWORD = "RiseUser@2026"
OUT = Path(__file__).resolve().parent / "demo-video"

STEPS = []


def mark(name, ok=True):
    STEPS.append((name, ok))
    print(("  OK   " if ok else "  MISS ") + name, flush=True)


async def try_click(page, selectors, timeout=3500):
    for sel in selectors:
        loc = page.locator(sel).first
        if await loc.count():
            try:
                await loc.click(timeout=timeout)
                return True
            except Exception:
                pass
    return False


async def goto(page, path, wait=500):
    for attempt in range(3):
        try:
            await page.goto(BASE + path, wait_until="domcontentloaded", timeout=30000)
            await page.wait_for_load_state("networkidle", timeout=15000)
            await page.wait_for_timeout(wait)
            return
        except Exception as e:
            if attempt == 2:
                raise
            print(f"  retry goto {path}: {str(e).splitlines()[0]}", flush=True)
            await page.wait_for_timeout(600)


async def slow_scroll(page, steps=2, amount=420, pause=420):
    for _ in range(steps):
        await page.mouse.wheel(0, amount)
        await page.wait_for_timeout(pause)


async def main():
    OUT.mkdir(exist_ok=True)
    raw_webm = OUT / "pakistan-rise-demo.webm"
    if raw_webm.exists():
        raw_webm.unlink()

    async with async_playwright() as p:
        browser = await p.chromium.launch(channel="chrome", headless=True)
        context = await browser.new_context(
            viewport={"width": 1280, "height": 720},
            device_scale_factor=1,
            record_video_dir=str(OUT),
            record_video_size={"width": 1280, "height": 720},
            locale="en-US",
        )
        page = await context.new_page()
        page.set_default_timeout(10000)

        # 1. Homepage — hero, mission, featured categories
        await goto(page, "/", 1300)
        await slow_scroll(page, steps=3, amount=430, pause=520)
        mark("Homepage")

        # 2. Login
        await goto(page, "/login.html", 400)
        await page.fill("#loginEmail", EMAIL)
        await page.fill("#loginPassword", PASSWORD)
        await page.wait_for_timeout(350)
        await page.click("#loginForm button[type=submit]")
        try:
            await page.wait_for_url("**/dashboard.html*", timeout=6000)
        except Exception:
            pass
        await page.wait_for_timeout(500)
        logged_in = "dashboard.html" in (page.url or "")
        if not logged_in:
            err_text = await page.locator("#loginError").inner_text()
            print("  login error:", err_text, flush=True)
        mark("Login", logged_in)

        # 3. Marketplace — add to cart, view cart, checkout, cash on delivery
        await goto(page, "/marketplace.html", 600)
        await slow_scroll(page, steps=1, amount=420, pause=450)
        added = await try_click(page, ["[data-add-cart]"])
        await page.wait_for_timeout(1400)
        mark("Marketplace add to cart", added)
        opened = await try_click(page, ["#btnViewCart"])
        await page.wait_for_timeout(650)
        checkout = False
        for _ in range(3):
            try:
                await page.locator("#toCheckoutBtn").wait_for(state="visible", timeout=2500)
                await page.locator("#toCheckoutBtn").click(timeout=2500)
                checkout = True
                break
            except Exception:
                await page.wait_for_timeout(400)
        await page.wait_for_timeout(500)
        if checkout:
            try:
                await page.locator("#chkAddress").wait_for(state="visible", timeout=4000)
                await page.fill("#chkName", "Ahmed Raza")
                await page.fill("#chkPhone", "03001234567")
                await page.fill("#chkAddress", "House 12, Johar Town, Lahore")
                await page.wait_for_timeout(350)
            except Exception as e:
                print("  checkout fill:", str(e).splitlines()[0], flush=True)
        placed = await try_click(page, ["#checkoutForm button[type=submit]"])
        await page.wait_for_timeout(1400)
        mark("Marketplace COD order placed", bool(opened and checkout and placed))

        # 4. Investment — express interest in a business
        await goto(page, "/investment.html", 600)
        await slow_scroll(page, steps=1, amount=420, pause=450)
        biz = await try_click(page, ["[data-interest-biz]"])
        await page.wait_for_timeout(650)
        if await page.locator("#interestAmount").count():
            await page.fill("#interestAmount", "50000")
            await page.fill("#interestMsg", "Interested in this business, please share details.")
            await page.wait_for_timeout(300)
        interest = await try_click(page, ["#interestForm button[type=submit]"])
        await page.wait_for_timeout(1300)
        mark("Investment interest sent", bool(biz and interest))

        # 5. Live Kitchen — order a home-cooked dish
        await goto(page, "/live-kitchen.html", 600)
        await slow_scroll(page, steps=1, amount=420, pause=450)
        dish = await try_click(page, ["[data-order-food]:not([disabled])"])
        await page.wait_for_timeout(700)
        if await page.locator("#foodOrderNote").count():
            await page.fill("#foodOrderNote", "Please pack neatly.")
            await page.wait_for_timeout(250)
        food = await try_click(page, ["#foodOrderForm button[type=submit]"])
        await page.wait_for_timeout(1200)
        mark("Live Kitchen food order placed", bool(dish and food))

        # 6. Skill Exchange — view a service and send request
        await goto(page, "/skills.html", 600)
        await slow_scroll(page, steps=1, amount=420, pause=450)
        viewed = await try_click(page, ["[data-view-skill]"])
        await page.wait_for_timeout(650)
        req_btn = await try_click(page, ["#sdRequestBtn"])
        await page.wait_for_timeout(550)
        if await page.locator("#reqMessage").count():
            await page.fill("#reqBudget", "5000")
            await page.fill("#reqMessage", "Please share availability and sample work.")
            await page.wait_for_timeout(300)
        sent = await try_click(page, ["#requestForm button[type=submit]"])
        await page.wait_for_timeout(1200)
        mark("Skills service request sent", bool(viewed and req_btn and sent))

        # 7. Dashboard — overview, orders & tracking, requests & connections
        await goto(page, "/dashboard.html", 1000)
        await try_click(page, ['[data-panel="orders"]'])
        await page.wait_for_timeout(1300)
        await try_click(page, ['[data-panel="requests"]'])
        await page.wait_for_timeout(1300)
        await slow_scroll(page, steps=1, amount=380, pause=450)
        await try_click(page, ['[data-panel="overview"]'])
        await page.evaluate("window.scrollTo(0,0)")
        await page.wait_for_timeout(900)
        mark("Dashboard overview / orders / requests")

        video = page.video
        await context.close()
        await browser.close()

    video_path = await video.path() if video else None
    raw = Path(video_path) if video_path else None
    if not raw or not raw.exists():
        print("No video file found in", OUT)
        sys.exit(1)
    raw.replace(raw_webm)

    import imageio_ffmpeg
    exe = imageio_ffmpeg.get_ffmpeg_exe()
    mp4 = OUT / "pakistan-rise-demo.mp4"
    if mp4.exists():
        mp4.unlink()

    # Read exact raw duration so we can normalise to ~55s and land in 50-60s.
    probe = subprocess.run([exe, "-i", str(raw_webm)], capture_output=True, text=True)
    duration = 55.0
    for line in probe.stderr.splitlines():
        if "Duration:" in line:
            part = line.split("Duration:")[1].split(",")[0].strip()
            h, m, s = part.split(":")
            duration = int(h) * 3600 + int(m) * 60 + float(s)
            break
    print(f"Raw recording: {duration:.2f}s", flush=True)
    target = 57.0
    # setpts multiplies presentation timestamps: <1 speeds the clip up.
    factor = max(0.55, min(1.45, target / duration))

    cmd = [
        exe, "-y", "-i", str(raw_webm),
        "-vf", f"setpts={factor:.4f}*PTS,fps=25,scale=1280:720:flags=lanczos",
        "-an", "-t", "59",
        "-c:v", "libx264", "-preset", "medium", "-crf", "21",
        "-pix_fmt", "yuv420p", "-movflags", "+faststart",
        str(mp4),
    ]
    subprocess.run(cmd, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    print("Saved:", mp4, mp4.stat().st_size, "bytes", flush=True)
    print("Steps:", STEPS, flush=True)


if __name__ == "__main__":
    asyncio.run(main())
