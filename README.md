# KramOS

KramOS uses React, Vite, JavaScript, CSS, Lucide icons and browser localStorage. Open Today for one suggested action, or Workspace for the full dashboard. Calendar → No date lists unscheduled work.

## Design principles

Keep the interface dark-first and calm, with a friendly voice, restrained mint accents and clear typography. Lead with the next useful action. Use sensible defaults and make a title enough to create an entry. Keep advanced controls optional. Show changes immediately, use motion under 300 ms and honor prefers-reduced-motion. Preserve the user's own data across views.

## Daily workflow

Today considers current commitments, started work, deadlines, priorities and the time available before a scheduled task. The Focus timer uses a saved end time and continues across navigation. Insights counts recorded completion dates, daily habit checks and finished focus sessions over seven local calendar days. Older task completions without a timestamp are excluded. Run `node --test src/*.test.mjs` for logic tests and `npm.cmd run build` followed by `node test.mjs` for browser checks.

## Day 1 · Compact view

The original main.jsx component described below is now in src/Compact.jsx. The new main.jsx chooses a view based on the URL.

Open a terminal in this folder. Run `npm.cmd run dev -- --port 5174` if the server is stopped. Open the local URL Vite prints. Keep the same port for your saved tasks. Each browser origin has separate storage.

## 1. Follow the first render

Open index.html. The browser makes a document from the HTML tags. The div with id="root" starts empty. The module script loads src/main.jsx. Vite translates JSX (HTML-like syntax inside JavaScript) into calls that React understands.

Read the last line of main.jsx first. The browser finds the root element, React takes control of it, and render asks App what to display. Inside App's return statement, lowercase tags such as header describe browser elements. Capitalized tags such as Sidebar call components we wrote.

## 2. Trace one sidebar link

Open src/Sidebar.jsx. Find the entry ['Goals', Target, 'goals']. The first value is the displayed name, the second is an icon component, and the third is the destination. The map callback unpacks those three values and returns an anchor with href="#goals". In src/Dashboard.jsx, find the section with id="goals". The browser connects them. Click Goals and watch the URL.

A prop is an input to a component, similar to a function argument. App passes a close function to Sidebar. Clicking the collapse icon calls that function, which sets open to false. React evaluates the JSX again and skips the sidebar because open && ... now stops at false.

## 3. See what controls the width

Open src/style.css and find .layout.open. The dot means class. With no space between the two names, the rule matches one element with both classes. The first grid column takes 242 pixels. The second uses the remaining space. minmax(0, 1fr) lets that column shrink even when its contents are wide.

Try changing 242px to 280px on a screen wider than 1100px. Save and watch Vite update the browser. Undo the change. Below 900px a media query makes the sidebar an overlay. The backdrop must be hidden on desktop because each visible child takes a grid slot.

## 4. Follow a checkbox click

Start in src/data.js. An array is similar to a vector. Each object is like a small record with named fields. Find the task with id 1.

1. App reads tasks from browser storage or uses initialTasks on the first visit. useState returns the current value and a setter that requests another render.
2. Tasks receives tasks and toggle as props. Its map call creates a row per task. key tells React which row belongs to which task.
3. Click the checkbox. onChange calls toggle(task.id). App supplied toggleTask as that prop.
4. In toggleTask, map creates a new array. The expression condition ? a : b chooses a when true and b otherwise. For the matching task, { ...task, done: !task.done } copies the fields and reverses the boolean. Other tasks keep their original objects.
5. setTasks requests a render. filter keeps the completed tasks and length counts them. The progress bar reads that same count. There is no separate counter to keep synchronized.
6. After the render, useEffect saves the array as JSON text. Refresh the page to verify it. Changes to initialTasks only affect a fresh browser profile once tasks have been saved.

## 5. Your exercise

In src/data.js change the first project's color to '#88cfac'. Predict which parts of the page will change. Save, inspect the sidebar dot, task dots, agenda and goal bar, then undo. Why does the Code daily heatmap keep its original color? Find the separate habits array.

Next, add a task under DSA Practice in the interface. Select that project, complete the new task and return to Today. Compare the two counts. Both are computed from the same tasks, with different filters.

## What is real today?

Tasks, panel visibility and today's habit checks save in this browser. Tasks stay on the list across days. The focus timer runs while its panel is mounted. Hiding it or refreshing resets it. Schedule entries, goal percentages, prior streaks and historical activity are examples. The sidebar links jump to dashboard sections. Items marked Soon have no pages yet.

## Verify

Run `npm.cmd run build` and then `node test.mjs`. The test starts a temporary preview of the built files, uses a fresh Edge profile and saves screenshots to .checks. It leaves your own browser data untouched.
