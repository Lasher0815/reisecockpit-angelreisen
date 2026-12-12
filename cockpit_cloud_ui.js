// ReiseCockpit Play Store – Cloud-Sync UI für Reiseleiter (Supabase Variante 1A)
(function () {
  'use strict';

  const SCOPE = 'cockpit';
  const PENDING_OTP_KEY = 'reisecockpit_sb_pending_otp_v1';

  function loadPendingOtpEmail() {
    try {
      const raw = localStorage.getItem(PENDING_OTP_KEY);
      if (!raw) return '';
      const parsed = JSON.parse(raw);
      if (!parsed || !parsed.email || (Date.now() - Number(parsed.ts || 0)) > 20 * 60 * 1000) {
        localStorage.removeItem(PENDING_OTP_KEY);
        return '';
      }
      return String(parsed.email);
    } catch (_) {
      return '';
    }
  }

  function savePendingOtpEmail(email) {
    try {
      if (!email) localStorage.removeItem(PENDING_OTP_KEY);
      else localStorage.setItem(PENDING_OTP_KEY, JSON.stringify({ email, ts: Date.now() }));
    } catch (_) {}
  }

  const initialPendingEmail = loadPendingOtpEmail();
  const uiState = {
    busy: false,
    emailInput: initialPendingEmail,
    otpInput: '',
    otpSentTo: initialPendingEmail,
    lastInvite: null,
    myTrips: [],
    submissions: [],
    members: [],
    invites: [],
    statusMsg: initialPendingEmail ? `📧 Anmeldecode wurde an ${initialPendingEmail} gesendet – bitte Code eingeben.` : '',
    statusTone: initialPendingEmail ? 'ok' : ''
  };

  function esc(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function toast(msg) {
    if (window.__ReiseCockpitApi && typeof window.__ReiseCockpitApi.showToast === 'function') {
      window.__ReiseCockpitApi.showToast(msg);
    }
  }

  function setStatus(msg, tone) {
    uiState.statusMsg = msg || '';
    uiState.statusTone = tone || '';
    renderPanel();
  }

  function formatTs(iso) {
    if (!iso) return '–';
    try {
      return new Date(iso).toLocaleString('de-DE', {
        day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit'
      });
    } catch (_) {
      return String(iso);
    }
  }

  function renderPanel() {
    const root = document.getElementById('rc-cloud-sync-panel');
    const sync = window.ReiseCloudSync;
    if (!root || !sync) return;

    if (!sync.isConfigured()) {
      root.innerHTML = `
        <div class="section-label">☁️ Reise-Cloud-Sync (Supabase · EU)</div>
        <p class="muted-sm" style="margin:0;">
          <strong>Offline-First aktiv:</strong> Die App funktioniert vollständig lokal. Sobald dein Supabase-Projekt in <code>web/supabase_config.js</code> eingetragen ist, kannst du Reisen per Einladungscode mit Teilnehmern synchronisieren.
        </p>
      `;
      return;
    }

    const session = sync.getSession();
    const bound = sync.getBoundTrip(SCOPE);
    const statusHtml = uiState.statusMsg
      ? `<div class="rc-cloud-banner ${uiState.statusTone === 'error' ? 'warn' : ''}" style="margin-bottom:10px;">${esc(uiState.statusMsg)}</div>`
      : '';

    if (!session) {
      root.innerHTML = `
        <div class="section-label">☁️ Reise-Cloud-Sync (Anmeldung)</div>
        <p class="muted-sm mb-sm" style="margin-top:0;">
          Melde dich optional mit deiner E-Mail-Adresse an (Einmalcode per E-Mail, kein Passwort nötig), um diese Reise per Einladungscode mit Teilnehmern zu teilen.
        </p>
        ${statusHtml}
        <div style="display:flex; flex-direction:column; gap:8px;">
          <div style="display:flex; gap:6px; flex-wrap:wrap;">
            <input type="email" id="sb-cockpit-email" class="input-field input-compact" style="flex:1; min-width:180px;" placeholder="deine@email.de" value="${esc(uiState.emailInput || uiState.otpSentTo)}" autocomplete="email">
            <button type="button" class="btn btn-primary btn-sm" id="sb-cockpit-send-otp" ${uiState.busy ? 'disabled' : ''}>📧 Code senden</button>
          </div>
          ${uiState.otpSentTo ? `
            <div style="display:flex; gap:6px; flex-wrap:wrap;">
              <input type="text" id="sb-cockpit-otp" class="input-field input-compact" style="flex:1; min-width:140px;" inputmode="numeric" placeholder="Anmeldecode aus E-Mail" value="${esc(uiState.otpInput)}" autocomplete="one-time-code">
              <button type="button" class="btn btn-settlement btn-sm" id="sb-cockpit-verify-otp" ${uiState.busy ? 'disabled' : ''}>✅ Anmelden</button>
            </div>
          ` : ''}
        </div>
      `;
      bindEvents();
      return;
    }

    const inviteBoxHtml = uiState.lastInvite ? `
      <div class="rc-cloud-banner" style="margin-top:8px;">
        <div style="font-weight:800; margin-bottom:4px;">🔑 Neuer Einladungscode (gültig bis ${esc(formatTs(uiState.lastInvite.expires_at))}):</div>
        <div style="font-size:20px; font-weight:800; letter-spacing:2px; margin:4px 0 8px;">${esc(uiState.lastInvite.code)}</div>
        <div class="grid-2">
          <button type="button" class="btn btn-primary btn-sm" id="sb-cockpit-copy-invite">📋 Code kopieren</button>
          <button type="button" class="btn btn-secondary btn-sm" id="sb-cockpit-share-invite">📤 Code teilen</button>
        </div>
      </div>
    ` : '';

    const summarizeSubPayload = (payload) => {
      const p = payload && typeof payload === 'object' ? payload : {};
      const parts = [];
      const expCount = Array.isArray(p.expenses) ? p.expenses.length : 0;
      const delCount = Array.isArray(p.expenseDeletes) ? p.expenseDeletes.length : 0;
      if (expCount > 0) parts.push(`${expCount} Ausgabe(n)`);
      if (delCount > 0) parts.push(`${delCount} Löschung(en)`);
      if (p.profile) parts.push('Profildaten');
      const shopCount = p.shopping
        ? (p.shopping.upserts?.length || 0) + (p.shopping.deletes?.length || 0) + (p.shopping.claims?.length || 0) + (p.shopping.checks?.length || 0)
        : 0;
      const packCount = p.packing
        ? (p.packing.upserts?.length || 0) + (p.packing.deletes?.length || 0) + (p.packing.claims?.length || 0) + (p.packing.checks?.length || 0)
        : 0;
      if (shopCount > 0) parts.push(`${shopCount} Einkauf`);
      if (packCount > 0) parts.push(`${packCount} Packliste`);
      return parts.length > 0 ? parts.join(' · ') : '0 Einträge';
    };

    const pendingSubs = (uiState.submissions || []).filter(s => s.status === 'pending');
    const subsHtml = pendingSubs.length > 0 ? `
      <div style="margin-top:10px; border-top:1px dashed var(--border); padding-top:8px;">
        <div style="font-weight:800; font-size:13px; margin-bottom:6px;">📥 Offene Teilnehmer-Zuarbeiten (${pendingSubs.length})</div>
        ${pendingSubs.map(sub => {
          const summaryTxt = summarizeSubPayload(sub.payload_json);
          return `
            <div style="border:1px solid var(--border); border-radius:10px; padding:8px 10px; margin-bottom:6px; display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap;">
              <div style="font-size:12.5px;">
                <strong>👤 ${esc(sub.participant_name || 'Teilnehmer')}</strong><br>
                <span class="muted-xs">${esc(summaryTxt)} · ${esc(formatTs(sub.updated_at))}</span>
              </div>
              <div style="display:flex; gap:6px;">
                <button type="button" class="btn btn-primary btn-xs" data-sb-accept="${esc(sub.id)}" ${uiState.busy ? 'disabled' : ''}>✅ Übernehmen</button>
                <button type="button" class="btn btn-secondary btn-xs" data-sb-reject="${esc(sub.id)}" ${uiState.busy ? 'disabled' : ''}>✕</button>
              </div>
            </div>
          `;
        }).join('')}
      </div>
    ` : '';

    const tripsSelectHtml = uiState.myTrips.length > 0 ? `
      <div style="margin-top:8px;">
        <label class="muted-xs fw-bold" for="sb-cockpit-trip-select">Verknüpfte Cloud-Reise auswählen:</label>
        <div style="display:flex; gap:6px; margin-top:4px;">
          <select id="sb-cockpit-trip-select" class="input-field input-compact" style="flex:1;">
            <option value="">— Aktuelle lokale Reise neu hochladen —</option>
            ${uiState.myTrips.filter(t => t.role === 'leader').map(t => `
              <option value="${esc(t.trip_id)}" ${bound && bound.tripId === t.trip_id ? 'selected' : ''}>
                ${esc(t.trip_name)} (Rev. ${esc(t.revision)}, ${esc(t.member_count)} Mitgl.)
              </option>
            `).join('')}
          </select>
          <button type="button" class="btn btn-secondary btn-sm" id="sb-cockpit-refresh-trips" ${uiState.busy ? 'disabled' : ''}>🔄</button>
        </div>
      </div>
    ` : '';

    const membersHtml = uiState.members.length > 0 ? `
      <details style="margin-top:8px; border-top:1px dashed var(--border); padding-top:8px;">
        <summary style="cursor:pointer; font-size:13px; font-weight:700;">👥 Verbundene Mitglieder (${uiState.members.length})</summary>
        <div style="margin-top:6px; display:flex; flex-direction:column; gap:4px;">
          ${uiState.members.map(m => `
            <div style="display:flex; justify-content:space-between; align-items:center; font-size:12.5px; padding:4px 0;">
              <span>${m.role === 'leader' ? '👑' : '👤'} ${esc(m.participant_name || (m.role === 'leader' ? 'Reiseleiter' : 'Teilnehmer'))} <span class="muted-xs">(${esc(m.role)})</span></span>
              ${m.role === 'member' ? `<button type="button" class="btn btn-secondary btn-xs" data-sb-kick="${esc(m.user_id)}" ${uiState.busy ? 'disabled' : ''}>Entfernen</button>` : ''}
            </div>
          `).join('')}
        </div>
      </details>
    ` : '';

    root.innerHTML = `
      <div class="flex-between mb-xs" style="gap:8px; flex-wrap:wrap;">
        <div class="section-label" style="margin:0;">☁️ Reise-Cloud-Sync</div>
        <span class="muted-xs">Angemeldet: <strong>${esc(session.user.email)}</strong></span>
      </div>
      ${statusHtml}
      <div class="muted-xs mb-xs">
        ${bound
          ? `Verknüpfte Cloud-Reise: <strong>${esc(bound.tripName || bound.tripId)}</strong> (Rev. ${esc(bound.revision || 1)})`
          : 'Diese Reise ist noch nicht in der Cloud gespeichert.'}
      </div>
      <div class="grid-2 mb-xs">
        <button type="button" class="btn btn-primary btn-sm" id="sb-cockpit-push" ${uiState.busy ? 'disabled' : ''}>⬆️ In Cloud speichern</button>
        <button type="button" class="btn btn-secondary btn-sm" id="sb-cockpit-pull" ${!bound || uiState.busy ? 'disabled' : ''}>⬇️ Aus Cloud laden</button>
      </div>
      <div class="grid-2 mb-xs">
        <button type="button" class="btn btn-settlement btn-sm" id="sb-cockpit-invite" ${!bound || uiState.busy ? 'disabled' : ''}>🔑 Einladungscode erstellen</button>
        <button type="button" class="btn btn-secondary btn-sm" id="sb-cockpit-check-subs" ${!bound || uiState.busy ? 'disabled' : ''}>📥 Zuarbeiten prüfen</button>
      </div>
      ${inviteBoxHtml}
      ${subsHtml}
      ${tripsSelectHtml}
      ${membersHtml}
      <div style="display:flex; gap:8px; flex-wrap:wrap; margin-top:10px; border-top:1px solid var(--border); padding-top:8px;">
        ${bound ? `<button type="button" class="btn btn-secondary btn-xs" id="sb-cockpit-delete-trip" style="color:var(--danger);" ${uiState.busy ? 'disabled' : ''}>🗑️ Reise aus Cloud löschen</button>` : ''}
        <button type="button" class="btn btn-secondary btn-xs" id="sb-cockpit-logout" ${uiState.busy ? 'disabled' : ''}>Abmelden</button>
        <button type="button" class="btn btn-secondary btn-xs" id="sb-cockpit-delete-account" style="color:var(--danger); margin-left:auto;" ${uiState.busy ? 'disabled' : ''}>🗑️ Cloud-Konto löschen</button>
      </div>
    `;
    bindEvents();
  }

  async function withBusy(fn) {
    if (uiState.busy) return;
    uiState.busy = true;
    renderPanel();
    try {
      await fn();
    } catch (err) {
      setStatus(`Fehler: ${err.message || err}`, 'error');
      toast(`❌ ${err.message || err}`);
    } finally {
      uiState.busy = false;
      renderPanel();
    }
  }

  async function refreshCloudMeta() {
    const sync = window.ReiseCloudSync;
    if (!sync || !sync.isConfigured() || !sync.getSession()) return;
    uiState.myTrips = await sync.listMyTrips().catch(() => []);
    const bound = sync.getBoundTrip(SCOPE);
    if (bound && bound.tripId) {
      uiState.submissions = await sync.listSubmissions(bound.tripId).catch(() => []);
      uiState.members = await sync.listMembers(bound.tripId).catch(() => []);
    } else {
      uiState.submissions = [];
      uiState.members = [];
    }
    renderPanel();
  }

  async function handlePushTrip() {
    const api = window.__ReiseCockpitApi;
    const sync = window.ReiseCloudSync;
    const st = api.exportStateJson();
    const bound = sync.getBoundTrip(SCOPE);

    let tripId = bound?.tripId || '';
    let nextRev = Number(bound?.revision || 0) + 1;

    if (!tripId) {
      const created = await sync.createTrip({
        tripName: st.tripName || 'Neue Reise',
        stateJson: st,
        participantName: st.tourLeader || ''
      });
      tripId = created.trip_id;
      nextRev = Number(created.revision || 1);
    } else {
      const updated = await sync.updateTrip({
        tripId,
        tripName: st.tripName || 'Neue Reise',
        stateJson: st,
        nextRevision: nextRev
      });
      nextRev = Number(updated.revision || nextRev);
    }

    // Belegfotos hochladen (Ausgaben & Beleg-Posteingang)
    const receiptIds = Array.from(new Set([
      ...(st.expenses || []).map(e => e && e.receiptId),
      ...(st.receiptInbox || []).map(i => i && i.receiptId)
    ].filter(Boolean)));
    let uploadedReceipts = 0;
    if (receiptIds.length > 0 && typeof api.exportReceipts === 'function') {
      const recMap = await api.exportReceipts(receiptIds);
      for (const [rid, rec] of Object.entries(recMap || {})) {
        if (rec && rec.dataUrl) {
          await sync.uploadDataUrl(`${tripId}/receipts/${rid}.jpg`, rec.dataUrl);
          uploadedReceipts++;
        }
      }
    }

    // Reiseunterlagen (PDFs/Dokumente) hochladen
    const docIds = Array.from(new Set(
      (st.travelPlan?.documents || []).map(d => d && d.blobId).filter(Boolean)
    ));
    let uploadedDocs = 0;
    if (docIds.length > 0 && typeof api.exportDocuments === 'function') {
      const docMap = await api.exportDocuments(docIds);
      for (const [did, doc] of Object.entries(docMap || {})) {
        if (doc && doc.dataUrl) {
          await sync.uploadDataUrl(`${tripId}/docs/${did}.bin`, doc.dataUrl);
          uploadedDocs++;
        }
      }
    }

    sync.setBoundTrip(SCOPE, {
      tripId,
      tripName: st.tripName || 'Neue Reise',
      revision: nextRev,
      syncedAt: new Date().toISOString()
    });
    await refreshCloudMeta();
    const extras = [];
    if (uploadedReceipts > 0) extras.push(`${uploadedReceipts} Belegfoto(s)`);
    if (uploadedDocs > 0) extras.push(`${uploadedDocs} Unterlage(n)`);
    const extra = extras.length > 0 ? ` inkl. ${extras.join(' & ')}` : '';
    setStatus(`☁️ Reise „${st.tripName || 'Reise'}“ in der Cloud gespeichert (Rev. ${nextRev}${extra}) ✓`, 'ok');
    toast(`☁️ In Cloud gespeichert (Rev. ${nextRev}) ✓`);
  }

  async function handlePullTrip() {
    const api = window.__ReiseCockpitApi;
    const sync = window.ReiseCloudSync;
    const bound = sync.getBoundTrip(SCOPE);
    if (!bound?.tripId) return;
    if (!confirm('Lokalen Stand durch den aktuellen Cloud-Stand ersetzen?')) return;

    const row = await sync.getTrip(bound.tripId);
    const remoteState = row.state_json || {};
    const receiptIds = Array.from(new Set([
      ...(remoteState.expenses || []).map(e => e && e.receiptId),
      ...(remoteState.receiptInbox || []).map(i => i && i.receiptId)
    ].filter(Boolean)));
    for (const rid of receiptIds) {
      const existing = await api.getReceipt(rid);
      if (!existing) {
        try {
          const dataUrl = await sync.downloadAsDataUrl(`${bound.tripId}/receipts/${rid}.jpg`);
          await api.saveReceipt({ id: rid, dataUrl, fileName: `${rid}.jpg`, ocrText: '' });
        } catch (_) {}
      }
    }

    if (typeof api.getDocument === 'function' && typeof api.saveDocument === 'function') {
      const docs = Array.isArray(remoteState.travelPlan?.documents) ? remoteState.travelPlan.documents : [];
      for (const doc of docs) {
        if (!doc || !doc.blobId) continue;
        const existing = await api.getDocument(doc.blobId);
        if (!existing) {
          try {
            const dataUrl = await sync.downloadAsDataUrl(`${bound.tripId}/docs/${doc.blobId}.bin`);
            await api.saveDocument({
              id: doc.blobId,
              dataUrl,
              fileName: doc.fileName || doc.title || `${doc.blobId}.pdf`,
              mimeType: doc.mimeType || 'application/pdf',
              sizeBytes: Number(doc.sizeBytes || 0)
            });
          } catch (_) {}
        }
      }
    }

    api.applyRemoteState(remoteState);
    sync.setBoundTrip(SCOPE, {
      tripId: row.id,
      tripName: row.trip_name,
      revision: row.revision,
      syncedAt: new Date().toISOString()
    });
    setStatus(`⬇️ Cloud-Stand „${row.trip_name}“ (Rev. ${row.revision}) geladen ✓`, 'ok');
    toast(`⬇️ Cloud-Stand geladen ✓`);
  }

  async function handleAcceptSubmission(subId) {
    const api = window.__ReiseCockpitApi;
    const sync = window.ReiseCloudSync;
    const bound = sync.getBoundTrip(SCOPE);
    const sub = (uiState.submissions || []).find(s => s.id === subId);
    if (!sub || !bound?.tripId) return;

    const payload = sub.payload_json || {};
    const expenses = Array.isArray(payload.expenses) ? payload.expenses : [];
    for (const exp of expenses) {
      if (exp && exp.receiptId && exp._cloudReceiptPath) {
        try {
          const dataUrl = await sync.downloadAsDataUrl(exp._cloudReceiptPath);
          await api.saveReceipt({
            id: exp.receiptId,
            dataUrl,
            fileName: exp.receiptFileName || `${exp.receiptId}.jpg`,
            ocrText: exp.receiptOcrText || ''
          });
          await sync.uploadDataUrl(`${bound.tripId}/receipts/${exp.receiptId}.jpg`, dataUrl).catch(() => {});
        } catch (_) {}
      }
    }

    let summaryText = '';
    if (typeof api.applyIncomingSubmission === 'function') {
      const res = api.applyIncomingSubmission(sub.participant_name || payload.participant || '', payload);
      summaryText = res.summaryParts.length > 0 ? res.summaryParts.join(', ') : `${res.totalCount} Änderung(en)`;
    } else {
      const added = api.mergeIncomingExpenses(expenses);
      summaryText = `${added} Ausgabe(n)`;
    }
    await sync.updateSubmissionStatus(subId, 'accepted', 'Übernommen');
    await refreshCloudMeta();
    setStatus(`✅ Zuarbeit von ${sub.participant_name || 'Teilnehmer'} übernommen (${summaryText}) – jetzt ggf. „In Cloud speichern“ tippen.`, 'ok');
    toast(`✅ Zuarbeit übernommen (${summaryText}) ✓`);
  }

  function bindEvents() {
    const sync = window.ReiseCloudSync;
    const on = (id, fn) => {
      const el = document.getElementById(id);
      if (el) el.addEventListener('click', fn);
    };

    const emailEl = document.getElementById('sb-cockpit-email');
    if (emailEl) {
      emailEl.addEventListener('input', () => { uiState.emailInput = emailEl.value; });
    }
    const otpEl = document.getElementById('sb-cockpit-otp');
    if (otpEl) {
      otpEl.addEventListener('input', () => { uiState.otpInput = otpEl.value; });
    }

    on('sb-cockpit-send-otp', () => {
      const email = (document.getElementById('sb-cockpit-email')?.value || uiState.emailInput || '').trim();
      uiState.emailInput = email;
      withBusy(async () => {
        const res = await sync.requestEmailOtp(email);
        uiState.emailInput = res.email;
        uiState.otpSentTo = res.email;
        uiState.otpInput = '';
        savePendingOtpEmail(res.email);
        setStatus(`📧 Ein Anmeldecode wurde an ${res.email} gesendet. Bitte Postfach (auch Spam) prüfen.`, 'ok');
        toast(`📧 Code an ${res.email} gesendet`);
      });
    });

    on('sb-cockpit-verify-otp', () => {
      const email = (document.getElementById('sb-cockpit-email')?.value || uiState.emailInput || uiState.otpSentTo || '').trim();
      const code = (document.getElementById('sb-cockpit-otp')?.value || uiState.otpInput || '').trim();
      uiState.emailInput = email;
      uiState.otpInput = code;
      withBusy(async () => {
        await sync.verifyEmailOtp(email, code);
        uiState.otpSentTo = '';
        uiState.otpInput = '';
        savePendingOtpEmail('');
        await refreshCloudMeta();
        setStatus('✅ Erfolgreich angemeldet.', 'ok');
        toast('✅ Cloud-Sync angemeldet ✓');
      });
    });

    on('sb-cockpit-push', () => withBusy(handlePushTrip));
    on('sb-cockpit-pull', () => withBusy(handlePullTrip));

    on('sb-cockpit-invite', () => withBusy(async () => {
      const bound = sync.getBoundTrip(SCOPE);
      if (!bound?.tripId) return;
      uiState.lastInvite = await sync.createInvite(bound.tripId, 72, 30);
      setStatus('🔑 Einladungscode erstellt – teile ihn mit deinen Teilnehmern.', 'ok');
    }));

    on('sb-cockpit-copy-invite', () => {
      if (!uiState.lastInvite?.code) return;
      const code = uiState.lastInvite.code;
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(code).then(() => toast(`📋 Code ${code} kopiert ✓`)).catch(() => toast(code));
      } else {
        toast(code);
      }
    });

    on('sb-cockpit-share-invite', () => {
      if (!uiState.lastInvite?.code) return;
      const bound = sync.getBoundTrip(SCOPE);
      const text = `Einladung zur Reise „${bound?.tripName || 'ReiseCockpit'}“:\n\n1. Öffne ReiseCockpit im Teilnehmer-Modus\n2. Melde dich unter Cloud-Sync an\n3. Gib diesen Einladungscode ein:\n\n${uiState.lastInvite.code}`;
      if (window.AndroidBridge && typeof window.AndroidBridge.shareSettlement === 'function') {
        window.AndroidBridge.shareSettlement('ReiseCockpit Einladungscode', text);
      } else if (navigator.share) {
        navigator.share({ title: 'ReiseCockpit Einladungscode', text }).catch(() => {});
      } else {
        toast(uiState.lastInvite.code);
      }
    });

    on('sb-cockpit-check-subs', () => withBusy(async () => {
      await refreshCloudMeta();
      const cnt = (uiState.submissions || []).filter(s => s.status === 'pending').length;
      setStatus(cnt > 0 ? `📥 ${cnt} offene Zuarbeit(en) gefunden.` : '✅ Keine offenen Zuarbeiten vorhanden.', 'ok');
    }));

    on('sb-cockpit-refresh-trips', () => withBusy(refreshCloudMeta));

    const sel = document.getElementById('sb-cockpit-trip-select');
    if (sel) {
      sel.addEventListener('change', () => {
        const val = sel.value;
        if (!val) {
          sync.setBoundTrip(SCOPE, null);
        } else {
          const found = uiState.myTrips.find(t => t.trip_id === val);
          if (found) {
            sync.setBoundTrip(SCOPE, {
              tripId: found.trip_id,
              tripName: found.trip_name,
              revision: found.revision
            });
          }
        }
        withBusy(refreshCloudMeta);
      });
    }

    on('sb-cockpit-delete-trip', () => withBusy(async () => {
      const bound = sync.getBoundTrip(SCOPE);
      if (!bound?.tripId) return;
      if (!confirm('Diese Reise wirklich aus der Cloud entfernen? Deine lokalen Daten auf diesem Gerät bleiben erhalten.')) return;
      await sync.deleteTrip(bound.tripId);
      sync.setBoundTrip(SCOPE, null);
      uiState.lastInvite = null;
      await refreshCloudMeta();
      setStatus('🗑️ Reise aus der Cloud entfernt.', 'ok');
    }));

    on('sb-cockpit-logout', () => withBusy(async () => {
      await sync.signOut();
      uiState.myTrips = [];
      uiState.submissions = [];
      uiState.members = [];
      uiState.lastInvite = null;
      setStatus('Abgemeldet.', 'ok');
    }));

    on('sb-cockpit-delete-account', () => withBusy(async () => {
      if (!confirm('Cloud-Konto UND alle von dir in der Cloud gespeicherten Reisen unwiderruflich löschen?\n\nDeine lokalen Daten auf diesem Gerät bleiben erhalten.')) return;
      await sync.deleteMyAccount();
      uiState.myTrips = [];
      uiState.submissions = [];
      uiState.members = [];
      uiState.lastInvite = null;
      setStatus('🗑️ Dein Cloud-Konto und alle Cloud-Daten wurden gelöscht.', 'ok');
      toast('🗑️ Cloud-Konto gelöscht');
    }));

    document.querySelectorAll('[data-sb-accept]').forEach(btn => {
      btn.addEventListener('click', () => withBusy(() => handleAcceptSubmission(btn.getAttribute('data-sb-accept'))));
    });
    document.querySelectorAll('[data-sb-reject]').forEach(btn => {
      btn.addEventListener('click', () => withBusy(async () => {
        await sync.updateSubmissionStatus(btn.getAttribute('data-sb-reject'), 'rejected', 'Abgelehnt');
        await refreshCloudMeta();
        toast('Zuarbeit verworfen');
      }));
    });
    document.querySelectorAll('[data-sb-kick]').forEach(btn => {
      btn.addEventListener('click', () => withBusy(async () => {
        const bound = sync.getBoundTrip(SCOPE);
        if (!bound?.tripId) return;
        if (!confirm('Diesem Teilnehmer wirklich den Cloud-Zugriff entziehen?')) return;
        await sync.removeMember(bound.tripId, btn.getAttribute('data-sb-kick'));
        await refreshCloudMeta();
        toast('Teilnehmer entfernt ✓');
      }));
    });
  }

  function boot() {
    renderPanel();
    if (window.ReiseCloudSync && window.ReiseCloudSync.isConfigured() && window.ReiseCloudSync.getSession() && navigator.onLine !== false) {
      refreshCloudMeta().catch(() => {});
    }
  }

  if (document.readyState === 'loading') {
    window.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
