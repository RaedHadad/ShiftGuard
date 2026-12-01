# ShiftGuard testing record

## Executed automated checks

Ran 11 Node assertions suites over the JavaScript validator and supporting functions. The test date was December 1, 2026, except where date rollover or invalid dates were the subject of the check. Fixture names and assignments come from `demoSchedule`. All 11 tests passed on the final run. `node --check script.js` and `git diff --check` also passed.

| Test | Input | Expected result and manual calculation | Actual result | Status |
| --- | --- | --- | --- | --- |
| Normal 1, valid schedule | David and Daniel in morning, Sarah and Michael in evening, Adam and Noa at night. Two required per shift. | Three valid shifts, zero issues or conflicts. (2 + 2 + 2) / 6 = 100%. Input stays unchanged. | Three valid shifts, no issues or conflicts, 100%, unchanged fixture. | Pass |
| Normal 2, conflict and shortage | Same as normal 1, with Michael unavailable in evening and Adam alone at night. | One valid shift, two understaffed shifts, one unavailable conflict for Michael. (2 + 1 + 1) / 6 = 66.7% rounded. | One valid shift, two shortages, one unavailable conflict for Michael, four valid slots out of six. | Pass on retest |
| Exceptional, uncovered night | Morning and evening fully staffed. Night empty with two required. | Two valid shifts, one uncovered shift, two missing workers at night. (2 + 2 + 0) / 6 = 66.7% rounded. | Two valid shifts, one uncovered shift with two missing workers, 66.7%. | Pass |
| Duplicate assignment | Morning assignments are David and David, with two required. | One valid morning employee, one duplicate finding, one shortage. | One valid employee and both findings. | Pass |
| Undefined availability | Remove David's morning availability while leaving his assignment. | One valid morning employee, undefined-availability and shortage findings. | One valid employee and both findings. | Pass |
| Empty name | Whitespace-only name entry and a fixture with David's name removed. | Whitespace is rejected by name normalization. The invalid fixture reports a missing name and counts one valid morning employee. | Whitespace normalized to empty. Missing name reported and only one counted. Browser form behavior is pending. | Pass |
| Invalid staffing | Empty string, letters, negative number, zero, fractional number, infinity, null, unsafe integer, and a valid numeric string. | Reject invalid requirements and return unavailable daily coverage. Accept the numeric string 2. | Each invalid input produced the requirement finding with null coverage. The string 2 was accepted. | Pass |
| Employee deletion | Delete David after adding duplicate and cross-shift assignments for him. | Five employees remain, all David assignments removed, five covered staffing slots. | Five employees, zero references to David, five covered slots. | Pass |
| Storage round trip | Use an in-memory implementation of the LocalStorage get/set interface. Save and reload scenario 2 and a cleared schedule. | Fresh storage loads demo 1. Both saved schedules reload exactly, including the empty employee list. | Default selection and both round trips matched. Native browser storage is pending. | Pass |
| Large team and coverage cap | 3,000 employees assigned and available in the morning. Requirements are 1,000, 2,000, and 1,000. | Count 3,000 valid morning people, cap at 1,000 covered slots. 1,000 / 4,000 = 25%. | 3,000 employees and valid morning assignments, 1,000 covered slots, 25%. | Pass |
| Overnight and missing date | December 31, February 28 of a leap year, and February 30. | Night ends January 1 and February 29, respectively. Invalid February date is flagged. | Both rollovers and invalid-date finding matched. | Pass |

## Discovered issue and retest

The first run passed 10 of 11 tests. Scenario 2 returned the correct three findings and metrics, but the assertion compared a sorted list to an incorrectly ordered expected list. The expected order in the test was corrected. On retest, all 11 passed.

## Pending manual browser verification

Browser access from this workspace was unavailable because Computer Use permissions were not granted.

| Check | Procedure and expected outcome |
| --- | --- |
| Direct launch and RTL layout | Open `index.html` directly. Check desktop and a 375 px viewport. Verify RTL navigation, readable cards, visible focus, and horizontal scrolling limited to wide tables. |
| Normal and private storage | Load demo 2, edit the date and an employee name, then reload in the same window. Verify both edits persist when storage is enabled. In incognito, verify the app starts and validates without an account. |
| Employee forms and shift editing | Try blank and whitespace names, add an employee, rename them, and toggle availability. Assign the person twice, remove one entry, and confirm deletion. Verify the matrix, roster, and report stay consistent. |
| Invalid and missing fields | Clear a staffing requirement or enter 0 or 1.5. Clear the date. Assign an employee with undefined availability. Verify each issue appears and clears after correction. |
| Print, reset, and clear | Open print preview and verify it includes the dated report, staffing summary, and issue details. Cancel and confirm each reset/clear prompt and verify the resulting state. |
| Large-team interface | Verify that the roster and availability table remain usable with a large employee list. The 3,000-employee check above exercised the validator. |
| 60-second usability objective | Time a first-time user from opening the app through loading demo 2, running validation, and identifying Michael's evening conflict and both shortages. Record actual elapsed time and whether all problems were identified. |
| Deployed site | After Vercel deployment, open its URL and repeat the demo and reload smoke checks. |
