# Gym Tracker

## Gym Coach plugin

The local chat plugin is in `plugin/` and requires Node.js 20.10 or newer on
your `PATH`. From the repository root, install it in Codex with:

```sh
codex plugin marketplace add ./
codex plugin add gym-coach@gym-tracker-local
```

In a new Codex chat, describe what you want to work toward in your own words.
Gym Coach reads back the goal and plan for approval, and keeps earlier goals
when you start a new one. You can also report an injury or condition, share
details for personalized targets, and ask to undo the last save. An injury
pauses training suggestions until you ask to resume, in your own words and
language. Movements that were off because of it stay off until you clear them
too. For something small, say “I want to keep training, just not my ankle”. Food holds
keep the plan at maintenance.

Tell it about health conditions and allergies. After a heart attack, fainting, or recent
surgery, training waits until you say a doctor has cleared you. With high blood pressure,
pregnancy, or a hernia, weights stay where they are and it tells you what to watch for.
Food you're allergic to is left out of meal ideas and plans. It only knows common names, so
always check the ingredients yourself. It isn't medical advice.

Say how you eat, such as vegetarian, halal, or no beef, and meal ideas and plans keep to it.
Tell it if you use a wheelchair or can't use an arm or a leg, and it plans what you can do.
After giving birth it sticks to walking and pelvic floor work until you've had your check.
Talk in your own language: it knows common exercise and food names in German, French, Spanish,
Italian, Portuguese, Dutch, Polish, and Hindi.

Tell it what you did or ate, such as “bench 60 kg, 8, 8, 7” or “two rotis and a
katori of dal”. It reads the entry back, saves it after your yes, and says what
improved. It also logs body weight, habits, pain, and how a session felt. You can
undo the last change, or correct or delete any entry.

Ask what to do today and it plans the session with an exact weight for each lift
you've logged, and why. Say “I slept four hours and have 25 minutes” for a shorter,
lighter session that still counts. Log as you go, and it gives you the next set and what's
left. Once a week it reviews your training, food, and
weight trend, and asks before changing your plan.

Tell it your own program, such as push, pull, legs, and it gives you the right session
each day and shows the week ahead. Goals like running 5 km plan the running too, in
small steps. Say what equipment you have, or “I'm at a hotel with dumbbells up to
20 kg until Friday”, and it swaps what's missing. You can train at home on some days and in
a gym on others, and for two sports in the same week.

List the dumbbells or kettlebells you own and it only uses those. In a gym with kilos it
turns your pounds into kilos. Once push-ups get easy it offers a harder kind, and bands or
machines without kilos are saved as “red band” or “pin 7”. New runners start with walking
breaks that get shorter. With ten minutes, you get a quick circuit for the whole body.

Programs can have supersets, percentages, and different reps per set, like 5/3/1. Heavy
lifts come with warm-up sets and the plates for each side of the bar.

Work toward two or three goals at once, with one in the lead. Give a goal a date and it
tells you whether that's realistic from what you've logged. It suggests an easy week when
one is due, notices muscles you've left out for a month, and plans around being sick or
away. Log your waist and other measurements too, and ask what to eat next to get ideas
that fit what's left today. Forecasts are estimates.

Goals don't have to be about lifting or running. For a handstand, touching your toes, or
better posture, it picks exercises for you, plans them into your week, and follows a number
that shows progress. Tell it which days you can train, what you never want to do, and when
your matches or classes are. It eases off before a race and comes back gently afterwards.
Finished goals and personal records are kept, and a lift you've never done comes with a
careful first weight to try.

It can plan your meals for up to four weeks and turn them into one shopping list. It keeps
steps, water, and sleep when you mention them, and a short night makes today's session
easier. Reminders use the scheduler in the Claude or Codex app, which runs only while the
app is open and your computer is awake. For a reminder on your phone, it can make a calendar
file instead. Several people can share one computer, each with their own data, but anyone
using the same computer account can read all of it.

Bring in years of training from a Hevy, Strong, or FitNotes export, or from your
notes. It shows what it found before saving. Choose a folder for backups, such as
one in iCloud Drive or Dropbox, and a copy is kept there after every change. On a new
computer, ask it to restore from that folder. The copy includes your health and food
details and isn't encrypted.

Send a photo of a barcode or type its number to look up packaged food in
[Open Food Facts](https://world.openfoodfacts.org). Only the number is sent. If a
product is missing, send a photo of its nutrition label and Gym Coach remembers it.
Ask how you're doing to see then and now. If the same area hurts three separate
times after the same exercise, it tells you and leaves that exercise out of the plan.

Name a lift you're working toward and it comes up twice a week. Say how long you usually
train and sessions fit that time. Sore legs move the session to other muscles, without
treating it as an injury. After months of dieting it suggests a week or two at maintenance.
Programs with an end, such as eight weeks, tell you when they're done.

Train four or more days a week and sessions split into upper and lower body, or push, pull,
and legs. Runners with a race goal get long, easy, and faster runs with a pace. Numbers from
your dietitian replace the coach's own, and lots of running adds food. Sessions start with
a short warm-up. Progress photos stay on this computer and aren't in the backup. You can
join two names for one exercise, or delete everything it knows about you.

It plans for a body part you care about, a first muscle-up, a powerlifting meet, or Hyrox.
Say what you can already lift and first weights start from it. Food can change on a date,
such as building until May and then losing fat, or be higher on training days. Splits work
at home with no equipment, or with a sandbag, a TRX, or a Smith machine.

Ask how to do an exercise, and save notes such as “seat 4” that come back with it. It works
in kilometres or miles, plans around Ramadan and other fasts, and can guide you by portions
if you don't want to count calories. From 65 it adds a few minutes of balance practice. For
hikes it builds up the climb and the backpack, and for workouts against the clock it compares
your times. Anything you log before four in the morning counts for the day before.

A mistyped weigh-in never changes your food. If you can't swim far yet, you get short lengths
with rests. Tell it when a machine has no more weight, and it finds another way to make it
harder. It also notices when weekends undo a good week, and says so without blame.

After weeks off or being sick your weights start lighter and climb back fast. A weight typed
in pounds or a run with the wrong distance isn't planned from until you've said what it was.
A diet stops when you reach the weight you wanted, and giving blood or a hangover changes one
day and not your plan. If you always squat instead of using the leg press, squats it is.

After about five weeks of logged food and weigh-ins it works out how much you really use and
can go by that instead of a formula. If you want, it counts your period dates, so water isn't
read as fat. A sore elbow, wrist, hip, or foot takes away only the exercises that load it, and
after an injury you start lighter and build back up. A lift that stays stuck is swapped for a
similar one for a few weeks. The last weeks before a race get easier by themselves.

Say how many more reps you had, and weights that are far too light jump up quickly. If time
always runs out, the exercises you never reach come sooner. It offers to raise your max in
programs such as 5/3/1, plans a long, a fast, and an easy day for short races such as 3 km
or a 2 km row, and knows gym names such as OHP and RDL.

Have your own program and want to run too? The runs land on your free days. After a race the
weeks stay short until your legs are ready, a sore shin gets the bike instead, and 100 m goals
get real sprint days. The weekly check-in tells water from fat, notices when meals are missing
from the log, and gives one small step when protein or sleep is short.

Ask it every day and it still spreads your sessions over the week, with a day between that you
can always skip. Physio exercises, a daily plank, a dance class, or the ride to work come on
top and don't use up a gym day. If you missed Wednesday, it offers that session on Thursday.
Your own program can hold rest times, seconds, notes, and short carries. A stubbed toe doesn't
stop your training, a broken rib does, and a race right after the flu gets an honest talk.

Signs that need a doctor, such as a racing heart or dark urine after hard training, come before
any workout. A marathon in three weeks gets an honest answer on the day you say it. After weeks
without training it asks what got in the way and makes the plan smaller. Ask for more calves,
forearms, or neck, save the body fat your scale shows, and use the names you know: a pec deck
and a machine chest fly are one exercise.

The plugin stores goals, details, limits, logs, preferences, and the last undo in
`~/.gym-coach/data.json`, outside the installed copy. Existing facts carry
forward on the next save. Forgetting a fact removes one exact match and can
be undone until the next change.

## Web app

Gym Tracker is a free, open-source desktop web coach. Tell it your goal and how
often you can train. Ask for today's workout when you're ready to go, and tell
the coach what you actually did when you get back.

[Open Gym Tracker](https://alvvays7.github.io/gym-tracker/)

## What the coach remembers

- Your goal, weekly training frequency, calorie target, and training limits.
- Confirmed workouts and sets, meals, and the recent conversation.
- Workout days already logged this week. Only the current session is shown, and
  a rest day does not advance the session rotation.

## Goals in your own words

There is no list of goals to pick from. Tell the coach what you want, or say
you're not sure and answer a few questions. It works out the goal and shows what
it understood: your goal in your words, sets, reps, rest, food direction,
equipment, and focus areas. Change the numbers, or reply with what it got wrong,
then click **Use this plan**. The goal then shapes sessions, calorie and protein
targets, and the order of your progress charts. You can change it any time.

An AI key gives a real conversation. Without one, built-in questions recognize
common wishes and mixtures of them. The app limits calorie changes to 20% below or
15% above maintenance, and it keeps food at maintenance when someone mentions
being under 18, pregnancy, an eating disorder, or certain medical conditions.
That check goes by keywords and is not medical advice. The app remembers it, and
you can turn it off in Profile under **Daily calorie target**.

## Daily coaching

Ask **What should I do today?** for your current session and a follow-up based on
recorded habit check-offs and milestones for your goal. If the AI coach suggests
a different workout, review it and choose **Use this workout** to apply it.

Choose **Talk about** beside a habit or milestone in **Goal progress** to discuss
that item. The coach starts with your saved check-offs or milestone status and
asks what feels doable. You can describe your next step in your own words.
To edit the item, start a reply with **Change to** and your new wording, then
review it and choose **Use this plan** if you want to apply it.

## Weekly check-ins

Once a week, **Weekly check-in** looks back at your training days, lifts, body
weight trend, calories, and protein. It also shows habit check-offs over the past
seven days and progress on milestones for your current goal. After you share how
the week felt, the coach may suggest small changes with reasons. Select the ones
you approve and click **Save check-in**.

- A calorie change needs at least two weeks of weigh-ins since the last food
  change. It moves by 5% (or 100 kcal if you set your own target).
- If weight isn't moving as planned, the app only adjusts calories when your
  logged meals were close to the target.
- If something hurt, workouts pause until you review your limits.

With AI coaching on, the coach also reads your note and explains the week. It can
suggest training changes within the same limits, but it can't add a calorie
change that your data doesn't support.

Then ask “I'm going to the gym today. What should I do?” To log the session, try
“Bench press 60 kg × 8; Leg press 100 kg × 10” and review the recognized sets.
You can still use the manual workout form.

Tell the coach about an injury or clinician restriction to pause workouts.
Review the movement limits in Profile before resuming. The coach filters those
movements, and it does not assess whether an injury has healed.

Set your own calorie target or enter adult profile details for an estimated
starting target. The estimate uses the
[Mifflin–St Jeor resting energy equation](https://pubmed.ncbi.nlm.nih.gov/2305711/)
plus an activity multiplier and a modest goal adjustment. The app shows your
logged intake and marks missing or estimated entries.

## AI coach

Add a key in **AI setup** and leave **Use AI for coaching** on. The coach then
answers in conversation, plans one session at a time, adjusts it when you ask,
and turns a description of your workout into sets you review before saving. It
remembers lasting facts, such as your equipment, which you can edit in Profile.

Each message sends your recent chat, goal and plan, calorie and protein targets, injuries and limits,
remembered facts, recent workouts and meals, weekly check-ins, and a short progress summary that
includes body weight to your provider. Age and height are only sent if you type them
in the chat. Complete set notes, such as “Bench press
60 kg × 8”, and calorie targets are still handled in the browser.

The app enforces limits itself. While training is paused it discards any session
the AI returns, and it removes exercises whose names match your blocked movement
groups. Name matching can miss unusual exercises, and limits written only as a
note rely on the AI, so check each session yourself. Without a key, or when a
request fails, the built-in planner still works.

## Log a workout set by set

When today's plan is ready, click **Start workout**. Each exercise shows its
target and your last session, with those weights and reps already filled in. Tick
each set as you finish it. Changing a weight also updates the later sets that
were on the old one. You can add or skip sets and exercises as you go.

The open workout is saved in the browser as you tick, so a reload doesn't lose
it. Nothing enters your history until you click **Finish workout**, and only
ticked sets are saved. If you report an injury or change your limits mid-workout,
the affected sets turn off and the ones you already ticked stay.

## See your progress

**Progress** charts what you've logged over four weeks, three months, a year, or
everything:

- **Strength:** your best set each day, turned into an estimated one-rep max with
  the Epley formula (weight × (1 + reps / 30)). Moves without added weight are
  charted by reps.
- **Body weight:** your weigh-ins and a seven-day average. Log one on the page or
  tell the coach “I weigh 80 kg”. The newest weigh-in also updates Profile, and
  with it an estimated calorie target.
- **Calories:** each day for short ranges, then weekly or monthly averages of the
  days you logged. Today and days with a meal missing calories stay out of the
  averages.

Ask the coach “How is my progress?” for a summary. With AI coaching on, the coach
gets the same trends when it plans your sessions.

## Meal estimates on the website

### One step, with your own AI key

1. Open **AI setup**, choose a provider, and paste your API key. You do this once.
2. Attach a meal photo, or type what you ate, such as “2 eggs and toast”. Add any
   portion details you know and click **Send**.
3. Check each food. Change an amount, tap a portion button, or add and remove
   foods, and the totals update.
4. Or type a fix such as “that was brown rice, not white” and click **Fix**. The
   current foods, your fix, and the photo go to your provider. **Undo** puts the
   last version back.
5. Click **Save meal**.

Supported providers are OpenRouter (free models), Google Gemini, Claude, and
OpenAI. Your browser sends the resized photo, or the meal you typed, directly to
the provider you choose. If you type the calories yourself, nothing is sent. The key is saved unencrypted in that browser until you click
**Remove key**, so avoid shared computers. ChatGPT and Claude chat subscriptions
do not include an API key. Provider limits, charges, and data policies apply.

### Scan a barcode

Click **Scan barcode** and hold the pack in front of the camera. You can also type
the number or choose a photo of the barcode. The product opens in the same food
breakdown, set to one serving when the pack lists one, so you can set how much you
had. **+ Scan** adds another product to the same meal. No AI key is needed.

Barcodes are read on your device, and only the number is sent to
[Open Food Facts](https://world.openfoodfacts.org). Its data is available under
the [Open Database License](https://opendatacommons.org/licenses/odbl/1-0/).
Anyone can edit it, so check the numbers against the label. It covers products
from around the world. EU packs are usually complete, while more Indian ones are
missing or have no calories. If the lookup finds no product, choose **Photograph
nutrition label**. Use your configured AI provider or paste a reply from your
own ChatGPT or Claude chat. Review the label values and set the quantity you
ate before saving. The reader supports Indian and EU labels, per 100 g or
100 ml, and converts kJ to kcal if the label gives no kcal. Cameras need HTTPS
or localhost.

### Meals you eat often

Tick **Keep in saved meals for one-tap logging** when you save a meal. It then
appears under **Saved meals**, where **Log** adds it to today without AI. **Undo**
takes it back. Saving another meal under the same name replaces the saved one.
**History** also has **Log again**, **Edit meal**, and **Delete** for any earlier
meal. A deleted meal can be put back with **Undo** until you close History.

### With your ChatGPT or Claude chat

Without a key, or when an estimate fails:

1. Attach the photo or type the meal, and click **Send**.
2. Copy the prompt into your own chat, and attach the photo if you have one.
3. Paste the reply back into Gym Tracker and click **Load estimate**.
4. Review the numbers, then click **Save meal**.

## Automatic meal photos on desktop

The desktop server can hold your OpenAI or Gemini API key in memory instead of
saving it in the browser. With Node.js 22 or newer, run:

```sh
npm start
```

Open [http://127.0.0.1:8000](http://127.0.0.1:8000), choose **AI setup**,
and paste your key there. Attach a photo, send it, then confirm or correct the
suggested meal. The server sends the resized photo and any meal note with it to
your selected provider. Provider usage rates apply. The key lives in the local
server's memory. The original photo is not stored on the server or in the workout
history.

To choose a vision model, set `GYM_TRACKER_OPENAI_MODEL` or
`GYM_TRACKER_GEMINI_MODEL` before starting the server. The defaults are
`gpt-5-mini` and `gemini-3.5-flash-lite`.

## Storage and development

Training, meals, preferences, and chat live in IndexedDB in the browser. A
local server and the public site each have their own browser storage. Clearing
site data removes its logs. The desktop server listens only on loopback and does
not store your logs.

```sh
npm test
```

Gym Tracker is licensed under the [MIT License](LICENSE).
