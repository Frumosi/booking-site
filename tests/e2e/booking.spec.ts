import { expect, test, type Page } from "@playwright/test";

/** Clicks the open day at `index` or the next one after it that still has free times. Returns the index used. */
async function pickDay(page: Page, index: number) {
  const days = page.getByRole("radiogroup", { name: "Date" }).locator("button:not([disabled])");
  for (let i = index; i < index + 6; i++) {
    await days.nth(i).click();
    const slotOrEmpty = page.getByRole("radiogroup", { name: /times$/ }).getByRole("radio").first().or(page.getByText("No free times on this day."));
    await expect(slotOrEmpty).toBeVisible();
    if (await page.getByRole("radiogroup", { name: /times$/ }).count()) return i;
  }
  throw new Error("No day with free times found");
}

/**
 * Desktop and mobile projects run at the same time against one server,
 * so each uses a different day to avoid booking the same slot.
 */
async function bookAppointment(page: Page, opts: { name: string; email: string; dayIndex: number; service?: RegExp }) {
  await page.goto("/book");
  await page.getByRole("button", { name: opts.service ?? /Classic haircut/ }).click();
  await expect(page.getByRole("heading", { name: "Pick a date and time" })).toBeVisible();
  await pickDay(page, opts.dayIndex);
  const slots = page.getByRole("radiogroup", { name: /times$/ }).getByRole("radio");
  await expect(slots.first()).toBeVisible();
  const count = await slots.count();
  await slots.nth(Math.floor(Math.random() * count)).click();
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByLabel("Full name").fill(opts.name);
  await page.getByLabel("Email").fill(opts.email);
  await page.getByRole("button", { name: /Confirm booking/ }).click();
  await expect(page.getByRole("heading", { name: "You're booked!" })).toBeVisible();
}

test("home page shows services, opening hours and live next-available times", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Book in under a minute");
  for (const s of ["Classic haircut", "Skin fade", "Beard trim & hot towel", "Colour refresh"]) {
    await expect(page.getByRole("heading", { name: s })).toBeVisible();
  }
  await expect(page.getByRole("heading", { name: "Opening hours" })).toBeVisible();
  const next = page.getByRole("complementary", { name: "Next available" }).getByRole("link");
  await expect(next.first()).toBeVisible();
  await next.first().click();
  await expect(page).toHaveURL(/\/book\?service=haircut&day=\d{4}-\d{2}-\d{2}/);
  await expect(page.getByRole("heading", { name: "Pick a date and time" })).toBeVisible();
});

test("client books, gets a confirmation, then cancels from the manage page", async ({ page, isMobile }) => {
  await page.goto("/book");
  await page.getByRole("button", { name: /Skin fade/ }).click();
  await pickDay(page, isMobile ? 4 : 3);
  await page.getByRole("radiogroup", { name: /times$/ }).getByRole("radio").first().click();
  await page.getByRole("button", { name: "Continue" }).click();

  // Validation errors are shown next to the fields.
  await page.getByLabel("Full name").fill("Robin Tester");
  await page.getByLabel("Email").fill("not-an-email");
  await page.getByRole("button", { name: /Confirm booking · \$48/ }).click();
  await expect(page.getByText("Enter a valid email address.")).toBeVisible();

  await page.getByLabel("Email").fill("robin@example.com");
  await page.getByRole("button", { name: /Confirm booking/ }).click();
  await expect(page.getByRole("heading", { name: "You're booked!" })).toBeVisible();
  await expect(page.getByText(/HL-[2-9A-Z]{6}/)).toBeVisible();

  // The calendar file downloads with the right content.
  const ics = await page.request.get((await page.getByRole("link", { name: "Add to calendar" }).getAttribute("href"))!);
  expect(ics.headers()["content-type"]).toContain("text/calendar");
  expect(await ics.text()).toContain("SUMMARY:Skin fade at Harbor Lane Studio");

  await page.getByRole("link", { name: "View or cancel booking" }).click();
  await expect(page.getByRole("heading", { name: "See you soon, Robin" })).toBeVisible();
  await expect(page.getByText("Confirmed", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Cancel appointment" }).click();
  await page.getByRole("button", { name: "Yes, cancel it" }).click();
  await expect(page.getByRole("heading", { name: "This appointment is cancelled" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Book another time" })).toBeVisible();
});

test("a booked time disappears from availability", async ({ page, request, isMobile }) => {
  await page.goto("/book?service=beard");
  const dayIndex = await pickDay(page, isMobile ? 12 : 10);
  const first = page.getByRole("radiogroup", { name: /times$/ }).getByRole("radio").first();
  await expect(first).toBeVisible();
  const label = (await first.textContent())!.trim();
  await first.click();
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByLabel("Full name").fill("Slot Taker");
  await page.getByLabel("Email").fill("slot@example.com");
  await page.getByRole("button", { name: /Confirm booking/ }).click();
  await expect(page.getByRole("heading", { name: "You're booked!" })).toBeVisible();

  await page.goto("/book?service=beard");
  await page.getByRole("radiogroup", { name: "Date" }).locator("button:not([disabled])").nth(dayIndex).click();
  await expect(page.getByRole("radiogroup", { name: /times$/ }).getByRole("radio").first()).toBeVisible();
  await expect(page.getByRole("radio", { name: label, exact: true })).toHaveCount(0);

  const api = await request.get("/api/availability?service=beard&day=2026-13-45");
  expect(api.status()).toBe(400);
});

test("a booking link with the wrong token shows not found", async ({ page }) => {
  await page.goto("/booking/HL-DEMO01?token=wrong");
  await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
});

test("owner logs in, sees the dashboard, cancels a booking and blocks time off", async ({ page, isMobile }) => {
  const name = `Owner Test ${isMobile ? "M" : "D"}${Date.now()}`;
  await bookAppointment(page, { name, email: "owner-test@example.com", dayIndex: isMobile ? 8 : 7 });

  await page.goto("/admin");
  await expect(page).toHaveURL(/\/login/);
  await page.waitForLoadState("networkidle"); // let the form hydrate so the error renders in place
  await page.getByLabel("Admin password").fill("wrong");
  await page.getByRole("button", { name: "Log in" }).click();
  await expect(page.getByText("Wrong password.")).toBeVisible();
  await page.getByLabel("Admin password").fill("e2e-test-password");
  await page.getByRole("button", { name: "Log in" }).click();

  await expect(page.getByRole("heading", { name: "Bookings", level: 1 })).toBeVisible();
  await expect(page.getByText("Revenue, 30 days")).toBeVisible();
  await expect(page.getByText("Demo mode")).toBeVisible();

  await page.getByLabel("Search bookings").fill(name);
  await page.getByLabel("Search bookings").press("Enter");
  await expect(page.getByText("1 result for")).toBeVisible();
  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: `Cancel booking for ${name}` }).click();
  await expect(page.getByText("Cancelled", { exact: true })).toBeVisible();
  await expect(page.getByText("by owner")).toBeVisible();

  await page.getByRole("link", { name: "Past" }).click();
  await expect(page.getByText("Completed", { exact: true }).first()).toBeVisible();

  const reason = `E2E break ${isMobile ? "M" : "D"}`;
  await page.getByLabel("From").fill(new Date(Date.now() + 20 * 864e5).toISOString().slice(0, 10));
  await page.getByLabel("Reason (shown only to you)").fill(reason);
  await page.getByRole("button", { name: "Block this time" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Time off added" })).toBeVisible();
  await page.getByRole("button", { name: `Remove time off: ${reason}` }).click();
  await expect(page.getByText(reason)).toHaveCount(0);
});

test("API guards: cron needs the secret, unknown services 404", async ({ request }) => {
  expect((await request.get("/api/cron/reminders")).status()).toBe(401);
  const ok = await request.get("/api/cron/reminders", { headers: { Authorization: "Bearer e2e-cron-secret" } });
  expect(ok.status()).toBe(200);
  expect(await ok.json()).toMatchObject({ due: expect.any(Number) });
  expect((await request.get("/api/availability?service=nope&day=2026-12-01")).status()).toBe(404);
  expect((await request.get("/api/health")).status()).toBe(200);
});
