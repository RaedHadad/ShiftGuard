# ShiftGuard – מערכת חכמה לבדיקת שיבוץ משמרות

Academic Vibe Coding project for the AI for Managers course at Ruppin Academic Center. ShiftGuard helps a shift manager review one operational day, identify staffing gaps, and correct assignments that conflict with employee availability.

## Measurable objectives

1. Detect 100% of scheduling conflicts and uncovered shifts in the defined test scenarios. Validation accuracy takes priority.
2. Enable a manager to validate a preloaded schedule and identify its problems within 60 seconds. See [TESTING.md](TESTING.md) for the timed usability protocol.

## Run locally

Keep `index.html`, `style.css`, and `script.js` together and open `index.html` directly in a browser. The app uses HTML, CSS, JavaScript, and LocalStorage. It requires no server, build, dependencies, account, or API keys.

The first visit opens the valid demo. To see problems, select **התנגשות וחוסר** and click **בדיקת שיבוץ משמרות**. For a real schedule, choose a date, manage employee names, set availability in **זמינות עובדים**, and enter staffing requirements and assignments in **משמרות ושיבוצים**. Review and print the report from **תוצאות הבדיקה**.

Changing the date relabels the current schedule. The app stores one operational day. The night shift ends on the following calendar day. Loading a demo replaces the current schedule and keeps its selected date. Reset restores the starting demo using today's date. Clear removes employees and assignments, restores the three default staffing requirements, and saves the empty workspace. Reset, clear, and individual employee deletion require confirmation.

Storage is scoped to the browser and page origin. Local files and the deployed site may have separate saved schedules. Incognito data typically lasts for the private session. If the browser blocks storage, editing and validation still work for the open page and the sidebar reports that saving is unavailable.

## Validation rules

Only distinct, existing employees with a name and explicit availability count toward staffing. Each shift receives a single staffing status.

| Status | Rule |
| --- | --- |
| `COVERED` | Valid staffing equals the requirement. |
| `PARTIALLY_COVERED` | At least one valid employee is assigned, with fewer than required. |
| `UNCOVERED` | No valid employees are assigned. |
| `OVERSTAFFED` | Valid staffing exceeds the requirement. |
| `INVALID` | The staffing requirement is missing or invalid. |

Duplicate entries and unavailable assignments count as separate scheduling conflicts, including on shifts with full coverage. Undefined availability on an assignment produces a missing-information warning. Overstaffing is shown as a staffing status and still satisfies the minimum staffing requirement.

Coverage is the sum of valid staffing capped separately at each shift's requirement, divided by the sum of all three staffing requirements. If any requirement is missing or invalid, full-day coverage is shown as unavailable. Each requirement must be a positive whole number.

## Reuse the validation engine

`validateSchedule(schedule)` is a pure function in `script.js`. Its input has a `date` string, an `employees` array of `{ id, name, availability }` objects, and `shifts` keyed by `morning`, `evening`, and `night`, each with `{ required, assignments }`. Assignments are employee IDs. Availability values are `available`, `unavailable`, and `undefined`, with an omitted value treated as undefined.

Run this from the repository root to generate identical input and output for all demos. Node is only needed for this optional development command.

```sh
node - <<'NODE'
const { demoSchedule, validateSchedule } = require('./script.js');
const cases = [1, 2, 3].map(scenario => {
  const input = demoSchedule(scenario, '2026-12-01');
  return { scenario, input, result: validateSchedule(input) };
});
console.log(JSON.stringify(cases, null, 2));
NODE
```

## Run the regression tests

From the repository root, run `node tests.js` with Node.js 18 or newer. On macOS or Linux, you can also run `./tests.js`. The tests use Node's built-in assertion and test modules. For results and remaining browser checks, see [TESTING.md](TESTING.md).

## Deploy to Vercel

1. Push the project files to a GitHub repository and import it as a new Vercel project.
2. Use the repository root and choose the **Other** framework preset.
3. Enable the Build Command override and leave it blank. Keep the default Output Directory so Vercel serves the root. No dependencies or environment variables are needed.
4. Deploy and open the resulting URL. Load the second demo and verify that the dashboard shows 66.7% coverage and one scheduling conflict.

[Vercel static build configuration](https://vercel.com/docs/builds/configure-a-build#skip-build-step)
