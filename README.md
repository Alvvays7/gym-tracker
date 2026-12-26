# Gym Tracker

Gym Tracker is a free, open-source desktop web coach. Tell it your goal and how
often you can train. Ask for today's workout when you're ready to go, and tell
the coach what you actually did when you get back.

[Open Gym Tracker](https://alvvays7.github.io/gym-tracker/)

## What the coach remembers

- Your goal, weekly training frequency, calorie target, and training limits.
- Confirmed workouts and sets, meals, and the recent conversation.
- Workout days already logged this week. Only the current session is shown, and
  a rest day does not advance the session rotation.

Try “I want a lean build and can train full body four times a week,” then ask
“I'm going to the gym today. What should I do?” To log the session, try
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

## Meal photos on the website

1. Attach a meal photo, add any portion details you know, and click **Send**.
2. Copy the prompt into your own ChatGPT or Claude chat and attach the photo there.
3. Paste the reply back into Gym Tracker and click **Load estimate**.
4. Review the calories and macros, then click **Save meal** when they look right.

Gym Tracker keeps the attached photo in the current page. You choose what to
share with your chat, and the pasted estimate only fills an editable draft.

## Automatic meal photos on desktop

Automatic estimates use your own OpenAI or Gemini API key and the desktop
server. With Node.js 22 or newer, run:

```sh
npm start
```

Open [http://127.0.0.1:8000](http://127.0.0.1:8000), choose **Photo setup**,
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
