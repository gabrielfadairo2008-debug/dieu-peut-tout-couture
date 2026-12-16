/**
 * Espace salon - Vue agenda (local)
 * Dépend des utilitaires exposés par app.js (CONFIG, loadAppointments, etc.)
 */
(function () {
  "use strict";

  const dateInput = document.getElementById("adminDate");
  const filterSelect = document.getElementById("adminFilter");
  const agendaBody = document.getElementById("agendaBody");
  const agendaEmpty = document.getElementById("agendaEmpty");
  const agendaDateLabel = document.getElementById("agendaDateLabel");
  const statConfirmed = document.getElementById("statConfirmed");
  const statCancelled = document.getElementById("statCancelled");
  const statFree = document.getElementById("statFree");

  // Si on n'est pas sur la page salon, ne rien faire.
  if (!dateInput || !agendaBody) return;

  function init() {
    const today = new Date();
    dateInput.value = toISODate(today);
    dateInput.addEventListener("change", render);
    filterSelect.addEventListener("change", render);
    render();
  }

  function getAppointmentsForDate(isoDate) {
    return loadAppointments()
      .filter(a => a.date === isoDate)
      .sort((a, b) => {
        const t = timeToMinutes(a.time) - timeToMinutes(b.time);
        if (t !== 0) return t;
        return (a.createdAt || "").localeCompare(b.createdAt || "");
      });
  }

  function render() {
    const isoDate = dateInput.value;
    if (!isoDate) return;

    const date = parseISODate(isoDate);
    agendaDateLabel.textContent = formatDateLong(isoDate);

    const all = getAppointmentsForDate(isoDate);
    const confirmed = all.filter(a => a.status === "confirmed");
    const cancelled = all.filter(a => a.status === "cancelled");

    // Stats
    statConfirmed.textContent = String(confirmed.length);
    statCancelled.textContent = String(cancelled.length);

    // Créneaux libres (en tenant compte de la capacité)
    const slots = getDaySlots(isoDate);
    let freeCount = 0;
    slots.forEach(time => {
      const check = isSlotAvailable(isoDate, time);
      if (check.ok) freeCount++;
    });
    statFree.textContent = isOpenDay(date) ? String(freeCount) : "Fermé";

    // Filtre
    const filter = filterSelect.value;
    let visible = all;
    if (filter === "active") visible = confirmed;
    if (filter === "cancelled") visible = cancelled;

    agendaBody.innerHTML = "";

    if (!isOpenDay(date)) {
      agendaBody.innerHTML = `
        <tr>
          <td colspan="8" class="td-empty">L'atelier est fermé ce jour-là (ouvert du lundi au samedi).</td>
        </tr>
      `;
      agendaEmpty.hidden = true;
      return;
    }

    if (visible.length === 0) {
      agendaEmpty.hidden = false;
      // Afficher quand même les créneaux du jour pour vue utile
      renderSlotsOnlyRows(isoDate, slots, confirmed);
      return;
    }

    agendaEmpty.hidden = true;

    // On affiche les rendez-vous, puis les créneaux libres restants en bas (vue pratique)
    visible.forEach(apt => {
      const tr = document.createElement("tr");
      const endTime = apt.endTime || addMinutes(apt.time, CONFIG.serviceDurationMinutes);
      const statusClass = apt.status === "cancelled" ? "cancelled" : "confirmed";
      const statusLabel = apt.status === "cancelled" ? "Annulé" : "Confirmé";
      const canCancel = apt.status === "confirmed";

      tr.innerHTML = `
        <td class="td-time">${escapeHtml(apt.time.replace(":", "h"))} – ${escapeHtml(endTime.replace(":", "h"))}</td>
        <td>${escapeHtml(apt.name)}</td>
        <td><a href="tel:${escapeHtml(normalizePhone(apt.phone))}">${escapeHtml(apt.phone)}</a></td>
        <td>${escapeHtml(apt.service || "-")}</td>
        <td>${escapeHtml(apt.audience || "-")}</td>
        <td><span class="status-badge ${statusClass}">${statusLabel}</span></td>
        <td>${escapeHtml(apt.code)}</td>
        <td class="td-actions">
          ${canCancel ? `<button type="button" class="table-btn" data-cancel-id="${escapeHtml(apt.id)}">Annuler</button>` : `<span class="td-empty">—</span>`}
        </td>
      `;
      agendaBody.appendChild(tr);
    });

    // Lignes créneaux libres (quand on voit les confirmés / tous)
    if (filter !== "cancelled") {
      const freeSlots = slots.filter(time => isSlotAvailable(isoDate, time).ok);
      freeSlots.forEach(time => {
        const tr = document.createElement("tr");
        const endTime = addMinutes(time, CONFIG.serviceDurationMinutes);
        tr.innerHTML = `
          <td class="td-time">${escapeHtml(time.replace(":", "h"))} – ${escapeHtml(endTime.replace(":", "h"))}</td>
          <td class="td-empty">Disponible</td>
          <td class="td-empty">—</td>
          <td class="td-empty">—</td>
          <td class="td-empty">—</td>
          <td><span class="status-badge free">Libre</span></td>
          <td class="td-empty">—</td>
          <td class="td-empty">—</td>
        `;
        agendaBody.appendChild(tr);
      });
    }

    // Actions annulation
    agendaBody.querySelectorAll("[data-cancel-id]").forEach(btn => {
      btn.addEventListener("click", () => {
        const id = btn.getAttribute("data-cancel-id");
        cancelByAdmin(id);
      });
    });
  }

  function renderSlotsOnlyRows(isoDate, slots, confirmed) {
    // Quand aucun RDV visible, on affiche quand même les créneaux (libres/complets) pour contexte
    agendaBody.innerHTML = "";
    slots.forEach(time => {
      const endTime = addMinutes(time, CONFIG.serviceDurationMinutes);
      const available = isSlotAvailable(isoDate, time).ok;
      const tr = document.createElement("tr");
      if (available) {
        tr.innerHTML = `
          <td class="td-time">${escapeHtml(time.replace(":", "h"))} – ${escapeHtml(endTime.replace(":", "h"))}</td>
          <td class="td-empty">Disponible</td>
          <td class="td-empty">—</td>
          <td class="td-empty">—</td>
          <td class="td-empty">—</td>
          <td><span class="status-badge free">Libre</span></td>
          <td class="td-empty">—</td>
          <td class="td-empty">—</td>
        `;
      } else {
        // créneau indisponible sans RDV confirmé visible (passé ou autre) : on l'ignore pour rester lisible
        return;
      }
      agendaBody.appendChild(tr);
    });

    if (!agendaBody.children.length) {
      agendaBody.innerHTML = `
        <tr><td colspan="8" class="td-empty">Aucun rendez-vous et aucun créneau libre à afficher pour cette date.</td></tr>
      `;
      agendaEmpty.hidden = true;
    }
  }

  function cancelByAdmin(id) {
    const list = loadAppointments();
    const apt = list.find(a => a.id === id);
    if (!apt) return;
    const ok = window.confirm(`Annuler le rendez-vous de ${apt.name} (${apt.time}) ?`);
    if (!ok) return;
    apt.status = "cancelled";
    apt.cancelledAt = new Date().toISOString();
    apt.cancelledBy = "salon";
    saveAppointments(list);
    render();
  }

  document.addEventListener("DOMContentLoaded", init);
})();
