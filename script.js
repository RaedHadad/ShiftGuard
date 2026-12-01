"use strict";

const SHIFTS = [
  { id: "morning", name: "משמרת בוקר", start: "07:00", end: "15:00", nextDay: false, icon: "☀" },
  { id: "evening", name: "משמרת ערב", start: "15:00", end: "23:00", nextDay: false, icon: "◐" },
  { id: "night", name: "משמרת לילה", start: "23:00", end: "07:00", nextDay: true, icon: "☾" }
];
const AVAILABILITY = {
  available: "זמין",
  unavailable: "לא זמין",
  undefined: "לא הוגדר"
};
const STORAGE_KEY = "shiftguard.schedule.v1";

function localDate(now = new Date()) {
  return [now.getFullYear(), now.getMonth() + 1, now.getDate()]
    .map((part, index) => String(part).padStart(index === 0 ? 4 : 2, "0")).join("-");
}

function isScheduleDate(value) {
  if (typeof value !== "string" || !/^\d{4,}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(0);
  date.setUTCFullYear(year, month - 1, day);
  return year > 0 && date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

function shiftEndDate(date, nextDay) {
  if (!isScheduleDate(date)) return "";
  if (!nextDay) return date;
  const [year, month, day] = date.split("-").map(Number);
  const following = new Date(0);
  following.setUTCFullYear(year, month - 1, day + 1);
  return [following.getUTCFullYear(), following.getUTCMonth() + 1, following.getUTCDate()]
    .map((part, index) => String(part).padStart(index === 0 ? 4 : 2, "0")).join("-");
}

function cleanName(name) {
  return typeof name === "string" ? name.trim() : "";
}

function staffingRequirement(value) {
  const numeric = typeof value === "string" && /^\d+$/.test(value.trim()) ? Number(value) : value;
  return Number.isSafeInteger(numeric) && numeric > 0 ? numeric : null;
}

function availabilityFor(employee, shiftId) {
  const value = employee?.availability?.[shiftId];
  return value === "available" || value === "unavailable" ? value : "undefined";
}

function staffingStatus(validStaff, required) {
  if (required === null) return "INVALID";
  if (validStaff === 0) return "UNCOVERED";
  if (validStaff < required) return "PARTIALLY_COVERED";
  if (validStaff > required) return "OVERSTAFFED";
  return "COVERED";
}

// The validator uses only the supplied schedule. It does not read or modify the DOM or storage.
function validateSchedule(schedule) {
  const issues = [];
  const employees = new Map(schedule.employees.map(employee => [employee.id, employee]));
  if (!isScheduleDate(schedule.date)) issues.push({ code: "missing_date", severity: "warning" });
  for (const employee of employees.values()) {
    if (!cleanName(employee.name)) {
      issues.push({ code: "missing_name", severity: "warning", employeeId: employee.id });
    }
  }

  const shifts = SHIFTS.map(definition => {
    const shift = schedule.shifts[definition.id];
    const required = staffingRequirement(shift?.required);
    const shiftIssues = [];
    const seen = new Set();
    const validIds = [];
    const addIssue = (code, severity, employee) => {
      shiftIssues.push({
        code, severity, shiftId: definition.id, employeeId: employee?.id,
        employeeName: employee ? cleanName(employee.name) : undefined
      });
    };

    if (required === null) addIssue("invalid_requirement", "warning");
    for (const employeeId of shift?.assignments ?? []) {
      const employee = employees.get(employeeId);
      if (seen.has(employeeId)) {
        addIssue("duplicate", "error", employee ?? { id: employeeId });
        continue;
      }
      seen.add(employeeId);
      if (!employee) {
        addIssue("unknown_employee", "warning", { id: employeeId });
        continue;
      }
      const availability = availabilityFor(employee, definition.id);
      if (availability === "unavailable") addIssue("unavailable", "error", employee);
      if (availability === "undefined") addIssue("undefined_availability", "warning", employee);
      if (!cleanName(employee.name)) addIssue("missing_name", "warning", employee);
      if (availability === "available" && cleanName(employee.name)) validIds.push(employeeId);
    }

    const validStaff = validIds.length;
    const missing = required === null ? null : Math.max(0, required - validStaff);
    const status = staffingStatus(validStaff, required);
    if (status === "UNCOVERED") addIssue("uncovered", "error");
    if (status === "PARTIALLY_COVERED") addIssue("understaffed", "error");

    for (const issue of shiftIssues) {
      issues.push({ ...issue, required, validStaff, missing });
    }

    return {
      id: definition.id, required, validStaff, validIds, missing,
      endDate: shiftEndDate(schedule.date, definition.nextDay),
      coveredStaff: required === null ? 0 : Math.min(validStaff, required),
      status,
      valid: shiftIssues.length === 0
    };
  });

  const requiredTotal = shifts.reduce((total, shift) => total + (shift.required ?? 0), 0);
  const coveredTotal = shifts.reduce((total, shift) => total + shift.coveredStaff, 0);
  const staffingCounts = { COVERED: 0, PARTIALLY_COVERED: 0, UNCOVERED: 0, OVERSTAFFED: 0, INVALID: 0 };
  for (const { status } of shifts) staffingCounts[status]++;

  return {
    valid: issues.length === 0,
    issues,
    shifts,
    totalEmployees: schedule.employees.length,
    totalShifts: shifts.length,
    validShifts: shifts.filter(shift => shift.valid).length,
    staffingCounts,
    conflicts: issues.filter(issue => issue.code === "unavailable" || issue.code === "duplicate").length,
    requiredTotal,
    coveredTotal,
    coverage: shifts.some(shift => shift.required === null) ? null : 100 * coveredTotal / requiredTotal
  };
}

function blankSchedule(date = localDate()) {
  return {
    date,
    employees: [],
    shifts: Object.fromEntries(SHIFTS.map(({ id }) => [id, { required: 2, assignments: [] }]))
  };
}

function demoSchedule(scenario, date = localDate()) {
  const schedule = blankSchedule(date);
  const names = ["דוד", "דניאל", "שרה", "מיכאל", "אדם", "נועה"];
  schedule.employees = names.map((name, index) => ({
    id: `demo-${index + 1}`,
    name,
    availability: Object.fromEntries(SHIFTS.map((shift, shiftIndex) => [
      shift.id, Math.floor(index / 2) === shiftIndex ? "available" : "unavailable"
    ]))
  }));
  schedule.shifts.morning.assignments = ["demo-1", "demo-2"];
  schedule.shifts.evening.assignments = ["demo-3", "demo-4"];
  schedule.shifts.night.assignments = ["demo-5", "demo-6"];
  if (scenario === 2) {
    schedule.employees[3].availability.evening = "unavailable";
    schedule.shifts.night.assignments = ["demo-5"];
  }
  if (scenario === 3) schedule.shifts.night.assignments = [];
  return schedule;
}

function removeEmployee(schedule, id) {
  schedule.employees = schedule.employees.filter(employee => employee.id !== id);
  for (const shift of Object.values(schedule.shifts)) {
    shift.assignments = shift.assignments.filter(employeeId => employeeId !== id);
  }
}

function loadSchedule(storage) {
  const saved = storage.getItem(STORAGE_KEY);
  if (saved === null) return demoSchedule(1);
  const schedule = JSON.parse(saved);
  if (typeof schedule?.date !== "string" || !Array.isArray(schedule.employees) ||
      !schedule.employees.every(employee => typeof employee?.id === "string") ||
      !SHIFTS.every(({ id }) => Array.isArray(schedule.shifts?.[id]?.assignments))) {
    throw new Error("Invalid saved schedule");
  }
  return schedule;
}

function saveSchedule(storage, schedule) {
  storage.setItem(STORAGE_KEY, JSON.stringify(schedule));
}

const STAFFING_LABELS = {
  COVERED: { label: "כיסוי מלא", icon: "✓", tone: "success" },
  PARTIALLY_COVERED: { label: "כיסוי חלקי", icon: "!", tone: "warning" },
  UNCOVERED: { label: "ללא כיסוי", icon: "×", tone: "error" },
  OVERSTAFFED: { label: "איוש עודף", icon: "+", tone: "warning" },
  INVALID: { label: "דרישת איוש שגויה", icon: "!", tone: "warning" }
};

const ISSUE_TEXT = {
  missing_date: ["תאריך חסר או שגוי", "לא הוגדר תאריך תקין ליום העבודה.", "בחרו תאריך בשדה תאריך השיבוץ."],
  missing_name: ["שם עובד חסר", "לא הוגדר שם לעובד.", "הזינו שם בטבלת ניהול העובדים."],
  invalid_requirement: ["דרישת איוש שגויה", "מספר העובדים הדרוש חסר או אינו מספר שלם חיובי.", "הזינו מספר שלם של עובד אחד לפחות בכרטיס המשמרת."],
  duplicate: ["שיבוץ כפול", "העובד מופיע יותר מפעם אחת באותה משמרת.", "הסירו את השיבוצים הכפולים והשאירו מופע אחד."],
  unknown_employee: ["עובד חסר", "השיבוץ מפנה לעובד שאינו ברשימת העובדים.", "הסירו את השיבוץ והוסיפו עובד זמין."],
  unavailable: ["עובד לא זמין", "העובד סומן כלא זמין למשמרת שאליה שובץ.", "החליפו את השיבוץ בעובד זמין או עדכנו את הזמינות אם השתנתה."],
  undefined_availability: ["זמינות לא הוגדרה", "העובד שובץ בלי שנקבעה זמינותו למשמרת.", "עדכנו את הזמינות במטריצה או החליפו את השיבוץ בעובד זמין."],
  uncovered: ["משמרת לא מכוסה", "אין עובדים זמינים ומשובצים למשמרת זו.", "שבצו עובדים שסומנו כזמינים."],
  understaffed: ["כיסוי חלקי", "שובצו עובדים זמינים, אך מספרם נמוך מדרישת האיוש.", "הוסיפו עובדים זמינים עד להשלמת הדרישה."]
};

const escapeHtml = value => String(value).replace(/[&<>"']/g, character => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
})[character]);

function startApp() {
  const $ = selector => document.querySelector(selector);
  const dateField = $("#schedule-date");
  const shiftGrid = $("#shift-grid");
  const employeeTable = $("#employee-table");
  const availabilityTable = $("#availability-table");
  const nameField = $("#employee-name");
  const notification = $("#notification");
  const formatter = new Intl.NumberFormat("he-IL", { maximumFractionDigits: 1 });
  let schedule;
  let toastTimer;
  let supportsStorage = true;
  let employeeById;

  function notify(message, error = false) {
    clearTimeout(toastTimer);
    notification.classList.toggle("error", error);
    notification.textContent = message;
    toastTimer = setTimeout(() => { notification.textContent = ""; }, 4600);
  }

  function persist() {
    try {
      saveSchedule(window.localStorage, schedule);
      supportsStorage = true;
    } catch {
      supportsStorage = false;
    }
    $("#storage-status").textContent = supportsStorage ? "שמירה אוטומטית במכשיר" : "השמירה במכשיר אינה זמינה";
  }

  function employeeName(id) {
    const employee = employeeById.get(id);
    return cleanName(employee?.name) || (employee ? "עובד ללא שם" : "עובד חסר");
  }

  function showMetrics(result) {
    const { staffingCounts } = result;
    const values = [
      ["✓", "משמרות בכיסוי מלא", staffingCounts.COVERED, "success"],
      ["!", "משמרות בכיסוי חלקי", staffingCounts.PARTIALLY_COVERED, "warning"],
      ["×", "משמרות ללא כיסוי", staffingCounts.UNCOVERED, "error"],
      ["+", "משמרות באיוש עודף", staffingCounts.OVERSTAFFED, "warning"],
      ["!", "התנגשויות זמינות ושיבוץ כפול", result.conflicts, "error"],
      ["%", "אחוז כיסוי משמרות", result.coverage === null ? "לא זמין" : `${formatter.format(result.coverage)}%`, ""]
    ];
    $("#metrics").innerHTML = values.map(([icon, label, value, tone]) => `
      <article class="metric ${tone}">
        <span class="metric-icon" aria-hidden="true">${icon}</span>
        <bdi class="metric-value">${value}</bdi>
        <span class="metric-label">${label}</span>
      </article>`).join("");
  }

  function buildShiftCards() {
    shiftGrid.innerHTML = SHIFTS.map(shift => `
      <article class="shift-card" data-shift="${shift.id}">
        <header class="shift-top">
          <div class="shift-heading">
            <span class="shift-icon" aria-hidden="true">${shift.icon}</span>
            <div><h3>${shift.name}</h3><p class="shift-time"><bdi>${shift.start}–${shift.end}</bdi><span data-end></span></p></div>
          </div>
          <span class="chip" data-status></span>
        </header>
        <div class="shift-staffing">
          <label class="field" for="required-${shift.id}">עובדים נדרשים
            <input id="required-${shift.id}" data-required type="number" min="1" step="1" required aria-label="עובדים נדרשים, ${shift.name}">
          </label>
          <p data-staffing></p>
        </div>
        <progress max="100" value="0" aria-label="כיסוי, ${shift.name}"></progress>
        <div data-roster></div>
      </article>`).join("");
    for (const { id } of SHIFTS) {
      $(`#required-${id}`).value = schedule.shifts[id].required ?? "";
    }
  }

  function showShiftCards(result, rebuildRoster) {
    for (const [index, shift] of SHIFTS.entries()) {
      const summary = result.shifts[index];
      const card = shiftGrid.querySelector(`[data-shift="${shift.id}"]`);
      card.querySelector("[data-end]").textContent = shift.nextDay ?
        ` · למחרת${summary.endDate ? ` (${summary.endDate})` : ""}` : "";
      const status = card.querySelector("[data-status]");
      const { label, icon, tone } = STAFFING_LABELS[summary.status];
      status.className = `chip ${tone}`;
      status.textContent = `${icon} ${label}`;
      card.querySelector("[data-staffing]").textContent = `${summary.validStaff} משובצים זמינים`;
      card.querySelector("[data-required]").setAttribute("aria-invalid", String(summary.required === null));
      const progress = card.querySelector("progress");
      progress.className = tone;
      progress.value = summary.required === null ? 0 : 100 * summary.coveredStaff / summary.required;
      if (!rebuildRoster) continue;

      const roster = card.querySelector("[data-roster]");
      const wasOpen = roster.querySelector("details")?.open;
      const previousSelection = roster.querySelector("select")?.value;
      const assignments = schedule.shifts[shift.id].assignments;
      const available = schedule.employees.filter(employee =>
        availabilityFor(employee, shift.id) === "available" && cleanName(employee.name));
      const assigned = new Set(assignments);
      roster.innerHTML = `
        <h3>עובדים ששובצו <bdi>(${assignments.length})</bdi></h3>
        ${assignments.length ? `<ul class="assignments">${assignments.map((id, position) => {
          const name = escapeHtml(employeeName(id));
          const statusLabel = AVAILABILITY[availabilityFor(employeeById.get(id), shift.id)];
          return `<li><span><bdi>${name}</bdi> <small>· ${statusLabel}</small></span>
            <button class="quiet danger" type="button" data-remove="${position}" aria-label="הסרת ${name} מהשיבוץ">הסרה</button></li>`;
        }).join("")}</ul>` : '<p class="empty">טרם שובצו עובדים.</p>'}
        <details ${wasOpen ? "open" : ""}>
          <summary>עובדים זמינים <bdi>(${available.length})</bdi></summary>
          <p>${available.length ? available.map(employee => `<bdi>${escapeHtml(employee.name)}</bdi>`).join(", ") : "אין עובדים שסומנו כזמינים."}</p>
        </details>
        <form class="assign-form">
          <label class="field" for="assign-${shift.id}">עובד לשיבוץ
            <select id="assign-${shift.id}" required ${schedule.employees.length ? "" : "disabled"}>
              <option value="">בחירת עובד</option>
              ${schedule.employees.map(employee => `<option value="${escapeHtml(employee.id)}">${escapeHtml(employeeName(employee.id))} · ${AVAILABILITY[availabilityFor(employee, shift.id)]}${assigned.has(employee.id) ? " · כבר שובץ" : ""}</option>`).join("")}
            </select>
          </label>
          <button type="submit" class="secondary" ${schedule.employees.length ? "" : "disabled"}>שיבוץ</button>
        </form>`;
      if (previousSelection && employeeById.has(previousSelection)) {
        roster.querySelector("select").value = previousSelection;
      }
    }
  }

  function showEmployees() {
    employeeTable.innerHTML = schedule.employees.length ? `<table>
      <thead><tr><th scope="col">שם העובד</th><th scope="col">פעולות</th></tr></thead>
      <tbody>${schedule.employees.map(employee => `
        <tr data-employee="${escapeHtml(employee.id)}">
          <td><input form="edit-${escapeHtml(employee.id)}" name="name" aria-label="שם העובד ${escapeHtml(employeeName(employee.id))}" value="${escapeHtml(employee.name ?? "")}" maxlength="100" required></td>
          <td><form id="edit-${escapeHtml(employee.id)}" class="inline-form">
            <button type="submit" class="secondary">שמירה</button>
            <button type="button" class="quiet danger" data-delete aria-label="מחיקת ${escapeHtml(employeeName(employee.id))}">מחיקה</button>
          </form></td>
        </tr>`).join("")}</tbody></table>` : '<p class="empty">אין עובדים ברשימה. הוסיפו עובד או טענו תרחיש הדגמה.</p>';
  }

  function showAvailability() {
    availabilityTable.innerHTML = schedule.employees.length ? `<table>
      <thead><tr><th scope="col">שם העובד</th>${SHIFTS.map(shift => `<th scope="col">${shift.name}</th>`).join("")}</tr></thead>
      <tbody>${schedule.employees.map(employee => {
        const name = escapeHtml(employeeName(employee.id));
        return `<tr data-employee="${escapeHtml(employee.id)}"><th scope="row"><bdi>${name}</bdi></th>${SHIFTS.map(shift => `
          <td><select class="availability-select" data-availability="${shift.id}" aria-label="זמינות של ${name}, ${shift.name}">
            ${Object.entries(AVAILABILITY).map(([value, label]) => `<option value="${value}" ${value === availabilityFor(employee, shift.id) ? "selected" : ""}>${label}</option>`).join("")}
          </select></td>`).join("")}</tr>`;
      }).join("")}</tbody></table>` : '<p class="empty">מטריצת הזמינות תופיע לאחר הוספת עובדים.</p>';
  }

  function showReport(result) {
    $("#report-date").textContent = isScheduleDate(schedule.date) ? `תאריך השיבוץ ‎${schedule.date}` : "תאריך השיבוץ לא נקבע";
    const warningsOnly = result.issues.every(issue => issue.severity === "warning");
    const tone = result.valid ? "success" : warningsOnly ? "warning" : "error";
    const status = result.valid ? "✓ השיבוץ תקין" : warningsOnly ? "! חסר מידע לבדיקה" : "× השיבוץ דורש תיקון";
    const successMessage = result.staffingCounts.OVERSTAFFED > 0
      ? "כל דרישות האיוש מולאו. בחלק מהמשמרות יש איוש עודף."
      : "כל המשמרות מאוישות בהתאם לדרישות ולא נמצאו התנגשויות בשיבוץ.";
    $("#report").innerHTML = `
      <div class="summary ${tone}">
        <h3>${status}</h3>
        <p>${result.valid ? successMessage : `מספר הבעיות שזוהו: <bdi>${result.issues.length}</bdi>`}</p>
      </div>
      <div class="table-wrap report-table"><table>
        <caption>סיכום איוש לפי משמרת</caption>
        <thead><tr><th scope="col">משמרת</th><th scope="col">מצב איוש</th><th scope="col">נדרשים</th><th scope="col">משובצים זמינים</th><th scope="col">חסרים</th></tr></thead>
        <tbody>${result.shifts.map((shift, index) => `<tr><th scope="row">${SHIFTS[index].name}</th><td>${STAFFING_LABELS[shift.status].label}</td><td>${shift.required ?? "לא תקין"}</td><td>${shift.validStaff}</td><td>${shift.missing ?? "לא זמין"}</td></tr>`).join("")}</tbody>
      </table></div>
      ${result.issues.length ? `<ul class="issue-list">${result.issues.map(issue => {
        const [title, detail, action] = ISSUE_TEXT[issue.code];
        const shift = SHIFTS.find(item => item.id === issue.shiftId);
        const employee = issue.employeeId === undefined ? "" : `<bdi>${escapeHtml(employeeName(issue.employeeId))}</bdi>`;
        const context = [shift?.name, employee].filter(Boolean).join(" · ");
        return `<li class="issue ${issue.severity}">
          <h3>${issue.severity === "warning" ? "!" : "×"} ${title}</h3>
          ${context ? `<p class="issue-meta">${context}</p>` : ""}
          <p>${detail}</p>
          ${shift ? `<p class="issue-meta">נדרשים: ${issue.required ?? "לא תקין"} · משובצים זמינים: ${issue.validStaff} · חסרים: ${issue.missing ?? "לא זמין"}</p>` : ""}
          <p><strong>פעולה מומלצת:</strong> ${action}</p>
        </li>`;
      }).join("")}</ul>` : ""}`;
  }

  function refresh({ rebuild = false, roster = false } = {}) {
    employeeById = new Map(schedule.employees.map(employee => [employee.id, employee]));
    const result = validateSchedule(schedule);
    if (rebuild) {
      dateField.value = schedule.date;
      buildShiftCards();
      showEmployees();
      showAvailability();
    }
    dateField.setAttribute("aria-invalid", String(!isScheduleDate(schedule.date)));
    showMetrics(result);
    showShiftCards(result, rebuild || roster);
    showReport(result);
    return result;
  }

  function update(options) {
    persist();
    return refresh(options);
  }

  function replaceSchedule(next, message) {
    schedule = next;
    nameField.value = "";
    nameField.setCustomValidity("");
    update({ rebuild: true });
    notify(message);
  }

  try {
    schedule = loadSchedule(window.localStorage);
  } catch {
    schedule = demoSchedule(1);
    notify("לא ניתן היה לקרוא נתונים שמורים. נטענו נתוני הדגמה.", true);
  }
  refresh({ rebuild: true });
  persist();

  dateField.addEventListener("input", () => {
    schedule.date = dateField.value;
    update();
  });

  $("#employee-form").addEventListener("submit", event => {
    event.preventDefault();
    const name = cleanName(nameField.value);
    if (!name) {
      nameField.setCustomValidity("יש להזין שם עובד.");
      nameField.reportValidity();
      return;
    }
    let id;
    do {
      id = globalThis.crypto?.randomUUID?.() ?? `employee-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    } while (employeeById.has(id));
    schedule.employees.push({ id, name, availability: {} });
    nameField.value = "";
    update({ rebuild: true });
    nameField.focus();
    notify("העובד נוסף לרשימה.");
  });
  nameField.addEventListener("input", () => nameField.setCustomValidity(""));

  employeeTable.addEventListener("input", event => event.target.setCustomValidity(""));
  employeeTable.addEventListener("submit", event => {
    event.preventDefault();
    const form = event.target;
    const id = form.closest("[data-employee]").dataset.employee;
    const field = form.elements.namedItem("name");
    const name = cleanName(field.value);
    if (!name) {
      field.setCustomValidity("יש להזין שם עובד.");
      field.reportValidity();
      return;
    }
    employeeById.get(id).name = name;
    update({ rebuild: true });
    document.getElementById(`edit-${id}`).querySelector("[type=submit]").focus();
    notify("שם העובד עודכן.");
  });
  employeeTable.addEventListener("click", event => {
    const button = event.target.closest("[data-delete]");
    if (!button) return;
    const id = button.closest("[data-employee]").dataset.employee;
    if (!window.confirm(`למחוק את ${employeeName(id)} ולהסיר את כל השיבוצים של העובד?`)) return;
    removeEmployee(schedule, id);
    update({ rebuild: true });
    nameField.focus();
    notify("העובד והשיבוצים שלו הוסרו.");
  });

  availabilityTable.addEventListener("change", event => {
    const field = event.target.closest("[data-availability]");
    if (!field) return;
    const employee = employeeById.get(field.closest("[data-employee]").dataset.employee);
    employee.availability ??= {};
    employee.availability[field.dataset.availability] = field.value;
    update({ roster: true });
    notify("הזמינות עודכנה.");
  });

  shiftGrid.addEventListener("input", event => {
    if (!event.target.matches("[data-required]")) return;
    const id = event.target.closest("[data-shift]").dataset.shift;
    schedule.shifts[id].required = event.target.value;
    update();
  });
  shiftGrid.addEventListener("submit", event => {
    event.preventDefault();
    const form = event.target;
    const card = form.closest("[data-shift]");
    const id = form.querySelector("select").value;
    if (!employeeById.has(id)) return;
    schedule.shifts[card.dataset.shift].assignments.push(id);
    const result = update({ roster: true });
    card.querySelector("select").focus();
    const assignmentIssue = result.issues.find(issue => issue.shiftId === card.dataset.shift && issue.employeeId === id);
    notify(assignmentIssue ? `השיבוץ נוסף · ${ISSUE_TEXT[assignmentIssue.code][0]}` : "השיבוץ נוסף.", Boolean(assignmentIssue));
  });
  shiftGrid.addEventListener("click", event => {
    const button = event.target.closest("[data-remove]");
    if (!button) return;
    const card = button.closest("[data-shift]");
    schedule.shifts[card.dataset.shift].assignments.splice(Number(button.dataset.remove), 1);
    update({ roster: true });
    card.querySelector("select").focus();
    notify("השיבוץ הוסר.");
  });

  document.querySelectorAll("[data-demo]").forEach(button => {
    button.addEventListener("click", () =>
      replaceSchedule(demoSchedule(Number(button.dataset.demo), schedule.date), "תרחיש ההדגמה נטען."));
  });
  $("#reset").addEventListener("click", () => {
    if (window.confirm("לאפס את היישום ולשחזר את נתוני ההדגמה הראשוניים?")) {
      replaceSchedule(demoSchedule(1), "נתוני ההתחלה שוחזרו.");
    }
  });
  $("#clear").addEventListener("click", () => {
    if (window.confirm("לנקות את כל העובדים והשיבוצים ולהתחיל מחדש?")) {
      replaceSchedule(blankSchedule(), "כל העובדים והשיבוצים נוקו.");
    }
  });
  $("#validate").addEventListener("click", () => {
    const result = refresh();
    $("#results-title").focus({ preventScroll: true });
    $("#results").scrollIntoView();
    notify(result.valid ? "הבדיקה הושלמה. השיבוץ תקין." : `הבדיקה הושלמה. בעיות שזוהו: ${result.issues.length}`);
  });
  $("#print").addEventListener("click", () => window.print());

  function markNavigation() {
    const hash = window.location.hash || "#overview";
    document.querySelectorAll(".sidebar nav a").forEach(link => {
      if (link.getAttribute("href") === hash) link.setAttribute("aria-current", "location");
      else link.removeAttribute("aria-current");
    });
  }
  window.addEventListener("hashchange", markNavigation);
  markNavigation();
}

if (typeof module === "object" && module.exports) {
  module.exports = {
    validateSchedule, blankSchedule, demoSchedule, cleanName, staffingRequirement,
    removeEmployee, loadSchedule, saveSchedule, STORAGE_KEY
  };
}
if (typeof document !== "undefined") startApp();
