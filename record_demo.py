import asyncio
from pathlib import Path
from playwright.async_api import async_playwright

BASE = "https://habibacodex7.pythonanywhere.com"
EMAIL = "ahmed@example.com"
PASSWORD = "RiseUser@2026"
OUT = Path(__file__).resolve().parent / "demo-video"

async def slow_scroll(page, steps=4, pause=900):
    for _ in range(steps):
        await page.mouse.wheel(0, 420)
        await page.wait_for_timeout(pause)

async def main():
    OUT.mkdir(exist_ok=True)
    async with async_playwright() as p:
        browser = await p.chromium.launch(channel="chrome", headless=False)
        context = await browser.new_context(
            viewport={"width": 1280, "height": 720},
            record_video_dir=str(OUT),
            record_video_size={"width": 1280, "height": 720},
        )
        page = await context.new_page()
        page.set_default_timeout(15000)

        # Home page
        await page.goto(BASE + "/", wait_until="networkidle")
        await page.wait_for_timeout(1800)
        await slow_scroll(page, steps=3, pause=900)

        # Login
        await page.goto(BASE + "/login.html", wait_until="networkidle")
        await page.wait_for_timeout(800)
        await page.fill("#loginEmail", EMAIL)
        await page.wait_for_timeout(400)
        await page.fill("#loginPassword", PASSWORD)
        await page.wait_for_timeout(600)
        await page.click("#loginForm button[type=submit]")
        await page.wait_for_load_state("networkidle")
        await page.wait_for_timeout(1800)

        # Marketplace - add to cart and checkout
        await page.goto(BASE + "/marketplace.html", wait_until="networkidle")
        await page.wait_for_timeout(1200)
        await slow_scroll(page, steps=2, pause=800)
        add = page.locator("[data-add-cart]").first
        await add.click()
        await page.wait_for_timeout(1200)
        cart_btn = page.locator("#btnViewCart")
        await cart_btn.click()
        await page.wait_for_timeout(1200)
        await page.locator("#checkoutForm button[type=submit]").click()
        await page.wait_for_timeout(1000)
        await page.fill("#chkName", "Ahmed Raza")
        await page.fill("#chkPhone", "03001234567")
                await page.fill("#chkAddress", "House 12, Johar Town, Lahore")
        await page.select_option("#chkPayment", "Cash on Delivery")
        await page.wait_for_timeout(1000)
        await page.click("#checkoutForm button[type=submit]")
        await page.wait_for_timeout(2200)

        # Investment
        await page.goto(BASE + "/investment.html", wait_until="networkidle")
        await page.wait_for_timeout(1200)
        await slow_scroll(page, steps=2, pause=800)
        interest = page.locator("[data-interest-biz]").first
        if await interest.count():
            await interest.click()
            await page.wait_for_timeout(1200)
            await page.fill("#interestAmount", "50000")
            await page.fill("#interestMsg", "Interested in this business, please share details.")
            await page.wait_for_timeout(600)
            await page.click("#interestForm button[type=submit]")
            await page.wait_for_timeout(1800)

        # Live Kitchen
        await page.goto(BASE + "/live-kitchen.html", wait_until="networkidle")
        await page.wait_for_timeout(1200)
        await slow_scroll(page, steps=2, pause=800)
        order = page.locator("[data-order-food]").first
        if await order.count():
            await order.click()
            await page.wait_for_timeout(1400)
            close = page.locator(".modal-close, [data-close-modal], #modalClose").first
            if await close.count():
                await close.click()
                await page.wait_for_timeout(500)

        # Skills
        await page.goto(BASE + "/skills.html", wait_until="networkidle")
        await page.wait_for_timeout(1200)
        await slow_scroll(page, steps=2, pause=800)
        hire = page.locator("[data-view-skill]").first
        if await hire.count():
            await hire.click()
            await page.wait_for_timeout(1400)

        # Dashboard
        await page.goto(BASE + "/dashboard.html", wait_until="networkidle")
        await page.wait_for_timeout(1800)
        await slow_scroll(page, steps=3, pause=900)

        await context.close()
        await browser.close()

    videos = sorted(OUT.glob("*.webm"), key=lambda x: x.stat().st_mtime, reverse=True)
    if videos:
        final = OUT / "pakistan-rise-demo.webm"
        if final.exists():
            final.unlink()
        videos[0].rename(final)
        print("Saved:", final)
    else:
        print("No video file found in", OUT)

if __name__ == "__main__":
    asyncio.run(main())
