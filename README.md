# 🧭 TripSplit

Group trips are fun until someone has to work out who owes whom. TripSplit is my answer to that: a small web app where a group can plan a multi-stop route together, add expenses as the trip goes on, and get a clear settlement at the end. I built it solo for the GDG IIT Patna × Hack2Skill one-day hackathon.

- **Live app:** https://tripsplit-zeta-azure.vercel.app
- **Code:** https://github.com/monikapoonia/tripsplit
- **Demo trip:** on the live app, tap *Join with a code* and enter **7POPP7**. It is the Rajasthan trip from the problem statement (Aman, Riya, Karan and Neha, who joins late), already closed, so you can open the Summary tab and see the final settlement straight away.

## A quick look

| Route | Spend | Balance | Summary |
|---|---|---|---|
| ![Route](screenshots/route.png) | ![Spend](screenshots/expenses.png) | ![Balance](screenshots/balance.png) | ![Summary](screenshots/summary.png) |

| Map (extra) | Photos (extra) |
|---|---|
| ![Map](screenshots/map.png) | ![Photos](screenshots/photos.png) |

## What's in the demo trip

This follows the sample scenario from the problem statement. The trip runs from 8 to 13 December 2026 (Day 1 to Day 6) and is already closed.

**Route:** Delhi → Jaipur (train) → Ajmer (cab) → Pushkar (bike) → Udaipur (bus). Ajmer was added later, in the middle of the planned route.

**People:** aman (admin), Karan and Riya joined on 8 Dec. Neha joined on 11 Dec (Day 4).

| Expense | Amount | Category | Date | Paid by | Split between |
|---|---|---|---|---|---|
| Hotel booking (fixed) | ₹9,000 | stay | 8 Dec | aman | aman, Karan, Riya |
| Dinner (fixed) | ₹2,400 | food | 9 Dec | Riya | aman, Karan, Riya |
| Scooter rental | ₹1,200 | transport | 11 Dec | Karan | aman, Karan, Riya, Neha |

**Result:** the total is ₹12,600. Neha wasn't on the trip for the hotel or the dinner, so she only shares the scooter (₹300).

| Person | Paid | Used | Balance |
|---|---|---|---|
| aman | ₹9,000 | ₹4,100 | is owed ₹4,900 |
| Karan | ₹1,200 | ₹4,100 | owes ₹2,900 |
| Riya | ₹2,400 | ₹4,100 | owes ₹1,700 |
| Neha | ₹0 | ₹300 | owes ₹300 |

**Settlement (3 payments):** Karan pays aman ₹2,900, Riya pays aman ₹1,700 and Neha pays aman ₹300.

## What you can do with it

**Trips and people**
- Create a trip with a name, origin, destination, dates and currency (INR, USD, EUR, GBP or AED).
- Invite friends with a join code or a link (`?code=XXXXXX`).
- Anyone can join an ongoing trip. When joining, they can pick the date they joined (leave it empty and it uses today).
- The admin can change a person's join date, or set a leave date. After that date, the person isn't charged for new expenses.
- There are two roles: Admin (join and leave dates, make someone admin, delete expenses, close the trip) and Member.
- Everyone sees the same data. Changes show up through Supabase Realtime, and the app also refreshes every 15 seconds as a backup.

**The route**
- Start and end points plus as many stops in between as you like.
- Add a stop anywhere, even in the middle of a route that's already planned. You can also edit, remove and reorder stops.
- Pick a travel mode for every leg: car/cab, bus, train, flight, bike or walking.
- Each stop can hold arrival and departure time, how long you'll stay, and notes.

**Money**
- Add an expense with a title, amount, category (stay, food, transport, activities, shopping, other), date, who paid and who it's split between.
- Split it equally, or enter exact amounts per person.
- Mark an expense as fixed or pre-booked (hotel, tickets) and enter it up front.
- The Balance tab always shows who is owed and who owes.

**At the end of the trip**
- The admin closes the trip, which locks the expenses.
- The Summary tab shows the total, what each person paid against what they actually used, a category chart, a day-by-day spending chart, and the settlement plan.

## Extras

- 🗺️ **Route map.** Stops are located using OpenStreetMap and drawn on a Leaflet map, with an approximate straight-line distance for each leg.
- 📸 **Shared photos.** Anyone on the trip can upload photos with captions. They're stored in Supabase Storage.
- ✨ **AI travel suggestions (optional, and not turned on in the live demo).** For each stop, it can suggest travel tips, places to see and local food, using Gemini through a small Vercel function (`api/suggest.js`). It never touches any money calculation. It needs a `GEMINI_API_KEY`, which I haven't set on the live site, so the button there just says suggestions are unavailable. Nothing else in the app depends on it.

## How the money logic works

All the money code is plain, deterministic code in [`src/logic.js`](src/logic.js). No AI is involved. Amounts are stored as whole paise, so there are no floating-point surprises.

**Late joiners and early leavers.** A person is included in an expense if they had joined on or before the expense date and hadn't left before it. The expense form ticks those people for you and greys out the others. The admin can still tick someone manually if they really should share a cost. In the demo, Neha joins on Day 4, so she isn't charged for the hotel or the Day 2 dinner, only for the scooter rental.

**Rounding.** If an amount doesn't divide evenly, everyone gets the rounded-down share and the leftover paise are handed out one by one. So the shares always add up to the exact total. For exact-amount splits, the app won't save unless the amounts add up to the total.

**Balances.** The payer is credited the full amount and everyone in the split is debited their share. If the payer is also in the split, they simply aren't owed their own share. Across the group, balances always add up to zero.

**Settlement.** The app repeatedly takes the person who owes the most and the person who is owed the most and settles as much as it can between them. This cancels circular debts (A owes B owes C owes A ends up as no payments) and gives at most *n − 1* payments for *n* people.

You can run the tests with `npm test`. They check rounding, joining and leaving, the demo scenario (the balances add up to zero and it takes three payments) and circular debts.

## Edge cases I made sure to cover

| Situation | What happens |
|---|---|
| Someone joins mid-trip | They aren't charged for earlier expenses unless the admin includes them |
| Someone leaves early | They aren't charged for expenses after they leave |
| An expense is split between only some people | Only those people are affected |
| The payer is part of the split | Their own share isn't counted as owed to themselves |
| The amount doesn't divide evenly | Leftover paise are shared out, so the total matches exactly |
| Circular debts | They cancel out in the settlement |
| Two people editing at once | Each change is its own row update or insert, so one person can't overwrite another's work |
| A stop is added between two others | Stops use fractional positions, so everyone sees the new order without renumbering |
| The travel mode changes on a leg | It's saved on that leg and shown to everyone |

## Built with

React 18, Vite, Supabase (Postgres, Realtime and Storage), Recharts, Leaflet, and Vercel for hosting. Gemini is optional, for the AI suggestions.

## Run it yourself

```bash
git clone https://github.com/monikapoonia/tripsplit
cd tripsplit
npm install
cp .env.example .env    # then fill in your values
npm run dev
npm test                # runs the logic tests
```

1. Make a free Supabase project.
2. In its SQL Editor, run `supabase.sql` first, then `extras.sql` (this adds the map, AI suggestions and photos).
3. Put your project URL and anon key in `.env`.

### Environment variables

| Name | Where it goes | What it's for |
|---|---|---|
| `VITE_SUPABASE_URL` | client | Your Supabase project URL |
| `VITE_SUPABASE_ANON_KEY` | client | Your Supabase anon (public) key |
| `GEMINI_API_KEY` | server only (Vercel) | Optional. Turns on AI suggestions. Free key at aistudio.google.com/apikey |

No secrets are in the repo. `.env` is ignored by git, and `.env.example` lists the names. The AI route only runs on Vercel, so suggestions won't work under `npm run dev`.

To deploy, import the repo into Vercel, add the variables above, and deploy.

## Things I'd improve with more time

- **Real login.** Right now there are no accounts. Your identity is stored in your browser, and admin rights are enforced in the app, not in the database. The database policies are open, which is fine for a hackathon demo but not for real use. The next step would be Supabase Auth with proper row-level security.
- **Road distances.** The map shows straight-line distances, not driving distances.


