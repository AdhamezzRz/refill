# REFILL website

**A day at the bar.** The site opens on the real Refill bar at the real time in El Shorouk. At 08:00
it's morning light; at 22:00 the pendants are on and the city is lit up outside the window. A small
dial at the bottom lets you drag the sun through the whole day, 06:00 to midnight, and the light
moves across the counter. A line at each hour says what's happening ("Second bake. Sourdough cooling
on the rack."). The rest of the site is quiet: plaster, hairlines, one idea per screen.

- **Home** (`/`): the day, a short statement, the day in three acts (coffee, bakehouse, pizza
  soon), a swipeable "On the counter today", the room, and visit details.
- **Menu** (`/menu`): the real Refill menu (60 items), each with its name in English and Arabic and its
  own photo. Desktop: point at an item and it is served in the Refill cup on the
  right. Phone: tap an item and a sheet slides up. A Hot / Iced switch re-pours every drink, flavour
  chips swap the photo, and "Can't decide?" spins through the menu until you tap Stop.
- **Rate** (`/rate`): the page behind the rating QR code. Five arch "cups" to fill.
- `docs/walkthrough-phone.mp4`, `docs/walkthrough-desktop.mp4`: recordings of the real site.
- Zero dependencies. Plain Node `http` server, nothing to install, no build step.

## Run it

```bash
node server.js
```

Then open http://localhost:3000. Set `PORT` to use another port.

## Deploy on Hostinger (Node.js Web App, from GitHub)

Needs a Business or Cloud hosting plan. Steps follow Hostinger's own docs
([Git deployments](https://docs.hostinger.com/node.js/git-deployments),
[build settings](https://docs.hostinger.com/node.js/build-settings)).

1. hPanel → **Websites** → **Add website** → **Web App**. Pick your domain, or a temporary one.
2. **Import your Git repository** → **Connect with GitHub** → choose this repository.
3. Set the branch to the one this site lives on.
4. Settings:

   | Setting | Value |
   |---|---|
   | Framework preset | **Other** |
   | Root directory | `website` |
   | Node.js version | 22 |
   | Build command | none (leave empty) |
   | Output directory | leave empty |
   | Entry file | `server.js` |

5. **Deploy.** Every push to that branch redeploys automatically.
6. Attach the domain: Websites → ⋮ → **Connect domain**. SSL is automatic.

The server listens on `process.env.PORT` and `0.0.0.0`, as Hostinger requires.

## The menu

Four numbered sections (01 Coffee, 02 Not coffee, 03 Bakehouse, 04 Kitchen, with a pizza "coming soon"
card), numbered categories, and a sticky bar that keeps the section and category in view.

Every item has a clear, well-known name (`name`, e.g. "Flat White", "Caffè Latte") and its Arabic
name under it (`ar`, "فلات وايت").

Everything comes from one file: **`menu-data.js`** (in `website/`, not in `public/`: Hostinger serves
files in `public/` itself, so the pages ask the server for `/menu-data.js` and get the live menu). The items are from the café's menu
sheet; the short descriptions were written for the site, so check them with the bar and the kitchen.

- `serve: ['hot', 'iced']` prints Hot / Iced and drives the switch. `img` is the hot photo, `iced` the
  iced one; when the menu is set to Iced, drinks with an `iced` photo swap to it and hot-only drinks
  step back.
- `options: [['Cheese', 'croissant-cheese'], …]` prints flavour chips; tapping one swaps the photo.
- **Prices are without VAT.** `price: 95` (or `{ hot, iced }`, or a third value on a flavour) is the
  price printed on the menu. `vat: 14` at the top of the file is the VAT rate: every menu (website,
  screens, printed PDF) carries the note "+ 14% VAT", and the checkout adds it. Each unit is charged
  with VAT rounded to a whole pound, as in the "Price + VAT" column of the costing sheet
  (85 → 97, 125 → 143), and the bag shows Subtotal, VAT and Total. Set `vat: 0` to switch it off.
- Drinks and kitchen follow the costing sheet of December 2026. **The bakehouse prices are still
  placeholders.**
- `hidden: true` keeps an item in the file and in `/admin` but takes it off the menu and out of
  ordering. Items that are not on the costing sheet are hidden this way (Iced Coffee, Drip Coffee,
  plain Matcha Latte, Fruit Frappé, the focaccias, Rocca and Mexican salad, the pepperoni and salmon
  sandwiches); switch one back on in `/admin` or by removing the flag.
- Also: `pairs` (id of another item, shown as "Goes well with"), `tags` (`v`, `n` contains nuts, `new`,
  `soon`).
- **Extras** (`extras` at the top of the file): add-ons a customer can tick when ordering, such as an
  extra shot, a sauce or nuts. Each has a `price` (EGP added to the item, without VAT; `0` is free),
  `groups` (ids of whole categories it is offered with, new items in them included), `items` (single
  item ids on top) and `off: true` when it is not offered for now. An item with extras opens its sheet
  when the customer taps +, so they can tick extras before it goes in the bag. The checkout takes the
  extras' prices from the menu, never from the browser, and VAT is added to each part
  (latte 140 → 160, extra shot 15 → 17, charged 177). The three in the file (extra shot, extra
  sauce, nuts at 15 EGP) are a starting point; change them in `/admin`.

Photos: 72 transparent cut-outs made with Higgsfield in one style (cream speckled stoneware, clear
glasses, soft window light). Sources are in `source/menu/`; after adding one, run
`bash tools/build-media.sh` (or the menu block in it) to make the 900 px and 240 px WebPs. Red Bull and
water are text-only on purpose.

## Online ordering and payment (Kashier)

Customers add items to a bag on the menu, choose a pick-up time (or "bring it to table 07" when they
came from a table QR), enter their name and mobile, and pay on Kashier's secure hosted payment page
(card or mobile wallet). Then they get a live order page (`/pickup`) with their order number, and the
bar sees the order on `/bar` with a chime.

- **Switched on automatically** when `KASHIER_MID` and `KASHIER_API_KEY` are set **and** the menu has
  prices. Until then the menu shows no bag and no add buttons.
- **Prices:** add `price: 95` to an item in `menu-data.js`; `price: { hot: 100, iced: 115 }`
  for drinks that cost more iced; a third value on an option for flavours with their own price,
  e.g. `['Almond', 'croissant-almond', 95]`. The server always recalculates the total from this file,
  so a price can't be changed from the browser.
- **Safety:** the order hash and both Kashier signatures (the customer's return and the server webhook)
  are checked with the Payment API Key, and were verified against Kashier's own documented examples.
  An order is only marked paid when a signature matches and the amount equals the order total.
- **Orders** are saved in `orders.json` in the data folder on the server (see `DATA_DIR`; not in git). Every step is also
  written to the runtime log as `[order] …`.
- **Test vs live:** `KASHIER_MODE=test` uses Kashier test cards (e.g. 5123450000000008, expiry 06/25 for
  an approved payment, CVV 100) and shows "Test mode" everywhere. Test and live have **different** API
  keys in Kashier. In live mode orders are only accepted when `isOpen` is true and during opening hours.

Environment variables (Hostinger → the web app → Environment variables; locally `website/.env`, which
git ignores):

| Name | What |
|---|---|
| `KASHIER_MID` | Merchant ID, e.g. `MID-12345-678` (Kashier dashboard, under your name at the top) |
| `KASHIER_API_KEY` | Payment API Key of this business (Kashier dashboard → Integrations) |
| `KASHIER_MODE` | `test` or `live` |
| `SITE_URL` | the site's public address, e.g. `https://refillcoffee.com` |
| `STAFF_KEY` | passphrase for the bar screen `/bar` (at least 6 characters) |
| `ADMIN_KEY` | optional (at least 10 characters). A second setup code for the first admin account, and a way to reset an owner's password if the recovery code is lost. |
| `DATA_DIR` | optional. Folder for saved data (accounts, menu, orders, settings, cards, uploaded photos). Default: `refill-data` in the home folder of the account that runs the site, outside the app folder, because **a deploy on Hostinger replaces the app folder and everything in it**. `/admin` → Settings shows the folder in use and since when. |
| `ORDERS_BEFORE_OPENING` | `true` to accept live orders before opening day and outside opening hours, e.g. for one real test order. Remove it afterwards. |

## Admin panel (`/admin`)

People sign in with an email address and a password (`accounts.js`).

- **First visit:** the page asks you to create the owner account: name, email, password and a setup code.
  The setup code is the bar screen key (`STAFF_KEY`), so a stranger cannot claim the panel. You then get a
  recovery code, shown once; it resets a forgotten password.
- **People** (owners only, its own page): who can open the panel and what each one may do.
  - **Roles are sets of permissions.** Owner: everything. Manager: today, orders, refunds, menu and
    prices, reports, Refill Cards, settings. Staff: orders and Refill Cards. Accountant: today and
    reports. **Custom:** the owner ticks exactly what that one person can open. People and Backup always
    stay with owners. The server checks the permission on every request.
  - **Invitations.** "Invite a person" makes a link (`/admin#join=…`) that works once, for 7 days. The
    invited person opens it and chooses their own password; nobody types a password for someone else.
    There is no mail server: the owner sends the link (copy, WhatsApp or email buttons). Only a hash of
    the link is stored, so it is shown once; "New link" replaces it, "Cancel" kills it.
  - **Forgotten password** (not an owner): an owner makes a reset link, valid for 24 hours.
  - **Switch off** signs a person out everywhere and blocks signing in without removing the account.
    **Sign out everywhere** and **Remove** are next to it. The last active owner cannot be demoted,
    switched off or removed.
- Passwords are stored only as salted scrypt hashes in `users.json` in the data folder. Changing a password signs that
  person out everywhere else. Wrong passwords are limited to 8 tries per email every 15 minutes.

- **Today**: online sales, orders, what is at the bar, best sellers, things that need attention.
- **Orders**: every online order, search by name, phone or number, mark ready, collected or refunded,
  CSV export. "Refunded" only takes the order out of the figures; the money goes back in Kashier.
- **Menu**: prices (single, hot and iced, per flavour), names in English and Arabic, descriptions,
  photos, categories, order, sold out, hidden. "Price list" changes many prices at once (percent or
  EGP, with rounding). Nothing is live until **Publish**; the last 25 versions are kept in History.
  "Extras" is the list of add-ons: name, Arabic name, the price it adds, an Offered switch for when
  you run out, and which categories or single items it is offered with. Extras show on the bar
  screen and the order ("Caffè Latte · + Extra shot"), in the items CSV and in Reports.
- **Reports**: website and till sales together, by day, hour, channel, payment, person and item,
  with what each item earns. See "Reports" below.
- **Refill Card**: how the card works, and every card.
  - **How the card works** (needs the Settings permission): switch the card on or off; stamps for a free
    drink (3 to 10); what earns a stamp (every drink, everything ordered, or money spent); the lowest
    menu price that earns one, or the EGP spent for one stamp; the most stamps one order can earn; how
    much the free drink can be worth; one more line of terms. The preview beside the form shows the card
    and the exact sentences customers will read. Saving changes the card page, the Apple Wallet card
    (cards already in a Wallet update by themselves), the menu page, the bar screen and the café
    screens together.
  - Changing the number of stamps never takes a free drink away: every card keeps its stamps and each
    free drink already earned stays earned. Making the card shorter can fill some cards at once; the
    panel says how many before you confirm.
  - **Cards**: look up a card by name, mobile number or code, add or remove a stamp, give the free
    drink; **Edit** opens the card to change its name, number or stamps, read its history, call or
    WhatsApp the customer, or remove the card.
- **Settings**: open the café, opening hours, pause online ordering, backup download, activity log.

The published menu lives in `data/menu.json` and overrides `menu-data.js`, which stays the
starting menu. The site, the ordering and `/screen/1` and `/screen/2` read the published menu. The
menu PDF, the Excel sheet and the MP4 screen videos are built from the starting menu and do not follow
changes made in the panel.

In the Kashier dashboard, also add a webhook (Integrations → Webhooks) pointing to
`https://<your domain>/api/kashier/webhook` for payment events, in the same mode (test or live). It
confirms a payment even when a customer closes the tab before coming back to the site.

## Offers: happy hours, promotions and coupons (`/admin` → Offers)

Made and changed in the panel (`offers.js`, saved in `offers.json` in the data folder). Four kinds:

- **Happy hour:** matching items get a lower menu price in a time window: a percentage off, pounds off,
  or a set price. The menu shows the old price crossed out next to the new one while it runs.
- **Serving hours:** items that are served only in a window (breakfast until 12:00). Outside it they stay
  on the menu, say when they are served, and cannot be ordered.
- **Promotion:** applied by itself. Money off the order or off some items (with a smallest order and a
  cap), "buy 2, get 1 free" (the cheapest are the free ones), or a set for one price ("a coffee and a
  croissant for 150").
- **Coupon:** a code the customer types in the bag. Limits: uses in total, uses for each mobile number,
  first order only, a smallest order, days, hours and dates.

Each one has days of the week, hours (past midnight works), a first and last day, and an on/off switch.

**How they combine.** Happy-hour prices come first (when two fit one item, the lower wins; a happy hour
never raises a price). Then **one** promotion: the one that saves the customer most. A coupon replaces
the promotion when it saves more, unless the coupon is set to work on top. Every discount is rounded to a
whole pound. Happy-hour prices are menu prices (without VAT, like the menu editor); every other amount is
money off what the customer pays, VAT included.

**One sum everywhere.** `public/js/offers-core.js` is one file that the bag runs in the browser and the
server runs again at checkout, so the customer sees the number they will be charged. The bag sends the
total it expects; when an offer started, ended or changed in between, the server answers with the new
rules, the bag shows the new total, and nothing is charged until the customer pays again. The browser
uses the server's clock, so a phone with the wrong time still shows the right prices. An order that an
offer makes free skips the payment page and goes straight to the bar.

How often an offer was used is counted from the paid orders themselves, so a refunded order gives its
use back. The order keeps what was taken off (`discounts`, `discount`, `coupon`), and each line keeps a
happy-hour price next to the menu price.

## Customers (`/admin` → Customers)

A customer is a mobile number, kept as `01xxxxxxxxx` (`+20`, `0020`, spaces, dashes and Arabic digits all
end up as the same number). Nothing is copied: `customers.js` puts a profile together when it is asked
for, from three places.

1. **The paid orders of every channel:** how many, how much, the average, the first and the last, the
   three favourite items, the usual time of day, website or till, money saved with offers, coupons used.
   A refunded order stays in the history but leaves the money.
2. **The Refill Card** for that number: the code, the stamps and the free drinks waiting.
3. **Details saved by hand** in `customers.json` in the data folder: a name (only when it differs from
   the one on their orders), an email, a birthday (the year is optional), up to 8 tags, a note, and
   **Blocked**. Blocked is a warning for the staff: the name shows in red. It never stops an order.

So a customer appears by themselves after their first paid order or their first Refill Card. Someone who
has not ordered yet can be added by hand with **Add a customer**.

**Groups** (the chips above the list, each with its count):

| Group | Who is in it |
|---|---|
| New | First order in the last 30 days |
| Regulars | 3 orders or more in the last 60 days |
| Lapsed | 2 orders or more, none in the last 45 days |
| Top spenders | The top tenth by money spent (at least one person) |
| Refill Card | Holds a card |
| Birthday this month | The saved birthday is in this month |
| Blocked | Marked blocked |

The list can be searched by name, number, tag or card code, narrowed to one tag, and sorted by last
order, money spent, number of orders or name. **Export** downloads the list as it is filtered right now,
as a CSV that opens in Excel. Opening a customer shows everything above, their latest 30 orders, and
**Remove the saved details**, which deletes what was typed by hand and leaves the orders and the card.
Every change is written to the activity log.

**Privacy.** All of it is behind the **Customers** permission (owners and managers have it; an owner can
tick it for a custom role). There is no public address. The backup file includes the saved details.

**For the till.** Other parts of the server ask `customers.js` directly: `find(phone)` and
`search(text, limit)` give a short profile (name, number, orders, spent, last day, tags, note, blocked,
birthday, card, favourites), `remember({ name, phone })` keeps a name typed at the till for a number that
has never ordered, and `count()` is how many customers there are.

## Inventory: stock, recipes and costs (`/admin` → Inventory)

One stock room (`stock.js`, saved in `stock.json` in the data folder). People need the "Inventory"
permission; managers have it.

- **Items** are what you buy and keep: beans, milk, syrups, cups. Each has the unit you buy and count in
  (a bag) and the unit recipes measure in (grams), with how many of one are in the other (1 bag = 1000 g).
  The stock on hand is kept in the buying unit. The cost of one unit either follows your purchases (a
  weighted average of what is on the shelf and what just arrived) or stays what you typed. A low level
  says when to order, "order up to" says how many you like to have. An item with history is archived
  instead of deleted, so old reports stay right.
- **Recipes** say what one serving of a menu item uses. There is a main recipe, and changes for hot or
  iced and for each choice (flavour): a change sets one ingredient for that variant, 0 takes it out, the
  rest comes from the main recipe. Extras have recipes too. The page shows what each item costs to make,
  the menu price before VAT, what you keep and the food cost %.
- **Sales use stock by themselves.** When an order is paid, its recipes come off the shelf once, and the
  order keeps what it took and what it cost that day (`cost` on each line and on the order). A refund
  puts exactly that back; "not refunded after all" takes it again. Items with no recipe are skipped.
  Stock may go below zero (shown in red): a sale is never blocked.
- **Purchases** add stock and move the average cost. Extra costs on the invoice (delivery) are shared
  over the items by their value. A purchase entered by mistake can be cancelled.
- **Waste** (an ingredient, or a drink that was made: its recipe is what is wasted), **adjustments** (set,
  add or take out, with a reason) and **counts** (type what is on the shelf; the difference is kept in
  pounds) all go into one history, with who did it. Sales are one line for each item and day. The newest
  20,000 lines are kept.
- **Running low** lists what is at or under its low level, grouped by supplier, with how many to order
  and the order as text for WhatsApp.
- **Sold out by itself** (a switch on the Overview, off at the start): when an ingredient reaches zero,
  the menu items made with it are marked sold out. They are never switched back on automatically.
- Excel files: the items and levels, the history for any dates, and the menu costing. The backup file
  includes the stock room.

For reports and other modules, `stock.js` exports `usage(from, to)`, `summary(from, to)`, `value()`,
`low()`, `costOf(line)` and `costing()`.

## The till (`/pos`) and gift cards

`/pos` is the till: a full-screen page for a tablet or a phone at the counter (it can be added to the
home screen). People sign in with their admin account; they need the "The till" permission.
The server side is `till.js` (saved in `till.json`) and `gifts.js` (`gifts.json`); the screen is
`public/pos.html`, `public/js/pos.js`, `public/css/pos.css`. A till order is saved with the website's
orders, with `channel: 'till'`, so every report, the customer list and the stock room see it.

- **Selling.** Tap items (a choice sheet opens when an item has sizes, hot or iced, or extras),
  search by name, add a note to a line. Takeaway, dine in (pick a table) or delivery (your own
  zones and fees, or a delivery app such as Talabat, which is only recorded, nothing is sent to it).
- **The same prices as the website.** Happy hours, promotions and coupon codes come from Offers and
  are worked out by the same file (`public/js/offers-core.js`). The server works every bill out
  again; if a price or an offer changed while the order was open, the till shows the new total and
  asks again.
- **Customers and the Refill Card.** Type a mobile number: the till shows the name, the usual
  order, the stamps and a free drink that is ready. A card can be started at the till.
- **Discounts.** From the list made in Offers → Till discounts, or typed in with a reason (this
  needs the "Free discounts" permission).
- **Paying.** Cash with change, card machine, InstaPay or wallet, gift card, any mix of them, and a
  tip on top (a tip is never counted as a sale). The receipt prints on 80 mm paper through the
  browser's print dialog, or goes on WhatsApp.
- **Open bills and tables.** "Keep" parks a bill, for a table or by name. Bills can be split. Two
  screens editing the same bill are told so.
- **Shifts.** A shift starts by counting the drawer. Cash in, cash out and cash moved to the safe are
  written down with a reason. Closing counts the drawer again (optionally blind) and gives the Z
  report: sales, refunds, discounts, VAT, tips, each way of paying, and what the drawer should hold.
- **Refunds.** A till order is refunded at the till (needs the "Refund" permission and a reason).
  The money goes back the way it came: cash from the drawer, a gift card back onto the card. Free
  drinks and stamps are put right. "Already made" counts the ingredients as waste.
- **Gift cards.** A code like `RG-7K2M-9XQP` with money on it. Sold at the till (cash in the shift,
  not a sale until it is spent) or made in the admin panel. The holder checks the balance at
  `/gift?code=…`. Looking codes up is limited to 30 tries in 10 minutes for each address.

`/admin` → Till (the "Shifts and till setup" permission) has every shift with its Z report and a
CSV download, the gift cards, the tables with printable QR codes, and the setup: ways to pay,
delivery zones, delivery apps, tills, service charge, tips, the bar screen, and the receipt text.

What it does not do: it needs the internet (there is no offline queue), it prints through the
browser (no direct printer or cash-drawer control), refunds are for the whole bill, a kept bill
reaches the bar screen only when it is paid, and it does not send e-receipts to the tax authority.

### Delivery on the website

Off until you switch it on: `/admin` → Till → Setup → Delivery zones → "Offer delivery on the
website". The same zones serve the till and the website; only the zones switched on are offered,
and an optional line ("About 45 minutes") is shown with them. At checkout the customer picks
"Pick up at the bar" or "Delivery", chooses the area and types the address. The fee is added to the
total and paid online with the order; offers and codes apply to the items only. Below an area's
smallest order the Pay button waits and says how much is missing. The server checks the area, the
fee, the smallest order and the address again, so a changed fee or a closed area is caught before
paying.

The bar screen shows "Delivery · area" and the address, with "Out for delivery" and "Delivered" in
place of Ready and Collected; the customer's order page and Apple Wallet pass say "On its way". The
admin order, the orders CSV (area, address, fee) and Reports (kind "Delivery") show it too. Your
own rider delivers it: nothing is sent to a delivery company, and there is no map or live tracking.

## Reports (`/admin` → Reports)

One page for every sale, from the website and from the till. Pick a period (today, yesterday, the
last 7 or 30 days, this month, last month, or your own dates up to a year); every number is compared with the period just
before it. Test-mode orders are never counted. Four tabs:

- **Overview**: sales, orders, the average order and gross profit (or items sold, when no item has a
  recipe yet). Sales by day split into website, till and delivery apps (by hour for a single day).
  "When orders come in": a week from Saturday to Friday by hour, darker for busier. How sales split
  by channel and by kind (takeaway, dine in, delivery, delivery app).
- **Menu**: "What sells and what earns". Each item is placed by its share of the items sold and the
  profit on each one sold (price without VAT, minus the recipe cost). The lines are the menu's usual
  share (70% of an equal share) and the average profit per item, so items fall in four groups:
  **Stars** (keep), **Workhorses** (sell a lot, earn little: look at the cost or the price),
  **Hidden gems** (earn well, sell little: show them more) and **Rethink**. Compare items that do
  the same job by picking a section. The table sorts by sold, profit on each, margin or profit in
  all. Items without a recipe are listed apart, not placed. Best sellers, hot against iced, extras.
- **Money**: sales without VAT, discounts, refunds and tips; a list from menu prices down to gross
  profit; each way of paying; each discount, offer and code with how much it gave; delivery apps
  with their commission; refund reasons.
- **Team**: who sold what at the till (orders, sales, average, discounts, refunds, tips), cash counts
  by the person who closed the drawer (exact, over, short), customers (first time, came back, with a
  Refill Card), website checkouts left unpaid, and the top customers.

How the sums work:

- **Sales** is what customers paid, VAT included, after every discount, with delivery and service
  charges. Tips are not sales. Refunded orders are taken out and shown apart.
- **Item sales** is each line after its share of any discount. Charges (delivery, service) are not
  part of any item, so items plus charges equal sales.
- **Without VAT** takes the 14% VAT out of each order.
- **Gross profit** is item sales without VAT minus the ingredients, for the items that have a recipe
  only; the page says how much of the sales that covers. It is not net profit: rent, wages, bills
  and the delivery apps' commission are not in it. A line sold before costs were kept uses today's
  recipe cost, and the page says so.

Every table downloads as a CSV: items, days, payments, staff, discounts and hours
(`/api/admin/sales?from=YYYY-MM-DD&to=YYYY-MM-DD&csv=items`). The Reports permission opens the page.

## API and webhooks (`/admin` → API)

For an accountant's spreadsheet, a dashboard, a kitchen printer service or any other program. Only
owners open this page (the "API and webhooks" permission is never handed out with a custom role).
The page's "How to use it" tab has the full list with examples.

- **Keys.** Each key has a name and what it may read: Orders, Menu, Customers, Stock, Shifts and
  sales. A key like `rk_live_…` is shown once; only its fingerprint is kept. Keys only read: nothing
  can be changed or ordered with one. 120 requests a minute per key; wrong keys from one address are
  slowed down. A key can be switched off or deleted at once.
- **Reading.** `GET /api/v1/…` with `Authorization: Bearer rk_live_…`: `ping`, `orders` (by days,
  status, channel, or everything changed since a time), `orders/{id}`, `menu`, `customers`, `stock`,
  `shifts` (with the Z summary) and `summary` (sales for any days). Lists come in pages with a cursor.
  Phone numbers and addresses on orders only come with the Customers scope. Order tokens, card
  tokens, gift card codes and passwords are never in an answer.
- **Webhooks.** A public https address and the events to send: an order is paid, ready, collected or
  refunded; a shift is closed; a stock item runs low; a gift card is sold. Each message is signed
  (`X-Refill-Signature: t=…,v1=…`, HMAC-SHA256 of `t.body` with the webhook's own secret). A failed
  delivery is tried 4 times (at once, after 5 seconds, 30 seconds and 2 minutes); after 10 failed
  deliveries in a row the webhook switches itself off. Addresses inside a private network are
  refused, also when a name only resolves to one at sending time. "Send a test" checks it at once,
  and the Deliveries tab keeps the last 100 with what each system answered.
- Only orders in the current payment mode are seen: test orders while Kashier is in test mode, live
  ones once it is live. `API_CORS_ORIGINS` (comma-separated) lets named websites call the API from a
  browser; leave it unset otherwise.

## Staff attendance: fingerprint clock-in within 100 m (`/clock`, `/admin` → Attendance)

The team clocks in and out on their own phone, with their fingerprint or Face ID, and only at the café.

- **Set it up once.** In Attendance → Setup, stand inside REFILL and press “Use where I am now”, or paste
  the café from Google Maps (the long link, or the two numbers). The circle is 100 m by default (20 to
  1000). Print the QR code by the bar or send the link `/clock` to the team.
- **Each person, once.** They open `/clock` on their own phone (Safari on iPhone, Chrome on Android),
  sign in with their REFILL account (People → invite), press “Use my fingerprint”, and add the page to
  the home screen. A new phone works after a manager approves it in Attendance → Phones (a setting, on
  by default), so nobody can set up their phone for a colleague. Up to three phones per person.
- **Every day.** One big button: Clock in or Clock out. The phone asks for the fingerprint or face, then
  sends where it is. The server accepts it only when the phone is within the circle **and** its
  position is sure enough (±60 m by default) **and** fresh (under two minutes). The page shows the
  distance live and keeps the button off outside the circle. English and Arabic.
- **How the fingerprint is checked.** A web page cannot read a fingerprint. The phone makes a passkey
  (WebAuthn) that stays inside it and signs each clock-in only after its owner's fingerprint or face
  matched. `attendance.js` checks the signature against the key saved at setup, that the challenge is
  ours, single-use and two minutes old at most, that it was made on this site, that the phone says the
  person was verified, and that the key's counter never goes back (a copied key would). No library.
- **What the manager sees.** Right now: who is in, who is late, who is absent, refused tries, and a map
  of the circle with every clock-in and refused try. Timesheets for any period: hours, planned hours,
  late (after the grace minutes, 10 by default), left early, overtime, absences and forgotten
  clock-outs, per person and per day, with a CSV. Schedule: each person's week (Saturday to Friday,
  overnight shifts allowed); without a plan, people are only counted for the hours they work.
  A manager can add a missing clock-in or out, change a time or remove one; each change needs a reason
  and keeps who made it and the old time. A clock-in left open more than 16 hours shows as “no
  clock-out” to fix.
- **Extra safety.** “Only on the café Wi-Fi” also requires the café's internet address (added with “Add
  this network” from inside the café). Positions that look fake (under 3 m, or exactly the saved point)
  are flagged. Every refused try is kept with the person, distance and reason.
- **What it cannot do.** A phone can be made to report a false position (developer settings, fake-GPS
  apps); the Wi-Fi lock, the flags and the refused-try log make that visible, not impossible. On some
  phones “verified” can also mean the phone's PIN instead of the fingerprint. A passkey kept in iCloud
  Keychain or Google Password Manager also works on that person's other devices (the Phones tab says
  so); those devices still have to be at the café.
- **Pay and labour cost.** Pay lives in Salaries (below); an hourly rate can also be set in
  Schedule → the person. Timesheets then show each person's pay for the period (overtime past the
  plan at ×1.35 by default, set in Setup; Egyptian labour law asks at least ×1.35 by day and ×1.7 at
  night), the total labour cost, net sales (before VAT, website and till) and labour as a share of
  sales. Only people with the “Salaries” permission see pay, in the page and in the CSV.
- Permission: “Attendance” (managers and accountants by default). Everyone signed in can use `/clock`.
  The backup includes settings, plans, pay rates, clock-ins and the phone list (no keys).

## Salaries (`/admin` → Salaries, and “My payslips” on `/clock`)

Each month's payslips, worked out from Attendance, then approved and marked paid.

- **People.** Each person is paid **monthly** (a fixed salary) or **by the hour** (the hours clocked).
  Add up to six monthly allowances (transport, meals…), the job title, the start date (a first month
  started part-way is paid for the days from that date), the insurable wage, and how they are paid
  (cash, bank transfer, InstaPay, mobile wallet) with the account.
- **Payroll.** For the open month every payslip is live: monthly salary minus absent days (salary ÷ 30
  per day) and, if turned on, minutes late and left early (a day ÷ 8 per hour); or hours × the hourly
  rate. Overtime past the planned shift is paid at Attendance's overtime rate. Then allowances,
  bonuses and deductions (each with a reason that shows on the payslip), advances and the employee's
  social insurance share (11% of the insurable wage when turned on; the café's 18.75% shows as a
  cost). Net never goes below 0.
- **Approve, pay, reopen.** Approving freezes the month: a clock-in fixed later no longer changes it.
  Mark each payslip paid (date, method, reference), or everyone at once. A month can be reopened, with
  a reason, while nobody in it is marked paid. Every step goes to the activity log.
- **Advances.** Money given before payday, taken back in equal parts from the month you choose. An
  instalment never takes more than the payslip can carry; the rest moves to the next month. An advance
  can be closed early with a reason (paid back in cash, forgiven).
- **Payslips.** Print one from the payslip (A4, with signature lines) or download the month as CSV.
  Each person sees their own approved payslips and what they still owe on `/clock` → menu → My
  payslips, in English or Arabic.
- Income tax is not worked out: add it as a deduction if you take it at source, and check the rates
  with your accountant.
- Permission: “Salaries” (owners, and accountants by default). Managers do not see pay. The backup
  includes the settings, pay, bonuses, advances and approved months.

## Arabic (the admin panel, the till, the bar and pickup screens, `/clock`)

Every staff screen works in Arabic, right to left. Press **العربية** (in the admin side bar or top bar,
the till's top bar, the bar screen's header, the pickup page) and the screen reloads in Arabic; press
**English** to go back. The choice is kept on that device and shared by all the screens, `/clock` too.

- `public/js/i18n.js` loads first. In Arabic it turns the page right to left, loads the dictionary
  (`public/js/i18n-ar.js`) and translates everything the page shows as it appears: buttons, tables,
  pop-ups, tips, placeholders, toasts, error messages from the server and the activity log. Strings
  with values inside (“Approve {0}?”, “{0} orders”) are matched as patterns, with proper Arabic plurals.
  Dates and months come out in Arabic; digits stay 0–9. Menu items show their Arabic names.
- The words live in `tools/i18n-ar.json` (English → Arabic). To change a translation, edit it there and
  run `node tools/i18n-build.js`, which checks every entry and writes `public/js/i18n-ar.js`.
- After adding new screens or messages, `node tools/i18n-extract.js --missing` lists the English
  strings the dictionary does not have yet. Anything missing simply shows in English.
- What you type stays as you typed it: names, notes, menu items you add in English.

## Foodics (`/admin` → Foodics)

If the café runs Foodics, every paid website order can go into Foodics by itself: it shows on the Foodics
cashier and kitchen screens and counts in the Foodics reports. When the kitchen marks it done in Foodics, the
order turns ready on the bar screen and on the customer's pickup page.

It stays off until Foodics gives REFILL a developer app:

1. Email **support@foodics.com** and ask for an API (developer) app for your business. Ask for these scopes:
   `general.read`, `orders.limited.create`, `orders.limited.pay` and `orders.limited.read`, and also
   `customers.write` and `customers.list` to save the customer's name and phone. Give them these two addresses (also shown, with copy buttons, in `/admin` → Foodics):
   - Redirect: `https://therefillcafe.com/api/foodics/callback`
   - Webhook: `https://therefillcafe.com/api/foodics/webhook/<key>` (the key is made by the site; copy it from the panel)
2. In Hostinger → Node.js → Environment variables add `FOODICS_CLIENT_ID` and `FOODICS_CLIENT_SECRET` from the
   app Foodics sends, and `FOODICS_ENV=live` (leave it out, or `sandbox`, to try it on a Foodics test account first).
   Restart the app.
3. In `/admin` → Foodics press **Connect to Foodics**, sign in at Foodics and allow REFILL.
4. Pick the branch, then the payment method (press **Make “REFILL website” in Foodics** if there isn't one) and, if you want,
   a Foodics charge for delivery.
5. **Menu**: each item, in each size and hot or iced, needs a Foodics product, and each extra a modifier option.
   Same names match by themselves (**Match by name**); choose the rest from the lists.
6. Switch on **Send website orders to Foodics**. **Send till orders too** is only for when `/pos` is your café
   till and you want Foodics to see each sale.

What happens to an order:
- It is sent as paid in full (tips included), pickup, delivery or dine-in, with the REFILL order number, the
  customer's name and phone, notes and the pickup time. Prices follow the Foodics VAT setting.
- An order with an item that isn't matched waits in **Orders sent** and goes by itself as soon as you match it.
- If Foodics is busy or down, it tries again a few times. If Foodics may have got it but didn't answer, it is
  **not** sent again by itself: look for “REFILL #…” in Foodics, then press **Send again** only if it isn't there.
- If Foodics signs REFILL out (for example the access was removed), sending stops, the panel says so, and the
  orders wait until you connect again.
- Only the access token is kept, in `data/foodics.json`; the backup holds the matches, not the token.
  **Disconnect** forgets it and asks Foodics to cancel it.

Limits: Foodics decides who gets API access, and access in Egypt has not been confirmed with them. This was
tested against a stand-in Foodics server built from the Foodics API v5 documentation, not a real Foodics account,
so check the first few orders by hand.

## Cameras: the café's Hikvision cameras (`/admin` → Cameras)

The owner sees every camera from anywhere, inside the admin panel: live, what they caught, which hours were
recorded, and whether the recorder and its disks are healthy. It works with a Hikvision NVR or DVR (all the
cameras through one box) or a single Hikvision camera, over Hikvision's own web API (ISAPI).

- **Live**: every camera in a 1, 2×2, 3×3 or 4×4 grid, a new picture every 1.5–5 seconds, and **Full screen**
  for a wall view. Tap a camera for live on its own (a new picture as fast as the recorder sends it), **HD**
  for the main stream, **Save photo**, and arrows (or ← →) to the next camera.
- **Recorded**: under the live camera, a 24-hour bar of what that camera recorded on any day.
- **Events**: motion, a line crossed, someone in an area, a covered or lost camera, disk errors and more, each
  with a still from that moment. Filter by camera, by kind, or **Only when closed** (outside the opening hours
  in Settings). The owner chooses which kinds are kept. The last 500 events and 200 stills are kept.
- **Recorders**: model, serial, firmware, when it last answered, each disk's state and space, and each camera
  online or offline. The owner renames cameras for REFILL and hides the ones that should not show in Live.
- A recorder that cannot be reached, a camera going offline or a disk error shows at the top of the page and in
  the activity log. The log also shows each time someone opens the cameras (once an hour each).

Who sees it: the owner, and anyone given the **Cameras** permission under People (no role has it by default).
Only the owner adds, changes or removes a recorder.

Set it up (also in `/admin` → Cameras → Set-up):
1. On the recorder: Configuration → User Management → Add a user `refill`, level Operator, a strong password
   used nowhere else, with *Remote: Live View*, *Remote: Playback* and *Remote: Notify Surveillance Center*
   for the cameras the owner wants. Never use `admin`.
2. Configuration → Network → Advanced → Integration Protocol: *Enable Hikvision-CGI* on, authentication
   *digest*. Note the HTTP port (usually 80) and HTTPS port (usually 443).
3. On the café router, forward one outside port (for example 8443) to the recorder's local IP and its HTTPS
   port (or HTTP). Only that port: not RTSP, not 8000.
4. Get a fixed address: a static IP from the internet provider, or DDNS on the router (for example No-IP).
5. `/admin` → Cameras → Set-up → **Add a recorder**: that address, the outside port, HTTPS on, the `refill`
   user. REFILL tries it at once and finds every camera.

How it stays safe:
- The browser never talks to the recorder: every picture comes through this server, only to people signed in
  with the permission. The recorder's address and password never reach the browser.
- The password is kept encrypted (AES-256-GCM) in `data/cameras.json`. The key is `CAMERAS_KEY` if it is set
  in the Hostinger environment variables (recommended: any long random text), otherwise `data/cameras.key`.
  If `CAMERAS_KEY` changes, type the recorder password again. The backup has the cameras, not the password.
- With HTTPS, the recorder's own certificate is remembered the first time; if it ever changes, nothing is sent
  until the owner presses **Trust the new certificate**.
- A wrong password stops every request to that recorder at once (Hikvision locks a user after a few wrong
  tries) until the owner saves the right one.

Limits: this is fast pictures, not video. Browsers cannot play the recorder's video stream (RTSP/H.264)
without a converter on the server, which Hostinger's Node hosting does not run. For video with sound and for
watching recordings, use the Hik-Connect app (or iVMS-4200 on a computer); the bar shows which hours exist.
Each live viewer adds traffic on the café's upload. This was tested against a stand-in recorder built from the
Hikvision ISAPI documentation, not a real NVR: check it with the café's recorder before relying on it.
`CAMERAS_OFF=1` stops the background connections (health checks and events) without removing anything.

## Import from Excel or CSV (`/admin` → Import)

Bring data in from a spreadsheet instead of typing it: an Excel file (`.xlsx`) or a CSV, from Excel, Google
Sheets, Numbers (export to Excel first), or the export of another system such as Foodics.

What can be imported, and who sees it (each kind needs the matching permission):
- **Menu items and prices**: prices, names, Arabic names, descriptions, new items and flavours, status (hidden,
  sold out) and extras. The same columns as Menu → Download CSV.
- **Customers**: name, mobile, email, birthday, tags, note, blocked. A number that is here already gets the new details.
- **Inventory items** and **Suppliers**: unit, cost, levels, supplier, and what is on the shelf now.
- **Recipes**: one ingredient per row; a menu item in the file gets exactly the recipe in the file.
- **Gift cards**: from another system, with their balance. Our own codes (RG-…) update that card; any other code
  is kept in the card's note, so the same file can be imported twice without making cards twice.
- **Coupons** and **Staff pay** (monthly or by the hour; people are found by email or name in Team).

How it works:
1. Drop the file in. The kind of data, the sheet and the row with the column titles are guessed, and each column
   is matched to a field by its title (English or Arabic). Change any of them if they are wrong.
2. Every row is checked first and the page shows what it will do: new, changed (with the old and new value),
   no change, or the problem (a phone that isn't Egyptian, a price that isn't a number, an unknown menu item…).
   **Download the rows with a problem** gives them back as a CSV to fix.
3. **Import** applies the good rows. Rows with a problem are left out; fix them and import the file again.

Rules: an empty cell never clears what is there, and nothing is ever deleted. A menu import is published once, so
Menu → History can put the earlier menu back; new items start hidden unless you switch that off. Stock set from a
file shows in the stock history as “Imported from a file”. Each import is one line in the activity log.

Each kind has a **Template** (Excel or CSV, with a “How to fill” sheet) and **What you have now** — the easiest
way to change many things at once is to download what you have, change it in Excel, and import it back.

Limits: 5,000 rows and 10 MB per file. Old `.xls` files are not read: save them as “Excel Workbook (.xlsx)”.
A file is kept on the server for 30 minutes while you look at it, then forgotten.

## Apple Wallet and the Refill Card

- **Order ticket in Apple Wallet.** After paying, the order page offers "Add to Apple Wallet". The pass
  shows the order number, the items and a status. Its strip is the Refill cup filling up. When the bar
  taps **Ready**, the pass updates and the iPhone shows "Order #012: Ready at the bar"; after
  **Collected** it is voided.
- **The Refill Card (stamps).** Out of the box: one stamp per drink, five stamps and the sixth drink is
  on us. The owner changes all of that in `/admin` → **Refill Card** (kept in `data/settings.json`
  under `card`); nothing about it is fixed in the code. Online orders stamp the card automatically by
  those rules (the browser remembers the card), and a refunded order gives its stamps back. At the
  bar, staff open **Refill Card** on `/bar`, scan the QR code (tablet camera) or type the code
  (`RF-XXXXX`), and add stamps or give the free drink; when stamps are earned by money spent, the bar
  types the bill and the rules work out the stamps. Customers get their card at `/card` or on the
  order page, in Apple Wallet or in the browser (works on Android too).
- **Name and mobile number.** A new card needs a first name and an Egyptian mobile number, and there
  is one card for each number (kept as `01xxxxxxxxx`). On the order page the number comes from the
  order itself. If the number already has a card on another phone, an online order's stamps go to
  that card; nobody is handed someone else's card. The bar can find a card by typing the number
  instead of scanning. Cards made before this are asked for their number on `/card`.
- **Artwork:** `node website/tools/build-wallet.js` renders `wallet/assets/` (icon, logo, order and
  card strips) in the Refill identity. There is a card strip for every stamp count and every state,
  `card-<stamps>-<have>.png` (`card-5-3` is three of five); `build-wallet.js cards` redraws only those.
- **Data:** cards in `data/cards.json`, Wallet registrations in `data/wallet.json` (not in git).
- **Signing:** passes are signed with the Pass Type ID certificate and Apple's WWDR G4 intermediate
  (`wallet/AppleWWDRCAG4.pem`) using the bundled `lib/node-forge`; updates are pushed through APNs with
  the same certificate. Apple Wallet switches on only when all of these are set:

| Name | What |
|---|---|
| `APPLE_TEAM_ID` | Apple Developer Team ID (Membership page) |
| `APPLE_PASS_TYPE_ID` | e.g. `pass.com.therefillcafe` |
| `APPLE_PASS_CERT` | the Pass Type ID certificate (PEM, or base64 of the PEM) |
| `APPLE_PASS_KEY` | its private key (PEM, or base64 of the PEM) |

The "Add to Apple Wallet" button uses `public/assets/wallet-badge.svg`; replace it with Apple's
official badge artwork from the Add to Apple Wallet guidelines (Apple developer sign-in required).

## In-store menu screens (two 43" portrait TVs)

- **Screen 1 (drinks):** `https://therefillcafe.com/screen/1` · **Screen 2 (bakehouse & kitchen):** `/screen/2`.
- One **72-second loop**: page A with the stage on top and the menu with prices underneath (coffee /
  bakehouse), then the two TVs join into **one picture** for the Refill Card (its cups fill across both
  screens: as many stamps, and the same words, as set in `/admin`; if the card is switched off there,
  "order ahead" plays in its place), then page B (not coffee / kitchen), then a second joined moment: **order ahead** with a QR code.
- **Live and in sync:** both screens take their time from the server (`/api/time`), so the joined moments
  line up. Names, prices and extras come from the live menu. Press Publish in `/admin` (a price, a
  sold-out switch, an extra) and both TVs load the new menu **at the same moment**, about a minute
  later, hidden behind the next joined moment; nobody touches the TVs. The same happens after an update
  of the site. A TV that is offline at that moment keeps showing the menu it has and catches up when
  the internet is back.
- **The stage:** the top of each menu page has no frame. One item at a time steps onto it: its photo
  floats in, the light behind it takes the colour of the item itself (read from its photo: matcha turns
  the stage green, berries plum, coffee and pastry warm brown), its name, Arabic name and description
  are written beside it, a price seal is stamped, and its line in the list lights up. After 6.5 s it
  leaves and the next one arrives on the other side in a different arrangement: a ring of turning text,
  an arch, a halo, or a short film playing inside an arch. Each loop shows the next four items of the
  page (one of them a film, where the page has any), so every item with a price and a photo gets its
  turn. Items with a hot and an iced photo, or one photo per flavour, show the next one each time round.
  Sold-out and coming-soon items are skipped.
- **Extras:** each menu page ends with one line of the extras offered with something on that page
  ("Extras · Extra shot +15 · Extra sauce +15"). Extras switched off in `/admin` leave the line.
- **Films:** `public/assets/screens/*.mp4` with a `.jpg` still each (8 slow-motion Higgsfield clips:
  latte art, iced Spanish latte, matcha, hot chocolate, fudge cake, San Sebastián, croissant, French toast).
  The mapping film → menu item is at the top of `public/js/screen.js`. A browser that will not play
  video shows the still in the arch.
- **Any resolution:** the layout is drawn at 1080 × 1920 and scaled to the TV, so it is sharp on 4K panels.
- **Rotation:** if a TV is mounted upright but still outputs a landscape picture, the page turns itself a
  quarter turn clockwise. Add `?rotate=270` if it comes out upside down, or `?rotate=0` to switch turning off.
- **Video files for USB:** `node website/tools/build-screens.js <clips-dir> <out-dir>` (with the site running
  on :3100) exports `refill-screen-1-4k.mp4`, `refill-screen-2-4k.mp4` and 1080p versions. Two separate
  USB players are not frame-synced, so the joined moments can drift; the web version stays in sync.

**Smooth on any TV: `/tv/1` and `/tv/2` (recommended for the Haier TVs).** The animated page draws every
frame in the TV's browser, and a TV's small processor stutters on it. `/tv/1` and `/tv/2` show the same screens
as one ordinary 1920 × 1080 video, which every TV plays in hardware, smoothly:

- **Recorded on GitHub, by itself.** `.github/workflows/tv-screens.yml` checks every 10 minutes whether the live
  menu (`/api/time` → `v`) differs from the one recorded. If it does, it records both screens from the live site
  with `website/tools/build-tv.js` (one machine per 72-s loop, all at once, about 5–10 minutes), as many loops as it
  takes to show every item (now 5: a 6-minute video, about 50 MB per screen), and publishes them as files of the
  release **screens** (`tv.json` says which menu they show). Actions → TV screens → Run workflow records again
  straight away.
- **Never a wrong price.** A TV plays the video only while it shows the live menu. After Publish in `/admin` the TV
  shows the animated page until the new recording is out, then goes back to the video in the middle of a
  takeover, where the cut cannot be seen.
- **In step:** both TVs play the same moment by the server's clock, so the joined moments still line up.
- **Turned already:** the video is 1920 × 1080 with the menu turned a quarter turn clockwise, for a TV mounted
  upright whose picture stays landscape (no work for the TV). `?rotate=270` for a TV turned the other way.
- If the video cannot load (no internet, GitHub down), the TV shows the animated page and tries again after
  5 minutes.

**TV setup (web):** set each TV to portrait (or mount it rotated and set the TV's rotation),
open the link in the TV's browser or on a small Android TV / Fire TV stick with a kiosk browser (for
example Fully Kiosk Browser: start URL `https://therefillcafe.com/tv/1`, auto-start on boot, keep
screen on), and tap once to go full screen.

## The Refill cup

The loader and every product frame use the logo's own geometry (cup width 1, lid 1.095 wide and 0.084
thick, gap 0.17, cup 0.94 tall with a round bottom). On load the cup fills with coffee as the page's
images actually arrive, the lid drops on, and the page opens. Products are served in the same cup
shape, and the rating page asks you to fill a cup.

## Settings: links, opening, ordering and ratings

Edit `site.config.json`, or set the matching environment variable in Hostinger (Environment variables):

| `site.config.json` | Env variable | What it does |
|---|---|---|
| `isOpen` | `IS_OPEN` | `false` (now): the top bar says "Opening soon". `true`: it shows live "Open now · until 00:00" or "Closed · opens 07:00". |
| `instagram` | `INSTAGRAM_URL` | Shows the Instagram links. |
| `maps` | `MAPS_URL` | Shows the "Directions" button. |
| `orderUrl` | `ORDER_URL` | `/order?table=07` redirects here with the table number. Empty: opens the menu with a "Table 07" note. |
| `rateUrl` | `RATE_URL` | `/rate?table=07` redirects here. Empty: shows the built-in rating page. |
| `googleReviewUrl` | `GOOGLE_REVIEW_URL` | After a 4 or 5 cup rating, offers "Tell everyone on Google". |
| `rateWebhookUrl` | `RATE_WEBHOOK_URL` | Each rating is also POSTed here as JSON (for example a Google Sheet or Zapier hook). |

Links with nothing set are hidden, so nothing on the site is a dead link. Opening hours (07:00 to
00:00) live in `menu-data.js` under `hours`.

**Table QR signs:** point them at `https://YOUR-DOMAIN/order?table={table}` and
`https://YOUR-DOMAIN/rate?table={table}` (see `../qr-signs/config.json`).

**Ratings:** the `/rate` page sends `{score, table, note}` to `/api/rate`. Each one is written to the
server log as a `[rating]` line (Hostinger: Runtime logs) and forwarded to the webhook if set.
Hostinger replaces the app folder on every deploy. Everything the site saves (accounts, orders, cards,
menu edits) therefore lives in the data folder outside it (see `DATA_DIR`); ratings are not stored at
all, so set the webhook to keep them.

## Before launch, check

- The menu in `menu-data.js`: house names, descriptions, Hot / Iced availability, and prices.
- Exact address and the maps link; opening date; hours.
- The images are AI visualisations made from the designer's 3D render (the bar in four lights,
  three time-lapse clips) and AI product photos. Swap in real photography once the café is open.

## How it is built

- `public/js/day.js`: the hero. 49 frames (`public/assets/day/l` landscape, `/p` portrait for
  phones) are drawn on a canvas and cross-faded, so the light moves smoothly at any minute. Key frames
  load first, the rest stream in. On load the day plays from 06:00 to the current time in Cairo.
- `public/js/menu.js`: renders the menu, the desktop stage, the phone sheet (swipe down to close),
  the tab underline that follows your scroll, the Hot / Iced switch, flavour chips and the spin.
- `public/js/site.js`: top bar, index overlay, reveals, smooth wheel scrolling (Lenis), the counter
  rail.
- `public/vendor/`: GSAP 3, ScrollTrigger and Lenis, vendored (no CDN).
- `source/`: the Higgsfield originals (bar stills, time-lapse clips, product cut-outs).
  `tools/build-media.sh` turns them into the web files.
- Fonts are self-hosted: Montserrat (display), Inter (text), Alexandria (Arabic).
- `prefers-reduced-motion` is respected: no intro, no parallax, the hero jumps straight to now.

## Moving to Brewzy

REFILL is moving onto Brewzy (brewzy.co), where it runs as a café with its own site (`sites/refill/` in the brewzy
repository). While `moveTo` is set in `site.config.json`, `moveout.js` sends a copy of the data folder and the keys
to Brewzy by itself, a little after each start and whenever something changed. Brewzy only takes a copy after asking this
domain to confirm it, so no password is involved. `"moveClosed": true` closes this site for the move itself and sends
the final copy; after that the café lives on Brewzy. `/.well-known/brewzy-move/status` says how the last copy went.
