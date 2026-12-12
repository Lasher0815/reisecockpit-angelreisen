// ReiseCockpit Play Store – Cloud-Sync UI für Teilnehmer (Supabase Variante 1A)
(function () {
  'use strict';

  const SCOPE = 'client';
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
    inviteCodeInput: '',
    myTrips: [],
    lastStatusCheckMs: 0,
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
    if (window.__ReiseClientApi && typeof window.__ReiseClientApi.showToast === 'function') {
      window.__ReiseClientApi.showToast(msg);
    }
  }

  function setStatus(msg, tone) {
    uiState.statusMsg = msg || '';
    uiState.statusTone = tone || '';
    renderCard();
  }

  function renderCard() {
    const root = document.getElementById('client-cloud-sync-card');
    const sync = window.ReiseCloudSync;
    if (!root || !sync) return;

    if (!sync.isConfigured()) {
      root.innerHTML = `
        <div class="card-title">
          <span>☁️ Reise-Cloud-Sync (Supabase · EU)</span>
        </div>
        <p class="muted-sm" style="margin:0;">
          <strong>Offline-First aktiv:</strong> Sobald ein Supabase-Projekt in <code>web/supabase_config.js</code> eingetragen ist, kannst du hier per Einladungscode deines Reiseleiters direkt synchronisieren.
        </p>
      `;
      return;
    }

    const session = sync.getSession();
    const bound = sync.getBoundTrip(SCOPE);
    const statusHtml = uiState.statusMsg
      ? `<div class="banner ${uiState.statusTone === 'error' ? 'warn' : ''}" style="margin-bottom:10px;">${esc(uiState.statusMsg)}</div>`
      : '';

    if (!session) {
      root.innerHTML = `
        <div class="card-title">
          <span>☁️ Reise-Cloud-Sync (Anmeldung)</span>
        </div>
        <p class="muted-sm" style="margin:0 0 10px;">
          Melde dich mit deiner E-Mail-Adresse (Einmalcode per E-Mail) an, um per Einladungscode der Reise beizutreten.
        </p>
        ${statusHtml}
        <div style="display:flex; flex-direction:column; gap:8px;">
          <div style="display:flex; gap:6px; flex-wrap:wrap;">
            <input type="email" id="sb-client-email" class="input-field" style="flex:1; min-width:180px;" placeholder="deine@email.de" value="${esc(uiState.emailInput || uiState.otpSentTo)}" autocomplete="email">
            <button type="button" class="btn btn-primary btn-sm" id="sb-client-send-otp" ${uiState.busy ? 'disabled' : ''}>📧 Code senden</button>
          </div>
          ${uiState.otpSentTo ? `
            <div style="display:flex; gap:6px; flex-wrap:wrap;">
              <input type="text" id="sb-client-otp" class="input-field" style="flex:1; min-width:140px;" inputmode="numeric" placeholder="Anmeldecode aus E-Mail" value="${esc(uiState.otpInput)}" autocomplete="one-time-code">
              <button type="button" class="btn btn-success btn-sm" id="sb-client-verify-otp" ${uiState.busy ? 'disabled' : ''}>✅ Anmelden</button>
            </div>
          ` : ''}
        </div>
      `;
      bindEvents();
      return;
    }

    const tripsSelectHtml = uiState.myTrips.length > 0 ? `
      <div style="margin-top:8px;">
        <label class="form-label" for="sb-client-trip-select">Meine Cloud-Reisen</label>
        <div style="display:flex; gap:6px;">
          <select id="sb-client-trip-select" class="input-field" style="flex:1;">
            <option value="">— Reise wählen —</option>
            ${uiState.myTrips.map(t => `
              <option value="${esc(t.trip_id)}" ${bound && bound.tripId === t.trip_id ? 'selected' : ''}>
                ${esc(t.trip_name)} (Rev. ${esc(t.revision)})
              </option>
            `).join('')}
          </select>
          <button type="button" class="btn btn-secondary btn-sm" id="sb-client-refresh-trips" ${uiState.busy ? 'disabled' : ''}>🔄</button>
        </div>
      </div>
    ` : '';

    root.innerHTML = `
      <div class="card-title">
        <span>☁️ Reise-Cloud-Sync</span>
        <span class="muted-xs">${esc(session.user.email)}</span>
      </div>
      ${statusHtml}
      <div class="form-group">
        <label class="form-label" for="sb-client-invite-code">🔑 Einladungscode vom Reiseleiter</label>
        <div style="display:flex; gap:6px;">
          <input type="text" id="sb-client-invite-code" class="input-field" placeholder="z. B. RC-7X4K-9M2P" value="${esc(uiState.inviteCodeInput)}" autocomplete="off" autocapitalize="characters" spellcheck="false">
          <button type="button" class="btn btn-primary btn-sm" id="sb-client-join" ${uiState.busy ? 'disabled' : ''}>🔗 Beitreten</button>
        </div>
      </div>
      ${bound ? `
        <div class="banner" style="margin-bottom:8px; font-size:12.5px;">
          Verbunden mit <strong>${esc(bound.tripName || bound.tripId)}</strong> (Rev. ${esc(bound.revision || 1)})
        </div>
        <div class="grid-2 mb-xs">
          <button type="button" class="btn btn-primary btn-sm" id="sb-client-pull" ${uiState.busy ? 'disabled' : ''}>⬇️ Stand abrufen</button>
          <button type="button" class="btn btn-success btn-sm" id="sb-client-push" ${uiState.busy ? 'disabled' : ''}>📤 Zuarbeit senden</button>
        </div>
      ` : ''}
      ${tripsSelectHtml}
      <div style="display:flex; gap:8px; flex-wrap:wrap; margin-top:10px; border-top:1px solid var(--border); padding-top:8px;">
        <button type="button" class="btn btn-secondary btn-xs" id="sb-client-logout" ${uiState.busy ? 'disabled' : ''}>Abmelden</button>
        <button type="button" class="btn btn-secondary btn-xs" id="sb-client-delete-account" style="color:var(--danger); margin-left:auto;" ${uiState.busy ? 'disabled' : ''}>🗑️ Cloud-Konto löschen</button>
      </div>
    `;
    bindEvents();
  }

  async function withBusy(fn) {
    if (uiState.busy) return;
    uiState.busy = true;
    renderCard();
    try {
      await fn();
    } catch (err) {
      setStatus(`Fehler: ${err.message || err}`, 'error');
      toast(`❌ ${err.message || err}`);
    } finally {
      uiState.busy = false;
      renderCard();
    }
  }

  async function pullCloudTrip(tripId, { silent = false } = {}) {
    const sync = window.ReiseCloudSync;
    const api = window.__ReiseClientApi;
    const row = await sync.getTrip(tripId);
    const remoteState = row.state_json || {};

    const receiptIds = Array.from(new Set(
      (remoteState.expenses || []).map(e => e && e.receiptId).filter(Boolean)
    ));
    for (const rid of receiptIds) {
      const existing = await api.getReceipt(rid);
      if (!existing) {
        try {
          const dataUrl = await sync.downloadAsDataUrl(`${tripId}/receipts/${rid}.jpg`);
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
            const dataUrl = await sync.downloadAsDataUrl(`${tripId}/docs/${doc.blobId}.bin`);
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

    const myRole = row.my_role || 'member';
    sync.setBoundTrip(SCOPE, {
      tripId: row.id,
      tripName: row.trip_name,
      revision: row.revision,
      role: myRole,
      syncedAt: new Date().toISOString()
    });
    api.applyCloudState(remoteState, row.updated_at, {
      myRole,
      myParticipantName: row.my_participant_name || '',
      takenParticipantNames: Array.isArray(row.taken_participant_names) ? row.taken_participant_names : [],
      mySubmission: row.my_submission || null
    });
    if (typeof api.refreshRoleAndLockUi === 'function') api.refreshRoleAndLockUi();
    setStatus(`⬇️ Stand „${row.trip_name}“ (Rev. ${row.revision}) geladen ✓`, 'ok');
    if (!silent) {
      toast(`⬇️ Reisedaten geladen ✓`);
    }
  }

  async function checkClientCloudStatus({ silent = true } = {}) {
    const sync = window.ReiseCloudSync;
    const api = window.__ReiseClientApi;
    if (!sync || !api || !sync.isConfigured() || !sync.getSession() || navigator.onLine === false) return;
    const bound = sync.getBoundTrip(SCOPE);
    if (!bound?.tripId) return;
    const now = Date.now();
    if (silent && now - uiState.lastStatusCheckMs < 30000) return;
    uiState.lastStatusCheckMs = now;

    const status = await sync.getTripSyncStatus(bound.tripId).catch(() => null);
    if (!status) return;

    const remoteRev = Number(status.revision || 0);
    const localRev = Number(bound.revision || 0);
    const serverName = String(status.my_participant_name || '').trim();
    const localName = String(api.getIdentity() || '').trim();
    const identityResetByLeader = status.my_role !== 'leader' && Boolean(localName) && serverName !== localName;

    if (status.my_submission_status === 'rejected' && typeof api.notifyRejectedSubmission === 'function') {
      const shown = api.notifyRejectedSubmission(status.my_submission_updated_at, status.my_submission_note);
      if (shown) {
        const reason = String(status.my_submission_note || '').trim();
        setStatus(`⚠️ Deine letzte Zuarbeit wurde abgelehnt${reason ? `: ${reason}` : ''}`, 'error');
        toast('⚠️ Letzte Zuarbeit wurde vom Reiseleiter abgelehnt');
      }
    }

    if (remoteRev > localRev || identityResetByLeader) {
      await pullCloudTrip(bound.tripId, { silent: true });
      if (identityResetByLeader) {
        toast('ℹ️ Der Reiseleiter hat deine Teilnehmer-Zuordnung zurückgesetzt – bitte Namen neu wählen.');
      } else {
        toast(`☁️ Reisestand automatisch aktualisiert (Rev. ${remoteRev}) ✓`);
      }
    }
  }

  async function pushClientSubmission() {
    const sync = window.ReiseCloudSync;
    const api = window.__ReiseClientApi;
    const bound = sync.getBoundTrip(SCOPE);
    const session = sync.getSession();
    if (!bound?.tripId || !session?.user?.id) {
      throw new Error('Bitte zuerst einer Cloud-Reise beitreten.');
    }
    const me = api.getIdentity();
    if (!me) {
      throw new Error('Bitte zuerst auswählen, welcher Teilnehmer du bist.');
    }

    const sub = typeof api.getPendingSubmission === 'function'
      ? api.getPendingSubmission()
      : {
          unsentCount: 1,
          totalDraftCount: (api.getPendingDraftExpenses() || []).length,
          expenses: api.getPendingDraftExpenses() || [],
          expenseDeletes: [],
          profile: null,
          shopping: null,
          packing: null
        };

    if (sub.totalDraftCount === 0) {
      setStatus('Es liegen keine offenen eigenen Änderungen zum Senden vor.', 'ok');
      toast('Keine offenen Änderungen zum Senden');
      return;
    }

    const enriched = [];
    let uploadedReceipts = 0;

    for (const exp of (sub.expenses || [])) {
      const copy = { ...exp };
      if (copy.receiptId) {
        const rec = await api.getReceipt(copy.receiptId);
        if (rec && rec.dataUrl) {
          const storagePath = `${bound.tripId}/submissions/${session.user.id}/${copy.receiptId}.jpg`;
          await sync.uploadDataUrl(storagePath, rec.dataUrl);
          copy._cloudReceiptPath = storagePath;
          copy.receiptFileName = rec.fileName || `${copy.receiptId}.jpg`;
          copy.receiptOcrText = rec.ocrText || '';
          uploadedReceipts++;
        }
      }
      enriched.push(copy);
    }

    await sync.updateMyParticipantName(bound.tripId, me).catch(() => {});
    await sync.upsertMySubmission({
      tripId: bound.tripId,
      participantName: me,
      payloadJson: {
        submittedAt: new Date().toISOString(),
        participant: me,
        expenses: enriched,
        expenseDeletes: sub.expenseDeletes || [],
        profile: sub.profile || null,
        shopping: sub.shopping || null,
        packing: sub.packing || null
      }
    });
    if (typeof api.markSubmissionSent === 'function') api.markSubmissionSent();
    else api.markDraftExpensesSubmitted();

    const parts = [];
    if (enriched.length > 0) parts.push(`${enriched.length} Ausgabe(n)`);
    if ((sub.expenseDeletes || []).length > 0) parts.push(`${sub.expenseDeletes.length} Löschung(en)`);
    if (sub.profile) parts.push('Profildaten');
    if (sub.shopping) parts.push('Einkaufsliste');
    if (sub.packing) parts.push('Packliste');
    if (uploadedReceipts > 0) parts.push(`${uploadedReceipts} Belegfoto(s)`);
    const summary = parts.length > 0 ? parts.join(', ') : `${sub.totalDraftCount} Änderung(en)`;
    setStatus(`📤 Zuarbeit (${summary}) an den Reiseleiter gesendet ✓`, 'ok');
    toast(`📤 Zuarbeit gesendet (${summary}) ✓`);
  }

  function bindEvents() {
    const sync = window.ReiseCloudSync;
    const on = (id, fn) => {
      const el = document.getElementById(id);
      if (el) el.addEventListener('click', fn);
    };

    const emailEl = document.getElementById('sb-client-email');
    if (emailEl) {
      emailEl.addEventListener('input', () => { uiState.emailInput = emailEl.value; });
    }
    const otpEl = document.getElementById('sb-client-otp');
    if (otpEl) {
      otpEl.addEventListener('input', () => { uiState.otpInput = otpEl.value; });
    }
    const invEl = document.getElementById('sb-client-invite-code');
    if (invEl) {
      invEl.addEventListener('input', () => { uiState.inviteCodeInput = invEl.value; });
    }

    on('sb-client-send-otp', () => {
      const email = (document.getElementById('sb-client-email')?.value || uiState.emailInput || '').trim();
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

    on('sb-client-verify-otp', () => {
      const email = (document.getElementById('sb-client-email')?.value || uiState.emailInput || uiState.otpSentTo || '').trim();
      const code = (document.getElementById('sb-client-otp')?.value || uiState.otpInput || '').trim();
      uiState.emailInput = email;
      uiState.otpInput = code;
      withBusy(async () => {
        await sync.verifyEmailOtp(email, code);
        uiState.otpSentTo = '';
        uiState.otpInput = '';
        savePendingOtpEmail('');
        uiState.myTrips = await sync.listMyTrips().catch(() => []);
        if (window.__ReiseClientApi && typeof window.__ReiseClientApi.refreshRoleAndLockUi === 'function') {
          window.__ReiseClientApi.refreshRoleAndLockUi();
        }
        setStatus('✅ Angemeldet – gib jetzt deinen Einladungscode ein oder wähle eine Reise.', 'ok');
        toast('✅ Angemeldet ✓');
      });
    });

    on('sb-client-join', () => {
      const code = (document.getElementById('sb-client-invite-code')?.value || uiState.inviteCodeInput || '').trim();
      uiState.inviteCodeInput = code;
      withBusy(async () => {
        if (!code) throw new Error('Bitte einen Einladungscode eingeben.');
        const joined = await sync.joinTripByCode(code, '');
        uiState.inviteCodeInput = '';
        uiState.myTrips = await sync.listMyTrips().catch(() => []);
        await pullCloudTrip(joined.trip_id);
      });
    });

    on('sb-client-pull', () => withBusy(async () => {
      const bound = sync.getBoundTrip(SCOPE);
      if (bound?.tripId) await pullCloudTrip(bound.tripId);
    }));

    on('sb-client-push', () => withBusy(pushClientSubmission));

    on('sb-client-refresh-trips', () => withBusy(async () => {
      uiState.myTrips = await sync.listMyTrips().catch(() => []);
      setStatus(`🔄 ${uiState.myTrips.length} Cloud-Reise(n) gefunden.`, 'ok');
    }));

    const sel = document.getElementById('sb-client-trip-select');
    if (sel) {
      sel.addEventListener('change', () => {
        const val = sel.value;
        if (!val) {
          sync.setBoundTrip(SCOPE, null);
          renderCard();
          return;
        }
        withBusy(() => pullCloudTrip(val));
      });
    }

    on('sb-client-logout', () => withBusy(async () => {
      await sync.signOut();
      sync.setBoundTrip(SCOPE, null);
      uiState.myTrips = [];
      if (window.__ReiseClientApi && typeof window.__ReiseClientApi.refreshRoleAndLockUi === 'function') {
        window.__ReiseClientApi.refreshRoleAndLockUi();
      }
      setStatus('Abgemeldet.', 'ok');
    }));

    on('sb-client-delete-account', () => withBusy(async () => {
      if (!confirm('Dein Cloud-Konto und alle eigenen Cloud-Zuarbeiten wirklich unwiderruflich löschen?\n\nDeine lokalen Daten auf diesem Gerät bleiben erhalten.')) return;
      await sync.deleteMyAccount();
      uiState.myTrips = [];
      if (window.__ReiseClientApi && typeof window.__ReiseClientApi.refreshRoleAndLockUi === 'function') {
        window.__ReiseClientApi.refreshRoleAndLockUi();
      }
      setStatus('🗑️ Cloud-Konto und Cloud-Daten gelöscht.', 'ok');
      toast('🗑️ Cloud-Konto gelöscht');
    }));
  }

  window.__ReiseClientCloudUi = {
    pushSubmission: () => withBusy(pushClientSubmission),
    pullTrip: (tripId, opts) => withBusy(() => pullCloudTrip(tripId, opts))
  };

  function boot() {
    renderCard();
    if (window.__ReiseClientApi && typeof window.__ReiseClientApi.refreshRoleAndLockUi === 'function') {
      window.__ReiseClientApi.refreshRoleAndLockUi();
    }
    window.addEventListener('online', () => checkClientCloudStatus({ silent: true }).catch(() => {}));
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') {
        checkClientCloudStatus({ silent: true }).catch(() => {});
      }
    });
    if (window.ReiseCloudSync && window.ReiseCloudSync.isConfigured() && window.ReiseCloudSync.getSession() && navigator.onLine !== false) {
      let pendingPullId = '';
      try {
        pendingPullId = localStorage.getItem('reisecockpit_sb_pending_client_pull_v1') || '';
        if (pendingPullId) localStorage.removeItem('reisecockpit_sb_pending_client_pull_v1');
      } catch (_) {}

      window.ReiseCloudSync.listMyTrips().then(async rows => {
        uiState.myTrips = rows || [];
        if (window.__ReiseClientApi && typeof window.__ReiseClientApi.refreshRoleAndLockUi === 'function') {
          window.__ReiseClientApi.refreshRoleAndLockUi();
        }
        renderCard();
        if (pendingPullId) {
          await withBusy(() => pullCloudTrip(pendingPullId));
          return;
        }
        const bound = window.ReiseCloudSync.getBoundTrip(SCOPE);
        if (!bound?.tripId && uiState.myTrips.length === 1 && uiState.myTrips[0].role === 'member') {
          await withBusy(() => pullCloudTrip(uiState.myTrips[0].trip_id));
          return;
        }
        return checkClientCloudStatus({ silent: true });
      }).catch(() => {});
    }
  }

  if (document.readyState === 'loading') {
    window.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
