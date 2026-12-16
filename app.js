/**
 * Dieu peut tout couture - Application de rendez-vous
 * Stockage local (localStorage) - V1
 *
 * Réglages modifiables facilement :
 */
const CONFIG = {
  atelierName: "Dieu peut tout couture",
  city: "Porto-Novo",
  address: "50 Villas, Chez Maman Jemi, juste après l’école privée Excellence Plus, en allant au fond. Au niveau du cocotier, portail gris.",
  phones: {
    main: "0197745137",
    mainDisplay: "01 97 74 51 37",
    mainTel: "+2290197745137", // indicatif Bénin
    secondary: "0140319548",
    secondaryDisplay: "01 40 31 95 48",
    secondaryTel: "+2290140319548", // indicatif Bénin
    whatsapp: "2290197745137" // WhatsApp international sans +
  },
  opening: {
    days: [1, 2, 3, 4, 5, 6], // 0=dimanche, 1=lundi ... 6=samedi
    startHour: 10,
    endHour: 20,
    breakStart: null, // ex: "13:00"
    breakEnd: null    // ex: "14:00"
  },
  slotIntervalMinutes: 30,       // créneaux proposés toutes les 30 min
  serviceDurationMinutes: 150,   // 2h30
  bufferMinutes: 15,             // délai entre deux rendez-vous
  maxParallelAppointments: 2,    // plusieurs clients à la fois (ajustable)
  minAdvanceMinutes: 0,          // 0 = réservation le jour même possible
  maxAdvanceDays: 60,            // réservation jusqu'à 60 jours à l'avance
  storageKey: "dptc_appointments_v1"
};

/* ---------- Utilitaires ---------- */
function pad(n) { return String(n).padStart(2, "0"); }

function toISODate(date) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function parseISODate(iso) {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d);
}

function formatDateLong(iso) {
  const d = parseISODate(iso);
  return d.toLocaleDateString("fr-FR", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric"
  });
}

function formatDateShort(iso) {
  const d = parseISODate(iso);
  return d.toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit", year: "numeric" });
}

function timeToMinutes(hhmm) {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
}

function minutesToTime(mins) {
  return `${pad(Math.floor(mins / 60))}:${pad(mins % 60)}`;
}

function addMinutes(hhmm, mins) {
  return minutesToTime(timeToMinutes(hhmm) + mins);
}

function isOpenDay(date) {
  return CONFIG.opening.days.includes(date.getDay());
}

function normalizePhone(phone) {
  return (phone || "").replace(/[\s.\-()]/g, "").trim();
}

function phonesMatch(a, b) {
  const na = normalizePhone(a);
  const nb = normalizePhone(b);
  if (!na || !nb) return false;
  if (na === nb) return true;
  // compare les 8 derniers chiffres pour tolérer les indicatifs
  const ta = na.slice(-8);
  const tb = nb.slice(-8);
  return ta.length >= 8 && ta === tb;
}

function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

function generateCode() {
  const year = new Date().getFullYear();
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let rand = "";
  for (let i = 0; i < 4; i++) rand += chars[Math.floor(Math.random() * chars.length)];
  return `DPT-${year}-${rand}`;
}

function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

/* ---------- Stockage ---------- */
function loadAppointments() {
  try {
    const raw = localStorage.getItem(CONFIG.storageKey);
    if (!raw) return [];
    const data = JSON.parse(raw);
    return Array.isArray(data) ? data : [];
  } catch {
    return [];
  }
}

function saveAppointments(list) {
  localStorage.setItem(CONFIG.storageKey, JSON.stringify(list));
}

function getAppointmentByCode(code) {
  const needle = (code || "").trim().toUpperCase();
  return loadAppointments().find(a => a.code.toUpperCase() === needle) || null;
}

function upsertAppointment(appointment) {
  const list = loadAppointments();
  const idx = list.findIndex(a => a.id === appointment.id);
  if (idx >= 0) list[idx] = appointment;
  else list.push(appointment);
  saveAppointments(list);
}

/* ---------- Créneaux ---------- */
function getDaySlots(isoDate) {
  const slots = [];
  const start = CONFIG.opening.startHour * 60;
  const end = CONFIG.opening.endHour * 60;
  const lastStart = end - CONFIG.serviceDurationMinutes;

  for (let t = start; t <= lastStart; t += CONFIG.slotIntervalMinutes) {
    const time = minutesToTime(t);
    // pause (si configurée)
    if (CONFIG.opening.breakStart && CONFIG.opening.breakEnd) {
      const bStart = timeToMinutes(CONFIG.opening.breakStart);
      const bEnd = timeToMinutes(CONFIG.opening.breakEnd);
      const slotEnd = t + CONFIG.serviceDurationMinutes;
      // exclure si le créneau chevauche la pause
      if (t < bEnd && slotEnd > bStart) continue;
    }
    slots.push(time);
  }
  return slots;
}

function countOverlaps(isoDate, startTime, excludeId) {
  const list = loadAppointments().filter(a =>
    a.date === isoDate &&
    a.status === "confirmed" &&
    a.id !== excludeId
  );
  const start = timeToMinutes(startTime);
  const end = start + CONFIG.serviceDurationMinutes + CONFIG.bufferMinutes;
  // On compte combien de RDV confirmés occupent la ressource sur ce créneau.
  // Un RDV occupe [son début, son début + durée + tampon).
  let count = 0;
  for (const a of list) {
    const aStart = timeToMinutes(a.time);
    const aEnd = aStart + (a.durationMinutes || CONFIG.serviceDurationMinutes) + (a.bufferMinutes || CONFIG.bufferMinutes);
    const overlaps = start < aEnd && end > aStart;
    if (overlaps) count++;
  }
  return count;
}

function isSlotAvailable(isoDate, startTime, excludeId) {
  // Vérifie jour ouvert
  const date = parseISODate(isoDate);
  if (!isOpenDay(date)) return { ok: false, reason: "L'atelier est fermé ce jour-là." };

  // Vérifie fenêtre d'ouverture
  const start = timeToMinutes(startTime);
  const end = start + CONFIG.serviceDurationMinutes;
  const openStart = CONFIG.opening.startHour * 60;
  const openEnd = CONFIG.opening.endHour * 60;
  if (start < openStart || end > openEnd) {
    return { ok: false, reason: "Ce créneau est en dehors des horaires d'ouverture." };
  }

  // Pause
  if (CONFIG.opening.breakStart && CONFIG.opening.breakEnd) {
    const bStart = timeToMinutes(CONFIG.opening.breakStart);
    const bEnd = timeToMinutes(CONFIG.opening.breakEnd);
    if (start < bEnd && end > bStart) {
      return { ok: false, reason: "Ce créneau tombe pendant la pause." };
    }
  }

  // Date passée / délai minimum
  const now = new Date();
  const slotDateTime = new Date(date.getFullYear(), date.getMonth(), date.getDate(), Math.floor(start / 60), start % 60, 0, 0);
  const minAllowed = new Date(now.getTime() + CONFIG.minAdvanceMinutes * 60000);
  if (slotDateTime < minAllowed) {
    return { ok: false, reason: "Ce créneau est déjà passé ou trop proche." };
  }

  // Délai maximum
  const maxDate = new Date();
  maxDate.setHours(0, 0, 0, 0);
  maxDate.setDate(maxDate.getDate() + CONFIG.maxAdvanceDays);
  const dayOnly = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  if (dayOnly > maxDate) {
    return { ok: false, reason: "Cette date est trop éloignée." };
  }

  // Capacité parallèle
  const overlaps = countOverlaps(isoDate, startTime, excludeId);
  if (overlaps >= CONFIG.maxParallelAppointments) {
    return { ok: false, reason: "Ce créneau est complet." };
  }

  return { ok: true, reason: "" };
}

/* ---------- UI: éléments ---------- */
const bookingForm = document.getElementById("bookingForm");
const dateInput = document.getElementById("date");
const slotsWrap = document.getElementById("slotsWrap");
const selectedTimeInput = document.getElementById("selectedTime");
const formFeedback = document.getElementById("formFeedback");

const lookupForm = document.getElementById("lookupForm");
const lookupPhone = document.getElementById("lookupPhone");
const lookupCode = document.getElementById("lookupCode");
const lookupFeedback = document.getElementById("lookupFeedback");
const lookupEmpty = document.getElementById("lookupEmpty");
const lookupCard = document.getElementById("lookupCard");

const modal = document.getElementById("confirmModal");
const modalBackdrop = document.getElementById("modalBackdrop");
const modalClose = document.getElementById("modalClose");
const modalOk = document.getElementById("modalOk");
const confirmTicket = document.getElementById("confirmTicket");
const waConfirmBtn = document.getElementById("waConfirmBtn");

/* ---------- Initialisation ---------- */
function init() {
  setupHeader();
  setupDateBounds();
  setupBookingForm();
  setupLookupForm();
  setupModal();
  applyPhoneLinks();
  setFooterYear();
  // Pré-remplir la date du jour si ouvrable, sinon prochain jour ouvrable
  const initial = getInitialDate();
  if (dateInput) {
    dateInput.value = initial;
    renderSlots(initial);
  }
}

function setupHeader() {
  const toggle = document.getElementById("menuToggle");
  const nav = document.getElementById("mainNav");
  if (!toggle || !nav) return;
  toggle.addEventListener("click", () => {
    const open = nav.classList.toggle("is-open");
    toggle.classList.toggle("is-open", open);
    toggle.setAttribute("aria-expanded", open ? "true" : "false");
  });
  nav.querySelectorAll("a").forEach(a => {
    a.addEventListener("click", () => {
      nav.classList.remove("is-open");
      toggle.classList.remove("is-open");
      toggle.setAttribute("aria-expanded", "false");
    });
  });
}

function setFooterYear() {
  const el = document.getElementById("footerYear");
  if (el) el.textContent = String(new Date().getFullYear());
}

function applyPhoneLinks() {
  // Met à jour tous les liens "tel:" et WhatsApp selon la CONFIG.
  // Les numéros affichés restent ceux fournis ; seul l'indicatif du lien est aligné.
  const telLinks = document.querySelectorAll('a[href^="tel:"]');
  telLinks.forEach(a => {
    const current = a.getAttribute("href") || "";
    if (current.includes("0140319548")) {
      a.setAttribute("href", `tel:${CONFIG.phones.secondaryTel}`);
    } else if (current.includes("0197745137")) {
      a.setAttribute("href", `tel:${CONFIG.phones.mainTel}`);
    }
  });
  const waLinks = document.querySelectorAll('a[href^="https://wa.me/"]');
  waLinks.forEach(a => {
    // Conserve le texte du message s'il est déjà présent dans l'URL
    const existing = a.getAttribute("href") || "";
    const queryIndex = existing.indexOf("?");
    const query = queryIndex >= 0 ? existing.slice(queryIndex) : "";
    a.setAttribute("href", `https://wa.me/${CONFIG.phones.whatsapp}${query}`);
  });
}

function setupDateBounds() {
  if (!dateInput) return;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const max = new Date(today);
  max.setDate(max.getDate() + CONFIG.maxAdvanceDays);
  dateInput.min = toISODate(today);
  dateInput.max = toISODate(max);

  dateInput.addEventListener("change", () => {
    selectedTimeInput.value = "";
    clearFeedback(formFeedback);
    renderSlots(dateInput.value);
  });
}

function getInitialDate() {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  for (let i = 0; i <= 30; i++) {
    const candidate = new Date(d);
    candidate.setDate(d.getDate() + i);
    if (isOpenDay(candidate)) return toISODate(candidate);
  }
  return toISODate(d);
}

/* ---------- Rendu des créneaux ---------- */
function renderSlots(isoDate) {
  if (!slotsWrap) return;
  slotsWrap.innerHTML = "";
  selectedTimeInput.value = "";

  if (!isoDate) {
    slotsWrap.innerHTML = '<p class="slots-hint">Choisissez d\'abord une date pour voir les créneaux disponibles.</p>';
    return;
  }

  const date = parseISODate(isoDate);
  if (!isOpenDay(date)) {
    slotsWrap.innerHTML = '<p class="slots-hint">L\'atelier est fermé ce jour-là (ouvert du lundi au samedi).</p>';
    return;
  }

  const slots = getDaySlots(isoDate);
  if (slots.length === 0) {
    slotsWrap.innerHTML = '<p class="slots-hint">Aucun créneau configuré pour cette journée.</p>';
    return;
  }

  const grid = document.createElement("div");
  grid.className = "slots-grid";

  let availableCount = 0;
  slots.forEach(time => {
    const check = isSlotAvailable(isoDate, time);
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "slot-btn";
    btn.textContent = time.replace(":", "h");
    btn.dataset.time = time;

    if (!check.ok) {
      btn.disabled = true;
      btn.title = check.reason;
    } else {
      availableCount++;
      btn.addEventListener("click", () => {
        grid.querySelectorAll(".slot-btn").forEach(b => b.classList.remove("is-selected"));
        btn.classList.add("is-selected");
        selectedTimeInput.value = time;
        clearFeedback(formFeedback);
      });
    }
    grid.appendChild(btn);
  });

  slotsWrap.appendChild(grid);

  const legend = document.createElement("div");
  legend.className = "slots-legend";
  legend.innerHTML = `
    <span><i class="legend-dot"></i> Disponible</span>
    <span><i class="legend-dot taken"></i> Complet / indisponible</span>
    <span><i class="legend-dot sel"></i> Sélectionné</span>
  `;
  slotsWrap.appendChild(legend);

  if (availableCount === 0) {
    const note = document.createElement("p");
    note.className = "slots-hint";
    note.style.marginTop = "10px";
    note.textContent = "Aucun créneau disponible pour cette date. Essayez un autre jour.";
    slotsWrap.appendChild(note);
  }
}

/* ---------- Formulaire de réservation ---------- */
function setupBookingForm() {
  if (!bookingForm) return;
  bookingForm.addEventListener("submit", (e) => {
    e.preventDefault();
    clearFeedback(formFeedback);

    const name = document.getElementById("clientName").value.trim();
    const phone = document.getElementById("clientPhone").value.trim();
    const service = document.getElementById("service").value;
    const audience = document.getElementById("audience").value;
    const date = dateInput.value;
    const time = selectedTimeInput.value;
    const note = document.getElementById("note").value.trim();

    if (!name) return showError(formFeedback, "Veuillez entrer votre nom.");
    if (!phone || normalizePhone(phone).length < 8) return showError(formFeedback, "Veuillez entrer un numéro de téléphone valide.");
    if (!service) return showError(formFeedback, "Veuillez choisir une prestation.");
    if (!audience) return showError(formFeedback, "Veuillez indiquer si c'est pour une femme ou un enfant.");
    if (!date) return showError(formFeedback, "Veuillez choisir une date.");
    if (!time) return showError(formFeedback, "Veuillez sélectionner un créneau horaire.");

    const availability = isSlotAvailable(date, time);
    if (!availability.ok) {
      renderSlots(date);
      return showError(formFeedback, "Ce créneau n'est plus disponible. Veuillez en choisir un autre.");
    }

    const appointment = {
      id: uid(),
      code: generateCode(),
      status: "confirmed", // confirmée automatiquement (V1)
      createdAt: new Date().toISOString(),
      name,
      phone,
      service,
      audience,
      date,
      time,
      endTime: addMinutes(time, CONFIG.serviceDurationMinutes),
      durationMinutes: CONFIG.serviceDurationMinutes,
      bufferMinutes: CONFIG.bufferMinutes,
      note
    };

    // Sauvegarde (re-vérification simple anti double-clic)
    const checkAgain = isSlotAvailable(date, time);
    if (!checkAgain.ok) {
      renderSlots(date);
      return showError(formFeedback, "Ce créneau vient d'être pris. Veuillez en choisir un autre.");
    }

    upsertAppointment(appointment);
    showConfirmation(appointment);
    bookingForm.reset();
    selectedTimeInput.value = "";
    // remettre la date par défaut
    const initial = getInitialDate();
    dateInput.value = initial;
    renderSlots(initial);
  });
}

function showError(el, msg) {
  if (!el) return;
  el.textContent = msg;
  el.className = "form-feedback is-error";
}

function showSuccess(el, msg) {
  if (!el) return;
  el.textContent = msg;
  el.className = "form-feedback is-success";
}

function clearFeedback(el) {
  if (!el) return;
  el.textContent = "";
  el.className = "form-feedback";
}

/* ---------- Confirmation (modal) ---------- */
function showConfirmation(apt) {
  const endTime = apt.endTime || addMinutes(apt.time, CONFIG.serviceDurationMinutes);
  confirmTicket.innerHTML = `
    <div class="ticket-code">
      <span class="ticket-code-label">Code de réservation</span>
      <span class="ticket-code-value">${escapeHtml(apt.code)}</span>
    </div>
    <div class="ticket-rows">
      <div class="ticket-row"><span>Nom</span><strong>${escapeHtml(apt.name)}</strong></div>
      <div class="ticket-row"><span>Téléphone</span><strong>${escapeHtml(apt.phone)}</strong></div>
      <div class="ticket-row"><span>Prestation</span><strong>${escapeHtml(apt.service)}</strong></div>
      <div class="ticket-row"><span>Pour</span><strong>${escapeHtml(apt.audience)}</strong></div>
      <div class="ticket-row"><span>Date</span><strong>${escapeHtml(formatDateLong(apt.date))}</strong></div>
      <div class="ticket-row"><span>Heure</span><strong>${escapeHtml(apt.time.replace(":", "h"))} – ${escapeHtml(endTime.replace(":", "h"))}</strong></div>
      ${apt.note ? `<div class="ticket-row" style="grid-column:1/-1"><span>Note</span><strong>${escapeHtml(apt.note)}</strong></div>` : ""}
    </div>
  `;

  const waText = buildWhatsAppMessage(apt);
  const waUrl = `https://wa.me/${CONFIG.phones.whatsapp}?text=${encodeURIComponent(waText)}`;
  waConfirmBtn.href = waUrl;

  openModal();

  // Ouvre WhatsApp automatiquement (suite à l'action de réservation) pour transmettre la demande au salon.
  // Si le navigateur bloque la fenêtre, le bouton "Envoyer sur WhatsApp" reste disponible.
  try {
    window.open(waUrl, "_blank", "noopener");
  } catch (e) {
    // silencieux : le bouton WhatsApp dans la confirmation reste disponible
  }
}

function buildWhatsAppMessage(apt) {
  const endTime = apt.endTime || addMinutes(apt.time, CONFIG.serviceDurationMinutes);
  return [
    `Bonjour ${CONFIG.atelierName},`,
    `Je confirme ma demande de rendez-vous.`,
    ``,
    `Code: ${apt.code}`,
    `Nom: ${apt.name}`,
    `Téléphone: ${apt.phone}`,
    `Prestation: ${apt.service} (${apt.audience})`,
    `Date: ${formatDateShort(apt.date)}`,
    `Heure: ${apt.time.replace(":", "h")} - ${endTime.replace(":", "h")}`,
    apt.note ? `Note: ${apt.note}` : null
  ].filter(Boolean).join("\n");
}

function openModal() {
  if (!modal) return;
  modal.classList.add("is-open");
  modal.setAttribute("aria-hidden", "false");
  document.body.style.overflow = "hidden";
}

function closeModal() {
  if (!modal) return;
  modal.classList.remove("is-open");
  modal.setAttribute("aria-hidden", "true");
  document.body.style.overflow = "";
}

function setupModal() {
  if (modalBackdrop) modalBackdrop.addEventListener("click", closeModal);
  if (modalClose) modalClose.addEventListener("click", closeModal);
  if (modalOk) modalOk.addEventListener("click", closeModal);
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && modal && modal.classList.contains("is-open")) closeModal();
  });
}

/* ---------- Recherche / annulation client ---------- */
function setupLookupForm() {
  if (!lookupForm) return;
  lookupForm.addEventListener("submit", (e) => {
    e.preventDefault();
    clearFeedback(lookupFeedback);

    const phone = lookupPhone.value.trim();
    const code = lookupCode.value.trim();
    if (!phone) return showError(lookupFeedback, "Veuillez entrer votre numéro de téléphone.");
    if (!code) return showError(lookupFeedback, "Veuillez entrer votre code de réservation.");

    const apt = getAppointmentByCode(code);
    if (!apt || !phonesMatch(apt.phone, phone)) {
      hideLookupCard();
      return showError(lookupFeedback, "Aucun rendez-vous trouvé. Vérifiez le numéro et le code.");
    }

    renderLookupCard(apt);
    clearFeedback(lookupFeedback);
  });
}

function hideLookupCard() {
  lookupCard.hidden = true;
  lookupCard.innerHTML = "";
  lookupEmpty.style.display = "block";
}

function renderLookupCard(apt) {
  lookupEmpty.style.display = "none";
  lookupCard.hidden = false;

  const endTime = apt.endTime || addMinutes(apt.time, CONFIG.serviceDurationMinutes);
  const isCancelled = apt.status === "cancelled";
  const statusLabel = isCancelled ? "Annulé" : "Confirmé";
  const statusClass = isCancelled ? "cancelled" : "confirmed";

  lookupCard.innerHTML = `
    <div class="rdv-card">
      <div class="rdv-card-head">
        <div>
          <span class="rdv-code-label">Code de réservation</span>
          <div class="rdv-code">${escapeHtml(apt.code)}</div>
        </div>
        <span class="rdv-status ${statusClass}">${statusLabel}</span>
      </div>
      <div class="rdv-details">
        <div class="rdv-detail"><span>Nom</span><strong>${escapeHtml(apt.name)}</strong></div>
        <div class="rdv-detail"><span>Téléphone</span><strong>${escapeHtml(apt.phone)}</strong></div>
        <div class="rdv-detail"><span>Prestation</span><strong>${escapeHtml(apt.service)}</strong></div>
        <div class="rdv-detail"><span>Pour</span><strong>${escapeHtml(apt.audience || "-")}</strong></div>
        <div class="rdv-detail"><span>Date</span><strong>${escapeHtml(formatDateLong(apt.date))}</strong></div>
        <div class="rdv-detail"><span>Heure</span><strong>${escapeHtml(apt.time.replace(":", "h"))} – ${escapeHtml(endTime.replace(":", "h"))}</strong></div>
        ${apt.note ? `<div class="rdv-detail" style="grid-column:1/-1"><span>Note</span><strong>${escapeHtml(apt.note)}</strong></div>` : ""}
      </div>
      ${!isCancelled ? `
        <div class="rdv-actions">
          <button type="button" class="btn-danger" id="cancelRdvBtn">Annuler ce rendez-vous</button>
        </div>
      ` : `
        <p class="rdv-cancelled-note">Ce rendez-vous a été annulé. Pour un nouveau créneau, utilisez le formulaire de réservation.</p>
      `}
    </div>
  `;

  const cancelBtn = document.getElementById("cancelRdvBtn");
  if (cancelBtn) {
    cancelBtn.addEventListener("click", () => cancelAppointment(apt.id));
  }
}

function cancelAppointment(id) {
  const list = loadAppointments();
  const apt = list.find(a => a.id === id);
  if (!apt) return;
  const ok = window.confirm("Voulez-vous vraiment annuler ce rendez-vous ?");
  if (!ok) return;
  apt.status = "cancelled";
  apt.cancelledAt = new Date().toISOString();
  apt.cancelledBy = "client";
  saveAppointments(list);
  renderLookupCard(apt);
  // rafraîchir les créneaux si la date affichée correspond
  if (dateInput && dateInput.value === apt.date) {
    renderSlots(apt.date);
  }
  showSuccess(lookupFeedback, "Le rendez-vous a été annulé.");
}

/* ---------- Lancement ---------- */
document.addEventListener("DOMContentLoaded", init);
