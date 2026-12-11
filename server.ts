import "dotenv/config";
import express from "express";
import path from "path";
import { GoogleGenAI, ThinkingLevel, Type } from "@google/genai";

async function startServer() {
  const app = express();
  const cliPortIdx = process.argv.indexOf("--port");
  const cliPort = cliPortIdx >= 0 ? Number(process.argv[cliPortIdx + 1]) : NaN;
  const envPort =
    process.env.NGINX_PORT && process.env.PORT === process.env.NGINX_PORT
      ? Number(process.env.DEFAULT_APP_PORT) || 3000
      : Number(process.env.PORT) || Number(process.env.DEFAULT_APP_PORT) || 3000;
  const PORT = Number.isFinite(cliPort) && cliPort > 0 ? cliPort : envPort;

  app.use(express.json({ limit: "15mb" }));

  // Health check endpoint for production probes & smoke tests
  app.get("/api/health", (_req, res) => {
    res.json({
      status: "ok",
      env: process.env.NODE_ENV || "development",
      timestamp: new Date().toISOString()
    });
  });

  // Lazy / safe Gemini AI client
  const getGeminiClient = () => {
    if (!process.env.GEMINI_API_KEY) return null;
    return new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        }
      }
    });
  };

  // Resilient Gemini caller with retry & fast fallback to gemini-3.1-flash-lite on transient 503/429 spikes
  const generateWithResilience = async (
    ai: GoogleGenAI,
    params: { model: string; contents: any; config?: any }
  ) => {
    try {
      return await ai.models.generateContent(params);
    } catch (err: any) {
      const msg = String(err?.message || err || "");
      const isTransient =
        msg.includes("503") ||
        msg.includes("UNAVAILABLE") ||
        msg.includes("high demand") ||
        msg.includes("429") ||
        msg.includes("RESOURCE_EXHAUSTED");

      if (!isTransient) throw err;

      // Brief backoff retry then fallback to gemini-3.1-flash-lite (without unsupported thinkingConfig on lite if needed)
      await new Promise((r) => setTimeout(r, 400));
      const fallbackConfig = params.config ? { ...params.config } : undefined;
      if (fallbackConfig?.thinkingConfig) {
        delete fallbackConfig.thinkingConfig;
      }
      return await ai.models.generateContent({
        model: "gemini-3.1-flash-lite",
        contents: params.contents,
        ...(fallbackConfig ? { config: fallbackConfig } : {})
      });
    }
  };

  // Status endpoint for configured providers
  app.get("/api/config-status", (req, res) => {
    res.json({
      twilioSms: !!(process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN && (process.env.TWILIO_PHONE_NUMBER || process.env.TWILIO_MESSAGING_SERVICE_SID)),
      twilioSendGrid: !!process.env.SENDGRID_API_KEY,
      resendEmail: !!process.env.RESEND_API_KEY,
      geminiAi: !!process.env.GEMINI_API_KEY,
      fromEmail: process.env.EMAIL_FROM || "onboarding@resend.dev",
      fromPhone: process.env.TWILIO_PHONE_NUMBER ? `${process.env.TWILIO_PHONE_NUMBER.slice(0, 4)}...` : null
    });
  });

  // --- Audio Transcription Endpoint for Local Microphone Dictation & Voice Commands ---
  app.post("/api/gemini/transcribe-audio", async (req, res) => {
    const { audioBase64, mimeType, mode } = req.body || {};
    if (!audioBase64) {
      return res.status(400).json({ error: "No se recibió audio para transcribir." });
    }

    const ai = getGeminiClient();
    if (!ai) {
      return res.status(200).json({ success: false, transcript: "" });
    }

    const prompt =
      mode === "command"
        ? "Transcribe exactamente el comando de voz o instrucción hablada en español latinoamericano. Devuelve únicamente el texto transcrito sin comillas ni explicaciones adicionales."
        : "Transcribe exactamente lo que dice el hablante en español para una nota comercial de CRM. Devuelve únicamente el texto transcrito sin comillas ni comentarios adicionales.";

    const audioContents = [
      {
        role: "user",
        parts: [
          { text: prompt },
          {
            inlineData: {
              mimeType: mimeType || "audio/webm",
              data: audioBase64
            }
          }
        ]
      }
    ];

    try {
      const response = await ai.models.generateContent({
        model: "gemini-3.5-transcribe",
        contents: audioContents
      });

      const transcript = (response.text || "").trim().replace(/^["«]|["»]$/g, "").trim();
      return res.json({ success: true, transcript });
    } catch (primaryErr: any) {
      try {
        const fallbackResp = await generateWithResilience(ai, {
          model: "gemini-4-hydrogen",
          contents: audioContents,
          config: { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
        });
        const transcript = (fallbackResp.text || "").trim().replace(/^["«]|["»]$/g, "").trim();
        return res.json({ success: true, transcript });
      } catch (err: any) {
        console.warn("[Gemini Audio Transcription Error]", err?.message || primaryErr?.message);
        return res.status(200).json({ success: false, transcript: "", error: err?.message });
      }
    }
  });

  // --- Natural Spanish Voice Command NLU Endpoint (Tier-2 Flexible Intent Interpreter) ---
  app.post("/api/gemini/interpret-voice-command", async (req, res) => {
    const {
      transcript,
      currentView,
      isModalOpen,
      selectedLead,
      leads = [],
      tasks = [],
      users = [],
      isAdmin = false,
      todayIso
    } = req.body || {};

    if (!transcript || typeof transcript !== "string") {
      return res.status(400).json({ understood: false, actions: [] });
    }

    const ai = getGeminiClient();
    if (!ai) {
      return res.json({ understood: false, actions: [] });
    }

    try {
      const compactLeads = Array.isArray(leads)
        ? leads.slice(0, 120).map((l: any) => ({
            id: String(l.id),
            nombre: `${l.nombre || ""} ${l.apellido || ""}`.trim(),
            empresa: l.empresa || "",
            pais: l.pais || "",
            estado: l.estado || ""
          }))
        : [];

      const compactTasks = Array.isArray(tasks)
        ? tasks
            .filter((t: any) => !t.completed)
            .slice(0, 60)
            .map((t: any) => ({
              id: String(t.id),
              title: t.title || "",
              leadId: t.leadId ? String(t.leadId) : "",
              leadNombre: t.leadNombre || "",
              dueDate: t.dueDate || ""
            }))
        : [];

      const compactUsers = Array.isArray(users)
        ? users.slice(0, 30).map((u: any) => ({
            id: String(u.id),
            name: u.name || "",
            role: u.role || "sales"
          }))
        : [];

      const systemInstruction = `Eres el motor inteligente de comandos por voz en español (Colombia / Latinoamérica) para un CRM comercial B2B.
Tu misión es entender con total flexibilidad lo que el vendedor o administrador quiere hacer aunque hable de forma coloquial, rápida, con modismos colombianos o en varios pasos, y convertirlo en una lista ordenada de acciones ejecutables.

Reglas clave:
- Fecha actual de referencia: ${todayIso || new Date().toISOString().split("T")[0]}.
- Vista actual: "${currentView || "dashboard"}". Modal de cliente abierto: ${Boolean(isModalOpen)}${
        selectedLead ? ` (Cliente activo ID: ${selectedLead.id} — ${selectedLead.nombre || ""} / ${selectedLead.empresa || ""})` : ""
      }. Usuario es Admin: ${Boolean(isAdmin)}.
- Si el usuario menciona un cliente o empresa aproximado (incluso con errores fonéticos de reconocimiento de voz), busca el mejor match en la lista de clientes y usa su "leadId" exacto.
- Tipos de acción permitidos en "type":
  1. "navigate": cambiar de pantalla. "view" en ["dashboard", "pipeline", "tasks", "users", "templates", "automations", "settings"].
  2. "open_new_lead_modal": abrir formulario vacío para nuevo cliente.
  3. "create_lead": registrar cliente nuevo directo con datos mencionados (nombre, apellido, empresa, pais, telefono, email, valorEstimado, esClienteLinkedin, estado, priority, detalles).
  4. "open_lead": abrir la ficha de un cliente existente ("leadId").
  5. "update_lead": cambiar etapa ("estado" en ["no_contactado", "contactado", "cotizacion", "cerrado", "perdido"]), "priority" (["low", "medium", "high"]), "valorEstimado" (número en USD), "pais", "empresa", "esClienteLinkedin" para "leadId" (o el cliente abierto).
  6. "add_note": guardar nota comercial ("content") en "leadId" (o el cliente abierto), con "autoSave": true.
  7. "create_task": agendar tarea/recordatorio/llamada ("title", "dueDate" YYYY-MM-DD, opcional "dueTime" HH:MM, "priority" ["low","medium","high"], opcional "leadId").
  8. "complete_task": marcar como completada una tarea existente usando "taskId" o texto de búsqueda "query".
  9. "filter_crm": filtrar o buscar en "targetView" ("dashboard" | "pipeline" | "tasks"). Puedes combinar "search", "country", "month" ("01".."12"), "day" ("01".."31"), "origin" ("Cliente LinkedIn" | "Contacto Directo / Visita" | "Feria / Evento" | "Referido"), "priority", "advisorId" (solo si Admin), "stateGroup" ("nuevo" | "en_proceso" | "cerrado"), "taskTab" ("pending" | "my" | "today" | "overdue" | "completed" | "all"), o "clear": true para limpiar filtros.
  10. "export_csv": descargar reporte Excel/CSV detallado en "targetView" ("dashboard" | "pipeline").
  11. "modal_control": cuando el modal está abierto, ejecutar "modalAction" en ["save_note", "save_note_and_close", "save_lead", "close_modal", "clear_note", "set_tab", "set_field"] con "tab", "field", "value".
  12. "system_action": acciones del sistema con "systemAction" en ["open_manual", "close_manual", "show_legend", "hide_legend", "stop_mic", "clear_notifications", "create_backup", "logout", "scroll_down", "scroll_up"].
  13. "dictate_active_field": dictar texto libre ("text") en el campo activo.
- Siempre incluye en cada acción un mensaje corto y claro en español en "feedback" confirmando lo ejecutado.
- Si la frase no tiene ninguna relación con el CRM ni con dictado, devuelve understood: false y actions: [].`;

      const userPrompt = JSON.stringify({
        fraseHablada: transcript,
        clientesDisponibles: compactLeads,
        tareasPendientes: compactTasks,
        asesores: isAdmin ? compactUsers : []
      });

      const response = await generateWithResilience(ai, {
        model: "gemini-4-hydrogen",
        contents: userPrompt,
        config: {
          systemInstruction,
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              understood: {
                type: Type.BOOLEAN,
                description: "True si se identificó al menos una intención ejecutable en el CRM."
              },
              spokenConfirmation: {
                type: Type.STRING,
                description: "Confirmación breve y natural en español para el usuario."
              },
              actions: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    type: { type: Type.STRING },
                    feedback: { type: Type.STRING },
                    view: { type: Type.STRING },
                    targetView: { type: Type.STRING },
                    leadId: { type: Type.STRING },
                    taskId: { type: Type.STRING },
                    advisorId: { type: Type.STRING },
                    nombre: { type: Type.STRING },
                    apellido: { type: Type.STRING },
                    empresa: { type: Type.STRING },
                    pais: { type: Type.STRING },
                    telefono: { type: Type.STRING },
                    email: { type: Type.STRING },
                    valorEstimado: { type: Type.NUMBER },
                    esClienteLinkedin: { type: Type.BOOLEAN },
                    detalles: { type: Type.STRING },
                    estado: { type: Type.STRING },
                    priority: { type: Type.STRING },
                    content: { type: Type.STRING },
                    autoSave: { type: Type.BOOLEAN },
                    closeAfterSave: { type: Type.BOOLEAN },
                    title: { type: Type.STRING },
                    dueDate: { type: Type.STRING },
                    dueTime: { type: Type.STRING },
                    query: { type: Type.STRING },
                    search: { type: Type.STRING },
                    country: { type: Type.STRING },
                    month: { type: Type.STRING },
                    day: { type: Type.STRING },
                    origin: { type: Type.STRING },
                    stateGroup: { type: Type.STRING },
                    taskTab: { type: Type.STRING },
                    clear: { type: Type.BOOLEAN },
                    modalAction: { type: Type.STRING },
                    tab: { type: Type.STRING },
                    field: { type: Type.STRING },
                    value: { type: Type.STRING },
                    systemAction: { type: Type.STRING },
                    text: { type: Type.STRING }
                  },
                  required: ["type", "feedback"]
                }
              }
            },
            required: ["understood", "actions"]
          }
        }
      });

      const parsed = JSON.parse((response.text || "{}").trim());
      return res.json({
        understood: Boolean(parsed.understood && Array.isArray(parsed.actions) && parsed.actions.length > 0),
        spokenConfirmation: parsed.spokenConfirmation || "",
        actions: Array.isArray(parsed.actions) ? parsed.actions : []
      });
    } catch (err: any) {
      console.warn("[Gemini Voice Intent Fallback]", err?.message);
      return res.json({ understood: false, actions: [], error: err?.message });
    }
  });

  // --- Gemini AI Endpoints ---
  app.post("/api/gemini/generate-message", async (req, res) => {
    const { lead, channel, tone, objective, customInstructions } = req.body || {};
    if (!lead) {
      return res.status(400).json({ error: "Falta el objeto 'lead' en la solicitud." });
    }

    const clientName = `${lead.nombre || lead.name || 'Cliente'} ${lead.apellido || lead.lastName || ''}`.trim();
    const companyName = lead.empresa || lead.company || 'Su Empresa';
    const statusLabel = lead.estado || lead.status || 'En seguimiento';
    const estimatedVal = lead.valorEstimado ?? lead.value ?? 0;
    const notesSummary = Array.isArray(lead.notas)
      ? lead.notas.map((n: any) => n.content || n.text || '').filter(Boolean).join(' | ')
      : 'Sin notas previas';

    const ai = getGeminiClient();

    if (ai) {
      try {
        const prompt = `Eres un asistente de ventas de élite para un CRM B2B/B2C en Latinoamérica.
Redacta un mensaje de seguimiento comercial en español para el cliente con los siguientes detalles:
- Canal: ${channel === 'sms' ? 'SMS / WhatsApp (corto, persuasivo, directo)' : 'Email comercial (con asunto sugerido y cuerpo profesional)'}
- Nombre del Cliente: ${clientName}
- Empresa: ${companyName}
- País: ${lead.pais || 'Colombia'}
- Estado actual: ${statusLabel}
- Valor estimado / Proforma: US$ ${estimatedVal}
- Detalles e Historial / Notas recientes: ${lead.detalles || ''} | ${notesSummary}
- Tono deseado: ${tone || 'profesional y persuasivo'}
- Objetivo: ${objective || 'Reactivar conversación o cerrar proforma pendiente'}
${customInstructions ? `- Instrucciones adicionales: ${customInstructions}` : ''}

Devuelve una respuesta concisa en formato JSON con la siguiente estructura:
{
  "subject": "${channel === 'email' ? 'Asunto del correo' : ''}",
  "body": "Texto del mensaje redactado listo para enviar",
  "reasoning": "Breve explicación de por qué este enfoque es efectivo"
}`;

        const response = await generateWithResilience(ai, {
          model: "gemini-4-hydrogen",
          contents: prompt,
          config: {
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            responseMimeType: "application/json",
          }
        });

        const parsed = JSON.parse(response.text || "{}");
        return res.json({ success: true, result: parsed });
      } catch (err: any) {
        console.warn("[Gemini Generate Message Fallback]", err?.message);
      }
    }

    // Resilient fallback if API key is missing or quota is reached
    const fallbackSubject = `Seguimiento Propuesta Comercial — ${companyName}`;
    const fallbackBody =
      channel === 'sms'
        ? `Hola ${clientName}, te escribimos de Espacios Importados para dar seguimiento a la propuesta de ${companyName}${estimatedVal > 0 ? ` por US$ ${Number(estimatedVal).toLocaleString('es-CO')}` : ''}. ¿Tienes disponibilidad hoy para revisarla?`
        : `Estimado(a) ${clientName},\n\nEspero que te encuentres muy bien. Te escribo para dar seguimiento a nuestra gestión comercial con ${companyName}${estimatedVal > 0 ? ` respecto a la proforma por US$ ${Number(estimatedVal).toLocaleString('es-CO')}` : ''}.\n\nQuedamos atentos a tus comentarios para coordinar los siguientes pasos.\n\nCordialmente,\nEquipo Comercial — Espacios Importados`;

    return res.json({
      success: true,
      result: {
        subject: fallbackSubject,
        body: fallbackBody,
        reasoning: "Mensaje estructurado con base en el estado actual y valor de proforma del cliente."
      }
    });
  });

  app.post("/api/gemini/analyze-lead", async (req, res) => {
    const { lead } = req.body || {};
    if (!lead) {
      return res.status(400).json({ error: "Falta el objeto 'lead' para analizar." });
    }

    const clientName = `${lead.nombre || lead.name || 'Cliente'} ${lead.apellido || lead.lastName || ''}`.trim();
    const companyName = lead.empresa || lead.company || 'Particular';
    const statusLabel = lead.estado || lead.status || 'no_contactado';
    const priorityLabel = lead.priority || 'medium';
    const estimatedVal = Number(lead.valorEstimado ?? lead.value ?? 0);
    const notesSummary = Array.isArray(lead.notas)
      ? lead.notas.map((n: any) => `[${n.timestamp || ''}] ${n.content || n.text || ''}`).join('\n')
      : 'Sin notas';

    const ai = getGeminiClient();

    if (ai) {
      try {
        const prompt = `Analiza la oportunidad de venta para este cliente del CRM:
- Nombre: ${clientName}
- Empresa: ${companyName}
- País: ${lead.pais || 'Colombia'}
- Estado en Pipeline: ${statusLabel}
- Prioridad: ${priorityLabel}
- Valor Estimado / Proforma: US$ ${estimatedVal}
- Detalles: ${lead.detalles || 'N/A'}
- Notas e historial: ${notesSummary}

Devuelve un análisis en formato JSON con:
{
  "buyingIntentScore": número del 1 al 100,
  "sentiment": "positivo" | "neutral" | "en riesgo",
  "keyTakeaways": ["punto clave 1", "punto clave 2"],
  "objectionsIdentified": ["objeción 1", "objeción 2"],
  "recommendedAction": "Acción inmediata recomendada para el vendedor",
  "suggestedTasks": [
    { "title": "Título de tarea recomendada", "priority": "high" | "medium" | "low" }
  ]
}`;

        const response = await generateWithResilience(ai, {
          model: "gemini-4-hydrogen",
          contents: prompt,
          config: {
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            responseMimeType: "application/json",
          }
        });

        const parsed = JSON.parse(response.text || "{}");
        return res.json({ success: true, analysis: parsed });
      } catch (err: any) {
        console.warn("[Gemini Analyze Lead Fallback]", err?.message);
      }
    }

    // Deterministic commercial analysis based on real lead data
    const score =
      statusLabel === 'cerrado'
        ? 95
        : statusLabel === 'cotizacion'
        ? estimatedVal > 15000
          ? 84
          : 76
        : statusLabel === 'contactado'
        ? 62
        : 45;

    return res.json({
      success: true,
      analysis: {
        buyingIntentScore: score,
        sentiment: score >= 75 ? 'positivo' : score >= 55 ? 'neutral' : 'en riesgo',
        keyTakeaways: [
          `Cliente ${clientName} (${companyName}) en etapa "${statusLabel.replace('_', ' ')}"${estimatedVal > 0 ? ` con proforma registrada por US$ ${estimatedVal.toLocaleString('es-CO')}` : ''}.`,
          `Cuenta con ${(lead.notas || []).length} notas de seguimiento en su memoria histórica.`
        ],
        objectionsIdentified: [
          estimatedVal > 0
            ? 'Validar aprobación de proforma, tiempos de despacho y condiciones de pago.'
            : 'Falta cuantificar el valor estimado de la proforma o requerimiento técnico.'
        ],
        recommendedAction:
          statusLabel === 'cotizacion'
            ? `Contactar a ${clientName} para confirmar aprobación de orden de compra sobre la proforma de US$ ${estimatedVal.toLocaleString('es-CO')}.`
            : `Realizar contacto directo con ${clientName} para levantar requerimiento y enviar proforma inicial.`,
        suggestedTasks: [
          {
            title: `Seguimiento de cierre con ${clientName} (${companyName})`,
            priority: priorityLabel === 'high' ? 'high' : 'medium'
          }
        ]
      }
    });
  });

  // API Routes para Email y SMS
  app.post("/api/send-email", async (req, res) => {
    const { to, subject, body } = req.body || {};
    const resendApiKey = process.env.RESEND_API_KEY;
    const sendgridApiKey = process.env.SENDGRID_API_KEY;
    const fromEmail = process.env.EMAIL_FROM || "onboarding@resend.dev";

    if (!to || typeof body !== "string" || !body.trim()) {
      return res.status(400).json({ error: "Faltan campos obligatorios ('to', 'body')." });
    }

    const recipients = (Array.isArray(to) ? to : [to])
      .filter((item): item is string => typeof item === "string")
      .map((item) => item.trim())
      .filter((item) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(item));

    if (recipients.length === 0 || recipients.length > 20) {
      return res.status(400).json({ error: "Dirección de correo destinatario inválida." });
    }

    const cleanSubject =
      typeof subject === "string" && subject.trim()
        ? subject.trim().slice(0, 200)
        : "Notificación de CRM";
    const cleanBody = body.trim().slice(0, 10000);

    // 1. Resend Integration
    if (resendApiKey) {
      try {
        const response = await fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: {
            "Authorization": `Bearer ${resendApiKey}`,
            "Content-Type": "application/json"
          },
          body: JSON.stringify({
            from: fromEmail,
            to: recipients,
            subject: cleanSubject,
            text: cleanBody
          })
        });

        const data = await response.json();
        if (!response.ok) {
          console.error("[Email/Resend Error]", data);
          return res.status(500).json({ error: data.message || "Error al enviar email a través de Resend." });
        }

        console.log(`[Email] Enviado exitosamente a ${recipients.join(", ")} via Resend. ID:`, data.id);
        return res.json({ success: true, provider: "resend", message: "Email enviado correctamente via Resend", id: data.id });
      } catch (err: any) {
        console.error("[Email Error]", err);
        return res.status(500).json({ error: err.message || "Error de conexión con proveedor de correo." });
      }
    }

    // 2. SendGrid Integration
    if (sendgridApiKey) {
      try {
        const response = await fetch("https://api.sendgrid.com/v3/mail/send", {
          method: "POST",
          headers: {
            "Authorization": `Bearer ${sendgridApiKey}`,
            "Content-Type": "application/json"
          },
          body: JSON.stringify({
            personalizations: [{ to: recipients.map((email) => ({ email })) }],
            from: { email: fromEmail },
            subject: cleanSubject,
            content: [{ type: "text/plain", value: cleanBody }]
          })
        });

        if (!response.ok) {
          const errorText = await response.text();
          console.error("[Email/SendGrid Error]", errorText);
          return res.status(500).json({ error: "Error al enviar email a través de SendGrid." });
        }

        console.log(`[Email] Enviado exitosamente a ${recipients.join(", ")} via SendGrid.`);
        return res.json({ success: true, provider: "sendgrid", message: "Email enviado correctamente via SendGrid" });
      } catch (err: any) {
        console.error("[Email Error]", err);
        return res.status(500).json({ error: err.message || "Error de conexión con SendGrid." });
      }
    }

    return res.status(400).json({ 
      error: "No se ha configurado ninguna clave de correo. Agrega RESEND_API_KEY o SENDGRID_API_KEY en la configuración de variables de entorno." 
    });
  });

  app.post("/api/send-sms", async (req, res) => {
    const { to, body } = req.body || {};
    const accountSid = process.env.TWILIO_ACCOUNT_SID;
    const authToken = process.env.TWILIO_AUTH_TOKEN;
    const fromNumber = process.env.TWILIO_PHONE_NUMBER;
    const messagingServiceSid = process.env.TWILIO_MESSAGING_SERVICE_SID;

    if (!accountSid || !authToken || (!fromNumber && !messagingServiceSid)) {
      return res.status(400).json({ 
        error: "Faltan credenciales de Twilio. Configura TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN y TWILIO_PHONE_NUMBER (o TWILIO_MESSAGING_SERVICE_SID) en las variables de entorno." 
      });
    }

    if (typeof to !== "string" || !to.trim() || typeof body !== "string" || !body.trim()) {
      return res.status(400).json({ error: "Faltan campos obligatorios ('to', 'body')." });
    }

    try {
      // Normalizar número telefónico a formato E.164 (soporta celulares colombianos de 10 dígitos)
      const trimmedTo = to.trim();
      const digitsOnly = trimmedTo.replace(/\D/g, "");
      if (digitsOnly.length < 7 || digitsOnly.length > 15) {
        return res.status(400).json({ error: "Número de teléfono destinatario inválido para SMS." });
      }
      const normalizedTo = trimmedTo.startsWith("+")
        ? `+${digitsOnly}`
        : digitsOnly.length === 10 && digitsOnly.startsWith("3")
        ? `+57${digitsOnly}`
        : `+${digitsOnly}`;

      const cleanBody = body.trim().slice(0, 1600);

      const params = new URLSearchParams();
      params.append("To", normalizedTo);
      params.append("Body", cleanBody);
      if (messagingServiceSid) {
        params.append("MessagingServiceSid", messagingServiceSid);
      } else if (fromNumber) {
        params.append("From", fromNumber);
      }

      const twilioUrl = `https://api.twilio.com/2010-04-01/Accounts/${accountSid}/Messages.json`;
      const authHeader = Buffer.from(`${accountSid}:${authToken}`).toString("base64");

      const response = await fetch(twilioUrl, {
        method: "POST",
        headers: {
          "Authorization": `Basic ${authHeader}`,
          "Content-Type": "application/x-www-form-urlencoded"
        },
        body: params.toString()
      });

      const data = await response.json();

      if (!response.ok) {
        console.error("[Twilio SMS Error]", data);
        return res.status(500).json({ 
          error: data.message || `Error de Twilio (Código ${data.code}): ${data.more_info || ''}` 
        });
      }

      console.log(`[Twilio SMS] Mensaje enviado exitosamente a ${normalizedTo}. SID: ${data.sid}`);
      return res.json({ 
        success: true, 
        message: "SMS enviado exitosamente a través de Twilio", 
        sid: data.sid,
        status: data.status 
      });
    } catch (err: any) {
      console.error("[Twilio Exception]", err);
      return res.status(500).json({ error: err.message || "Error al conectar con la API de Twilio." });
    }
  });

  // Return JSON 404 for unknown API routes instead of falling through to SPA HTML
  app.all("/api/*", (_req, res) => {
    res.status(404).json({ error: "API route not found" });
  });

  // Prevent browser caching of HTML/API so deployed updates always appear immediately
  app.use((req, res, next) => {
    if (!req.path.startsWith("/assets/")) {
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.setHeader('Pragma', 'no-cache');
      res.setHeader('Expires', '0');
    }
    next();
  });

  // Vite middleware for development vs production static serving
  const isProd = process.env.NODE_ENV === "production" || process.env.npm_lifecycle_event === "start";
  if (!isProd) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath, {
      etag: true,
      lastModified: true,
      setHeaders: (res, filePath) => {
        if (filePath.includes(`${path.sep}assets${path.sep}`)) {
          res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
        } else {
          res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
          res.setHeader('Pragma', 'no-cache');
          res.setHeader('Expires', '0');
        }
      }
    }));
    app.get('*', (_req, res) => {
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.setHeader('Pragma', 'no-cache');
      res.setHeader('Expires', '0');
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
