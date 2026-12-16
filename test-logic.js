// Test rapide de la logique (à exécuter avec Node.js si disponible)
// Copie minimale des fonctions pures pour vérifier les calculs d'horaires.

function pad(n) { return String(n).padStart(2, "0"); }
function timeToMinutes(hhmm) { const [h, m] = hhmm.split(":").map(Number); return h * 60 + m; }
function minutesToTime(mins) { return `${pad(Math.floor(mins / 60))}:${pad(mins % 60)}`; }
function addMinutes(hhmm, mins) { return minutesToTime(timeToMinutes(hhmm) + mins); }

function getDaySlots({ startHour = 10, endHour = 20, duration = 150, interval = 30, breakStart = null, breakEnd = null } = {}) {
  const slots = [];
  const start = startHour * 60;
  const end = endHour * 60;
  const lastStart = end - duration;
  for (let t = start; t <= lastStart; t += interval) {
    const slotEnd = t + duration;
    if (breakStart && breakEnd) {
      const bStart = timeToMinutes(breakStart);
      const bEnd = timeToMinutes(breakEnd);
      if (t < bEnd && slotEnd > bStart) continue;
    }
    slots.push(minutesToTime(t));
  }
  return slots;
}

const slots = getDaySlots();
console.log("Premier créneau:", slots[0], "->", addMinutes(slots[0], 150));
console.log("Dernier créneau:", slots[slots.length - 1], "->", addMinutes(slots[slots.length - 1], 150));
console.log("Nombre de créneaux:", slots.length);

const withBreak = getDaySlots({ breakStart: "13:00", breakEnd: "14:00" });
console.log("Avec pause 13h-14h :", withBreak.length, "créneaux");
console.log("Créneaux autour de la pause:", withBreak.filter(t => t >= "12:00" && t <= "15:00"));
