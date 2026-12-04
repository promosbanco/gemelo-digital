/**
 * Webhook bidireccional de Google Calendar y Gmail (v3) para Gemelo Digital.
 *
 * Despliegue:
 * 1. Abre https://script.google.com/ y abre tu proyecto del webhook.
 * 2. Pega este código en Code.gs.
 * 3. En Configuración del proyecto -> Propiedades de la secuencia de comandos,
 *    añade `GOOGLE_CAL_WEBHOOK_SECRET` con tu mismo secreto de Supabase/.env
 *    (o sustituye el valor de FALLBACK_SECRET abajo).
 * 4. Implementar -> Administrar implementaciones -> Editar (icono lápiz) ->
 *    Versión: "Nueva versión" -> Implementar (autorizando Gmail si te lo pide Google).
 */

const FALLBACK_SECRET = "PEGA_AQUI_TU_GOOGLE_CAL_WEBHOOK_SECRET";

function getExpectedSecret_() {
  const prop = PropertiesService.getScriptProperties().getProperty("GOOGLE_CAL_WEBHOOK_SECRET");
  return (prop || FALLBACK_SECRET || "").trim();
}

function jsonOut_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function listCalendarEvents_(daysBack, daysAhead) {
  const cal = CalendarApp.getDefaultCalendar();
  const now = new Date();
  const start = new Date(now.getTime() - daysBack * 24 * 3600 * 1000);
  const end = new Date(now.getTime() + daysAhead * 24 * 3600 * 1000);
  const rawEvents = cal.getEvents(start, end);

  const events = rawEvents.map(function (ev) {
    return {
      eventId: ev.getId(),
      title: ev.getTitle() || "(Sin título)",
      startIso: ev.getStartTime().toISOString(),
      endIso: ev.getEndTime().toISOString(),
      description: ev.getDescription() || "",
      allDay: ev.isAllDayEvent(),
      location: ev.getLocation() || ""
    };
  });

  return { ok: true, version: 3, events: events };
}

function scanRecentImportantEmails_(daysBack, maxThreads) {
  try {
    const safeDays = Math.min(Math.max(Number(daysBack || 3), 1), 14);
    const safeMax = Math.min(Math.max(Number(maxThreads || 15), 1), 30);
    const query = "newer_than:" + safeDays + "d -category:promotions -category:social";
    const threads = GmailApp.search(query, 0, safeMax);
    const messages = [];

    for (var i = 0; i < threads.length; i++) {
      var msgs = threads[i].getMessages();
      if (!msgs || msgs.length === 0) continue;
      var msg = msgs[msgs.length - 1];
      var plain = "";
      try {
        plain = (msg.getPlainBody() || "").replace(/\s+/g, " ").trim().slice(0, 700);
      } catch (bodyErr) {
        plain = "";
      }
      messages.push({
        messageId: msg.getId(),
        subject: msg.getSubject() || "(Sin asunto)",
        from: msg.getFrom() || "",
        dateIso: msg.getDate().toISOString(),
        snippet: plain
      });
    }
    return { ok: true, version: 3, messages: messages };
  } catch (err) {
    return {
      ok: false,
      version: 3,
      needs_gmail_auth: true,
      error: "Gmail no autorizado aún en Apps Script. Pega v3 y vuelve a implementar aceptando permisos de Gmail: " + String(err)
    };
  }
}

function doGet(e) {
  try {
    const params = (e && e.parameter) ? e.parameter : {};
    const expected = getExpectedSecret_();
    if (!expected || (params.secret || "").trim() !== expected) {
      return jsonOut_({ ok: false, error: "No autorizado" });
    }

    const action = (params.action || "list").trim().toLowerCase();
    if (action === "list") {
      const daysBack = Math.min(Math.max(Number(params.daysBack || 1), 0), 30);
      const daysAhead = Math.min(Math.max(Number(params.daysAhead || 30), 1), 90);
      return jsonOut_(listCalendarEvents_(daysBack, daysAhead));
    }

    if (action === "ping") {
      return jsonOut_({ ok: true, version: 3, gmail: true });
    }

    if (action === "gmail_scan") {
      const daysBack = Number(params.daysBack || 3);
      const maxThreads = Number(params.maxThreads || 15);
      return jsonOut_(scanRecentImportantEmails_(daysBack, maxThreads));
    }

    return jsonOut_({ ok: false, error: "Acción GET no soportada: " + action });
  } catch (err) {
    return jsonOut_({ ok: false, error: String(err) });
  }
}

function doPost(e) {
  try {
    const raw = (e && e.postData && e.postData.contents) ? e.postData.contents : "{}";
    const body = JSON.parse(raw);
    const expected = getExpectedSecret_();
    if (!expected || String(body.secret || "").trim() !== expected) {
      return jsonOut_({ ok: false, error: "No autorizado" });
    }

    const action = String(body.action || "").trim().toLowerCase();
    const cal = CalendarApp.getDefaultCalendar();

    if (action === "list") {
      const daysBack = Math.min(Math.max(Number(body.daysBack || 1), 0), 30);
      const daysAhead = Math.min(Math.max(Number(body.daysAhead || 30), 1), 90);
      return jsonOut_(listCalendarEvents_(daysBack, daysAhead));
    }

    if (action === "gmail_scan") {
      const daysBack = Number(body.daysBack || 3);
      const maxThreads = Number(body.maxThreads || 15);
      return jsonOut_(scanRecentImportantEmails_(daysBack, maxThreads));
    }

    if (action === "create") {
      const title = String(body.title || "").trim();
      const startIso = String(body.startIso || "").trim();
      const endIso = String(body.endIso || "").trim();
      if (!title || !startIso) {
        return jsonOut_({ ok: false, error: "Faltan title o startIso" });
      }
      const start = new Date(startIso);
      const end = endIso ? new Date(endIso) : new Date(start.getTime() + 60 * 60 * 1000);
      const ev = cal.createEvent(title, start, end, {
        description: String(body.description || "")
      });
      return jsonOut_({ ok: true, eventId: ev.getId() });
    }

    if (action === "update") {
      const eventId = String(body.eventId || "").trim();
      if (!eventId) return jsonOut_({ ok: false, error: "Falta eventId" });
      const ev = cal.getEventById(eventId);
      if (!ev) return jsonOut_({ ok: false, error: "Evento no encontrado" });
      if (body.title) ev.setTitle(String(body.title).trim());
      if (body.startIso && body.endIso) {
        ev.setTime(new Date(body.startIso), new Date(body.endIso));
      }
      if (body.description !== undefined) {
        ev.setDescription(String(body.description || ""));
      }
      return jsonOut_({ ok: true, eventId: ev.getId() });
    }

    if (action === "delete") {
      const eventId = String(body.eventId || "").trim();
      if (!eventId) return jsonOut_({ ok: false, error: "Falta eventId" });
      const ev = cal.getEventById(eventId);
      if (ev) ev.deleteEvent();
      return jsonOut_({ ok: true, deleted: true, eventId: eventId });
    }

    return jsonOut_({ ok: false, error: "Acción POST no soportada: " + action });
  } catch (err) {
    return jsonOut_({ ok: false, error: String(err) });
  }
}
