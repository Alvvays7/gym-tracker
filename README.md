# Gym Tracker

A free, open-source desktop web app for logging gym sets and seeing your training
history. Enter an exercise, weight, and reps, then save the set. Use kg or lb, or
enter zero weight for bodyweight sets.

- **Workout** shows today’s sets and the last set for the current exercise.
- **History** shows every set saved in this browser, newest first, with an
  exercise filter.

Workout data is stored in the browser’s IndexedDB on the device where you log it.
Reloading the page keeps your sets. Clearing site data removes them. The public
site and a local preview store their histories separately.

## Run locally

From this directory, start a static server.

```sh
python3 -m http.server 8000
```

Open [http://localhost:8000](http://localhost:8000) in a desktop browser. No
build step, dependencies, or account are required.

Gym Tracker is licensed under the [MIT License](LICENSE).
