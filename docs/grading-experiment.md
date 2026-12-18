# Grading consistency experiment

**Question:** if the AI grades the same answer three times, does it give the same score?
And does a clear answer key and rubric make it more consistent?

The script `scripts/grading-experiment.js` does the repetitive part. It makes a
one-question test on your site, submits 10 practice answers (3 strong, 4 medium,
3 weak), and has your school's real AI grade each one 3 times. Then it adds an answer
key and a clearer rubric and grades the same answers 3 more times. The scores land in
spreadsheet files.

It uses about 60 AI requests in total. The test is closed to students the whole time,
and the AI never sees any names.

## 1. Look at the answers (10 min)

Open `scripts/grading-experiment.json`. It holds:
- the question (opportunity cost),
- the 10 practice answers and the level each one is meant to be,
- `before`: plain instructions ("Grade the answer.") and no answer key,
- `after`: an answer key and a rubric that says what each point is for.

Some answers are tricky on purpose:
- **2** is correct but written very informally.
- **6** describes a consequence ("I'll be tired"), not the alternative given up.
- **7** is long but says almost nothing.
- **8** confuses opportunity cost with price.

Predict what the AI will do with each before you run it. Write your predictions down.
You can change any answer, or the question, to fit your class.

## 2. Get your teacher login token (5 min)

1. Log in on the Admin page of the site.
2. Open the browser console: View > Developer > JavaScript Console in Chrome, or
   Option+Cmd+J on a Mac.
3. Type `sessionStorage.getItem("adminToken")` and press Enter.
4. Copy the long code between the quotes. Treat it like a password: don't paste it
   anywhere public. It stops working when you log out.

## 3. Run "before" (10 min)

In Terminal, in the AINT folder, run these three commands, one at a time:

    export AINT_SITE=https://studentaintcenter.org
    export AINT_TOKEN=paste-your-token-here
    npm run grading-experiment -- before

To use AINT running on your own computer instead, set `AINT_SITE=http://localhost:3000`.
That needs your own AI key in AI settings there.

It takes about 3 minutes, because the site allows 20 regrades a minute. You'll see a
table, and `grading-experiment/before.csv` is saved. Open it in Numbers, Excel or Google
Sheets. "YES" in the "Differs by more than 1 point?" column marks the answers to look at.
The AI's feedback for each run is in the last columns. Read it: it shows *why* the
scores moved.

## 4. Tighten the rubric, then run "after" (1 h)

Look at the answers marked YES. Do they have something in common? For example, does the
AI swing on informal wording, on long answers, or on half-right examples? Change the
`after` part of `scripts/grading-experiment.json` to fix what you saw: add a rule to the
rubric, or make the answer key clearer. Then run:

    npm run grading-experiment -- after

This saves `after.csv` and `comparison.csv`, and prints how many answers went from
inconsistent to consistent. You can edit the `after` settings and run `after` again as
many times as you like. Each run replaces the "after" results.

## 5. Clean up

    npm run grading-experiment -- cleanup

This deletes the experiment test from the site. The spreadsheets stay in the
`grading-experiment/` folder (git ignores it).

## 6. Write it up (1 h)

Fill in this template, about half a page:

> **Setup.** One question worth 10 points, 10 practice answers (3 strong, 4 medium, 3 weak),
> each graded 3 times by ______ (AI provider and model).
>
> **Before** (no answer key, "Grade the answer."): __ of 10 answers got scores more than
> 1 point apart. Average spread: __. Strong / medium / weak averaged __ / __ / __.
> The biggest swing was answer __ (scores __, __, __), because ______.
>
> **What I changed.** ______
>
> **After:** __ of 10 more than 1 point apart. Average spread: __. Strong / medium / weak
> averaged __ / __ / __.
>
> **What surprised me.** ______ (Did my predictions hold? Did the AI fall for the long,
> empty answer, or the price-as-cost answer?)
>
> **What this means for AINT.** ______ (For example: should teachers always add an answer
> key? Should the teacher always review scores near a grade boundary?)
