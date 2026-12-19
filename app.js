(() => {
  const messagesEl = document.getElementById("messages");
  const formEl = document.getElementById("chat-form");
  const inputEl = document.getElementById("chat-input");
  const resetBtn = document.getElementById("reset-btn");
  const skillStatusEl = document.getElementById("skill-status");
  const lastIntentEl = document.getElementById("last-intent");
  const activeFlowEl = document.getElementById("active-flow");
  const slotDateEl = document.getElementById("slot-date");
  const slotTimeEl = document.getElementById("slot-time");
  const slotPhoneEl = document.getElementById("slot-phone");
  const slotConfirmEl = document.getElementById("slot-confirm");
  const bookingsListEl = document.getElementById("bookings-list");

  const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  let skill = null;
  let state = createInitialState();
  let bookings = [];

  function createInitialState() {
    return {
      flow: null, // null | "booking"
      slots: { date: null, time: null, phone: null, confirm: null },
      lastIntent: null,
    };
  }

  function updateInspector() {
    lastIntentEl.textContent = state.lastIntent ? `#${state.lastIntent}` : "—";
    activeFlowEl.textContent = state.flow || "idle";
    slotDateEl.textContent = state.slots.date ? formatDate(state.slots.date) : "—";
    slotTimeEl.textContent = state.slots.time ? formatTime(state.slots.time) : "—";
    slotPhoneEl.textContent = state.slots.phone || "—";
    slotConfirmEl.textContent = state.slots.confirm || "—";
  }

  function addMessage(text, sender = "bot", meta = "") {
    const div = document.createElement("div");
    div.className = `msg msg-${sender}`;
    div.textContent = text;
    if (meta) {
      const m = document.createElement("span");
      m.className = "msg-meta";
      m.textContent = meta;
      div.appendChild(m);
    }
    messagesEl.appendChild(div);
    messagesEl.scrollTop = messagesEl.scrollHeight;
  }

  function randomOf(list) {
    return list[Math.floor(Math.random() * list.length)];
  }

  function normalize(str) {
    return str.toLowerCase().replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim();
  }

  function formatDate(d) {
    return `${DAYS[d.getDay()]}, ${d.toLocaleDateString("en-IN", {
      day: "numeric",
      month: "short",
      year: "numeric",
    })}`;
  }

  function formatDayName(d) {
    return DAYS[d.getDay()];
  }

  function formatTime(t) {
    const h = t.hour;
    const min = String(t.minute).padStart(2, "0");
    const period = h >= 12 ? "PM" : "AM";
    const h12 = h % 12 === 0 ? 12 : h % 12;
    return min === "00" ? `${h12} ${period}` : `${h12}:${min} ${period}`;
  }

  function startOfToday() {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), now.getDate());
  }

  // Parse natural date inputs (@sys-date)
  function parseDate(text) {
    const low = text.toLowerCase();
    const today = startOfToday();

    if (/\btoday\b/.test(low)) return today;
    if (/\btomorrow\b/.test(low)) {
      const d = new Date(today);
      d.setDate(d.getDate() + 1);
      return d;
    }
    if (/\byesterday\b/.test(low)) {
      const d = new Date(today);
      d.setDate(d.getDate() - 1);
      return d;
    }

    // YYYY-MM-DD
    const iso = low.match(/\b(\d{4})-(\d{1,2})-(\d{1,2})\b/);
    if (iso) {
      const d = new Date(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3]));
      if (!Number.isNaN(d.getTime())) return d;
    }

    // DD/MM/YYYY or DD-MM-YYYY
    const dmy = low.match(/\b(\d{1,2})[\/\-](\d{1,2})(?:[\/\-](\d{2,4}))?\b/);
    if (dmy) {
      const day = Number(dmy[1]);
      const month = Number(dmy[2]) - 1;
      const year = dmy[3]
        ? Number(dmy[3].length === 2 ? `20${dmy[3]}` : dmy[3])
        : today.getFullYear();
      const d = new Date(year, month, day);
      if (d.getMonth() === month && d.getDate() === day) return d;
    }

    // Weekday names
    for (let i = 0; i < DAYS.length; i++) {
      if (low.includes(DAYS[i].toLowerCase())) {
        const diff = (i - today.getDay() + 7) % 7;
        const d = new Date(today);
        d.setDate(d.getDate() + (diff === 0 && /\bnext\b/.test(low) ? 7 : diff));
        return d;
      }
    }

    // Month name + day (e.g., "Dec 25" or "25 December")
    const months = [
      "jan", "feb", "mar", "apr", "may", "jun",
      "jul", "aug", "sep", "oct", "nov", "dec",
    ];
    for (let m = 0; m < months.length; m++) {
      const rx1 = new RegExp(`\\b${months[m]}[a-z]*\\s+(\\d{1,2})(?:\\s*,?\\s*(\\d{4}))?\\b`);
      const rx2 = new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+${months[m]}[a-z]*(?:\\s+(\\d{4}))?\\b`);
      const match1 = low.match(rx1);
      const match2 = low.match(rx2);
      const match = match1 || match2;
      if (match) {
        const day = Number(match[1]);
        let year = match[2] ? Number(match[2]) : today.getFullYear();
        let d = new Date(year, m, day);
        if (!match[2] && d < today) d = new Date(year + 1, m, day);
        if (!Number.isNaN(d.getTime())) return d;
      }
    }
    return null;
  }

  // Parse time inputs (@sys-time)
  function parseTime(text) {
    const low = text.toLowerCase();
    const ampm = low.match(/\b(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/);
    if (ampm) {
      let hour = Number(ampm[1]);
      const minute = Number(ampm[2] || 0);
      if (ampm[3] === "pm" && hour < 12) hour += 12;
      if (ampm[3] === "am" && hour === 12) hour = 0;
      if (hour >= 0 && hour <= 23 && minute >= 0 && minute <= 59) {
        return { hour, minute };
      }
    }
    const h24 = low.match(/\b([01]?\d|2[0-3]):([0-5]\d)\b/);
    if (h24) {
      return { hour: Number(h24[1]), minute: Number(h24[2]) };
    }
    if (/\bnoon\b/.test(low)) return { hour: 12, minute: 0 };
    return null;
  }

  // Indian & general 10-digit phone pattern (@phone)
  function parsePhone(text) {
    const match = text.match(/(?:\+?91[\s-]?)?([6-9]\d{9})\b/) || text.match(/\b(\d{10})\b/);
    return match ? match[1] : null;
  }

  function parseHoliday(text) {
    const low = text.toLowerCase();
    if (/christmas|xmas/.test(low)) return "christmas";
    if (/new\s*year/.test(low)) return "new years";
    if (/independence\s*day/.test(low)) return "independence day";
    if (/labor\s*day|labour\s*day/.test(low)) return "labor day";
    return null;
  }

  function parseLandmark(text) {
    const low = text.toLowerCase();
    if (/gandhi|statue/.test(low)) return "Mahatma Gandhi Statue";
    if (/lighthouse|light\s*house/.test(low)) return "Chennai Lighthouse";
    return null;
  }

  function parseReply(text) {
    const low = normalize(text);
    if (/\b(yes|yeah|yep|yup|sure|ok|okay|confirm|correct|right|haan)\b/.test(low)) return "yes";
    if (/\b(no|nope|nah|wrong|incorrect|cancel)\b/.test(low)) return "no";
    return null;
  }

  // Lightweight intent classifier powered directly by skill-Room-Booking.json examples
  function classifyIntent(rawText) {
    const clean = normalize(rawText);
    if (!clean) return null;

    // Strong domain keyword nudges so short prompts match reliably
    if (/\b(book|booking|reserve|reservation|room)\b/.test(clean) && !/\b(cancel|never\s*mind|forget)\b/.test(clean)) {
      return "Room_Bookings";
    }
    if (/\b(cancel|never\s*mind|nevermind|forget it|changed my mind)\b/.test(clean)) {
      return "Cancel";
    }
    if (/\b(direction|directions|location|located|address|reach|where are you|lighthouse|gandhi)\b/.test(clean)) {
      return "Hotel_Location";
    }
    if (/\b(hour|hours|hrs|open|opening|close|closing|timing|timings|christmas|new year|holiday)\b/.test(clean)) {
      return "Hotel_Hours";
    }
    if (/\b(help|assist|assistance|what can i do|what can i say)\b/.test(clean)) {
      return "Help";
    }
    if (/\b(thank|thanks|thx|appreciate)\b/.test(clean)) {
      return "Thanks";
    }
    if (/\b(bye|goodbye|good bye|see ya|ciao|so long)\b/.test(clean)) {
      return "Goodbye";
    }
    if (/\b(hi|hello|hey|good morning|good afternoon|good evening|greetings|good day)\b/.test(clean)) {
      return "General_Greetings";
    }

    if (!skill?.intents) return null;
    const tokens = new Set(clean.split(" "));
    let bestIntent = null;
    let bestScore = 0;

    for (const item of skill.intents) {
      for (const ex of item.examples || []) {
        const exClean = normalize(ex.text);
        if (exClean === clean) return item.intent;
        const exTokens = exClean.split(" ").filter(Boolean);
        let overlap = 0;
        for (const t of exTokens) {
          if (tokens.has(t)) overlap++;
        }
        const score = exTokens.length ? overlap / Math.max(exTokens.length, tokens.size) : 0;
        if (score > bestScore) {
          bestScore = score;
          bestIntent = item.intent;
        }
      }
    }
    return bestScore >= 0.45 ? bestIntent : null;
  }

  function renderBookings() {
    if (bookings.length === 0) {
      bookingsListEl.innerHTML = `<p class="empty-note">No bookings submitted in this session yet.</p>`;
      return;
    }
    bookingsListEl.innerHTML = bookings
      .map(
        (b) => `
        <div class="booking-item">
          <strong>${formatDate(b.date)}</strong> at <strong>${formatTime(b.time)}</strong><br/>
          Phone: <code>${b.phone}</code>
          <small>${b.statusNote}</small>
        </div>`
      )
      .join("");
  }

  async function submitBookingWebhook(slots) {
    try {
      const resp = await fetch("/api/book", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          date: formatDate(slots.date),
          time: formatTime(slots.time),
          phone: slots.phone,
        }),
      });
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      return await resp.json();
    } catch {
      return {
        sent: false,
        message: "Saved in session (configure SMTP env vars on Vercel to send emails).",
      };
    }
  }

  function promptNextBookingSlot() {
    if (!state.slots.date) {
      addMessage("What day would you like to come in?", "bot", "slot: $date");
      return;
    }
    if (!state.slots.time) {
      addMessage(
        `What time on ${formatDayName(state.slots.date)} do you want to come in? (11am – 5pm)`,
        "bot",
        "slot: $time"
      );
      return;
    }
    if (!state.slots.phone) {
      addMessage(
        "I'll just need a 10-digit phone number to hold your reservation.",
        "bot",
        "slot: $phone"
      );
      return;
    }
    if (!state.slots.confirm) {
      addMessage(
        `Let me confirm: You want a room reservation for ${formatDate(state.slots.date)} at ${formatTime(state.slots.time)} (Phone: ${state.slots.phone}). Is this correct? (yes / no)`,
        "bot",
        "slot: $confirm"
      );
    }
  }

  async function handleBookingTurn(rawText) {
    const intent = classifyIntent(rawText);
    if (intent === "Cancel") {
      state.flow = null;
      state.slots = { date: null, time: null, phone: null, confirm: null };
      state.lastIntent = "Cancel";
      updateInspector();
      addMessage("OK. Canceling your request...\nLet me know how else I can help.", "bot", "#Cancel");
      return;
    }

    const today = startOfToday();

    if (!state.slots.date) {
      const parsedDate = parseDate(rawText);
      if (parsedDate) {
        if (parsedDate < today) {
          addMessage("Looks like you're trying to book a room in the past. Try again.", "bot", "validation: $date");
          return;
        }
        state.slots.date = parsedDate;
      }
    }

    if (!state.slots.time) {
      const parsedTime = parseTime(rawText);
      if (parsedTime) {
        const totalMin = parsedTime.hour * 60 + parsedTime.minute;
        if (totalMin < 11 * 60 || totalMin > 17 * 60 + 30) {
          addMessage("We only accept bookings between 11am and 5pm.", "bot", "validation: $time");
          return;
        }
        state.slots.time = parsedTime;
      }
    }

    if (!state.slots.phone) {
      const parsedPhone = parsePhone(rawText);
      if (parsedPhone) {
        state.slots.phone = parsedPhone;
      }
    }

    // If all 3 details exist, handle confirmation yes/no
    if (state.slots.date && state.slots.time && state.slots.phone) {
      const awaitingConfirm = state.slots._askedConfirm;
      if (awaitingConfirm) {
        const reply = parseReply(rawText);
        if (reply === "yes") {
          state.slots.confirm = "yes";
          updateInspector();
          addMessage("Perfect! Let me check availability...", "bot", "@reply:yes → webhook");
          const result = await submitBookingWebhook(state.slots);
          bookings.unshift({
            date: state.slots.date,
            time: state.slots.time,
            phone: state.slots.phone,
            statusNote: result.sent
              ? "Email notification sent"
              : "Logged in session (email webhook not configured)",
          });
          renderBookings();
          addMessage(
            result.sent
              ? "Booking request emailed! One of our staff will contact you shortly."
              : "Booking request recorded for this session! One of our staff will contact you shortly.\n(Note: Set SMTP_USER, SMTP_PASSWORD, and RECEIVER_EMAIL env vars on Vercel to enable live email alerts.)",
            "bot",
            result.sent ? "smtp: sent" : "webhook: demo mode"
          );
          state.flow = null;
          state.slots = { date: null, time: null, phone: null, confirm: null };
          updateInspector();
          return;
        }
        if (reply === "no") {
          state.slots = { date: null, time: null, phone: null, confirm: null };
          updateInspector();
          addMessage("Sorry... let's try again.", "bot", "@reply:no");
          promptNextBookingSlot();
          return;
        }
      }
      state.slots._askedConfirm = true;
    }

    updateInspector();
    promptNextBookingSlot();
  }

  function handleGreeting() {
    const h = new Date().getHours();
    if (h >= 4 && h < 12) {
      return randomOf([
        "Hello. Good morning!",
        "It's a beautiful morning. Hello!",
        "Hi there. How can I help you this morning?",
      ]);
    }
    if (h >= 12 && h < 17) {
      return randomOf([
        "Hello. Good afternoon!",
        "Hi there. It's a beautiful afternoon.",
        "Good afternoon. How can I help?",
      ]);
    }
    if (h >= 17) {
      return randomOf([
        "Hello. Good evening!",
        "Hi. Good evening!",
        "Hello. How can I help this evening?",
      ]);
    }
    return randomOf(["Hello!", "Hi there!", "Hi. How can I help?"]);
  }

  async function processMessage(rawText) {
    const text = rawText.trim();
    if (!text) return;

    addMessage(text, "user");

    if (state.flow === "booking") {
      await handleBookingTurn(text);
      return;
    }

    const intent = classifyIntent(text);
    state.lastIntent = intent;

    if (intent === "Room_Bookings") {
      state.flow = "booking";
      state.slots = { date: null, time: null, phone: null, confirm: null };
      // Extract any entities provided in the very first message
      await handleBookingTurn(text);
      return;
    }

    if (intent === "Hotel_Location") {
      const landmark = parseLandmark(text);
      if (landmark === "Mahatma Gandhi Statue") {
        addMessage(
          "To reach our hotel from Mahatma Gandhi Statue, take the subway located near Mahatma Gandhi Statue, take a right in the subway, take the elevator, and you will find our hotel on your left side.",
          "bot",
          "#Hotel_Location • @landmark:(Mahatma Gandhi Statue)"
        );
      } else if (landmark === "Chennai Lighthouse") {
        addMessage(
          "To reach our hotel from Chennai Lighthouse, walk towards Anna Pillar and take a right, then you will find our hotel on your left side.",
          "bot",
          "#Hotel_Location • @landmark:(Chennai Lighthouse)"
        );
      } else {
        addMessage(
          "Our address is No.12, Marina Chatbot Hotel, Marina Main Road, Chennai 60001.\nTip: Ask for directions from Chennai Lighthouse or Mahatma Gandhi Statue!",
          "bot",
          "#Hotel_Location"
        );
      }
      updateInspector();
      return;
    }

    if (intent === "Hotel_Hours") {
      const holiday = parseHoliday(text);
      const date = parseDate(text);
      if (holiday === "christmas" || holiday === "new years") {
        addMessage(`We are closed on ${holiday}.`, "bot", `#Hotel_Hours • @holiday:${holiday}`);
      } else if (holiday) {
        addMessage(
          `We are open on ${holiday} during regular hours.`,
          "bot",
          `#Hotel_Hours • @holiday:${holiday}`
        );
      } else if (date) {
        const day = formatDayName(date);
        if (day === "Saturday" || day === "Sunday") {
          addMessage(`Our hours on ${day} are 11am to 6pm.`, "bot", "#Hotel_Hours • @sys-date");
        } else {
          addMessage(`We are open on ${day} from 10am until 8pm.`, "bot", "#Hotel_Hours • @sys-date");
        }
      } else {
        addMessage(
          "Our hours are Monday to Friday 10am to 8pm and Saturday and Sunday 11am to 6pm.\nRoom bookings are accepted between 11am and 5pm.",
          "bot",
          "#Hotel_Hours"
        );
      }
      updateInspector();
      return;
    }

    if (intent === "General_Greetings") {
      addMessage(handleGreeting(), "bot", "#General_Greetings");
    } else if (intent === "Help") {
      addMessage(
        "I can tell you about our hotel location and opening hours, or help you set up a reservation.",
        "bot",
        "#Help"
      );
    } else if (intent === "Thanks") {
      addMessage(
        randomOf([
          "You're welcome. Just let me know if you need anything else.",
          "No problem. Just let me know if you need anything else.",
          "My pleasure. Just let me know if you need anything else.",
        ]),
        "bot",
        "#Thanks"
      );
    } else if (intent === "Goodbye") {
      addMessage(randomOf(["See you!", "Good bye!"]), "bot", "#Goodbye");
    } else if (intent === "Cancel") {
      addMessage("There's no active booking request right now. Let me know how else I can help.", "bot", "#Cancel");
    } else {
      addMessage("I didn't understand, can you try again? (Try asking about hours, location, or booking a room.)", "bot", "anything_else");
    }
    updateInspector();
  }

  function showWelcome() {
    messagesEl.innerHTML = "";
    state = createInitialState();
    updateInspector();
    addMessage(
      "Hello, I'm an AI room booking virtual assistant for Marina Chatbot Hotel.\nI can help with directions to our hotel, hours of operation, and booking a room.",
      "bot",
      "welcome"
    );
  }

  async function loadSkill() {
    try {
      const res = await fetch("/skill-Room-Booking.json");
      if (!res.ok) throw new Error("Failed to load skill");
      skill = await res.json();
      skillStatusEl.textContent = `${skill.intents.length} intents loaded`;
      skillStatusEl.className = "pill pill-ok";
    } catch {
      skillStatusEl.textContent = "Fallback mode";
      skillStatusEl.className = "pill pill-muted";
    }
    showWelcome();
  }

  formEl.addEventListener("submit", async (e) => {
    e.preventDefault();
    const val = inputEl.value;
    inputEl.value = "";
    await processMessage(val);
    inputEl.focus();
  });

  document.querySelectorAll(".chip").forEach((chip) => {
    chip.addEventListener("click", () => processMessage(chip.dataset.prompt));
  });

  resetBtn.addEventListener("click", showWelcome);

  loadSkill();
})();
