/* ─────────────────────────────────────────────────────────────
   Student Result Management System — app.js
   Storage key: "srms_students"
   Each record: { id, name, roll, math, science, english, history, computer,
                  total, percentage, grade, status }
───────────────────────────────────────────────────────────── */

'use strict';

// ── Constants ──────────────────────────────────────────────
const STORAGE_KEY = 'srms_students';
const SUBJECTS    = ['math', 'science', 'english', 'history', 'computer'];
const MAX_MARK    = 100;
const TOTAL_MAX   = SUBJECTS.length * MAX_MARK; // 500
const PASS_MARK   = 33; // per subject pass mark

// ── DOM refs ───────────────────────────────────────────────
const form            = document.getElementById('student-form');
const nameInput       = document.getElementById('student-name');
const rollInput       = document.getElementById('roll-number');
const submitBtn       = document.getElementById('submit-btn');
const clearBtn        = document.getElementById('clear-btn');
const searchInput     = document.getElementById('search-input');
const clearSearchBtn  = document.getElementById('clear-search-btn');
const resultsBody     = document.getElementById('results-body');
const emptyMsg        = document.getElementById('empty-msg');
const statsBar        = document.getElementById('stats-bar');
const statTotal       = document.getElementById('stat-total');
const statPass        = document.getElementById('stat-pass');
const statFail        = document.getElementById('stat-fail');
const modalOverlay    = document.getElementById('modal-overlay');
const confirmDeleteBtn= document.getElementById('confirm-delete-btn');
const cancelDeleteBtn = document.getElementById('cancel-delete-btn');

// ── State ──────────────────────────────────────────────────
let students        = [];   // in-memory array
let pendingDeleteId = null; // id of record awaiting deletion confirmation
let editingId       = null; // id when updating an existing record

// ── localStorage helpers ───────────────────────────────────
function loadFromStorage() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    students = raw ? JSON.parse(raw) : [];
  } catch (_) {
    students = [];
  }
}

function saveToStorage() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(students));
}

// ── Grade & result logic ───────────────────────────────────
function calcGrade(percentage) {
  if (percentage >= 90) return 'A+';
  if (percentage >= 80) return 'A';
  if (percentage >= 70) return 'B';
  if (percentage >= 60) return 'C';
  if (percentage >= 50) return 'D';
  return 'F';
}

function calcStatus(marks) {
  // A student PASSES only if they score >= PASS_MARK in EVERY subject
  return marks.every(m => m >= PASS_MARK) ? 'Pass' : 'Fail';
}

function buildRecord(name, roll, markMap) {
  const marks      = SUBJECTS.map(s => markMap[s]);
  const total      = marks.reduce((a, b) => a + b, 0);
  const percentage = parseFloat(((total / TOTAL_MAX) * 100).toFixed(2));
  const grade      = calcGrade(percentage);
  const status     = calcStatus(marks);
  return { name, roll, ...markMap, total, percentage, grade, status };
}

// ── Validation ─────────────────────────────────────────────
function clearErrors() {
  document.querySelectorAll('.error').forEach(el => (el.textContent = ''));
  document.querySelectorAll('input').forEach(el => el.classList.remove('invalid'));
}

function setError(inputEl, errorEl, msg) {
  errorEl.textContent = msg;
  inputEl.classList.add('invalid');
}

function validateForm() {
  clearErrors();
  let valid = true;

  const name = nameInput.value.trim();
  const roll = rollInput.value.trim();

  if (!name) {
    setError(nameInput, document.getElementById('err-name'), 'Name is required.');
    valid = false;
  } else if (!/^[a-zA-Z\s.'-]{2,60}$/.test(name)) {
    setError(nameInput, document.getElementById('err-name'), 'Enter a valid name (2–60 letters).');
    valid = false;
  }

  if (!roll) {
    setError(rollInput, document.getElementById('err-roll'), 'Roll number is required.');
    valid = false;
  } else if (!/^[a-zA-Z0-9-]{1,20}$/.test(roll)) {
    setError(rollInput, document.getElementById('err-roll'), 'Roll number: alphanumeric, max 20 chars.');
    valid = false;
  } else {
    // Check duplicate roll number (skip self when editing)
    const duplicate = students.find(
      s => s.roll.toLowerCase() === roll.toLowerCase() && s.id !== editingId
    );
    if (duplicate) {
      setError(rollInput, document.getElementById('err-roll'), `Roll number "${roll}" already exists.`);
      valid = false;
    }
  }

  SUBJECTS.forEach(subject => {
    const input    = document.getElementById(subject);
    const errorEl  = document.getElementById(`err-${subject}`);
    const val      = input.value.trim();

    if (val === '') {
      setError(input, errorEl, 'Required.');
      valid = false;
    } else {
      const num = Number(val);
      if (isNaN(num) || !Number.isInteger(num) || num < 0 || num > MAX_MARK) {
        setError(input, errorEl, `Enter 0–${MAX_MARK}.`);
        valid = false;
      }
    }
  });

  return valid;
}

// ── Form submit — add or update ────────────────────────────
form.addEventListener('submit', function (e) {
  e.preventDefault();
  if (!validateForm()) return;

  const name = nameInput.value.trim();
  const roll = rollInput.value.trim();
  const markMap = {};
  SUBJECTS.forEach(s => { markMap[s] = parseInt(document.getElementById(s).value, 10); });

  const record = buildRecord(name, roll, markMap);

  if (editingId !== null) {
    const idx = students.findIndex(s => s.id === editingId);
    if (idx !== -1) {
      students[idx] = { ...students[idx], ...record };
    }
    editingId = null;
    submitBtn.textContent = 'Add Result';
    clearBtn.textContent  = 'Clear Form';
  } else {
    record.id = Date.now();          // unique id
    students.push(record);
  }

  saveToStorage();
  clearForm();
  renderTable(searchInput.value.trim());
});

// ── Clear form ─────────────────────────────────────────────
clearBtn.addEventListener('click', function () {
  editingId = null;
  submitBtn.textContent = 'Add Result';
  clearBtn.textContent  = 'Clear Form';
  clearForm();
});

function clearForm() {
  nameInput.value  = '';
  rollInput.value  = '';
  SUBJECTS.forEach(s => { document.getElementById(s).value = ''; });
  clearErrors();
  nameInput.focus();
}

// ── Search ─────────────────────────────────────────────────
searchInput.addEventListener('input', function () {
  renderTable(this.value.trim());
});

clearSearchBtn.addEventListener('click', function () {
  searchInput.value = '';
  renderTable('');
  searchInput.focus();
});

// ── Delete flow ────────────────────────────────────────────
function requestDelete(id) {
  pendingDeleteId = id;
  modalOverlay.classList.remove('hidden');
}

confirmDeleteBtn.addEventListener('click', function () {
  if (pendingDeleteId !== null) {
    students = students.filter(s => s.id !== pendingDeleteId);
    saveToStorage();
    // If we were editing this record, cancel the edit
    if (editingId === pendingDeleteId) {
      editingId = null;
      submitBtn.textContent = 'Add Result';
      clearBtn.textContent  = 'Clear Form';
      clearForm();
    }
    pendingDeleteId = null;
    renderTable(searchInput.value.trim());
  }
  modalOverlay.classList.add('hidden');
});

cancelDeleteBtn.addEventListener('click', function () {
  pendingDeleteId = null;
  modalOverlay.classList.add('hidden');
});

// Close modal on overlay click
modalOverlay.addEventListener('click', function (e) {
  if (e.target === modalOverlay) {
    pendingDeleteId = null;
    modalOverlay.classList.add('hidden');
  }
});

// ── Edit flow ──────────────────────────────────────────────
function loadForEdit(id) {
  const record = students.find(s => s.id === id);
  if (!record) return;
  editingId = id;

  nameInput.value = record.name;
  rollInput.value = record.roll;
  SUBJECTS.forEach(s => { document.getElementById(s).value = record[s]; });

  submitBtn.textContent = 'Update Result';
  clearBtn.textContent  = 'Cancel Edit';
  clearErrors();

  // Scroll to form
  document.getElementById('form-section').scrollIntoView({ behavior: 'smooth', block: 'start' });
  nameInput.focus();
}

// ── Render table ───────────────────────────────────────────
function renderTable(query) {
  const q = query.toLowerCase();
  const filtered = q
    ? students.filter(
        s =>
          s.name.toLowerCase().includes(q) ||
          s.roll.toLowerCase().includes(q)
      )
    : students;

  resultsBody.innerHTML = '';

  // Stats (based on full student list, not filtered)
  const totalCount = students.length;
  const passCount  = students.filter(s => s.status === 'Pass').length;
  const failCount  = totalCount - passCount;

  if (totalCount > 0) {
    statsBar.classList.remove('hidden');
    statTotal.textContent = `Total: ${totalCount}`;
    statPass.textContent  = `Passed: ${passCount}`;
    statFail.textContent  = `Failed: ${failCount}`;
  } else {
    statsBar.classList.add('hidden');
  }

  if (filtered.length === 0) {
    emptyMsg.textContent = totalCount === 0
      ? 'No records found. Add a student above to get started.'
      : 'No students match your search.';
    emptyMsg.classList.remove('hidden');
    document.getElementById('results-table').querySelector('tbody').innerHTML = '';
    return;
  }

  emptyMsg.classList.add('hidden');

  filtered.forEach((s, idx) => {
    const isFail  = s.status === 'Fail';
    const gradeClass  = `grade-${s.grade.replace('+', '\\+')}`;
    const statusClass = isFail ? 'status-fail' : 'status-pass';

    const tr = document.createElement('tr');
    if (isFail) tr.classList.add('row-fail');

    tr.innerHTML = `
      <td>${idx + 1}</td>
      <td><strong>${escapeHtml(s.name)}</strong></td>
      <td>${escapeHtml(s.roll)}</td>
      <td>${s.math}</td>
      <td>${s.science}</td>
      <td>${s.english}</td>
      <td>${s.history}</td>
      <td>${s.computer}</td>
      <td><strong>${s.total}</strong></td>
      <td>${s.percentage}%</td>
      <td><span class="badge grade-${escapeHtml(s.grade)}">${escapeHtml(s.grade)}</span></td>
      <td><span class="badge ${statusClass}">${s.status}</span></td>
      <td>
        <button class="btn-edit" data-id="${s.id}" title="Edit">✏️ Edit</button>
        <button class="btn-delete" data-id="${s.id}" title="Delete">🗑 Delete</button>
      </td>
    `;
    resultsBody.appendChild(tr);
  });

  // Attach row-level event listeners
  resultsBody.querySelectorAll('.btn-delete').forEach(btn => {
    btn.addEventListener('click', () => requestDelete(Number(btn.dataset.id)));
  });

  resultsBody.querySelectorAll('.btn-edit').forEach(btn => {
    btn.addEventListener('click', () => loadForEdit(Number(btn.dataset.id)));
  });
}

// ── Utility: escape HTML to prevent XSS ───────────────────
function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// ── Boot ───────────────────────────────────────────────────
loadFromStorage();
renderTable('');
