/**
 * The in-app guide: written for anyone in the household, including a read-only parent.
 * Plain words first; every term that needs it is in the glossary. Keep this in step with
 * the screens — each "?" link on a screen header points at one of these section ids.
 */

export type GuideSectionId = "idea" | "log" | "month" | "track" | "alerts" | "funds" | "plan" | "goals" | "compare" | "surplus" | "household" | "settings";

export interface GuideSection {
  id: GuideSectionId;
  title: string;
  /** one or two sentences: what this part of Paisa is for */
  lead: string;
  /** the screen(s) this section is about */
  screens: Array<{ label: string; href: string }>;
  /** ordered steps, when the order matters */
  steps?: string[];
  /** facts worth knowing, in any order */
  notes?: string[];
}

export const GUIDE: GuideSection[] = [
  {
    id: "idea",
    title: "The idea in one minute",
    lead: "Paisa is the household notebook, but it does the adding up. You log what you pay; Paisa works out what is left, warns you before a limit breaks, and shows when your savings goals will arrive.",
    screens: [{ label: "Home", href: "/" }],
    notes: [
      "Cash out and expense are two different numbers. Cash out is everything that left the bank. Expense is what was actually used up. The difference is savings — chits and money put into funds count as savings, not spending.",
      "Savings come first. Income minus savings minus fixed bills is what is left for everyday spending, and that is what the category caps share out.",
      "Every amount is grouped the same way as the paper ledger: commitments (rent, loan, church, bills), house (groceries, milk, medicines…) and extra (gifts, travel, clothes).",
      "Any figure you can tap opens the entries it was added up from.",
      "When something has not been entered yet — your income, a goal's target — Paisa says “not yet entered” instead of guessing.",
    ],
  },
  {
    id: "log",
    title: "Log a spend",
    lead: "Add an expense right after you pay. Paisa asks two questions — what was it for, and how much — and that’s it. It works without internet too.",
    screens: [
      { label: "Add expense", href: "/?add=1" },
      { label: "Expenses", href: "/expenses" },
    ],
    steps: [
      "Tap Add expense (on a phone, the green button at the bottom right; on a computer, top left).",
      "Tap what it was for — Groceries, Milk, Medicines… The rest are under “More categories”. Something you added recently is listed under “Add again”: one tap fills in everything.",
      "Type the amount on the keypad, just like a UPI app, and tap Save.",
      "You will see “Saved” with a green tick. Tap Add another expense, or Done.",
    ],
    notes: [
      "Today and UPI are already chosen. Tap Yesterday or Earlier, or Cash or Card, if that is what happened. Paisa remembers how you paid last time.",
      "The small amounts under the big number are what you usually pay for that thing — tap one instead of typing.",
      "“Add a note or more details” lets you write a note, mark it Not paid yet (○ pending), keep it Only for me (out of the shared limits) or hide the note from others. The amount always counts.",
      "If a category is already over its limit, Paisa says so in red and the button changes to Save anyway. Nothing is ever blocked.",
      "Added the same amount for the same thing a few minutes ago? Paisa asks whether you meant to add it again.",
      "No internet? The entry is kept on the phone and sent by itself when you are back online.",
      "Pressed Save by mistake? Tap Undo on the Saved screen. To change an older entry, open Expenses and tap it.",
      "Changed your mind before saving? Tap ×, tap outside the panel, or on a phone pull it down by its top edge. Nothing is saved.",
    ],
  },
  {
    id: "month",
    title: "Plan the month",
    lead: "Tell Paisa what comes in, and it works out what can be spent after savings and fixed bills. Then share that out as caps per category.",
    screens: [{ label: "Budget", href: "/budget" }],
    steps: [
      "Under Income, add each person’s take-home pay for the month.",
      "Keep “Savings first” selected. Paisa takes off the savings your goals need and your fixed bills (rent, EMI…) and shows what is allocatable.",
      "Committed savings counts, for each fund, what its target needs this month or the recurring payment that goes into it (like a monthly SIP), whichever is bigger, plus every chit payment.",
      "Give each category a cap. “Suggest from 3-month average” fills them from what you really spent; “Distribute remaining evenly” shares out the rest.",
      "Tap Save budget.",
    ],
    notes: [
      "Rollover carries a category’s unspent amount into next month.",
      "Next month, “Copy last month” brings the caps across in one tap.",
      "If the plan does not fit the income, a red box says by how much and offers three fixes: push a goal’s date, lower its target, or cut the largest want.",
      "Spend first is the old way: type a monthly amount yourself and savings get whatever is left.",
      "The month closes on the 1st by itself: caps roll over, goals are marked met or missed, and next month’s plan is copied.",
    ],
  },
  {
    id: "track",
    title: "Stay on track",
    lead: "Home answers one question: how is this month going? Open it whenever you want to know whether you can afford something.",
    screens: [{ label: "Home", href: "/" }],
    notes: [
      "Remaining is what is left of this month’s plan. Safe to spend today is that amount divided by the days left, including today.",
      "The pace badge reads On track, At risk (heading up to 10% over the plan) or Over pace.",
      "Category caps show a bar each; they turn amber at 80% and red at 100%.",
      "Latest lists the newest entries, with ✓ settled and ○ pending totals, like the ticks in the notebook.",
      "With two people in the household, the Both / name switch shows one person’s share.",
      "Every Sunday morning a Weekly check card appears: spending against the week’s plan, the biggest category and expense, and a suggestion. Tap Reviewed when you have read it — if the week came in under plan, you can send the difference to a fund at the same time.",
      "The arrows beside the month move to earlier or later months.",
    ],
  },
  {
    id: "alerts",
    title: "Alerts",
    lead: "Paisa tells you when something needs attention — once, not every time you open the app.",
    screens: [{ label: "Alerts", href: "/alerts" }],
    notes: [
      "A category reaching 80% of its cap gives one warning; reaching 100% gives one critical alert. Each fires once per category per month.",
      "Other alerts: a plan that does not fit the income, an EMI or bill due in two days, money taken out of a fund, a fund reaching 25 / 50 / 75 / 100%, an unusually large expense, and the weekly check.",
      "Open takes you to the place the alert is about; Dismiss removes it.",
      "With notifications switched on in Settings, the phone also gets a nudge at 9 pm on days nothing was logged.",
    ],
  },
  {
    id: "funds",
    title: "Save for goals",
    lead: "Funds are the pots your savings go into. Each one shows how much it needs per month, how much it is really getting, and the month it will be reached.",
    screens: [{ label: "Funds", href: "/funds" }],
    steps: [
      "Open a fund and, under Settings, enter its target and target date.",
      "Add money to it whenever you save, or let a recurring rule do it.",
      "Watch Required / month against Actual / month. On track means you are saving enough; At risk means at least 80% of what is needed; Off track means less.",
      "To rename a fund or change its icon, target or date, open it and use Settings, then Save settings.",
      "To delete a fund, open it and tap Delete fund at the bottom. Its contributions and any recurring payment into it are removed from every total too. If you only want it to stop asking for money, use Pause or Mark complete instead.",
    ],
    notes: [
      "Kinds of fund: the emergency fund (months of expenses kept aside), long-term goals (car, house), sinking funds (a known bill you save towards monthly, like insurance), chits, and investments (a mutual fund or SIP).",
      "An investment fund counts what you put in, not what it is worth today — Paisa does not track market value. If the SIP is for something specific, like the house, you can make it a long-term goal instead. Distribute money skips investment funds.",
      "For a monthly SIP, add it under Settings → Recurring as a monthly payment into the fund. It is then added to the fund on its day each month, and Budget sets it aside as committed savings — even with no target, or once the target is met.",
      "To fix a wrong contribution, use Withdraw instead with a reason like “entered by mistake”.",
      "Chit payments are recorded as savings here, not as expenses.",
      "Taking money out needs a reason, and Paisa shows how many months it delays the goal before you confirm.",
      "Distribute money shares out a lump sum in a fixed order: bills due within three months, then the emergency fund, then goals by priority.",
      "On the car or house goal, the Big-purchase planner shows the down payment, the loan’s EMI and how long you will wait. Slide the down payment to see the trade-off.",
    ],
  },
  {
    id: "plan",
    title: "See the long-term plan",
    lead: "The Plan screen projects every fund over the next two years at the pace you are saving now, so you can see which goals arrive late.",
    screens: [{ label: "Plan", href: "/plan" }],
    notes: [
      "The dashed line is where you would be if you saved exactly what is required.",
      "The timeline shows each goal’s target month against the projected month, with how many months late or early.",
      "Chits are shown too, on their fixed schedule: one payment a month until every month is paid. The timeline gives the month a chit is paid up and its payout month. What-if does not change chits, and the cash figure does not include chit payments.",
      "What-if lets you try ideas — more income, an extra amount per month, pushing or dropping a goal — and see the effect at once. Nothing is saved until you tap Apply.",
      "Every assumption behind the projection is listed under the chart.",
    ],
  },
  {
    id: "goals",
    title: "Set a goal for the month",
    lead: "One measurable target for this month. Paisa checks it for you — no ticking boxes.",
    screens: [{ label: "Goals", href: "/goals" }],
    steps: ["Pick a type: save an amount, keep a category under an amount, cut a category against its 3-month average, have a number of no-spend days, or log every day.", "Fill in the amount or number and tap Add goal."],
    notes: [
      "The ring fills as the month goes. If the month is about 70% through and the goal is going to be missed, you get one alert.",
      "At the month’s close each goal is marked met or missed. With “carry” ticked it comes back next month.",
      "The grid at the bottom shows the last twelve months; streaks count months in a row.",
    ],
  },
  {
    id: "compare",
    title: "Compare months and spot trends",
    lead: "Compare shows exactly which lines made a month higher or lower. Insights shows the longer picture.",
    screens: [
      { label: "Compare", href: "/compare" },
      { label: "Insights", href: "/insights" },
    ],
    notes: [
      "Choose a month and what to compare it with: the month before, the same month last year, a 3, 6 or 12-month average, or any month.",
      "The bar chart adds up line by line to the total change. Red bars rose, blue bars fell.",
      "Each line is labelled: new, stopped, spike (up 50% or more), creeping (rising a little three months running), improved, up, or flat.",
      "Merged categories (like “fruits” and “snacks” becoming “fruits & snacks”) are compared as one, so a rename never looks like a change.",
      "Insights has the twelve-month charts. Every chart has a Table button to read the exact figures.",
    ],
  },
  {
    id: "surplus",
    title: "Decide what to do with what’s left",
    lead: "Surplus shows what remains after savings and every expense, and a ladder of what to do with it, in order.",
    screens: [{ label: "Surplus", href: "/surplus" }],
    notes: [
      "The ladder goes: insurance gaps first, then the emergency fund, then paying off a loan versus saving, then bills you are saving for, then goals by how soon they are needed, then where chit payouts should go. It stops where the money runs out.",
      "Insight cards point out things in your own numbers, like a payment that stopped or a cost that keeps creeping up. Snooze hides a card for a week; Dismiss hides it for the month.",
      "This is arithmetic and general guidance only — not investment advice. For anything large, speak to a registered adviser.",
    ],
  },
  {
    id: "household",
    title: "Share it with the household",
    lead: "Everyone in the household sees one ledger. Paisa keeps track of who paid what and what is fair.",
    screens: [{ label: "Household", href: "/household" }],
    steps: [
      "The owner opens Household → Invite and taps Create link. Paisa does not send an email: tap Copy and send the link yourself, on WhatsApp or by message. It works once and lasts seven days.",
      "The other person opens the link, signs in with their own Google account and taps Accept.",
    ],
    notes: [
      "Roles: owner (everything, including invites), member (adds and edits), viewer (can look, cannot change anything — good for a parent).",
      "Typing an email when you create the link does not send anything; it only means that Google account is the one that can accept.",
      "If the link will not work for them: it may be over seven days old or already used, they may be signed in with a different Google account, or they may already have started a household of their own (remove that first). Make the link from the live app, not from a copy running on your own computer.",
      "Fair share splits shared costs by income: if one person earns 60% of the household income, their fair share is 60% of shared costs. Settle-up shows who owes whom to even it out.",
      "Changes made on one phone appear on the other within a minute, with a short note saying who added what.",
    ],
  },
  {
    id: "settings",
    title: "Settings, safety and backups",
    lead: "Settings holds the household’s preferences and everything that runs by itself.",
    screens: [{ label: "Settings", href: "/settings" }],
    notes: [
      "Set a 4-digit PIN; Paisa asks for it when you come back to the app after a couple of minutes away.",
      "Recurring: rent, EMIs and chits are added automatically on their day. A rule that points at a fund adds savings, not an expense. “Post due now” adds anything due straight away.",
      "Categories can be renamed, archived (old entries stay), or merged — the old name keeps working in comparisons.",
      "Archiving a category, stopping a recurring payment, or removing a payee or policy asks first, so a stray tap changes nothing.",
      "Insurance policies feed the Surplus ladder’s first step. Add term life or health cover here when you have it.",
      "Loan balance and rate unlock the loan-versus-saving step on Surplus.",
      "Download a JSON backup now and then. Restoring the same file twice changes nothing.",
    ],
  },
];

export interface GlossaryEntry {
  term: string;
  meaning: string;
  section?: GuideSectionId;
}

export const GLOSSARY: GlossaryEntry[] = [
  { term: "Cash out", meaning: "Everything that left the bank in the month: expenses plus money put into savings and chits.", section: "idea" },
  { term: "Expense", meaning: "Money that was used up — the spending part of cash out. Savings are not expenses.", section: "idea" },
  { term: "Chit", meaning: "A monthly saving scheme that pays out a lump sum later (VM chit, Jos Alukkas). Paisa counts the monthly payment as savings.", section: "funds" },
  { term: "Cap", meaning: "The most you plan to spend in one category this month.", section: "month" },
  { term: "Rollover", meaning: "Carrying a category’s unspent amount into next month’s cap.", section: "month" },
  { term: "Savings first", meaning: "Planning order: income, minus savings, minus fixed bills, and only then everyday spending.", section: "month" },
  { term: "Allocatable", meaning: "What is left for category caps after savings and fixed bills.", section: "month" },
  { term: "Safe to spend today", meaning: "What is left of the month’s plan divided by the days left, including today.", section: "track" },
  { term: "Pace", meaning: "Whether the month, at its current speed, ends within the plan (on track), a little over (at risk) or more (over).", section: "track" },
  { term: "Commitments · House · Extra", meaning: "The three groups from the paper ledger: fixed monthly payments, everyday household costs, and occasional costs.", section: "idea" },
  { term: "✓ Settled · ○ Pending", meaning: "Paid already, or planned but not yet paid — the ticks and circles from the notebook.", section: "log" },
  { term: "Personal", meaning: "An entry kept out of the shared category caps but still counted in the household total.", section: "log" },
  { term: "Private", meaning: "An entry whose note the other person cannot see. The amount still counts.", section: "log" },
  { term: "Fund", meaning: "A pot of savings with a purpose: emergency, a goal, a sinking fund, a chit or an investment.", section: "funds" },
  { term: "Investment fund", meaning: "A fund for a mutual fund or SIP. Paisa counts what you put in, not the market value.", section: "funds" },
  { term: "Emergency fund", meaning: "Months of expenses kept aside in case income stops. Paisa aims for six months unless you change it.", section: "funds" },
  { term: "Sinking fund", meaning: "Saving a little each month for a bill you know is coming, like yearly insurance, so it never hits one month hard.", section: "funds" },
  { term: "Required / month", meaning: "How much a fund needs each month to reach its target by its date.", section: "funds" },
  { term: "Actual / month", meaning: "How much a fund really received per month, averaged over the last three full months.", section: "funds" },
  { term: "ETA", meaning: "The month a fund will reach its target if saving carries on at the actual pace.", section: "funds" },
  { term: "EMI", meaning: "Equated monthly instalment: the fixed monthly loan repayment.", section: "funds" },
  { term: "Down payment", meaning: "The part of a big purchase paid upfront; the rest becomes the loan.", section: "funds" },
  { term: "Waterfall", meaning: "The fixed order Paisa uses to share out a lump sum among funds.", section: "funds" },
  { term: "What-if", meaning: "Trying a change to the plan to see its effect, without saving it.", section: "plan" },
  { term: "Creeping", meaning: "A cost rising a little, three months running — easy to miss.", section: "compare" },
  { term: "Surplus", meaning: "What is left after savings and all expenses.", section: "surplus" },
  { term: "Protection gap", meaning: "Missing insurance — for example no term life cover, or health cover that only lasts while you are employed.", section: "surplus" },
  { term: "Fair share", meaning: "Each person’s part of shared costs, in proportion to their income.", section: "household" },
  { term: "Viewer", meaning: "A household member who can look but not change anything.", section: "household" },
  { term: "Not yet entered", meaning: "A fact Paisa does not know yet. It never guesses.", section: "idea" },
];

/** "Where do I…?" — the fastest way out of being lost. */
export const FINDER: Array<{ task: string; href: string; where: string; section: GuideSectionId }> = [
  { task: "Add something I just paid for", href: "/?add=1", where: "Add expense button", section: "log" },
  { task: "Fix or delete an entry", href: "/expenses", where: "Expenses → tap the entry", section: "log" },
  { task: "See how much I can still spend today", href: "/", where: "Home", section: "track" },
  { task: "Enter this month’s salary", href: "/budget", where: "Budget → Income", section: "month" },
  { task: "Set a limit for a category", href: "/budget", where: "Budget → Category caps", section: "month" },
  { task: "See why I got a warning", href: "/alerts", where: "Alerts", section: "alerts" },
  { task: "Put money towards the car or house", href: "/funds", where: "Funds → open the fund → Add money", section: "funds" },
  { task: "Find out when a goal will be reached", href: "/funds", where: "Funds → ETA", section: "funds" },
  { task: "Rename or change a fund", href: "/funds", where: "Funds → open the fund → Settings", section: "funds" },
  { task: "Delete a fund", href: "/funds", where: "Funds → open the fund → Delete fund (bottom)", section: "funds" },
  { task: "Track a mutual fund or SIP", href: "/funds", where: "Funds → New fund → Investment", section: "funds" },
  { task: "Make a monthly SIP count in the budget", href: "/settings", where: "Settings → Recurring → payment into the fund", section: "funds" },
  { task: "Check what a car loan’s EMI would be", href: "/funds", where: "Funds → Car → Big-purchase planner", section: "funds" },
  { task: "Try a change before committing to it", href: "/plan", where: "Plan → What-if", section: "plan" },
  { task: "Set a goal for this month", href: "/goals", where: "Goals → Add a goal", section: "goals" },
  { task: "See why this month cost more than last", href: "/compare", where: "Compare", section: "compare" },
  { task: "Decide what to do with money left over", href: "/surplus", where: "Surplus", section: "surplus" },
  { task: "Add my partner or a parent", href: "/household", where: "Household → Invite", section: "household" },
  { task: "See who owes whom", href: "/household", where: "Household → Is owed / Owes", section: "household" },
  { task: "Make rent or an EMI add itself", href: "/settings", where: "Settings → Recurring", section: "settings" },
  { task: "Lock the app with a PIN", href: "/settings", where: "Settings → Security", section: "settings" },
  { task: "Download a backup", href: "/settings", where: "Settings → Backup & export", section: "settings" },
];

/** Which guide section explains which screen (for the "How this screen works" link). */
export const SCREEN_HELP: Record<string, GuideSectionId> = {
  "/": "track",
  "/expenses": "log",
  "/budget": "month",
  "/funds": "funds",
  "/fund": "funds",
  "/plan": "plan",
  "/goals": "goals",
  "/compare": "compare",
  "/insights": "compare",
  "/surplus": "surplus",
  "/household": "household",
  "/alerts": "alerts",
  "/settings": "settings",
};
