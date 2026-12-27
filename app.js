const STORAGE_KEY = "task_tracker_items_v1";

let tasks = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
let currentFilter = "all";

const taskForm = document.getElementById("task-form");
const taskInput = document.getElementById("task-input");
const taskList = document.getElementById("task-list");
const filterButtons = document.querySelectorAll(".filter-btn");
const voiceBtn = document.getElementById("voice-btn");
const enableAlertsBtn = document.getElementById("enable-alerts-btn");
const reminderBanner = document.getElementById("reminder-banner");

const WEEKDAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

function saveTasks() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(tasks));
}

function parseQuickAdd(rawInput, now = new Date()) {
  let text = rawInput.trim();
  const tags = new Set();
  let dueAt = null;
  let remindMinutesBefore = null;
  let remindInMinutes = null;

  // Extract hashtags (#work)
  text = text.replace(/#([a-z0-9_-]+)/gi, (_, tag) => {
    tags.add(tag.toLowerCase());
    return "";
  });

  // Extract "tagged work"
  text = text.replace(/\btagged\s+([a-z0-9_-]+)/gi, (_, tag) => {
    tags.add(tag.toLowerCase());
    return "";
  });

  // Extract "urgent"
  if (/\burgent\b/i.test(text)) {
    tags.add("urgent");
    text = text.replace(/\burgent\b/gi, "");
  }

  // Extract "remind me 30 minutes before"
  text = text.replace(/\b(?:remind|alert)\s+me\s+(\d+)\s+minutes?\s+before\b/i, (_, mins) => {
    remindMinutesBefore = Number(mins);
    return "";
  });

  // Extract "alert me in 20 minutes"
  text = text.replace(/\b(?:remind|alert)\s+me\s+in\s+(\d+)\s+minutes?\b/i, (_, mins) => {
    remindInMinutes = Number(mins);
    return "";
  });

  // Parse time helper
  function applyTime(date, hourStr, minStr, meridiem) {
    let hour = Number(hourStr);
    const min = minStr ? Number(minStr) : 0;
    if (meridiem) {
      const m = meridiem.toLowerCase();
      if (m === "pm" && hour < 12) hour += 12;
      if (m === "am" && hour === 12) hour = 0;
    }
    date.setHours(hour, min, 0, 0);
    return date;
  }

  // Match: today / tomorrow / weekday + at HH(:MM) (AM/PM)
  const relRegex = /\b(today|tomorrow|sunday|monday|tuesday|wednesday|thursday|friday|saturday)\s+at\s+(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\b/i;
  const relMatch = text.match(relRegex);
  if (relMatch) {
    const [, dayWord, h, m, mer] = relMatch;
    const target = new Date(now);
    const lower = dayWord.toLowerCase();
    if (lower === "tomorrow") {
      target.setDate(target.getDate() + 1);
    } else if (lower !== "today") {
      const targetIdx = WEEKDAYS.indexOf(lower);
      let diff = (targetIdx - target.getDay() + 7) % 7;
      if (diff === 0) diff = 7;
      target.setDate(target.getDate() + diff);
    }
    dueAt = applyTime(target, h, m, mer).getTime();
    text = text.replace(relRegex, "");
  }

  // Match: Month Day + at HH:MM (AM/PM)
  const monthRegex = /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+(\d{1,2})\s+at\s+(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\b/i;
  const monthMatch = text.match(monthRegex);
  if (!dueAt && monthMatch) {
    const [, monStr, dayNum, h, m, mer] = monthMatch;
    const monthIdx = MONTHS.indexOf(monStr.toLowerCase().slice(0, 3));
    const target = new Date(now.getFullYear(), monthIdx, Number(dayNum));
    applyTime(target, h, m, mer);
    if (target.getTime() < now.getTime()) {
      target.setFullYear(target.getFullYear() + 1);
    }
    dueAt = target.getTime();
    text = text.replace(monthRegex, "");
  }

  // Calculate remindAt
  let remindAt = null;
  if (remindInMinutes !== null) {
    remindAt = now.getTime() + remindInMinutes * 60_000;
  } else if (dueAt !== null) {
    const offset = remindMinutesBefore !== null ? remindMinutesBefore : tags.has("urgent") ? 60 : null;
    if (offset !== null) {
      remindAt = dueAt - offset * 60_000;
    }
  }

  const cleanTitle = text.replace(/[,]+/g, " ").replace(/\s+/g, " ").trim() || rawInput.trim();
  return { title: cleanTitle, dueAt, tags: Array.from(tags), remindAt };
}

function getFilteredTasks() {
  if (currentFilter === "active") return tasks.filter((t) => !t.completed);
  if (currentFilter === "completed") return tasks.filter((t) => t.completed);
  return tasks;
}

function renderTasks() {
  taskList.innerHTML = "";
  getFilteredTasks().forEach((task) => {
    const li = document.createElement("li");
    li.className = "task-item";

    const main = document.createElement("div");
    main.className = "task-main";

    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.checked = task.completed;
    checkbox.addEventListener("change", () => toggleTask(task.id));

    const content = document.createElement("div");
    const title = document.createElement("div");
    title.className = `task-title${task.completed ? " completed" : ""}`;
    title.textContent = task.title;
    content.appendChild(title);

    if (task.dueAt || task.remindAt || (task.tags && task.tags.length)) {
      const meta = document.createElement("div");
      meta.className = "task-meta";
      if (task.dueAt) {
        const due = document.createElement("span");
        due.textContent = `Due: ${new Date(task.dueAt).toLocaleString()}`;
        meta.appendChild(due);
      }
      if (task.remindAt) {
        const rem = document.createElement("span");
        rem.textContent = `Alert: ${new Date(task.remindAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`;
        meta.appendChild(rem);
      }
      (task.tags || []).forEach((tag) => {
        const badge = document.createElement("span");
        badge.className = `tag${tag === "urgent" ? " urgent" : ""}`;
        badge.textContent = `#${tag}`;
        meta.appendChild(badge);
      });
      content.appendChild(meta);
    }

    main.append(checkbox, content);

    const actions = document.createElement("div");
    actions.className = "task-actions";

    const editBtn = document.createElement("button");
    editBtn.type = "button";
    editBtn.textContent = "Edit";
    editBtn.addEventListener("click", () => editTask(task.id));

    const deleteBtn = document.createElement("button");
    deleteBtn.type = "button";
    deleteBtn.className = "danger-btn";
    deleteBtn.textContent = "Delete";
    deleteBtn.addEventListener("click", () => deleteTask(task.id));

    actions.append(editBtn, deleteBtn);
    li.append(main, actions);
    taskList.appendChild(li);
  });
}

function addTask(rawText) {
  if (!rawText.trim()) return;
  const parsed = parseQuickAdd(rawText);
  tasks.unshift({
    id: crypto.randomUUID(),
    title: parsed.title,
    completed: false,
    dueAt: parsed.dueAt,
    tags: parsed.tags,
    remindAt: parsed.remindAt,
    reminded: false,
  });
  saveTasks();
  renderTasks();
}

function editTask(id) {
  const task = tasks.find((t) => t.id === id);
  if (!task) return;
  const updated = prompt("Edit task title:", task.title);
  if (updated && updated.trim()) {
    task.title = updated.trim();
    saveTasks();
    renderTasks();
  }
}

function toggleTask(id) {
  const task = tasks.find((t) => t.id === id);
  if (!task) return;
  task.completed = !task.completed;
  saveTasks();
  renderTasks();
}

function deleteTask(id) {
  tasks = tasks.filter((t) => t.id !== id);
  saveTasks();
  renderTasks();
}

// Voice quick add (only shown when browser supports Web Speech API)
const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
if (SpeechRecognition) {
  voiceBtn.classList.remove("hidden");
  const recognition = new SpeechRecognition();
  recognition.lang = "en-US";
  recognition.interimResults = false;

  voiceBtn.addEventListener("click", () => {
    voiceBtn.textContent = "Listening...";
    recognition.start();
  });

  recognition.addEventListener("result", (event) => {
    const transcript = event.results[0][0].transcript;
    taskInput.value = transcript;
    taskInput.focus();
  });

  recognition.addEventListener("end", () => {
    voiceBtn.textContent = "Voice";
  });
}

// Browser notifications & in-app reminder banner
function showBanner(message) {
  reminderBanner.textContent = message;
  reminderBanner.classList.remove("hidden");
}

enableAlertsBtn.addEventListener("click", async () => {
  if (!("Notification" in window)) {
    showBanner("Browser notifications are not supported; reminders will show in this banner.");
    return;
  }
  const permission = await Notification.requestPermission();
  if (permission === "granted") {
    showBanner("Browser reminder alerts enabled.");
  } else {
    showBanner("Notification permission not granted; reminders will appear here while the app is open.");
  }
});

function checkReminders() {
  const now = Date.now();
  let changed = false;

  tasks.forEach((task) => {
    if (!task.completed && task.remindAt && !task.reminded && task.remindAt <= now) {
      task.reminded = true;
      changed = true;
      showBanner(`Reminder: ${task.title}`);
      if ("Notification" in window && Notification.permission === "granted") {
        new Notification("Task Tracker Reminder", { body: task.title });
      }
    }
  });

  if (changed) saveTasks();
}

setInterval(checkReminders, 15_000);

taskForm.addEventListener("submit", (e) => {
  e.preventDefault();
  addTask(taskInput.value);
  taskInput.value = "";
});

filterButtons.forEach((btn) => {
  btn.addEventListener("click", () => {
    currentFilter = btn.dataset.filter;
    filterButtons.forEach((b) => b.classList.toggle("active", b === btn));
    renderTasks();
  });
});

renderTasks();
checkReminders();