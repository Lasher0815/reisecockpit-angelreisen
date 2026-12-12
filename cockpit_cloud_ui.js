// ReiseCockpit Play Store – Cloud-Sync UI für Reiseleiter (Supabase Variante 1A)
(function () {
  'use strict';

  const SCOPE = 'cockpit';
  const PENDING_OTP_KEY = 'reisecockpit_sb_pending_otp_v1';
  const DEBUG_BILLING_KEY = 'reisecockpit_debug_billing_v1';
  const PENDING_PURCHASE_KEY = 'reisecockpit_pending_play_purchase_v1';

  function loadPendingPlayPurchase() {
    try {
      const raw = localStorage.getItem(PENDING_PURCHASE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return parsed && parsed.purchaseToken ? parsed : null;
    } catch (_) {
      return null;
    }
  }

  function savePendingPlayPurchase(purchase) {
    try {
      if (!purchase) localStorage.removeItem(PENDING_PURCHASE_KEY);
      else localStorage.setItem(PENDING_PURCHASE_KEY, JSON.stringify(purchase));
    } catch (_) {}
  }

  function isDebugApk() {
    try {
      return Boolean(window.AndroidBridge && typeof window.AndroidBridge.isDebugBuild === 'function' && window.AndroidBridge.isDebugBuild());
    } catch (_) {
      return false;
    }
  }

  function loadDebugBillingState() {
    if (!isDebugApk()) return { forcePaywall: false, simulatedPro: false };
    try {
      const raw = localStorage.getItem(DEBUG_BILLING_KEY);
      if (!raw) return { forcePaywall: true, simulatedPro: false };
      const parsed = JSON.parse(raw);
      return {
        forcePaywall: parsed.forcePaywall !== false,
        simulatedPro: Boolean(parsed.simulatedPro)
      };
    } catch (_) {
      return { forcePaywall: true, simulatedPro: false };
    }
  }

  function saveDebugBillingState(st) {
    if (!isDebugApk()) return;
    try {
      localStorage.setItem(DEBUG_BILLING_KEY, JSON.stringify({
        forcePaywall: Boolean(st.forcePaywall),
        simulatedPro: Boolean(st.simulatedPro)
      }));
    } catch (_) {}
  }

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
    inviteJoinInput: '',
    lastInvite: null,
    myTrips: [],
    submissions: [],
    members: [],
    invites: [],
    remoteRevision: 0,
    pendingSubsCount: 0,
    lastStatusCheckMs: 0,
    entitlement: {
      paywall_enabled: false,
      product_id: 'leader_pro_lifetime',
      has_leader_pro: false,
      can_use_leader_cloud: true
    },
    playProductPrice: '',
    debugBilling: loadDebugBillingState(),
    statusMsg: initialPendingEmail ? `📧 Anmeldecode wurde an ${initialPendingEmail} gesendet – bitte Code eingeben.` : '',
    statusTone: initialPendingEmail ? 'ok' : ''
  };

  function isPaywallActive() {
    return Boolean(uiState.entitlement?.paywall_enabled || (isDebugApk() && uiState.debugBilling?.forcePaywall));
  }

  function hasLeaderPro() {
    return Boolean(
      uiState.entitlement?.has_leader_pro
      || loadPendingPlayPurchase()
      || (isDebugApk() && uiState.debugBilling?.simulatedPro)
    );
  }

  function canUseLeaderCloud() {
    return !isPaywallActive() || hasLeaderPro();
  }

  function updateProHeaderButton() {
    const proBtn = document.getElementById('header-pro-btn');
    if (!proBtn) return;
    const show = isPaywallActive() && !hasLeaderPro();
    proBtn.classList.toggle('hidden', !show);
  }

  function triggerPlayPurchase() {
    if (window.AndroidBridge && typeof window.AndroidBridge.purchaseLeaderPro === 'function') {
      setStatus('⏳ Öffne Google Play Kauf-Dialog…', 'ok');
      window.AndroidBridge.purchaseLeaderPro();
    } else {
      setStatus('ℹ️ Der Einmalkauf „Reiseleiter Pro“ erfolgt direkt in der Android-App über Google Play.', 'ok');
      toast('ℹ️ Kauf erfolgt in der Android-App über Google Play');
    }
  }

  function triggerPlayRestore() {
    if (window.AndroidBridge && typeof window.AndroidBridge.restoreLeaderProPurchases === 'function') {
      setStatus('🔄 Prüfe bestehende Google-Play-Käufe…', 'ok');
      window.AndroidBridge.restoreLeaderProPurchases();
    } else {
      withBusy(async () => {
        await refreshCloudMeta();
        toast(hasLeaderPro() ? '⭐ Reiseleiter Pro aktiv ✓' : 'Kein Pro-Kauf gefunden');
      });
    }
  }

  function closeProModal() {
    const overlay = document.getElementById('rc-pro-modal');
    if (overlay) overlay.classList.remove('active', 'open');
  }

  function renderProModalContent() {
    let overlay = document.getElementById('rc-pro-modal');
    if (!overlay) {
      overlay = document.createElement('div');
      overlay.id = 'rc-pro-modal';
      overlay.className = 'modal-overlay';
      overlay.addEventListener('click', (e) => {
        if (e.target === overlay) closeProModal();
      });
      document.body.appendChild(overlay);
    }

    const priceLabel = uiState.playProductPrice ? ` – ${esc(uiState.playProductPrice)}` : '';
    const proActive = hasLeaderPro();
    const debugSection = isDebugApk() ? `
      <div style="margin-top:12px; padding:10px; border:1px dashed #f59e0b; border-radius:10px; background:rgba(245,158,11,0.08);">
        <div style="font-size:12px; font-weight:800; margin-bottom:6px;">🧪 Debug-Test (nur in Debug-APK)</div>
        <div class="grid-2">
          <button type="button" class="btn btn-secondary btn-xs" id="rc-pro-modal-debug-buy">
            ${uiState.debugBilling.simulatedPro ? '🔄 Testkauf zurücksetzen' : '🧪 Testkauf simulieren'}
          </button>
          <button type="button" class="btn btn-secondary btn-xs" id="rc-pro-modal-debug-lock">
            ${uiState.debugBilling.forcePaywall ? '🔒 Sperre: AN' : '🔓 Sperre: AUS'}
          </button>
        </div>
      </div>
    ` : '';

    overlay.innerHTML = `
      <div class="modal-box" style="max-width:440px; width:calc(100% - 24px); padding:0; overflow:hidden;">
        <div style="background:linear-gradient(135deg,#0f4c81 0%,#0284c7 65%,#f59e0b 145%); color:#fff; padding:18px 18px 16px; position:relative;">
          <button type="button" id="rc-pro-modal-close" aria-label="Schließen" style="position:absolute; top:12px; right:12px; background:rgba(255,255,255,0.2); border:none; color:#fff; width:30px; height:30px; border-radius:999px; font-size:15px; font-weight:800; cursor:pointer;">✕</button>
          <div style="font-size:12px; font-weight:800; letter-spacing:0.06em; text-transform:uppercase; opacity:0.9;">ReiseCockpit Angelreisen</div>
          <h2 style="margin:4px 0 4px; font-size:21px; font-weight:800; color:#fff;">⭐ Reiseleiter Pro</h2>
          <p style="margin:0; font-size:13.5px; color:rgba(255,255,255,0.92);">Einmal zahlen, dauerhaft nutzen – kein Abo!</p>
        </div>
        <div style="padding:16px 18px 18px;">
          ${proActive ? `
            <div class="rc-cloud-banner" style="margin-bottom:12px;">
              ⭐ <strong>Reiseleiter Pro ist bereits aktiv!</strong> Du kannst den Cloud-Sync und Einladungscodes uneingeschränkt nutzen.
            </div>
          ` : `
            <ul style="list-style:none; margin:0 0 14px; padding:0; display:flex; flex-direction:column; gap:8px; font-size:13.5px;">
              <li>✅ <strong>Cloud-Sync für deine Reisen</strong> – sicher auf EU-Servern in Frankfurt</li>
              <li>✅ <strong>Alle Teilnehmer kostenlos einladen</strong> – Mitreisende zahlen <strong>0 €</strong></li>
              <li>✅ <strong>Belegfotos, PDFs &amp; Zuarbeiten</strong> live mit der Gruppe abgleichen</li>
              <li>✅ <strong>Einmalkauf statt Abo</strong> – keine laufenden Gebühren, jederzeit wiederherstellbar</li>
            </ul>
            <button type="button" id="rc-pro-modal-buy" class="btn btn-primary" style="width:100%; padding:13px 16px; font-size:15px; font-weight:800; background:linear-gradient(135deg,#f59e0b,#d97706); border:none; color:#fff; margin-bottom:8px;">
              ⭐ Jetzt einmalig freischalten${priceLabel}
            </button>
            <div style="display:flex; justify-content:space-between; gap:8px; flex-wrap:wrap; margin-top:4px;">
              <button type="button" id="rc-pro-modal-restore" class="btn btn-secondary btn-xs" style="flex:1;">🔄 Kauf wiederherstellen</button>
              <button type="button" id="rc-pro-modal-later" class="btn btn-secondary btn-xs" style="flex:1;">Weiter kostenlos offline</button>
            </div>
            <p class="muted-xs" style="margin:10px 0 0; text-align:center;">
              Bezahlung sicher über Google Play · Offline-Modus bleibt dauerhaft kostenlos.
            </p>
          `}
          ${debugSection}
        </div>
      </div>
    `;

    overlay.querySelector('#rc-pro-modal-close')?.addEventListener('click', closeProModal);
    overlay.querySelector('#rc-pro-modal-later')?.addEventListener('click', closeProModal);
    overlay.querySelector('#rc-pro-modal-buy')?.addEventListener('click', () => {
      triggerPlayPurchase();
    });
    overlay.querySelector('#rc-pro-modal-restore')?.addEventListener('click', () => {
      triggerPlayRestore();
    });
    overlay.querySelector('#rc-pro-modal-debug-buy')?.addEventListener('click', () => {
      if (!isDebugApk()) return;
      uiState.debugBilling.simulatedPro = !uiState.debugBilling.simulatedPro;
      saveDebugBillingState(uiState.debugBilling);
      renderPanel();
      updateProHeaderButton();
      if (uiState.debugBilling.simulatedPro) {
        closeProModal();
        toast('⭐ Debug-Testkauf erfolgreich – Pro freigeschaltet ✓');
      } else {
        renderProModalContent();
        toast('🔄 Testkauf zurückgesetzt');
      }
    });
    overlay.querySelector('#rc-pro-modal-debug-lock')?.addEventListener('click', () => {
      if (!isDebugApk()) return;
      uiState.debugBilling.forcePaywall = !uiState.debugBilling.forcePaywall;
      saveDebugBillingState(uiState.debugBilling);
      renderPanel();
      updateProHeaderButton();
      renderProModalContent();
      toast(uiState.debugBilling.forcePaywall ? '🔒 Debug-Sperre AN' : '🔓 Debug-Sperre AUS');
    });
  }

  function openProModal() {
    renderProModalContent();
    const overlay = document.getElementById('rc-pro-modal');
    if (overlay) overlay.classList.add('active', 'open');
  }

  function hasUnsavedLocalChanges() {
    const sync = window.ReiseCloudSync;
    const api = window.__ReiseCockpitApi;
    if (!sync || !api || typeof api.getLocalDirtyTs !== 'function') return false;
    const bound = sync.getBoundTrip(SCOPE);
    if (!bound?.tripId) return false;
    const dirtyTs = api.getLocalDirtyTs();
    const syncedTs = bound.syncedAt ? Date.parse(bound.syncedAt) : 0;
    return dirtyTs > 0 && (!syncedTs || dirtyTs > syncedTs + 1500);
  }

  function updateHeaderCloudBadge() {
    const sync = window.ReiseCloudSync;
    const badge = document.getElementById('header-cloud-sync-badge');
    const btn = document.getElementById('header-cloud-sync-btn');
    const tabDot = document.getElementById('rc-tab-sync-dot');
    const hdrDot = document.getElementById('rc-header-sync-dot');
    if (!sync || !sync.isConfigured()) {
      if (btn) btn.classList.add('hidden');
      return;
    }
    if (btn) btn.classList.remove('hidden');
    const session = sync.getSession();
    const bound = sync.getBoundTrip(SCOPE);
    const pendingCnt = Math.max(
      Number(uiState.pendingSubsCount || 0),
      (uiState.submissions || []).filter(s => s.status === 'pending').length
    );
    const hasNewerRemote = Boolean(bound?.tripId && uiState.remoteRevision > Number(bound.revision || 0));
    const dirty = Boolean(session && bound?.tripId && hasUnsavedLocalChanges());

    if (badge) {
      if (pendingCnt > 0) {
        badge.textContent = String(pendingCnt);
        badge.style.background = '#ef4444';
        badge.classList.remove('hidden');
        if (btn) btn.title = `Cloud-Sync: ${pendingCnt} offene Teilnehmer-Zuarbeit(en)`;
      } else if (hasNewerRemote) {
        badge.textContent = '↓';
        badge.style.background = '#f59e0b';
        badge.classList.remove('hidden');
        if (btn) btn.title = `Cloud-Sync: Neuer Stand (Rev. ${uiState.remoteRevision}) verfügbar`;
      } else if (dirty) {
        badge.textContent = '↑';
        badge.style.background = '#0284c7';
        badge.classList.remove('hidden');
        if (btn) btn.title = 'Cloud-Sync: Lokale Änderungen noch nicht in der Cloud gespeichert';
      } else {
        badge.classList.add('hidden');
        if (btn) btn.title = session ? 'Reise-Cloud-Sync (aktuell)' : 'Reise-Cloud-Sync (nicht angemeldet)';
      }
    }
    const dotActive = pendingCnt > 0 || hasNewerRemote || dirty;
    if (tabDot) tabDot.classList.toggle('hidden', !dotActive);
    if (hdrDot) hdrDot.classList.toggle('hidden', !dotActive);
    updateProHeaderButton();
  }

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
      const showPreLoginPro = isPaywallActive() && !hasLeaderPro();
      const pendingPurchase = loadPendingPlayPurchase();
      const preLoginProHtml = pendingPurchase ? `
        <div class="rc-cloud-banner" style="margin-bottom:10px; font-size:12.5px;">
          ⭐ <strong>Reiseleiter Pro gekauft!</strong> Melde dich jetzt unten kurz per E-Mail an – dein Kauf wird automatisch mit deinem Cloud-Konto verknüpft.
        </div>
      ` : (showPreLoginPro ? `
        <div style="border:2px solid #f59e0b; background:rgba(245, 158, 11, 0.10); border-radius:12px; padding:11px 12px; margin-bottom:10px; display:flex; align-items:center; justify-content:space-between; gap:10px; flex-wrap:wrap;">
          <div style="font-size:12.5px; flex:1; min-width:170px;">
            <strong>⭐ Reiseleiter Pro (Einmalkauf)</strong><br>
            <span class="muted-xs">Kein Abo · Alle Teilnehmer treten kostenlos bei.</span>
          </div>
          <button type="button" class="btn btn-primary btn-sm" id="sb-cockpit-open-pro-prelogin" style="background:linear-gradient(135deg,#f59e0b,#d97706); border:none;">⭐ Freischalten${uiState.playProductPrice ? ` (${esc(uiState.playProductPrice)})` : ''}</button>
        </div>
      ` : '');

      root.innerHTML = `
        <div class="section-label">☁️ Reise-Cloud-Sync (Anmeldung)</div>
        <p class="muted-sm mb-sm" style="margin-top:0;">
          Melde dich optional mit deiner E-Mail-Adresse an (Einmalcode per E-Mail, kein Passwort nötig), um diese Reise per Einladungscode mit Teilnehmern zu teilen.
        </p>
        ${statusHtml}
        ${preLoginProHtml}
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
      updateProHeaderButton();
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
            <div style="display:flex; justify-content:space-between; align-items:center; gap:6px; flex-wrap:wrap; font-size:12.5px; padding:4px 0;">
              <span>${m.role === 'leader' ? '👑' : '👤'} ${esc(m.participant_name || (m.role === 'leader' ? 'Reiseleiter' : 'Noch nicht zugeordnet'))} <span class="muted-xs">(${esc(m.role)})</span></span>
              ${m.role === 'member' ? `
                <span style="display:flex; gap:4px;">
                  ${m.participant_name ? `<button type="button" class="btn btn-secondary btn-xs" data-sb-reset-name="${esc(m.user_id)}" ${uiState.busy ? 'disabled' : ''} title="Teilnehmer darf seinen Namen neu wählen">Name freigeben</button>` : ''}
                  <button type="button" class="btn btn-secondary btn-xs" data-sb-kick="${esc(m.user_id)}" ${uiState.busy ? 'disabled' : ''}>Entfernen</button>
                </span>
              ` : ''}
            </div>
          `).join('')}
        </div>
      </details>
    ` : '';

    const activeInvites = (uiState.invites || []).filter(inv => !inv.revoked && (!inv.expires_at || Date.parse(inv.expires_at) > Date.now()));
    const invitesHtml = activeInvites.length > 0 ? `
      <details style="margin-top:8px; border-top:1px dashed var(--border); padding-top:8px;">
        <summary style="cursor:pointer; font-size:13px; font-weight:700;">🔑 Aktive Einladungscodes (${activeInvites.length})</summary>
        <div style="margin-top:6px; display:flex; flex-direction:column; gap:4px;">
          ${activeInvites.map(inv => `
            <div style="display:flex; justify-content:space-between; align-items:center; gap:6px; flex-wrap:wrap; font-size:12.5px; padding:4px 0;">
              <span><code>${esc(inv.code_hint || 'RC-****')}</code> · <span class="muted-xs">${esc(inv.uses || 0)}/${esc(inv.max_uses || 30)} genutzt · bis ${esc(formatTs(inv.expires_at))}</span></span>
              <button type="button" class="btn btn-secondary btn-xs" data-sb-revoke-invite="${esc(inv.id)}" style="color:var(--danger);" ${uiState.busy ? 'disabled' : ''}>Widerrufen</button>
            </div>
          `).join('')}
        </div>
      </details>
    ` : '';

    const dirtyBannerHtml = (bound && hasUnsavedLocalChanges()) ? `
      <div class="rc-cloud-banner warn" style="margin-bottom:8px; font-size:12.5px;">
        ⬆️ <strong>Lokale Änderungen noch nicht in der Cloud:</strong> Tippe auf „In Cloud speichern“, damit Teilnehmer den aktuellen Stand sehen.
      </div>
    ` : '';
    const newerRemoteBannerHtml = (bound && uiState.remoteRevision > Number(bound.revision || 0)) ? `
      <div class="rc-cloud-banner warn" style="margin-bottom:8px; font-size:12.5px;">
        ⬇️ <strong>Neuerer Cloud-Stand verfügbar:</strong> Cloud ist Rev. ${esc(uiState.remoteRevision)} (lokal Rev. ${esc(bound.revision || 1)}).
      </div>
    ` : '';

    const joinByInviteHtml = `
      <details ${!bound ? 'open' : ''} style="margin-top:8px; border-top:1px dashed var(--border); padding-top:8px;">
        <summary style="cursor:pointer; font-size:13px; font-weight:700;">🔗 Einladungscode erhalten? Reise als Teilnehmer beitreten</summary>
        <div style="margin-top:6px;">
          <div style="display:flex; gap:6px;">
            <input type="text" id="sb-cockpit-join-code" class="input-field input-compact" style="flex:1;" placeholder="z. B. RC-7X4K-9M2P" value="${esc(uiState.inviteJoinInput)}" autocomplete="off" autocapitalize="characters" spellcheck="false">
            <button type="button" class="btn btn-primary btn-sm" id="sb-cockpit-join-btn" ${uiState.busy ? 'disabled' : ''}>🔗 Beitreten</button>
          </div>
          <div class="muted-xs" style="margin-top:4px;">Trittst du als Teilnehmer bei, wechselt die App automatisch in den Teilnehmer-Modus.</div>
        </div>
      </details>
    `;

    const proActive = hasLeaderPro();
    const cloudAllowed = canUseLeaderCloud();
    const priceSuffix = uiState.playProductPrice ? ` (${esc(uiState.playProductPrice)})` : '';
    const proBadgeHtml = proActive ? `
      <div class="rc-cloud-banner" style="margin-bottom:8px; font-size:12.5px;">
        ⭐ <strong>Reiseleiter Pro aktiv</strong>${(!uiState.entitlement?.has_leader_pro && isDebugApk() && uiState.debugBilling?.simulatedPro) ? ' <span class="muted-xs">(Debug-Testkauf)</span>' : ' – Cloud-Sync &amp; Einladungscodes dauerhaft freigeschaltet.'}
      </div>
    ` : '';

    const paywallCardHtml = !cloudAllowed ? `
      <div style="border:2px solid #f59e0b; background:rgba(245, 158, 11, 0.10); border-radius:12px; padding:12px; margin-bottom:10px;">
        <div style="font-weight:800; font-size:14px; margin-bottom:4px;">⭐ Reiseleiter Pro (Einmalkauf)</div>
        <p class="muted-xs" style="margin:0 0 8px; line-height:1.45;">
          Offline-Modus, Beispielreise und der Cloud-Beitritt für alle <strong>Teilnehmer</strong> sind kostenlos.<br>
          Für das Speichern deiner Reise in der Cloud und das Erstellen von Einladungscodes wird einmalig <strong>Reiseleiter Pro</strong> benötigt.
        </p>
        <div class="grid-2">
          <button type="button" class="btn btn-primary btn-sm" id="sb-cockpit-buy-pro" ${uiState.busy ? 'disabled' : ''}>⭐ Einmalig freischalten${priceSuffix}</button>
          <button type="button" class="btn btn-secondary btn-sm" id="sb-cockpit-restore-pro" ${uiState.busy ? 'disabled' : ''}>🔄 Kauf wiederherstellen</button>
        </div>
      </div>
    ` : '';

    const debugBillingHtml = isDebugApk() ? `
      <div style="margin-top:10px; border:1px dashed #f59e0b; border-radius:10px; padding:8px 10px; background:rgba(245, 158, 11, 0.06);">
        <div style="font-weight:800; font-size:12px; margin-bottom:6px;">🧪 Debug-Teststeuerung Bezahlschranke (nur in Debug-APK)</div>
        <div class="grid-2">
          <button type="button" class="btn btn-secondary btn-xs" id="sb-debug-toggle-paywall" ${uiState.busy ? 'disabled' : ''}>
            ${uiState.debugBilling.forcePaywall ? '🔒 Sperre: AN (ausschalten)' : '🔓 Sperre: AUS (einschalten)'}
          </button>
          <button type="button" class="btn btn-secondary btn-xs" id="sb-debug-toggle-pro" ${uiState.busy ? 'disabled' : ''}>
            ${uiState.debugBilling.simulatedPro ? '🔄 Testkauf zurücksetzen' : '🧪 Testkauf simulieren'}
          </button>
        </div>
      </div>
    ` : '';

    root.innerHTML = `
      <div class="flex-between mb-xs" style="gap:8px; flex-wrap:wrap;">
        <div class="section-label" style="margin:0;">☁️ Reise-Cloud-Sync</div>
        <span class="muted-xs">Angemeldet: <strong>${esc(session.user.email)}</strong></span>
      </div>
      ${statusHtml}
      ${proBadgeHtml}
      ${paywallCardHtml}
      ${dirtyBannerHtml}
      ${newerRemoteBannerHtml}
      <div class="muted-xs mb-xs">
        ${bound
          ? `Verknüpfte Cloud-Reise: <strong>${esc(bound.tripName || bound.tripId)}</strong> (Rev. ${esc(bound.revision || 1)})`
          : 'Diese Reise ist noch nicht in der Cloud gespeichert.'}
      </div>
      <div class="grid-2 mb-xs">
        <button type="button" class="btn btn-primary btn-sm" id="sb-cockpit-push" ${uiState.busy ? 'disabled' : ''}>${cloudAllowed ? '⬆️ In Cloud speichern' : '⭐ In Cloud speichern (Pro)'}</button>
        <button type="button" class="btn btn-secondary btn-sm" id="sb-cockpit-pull" ${!bound || uiState.busy ? 'disabled' : ''}>⬇️ Aus Cloud laden</button>
      </div>
      <div class="grid-2 mb-xs">
        <button type="button" class="btn btn-settlement btn-sm" id="sb-cockpit-invite" ${!bound || uiState.busy ? 'disabled' : ''}>${cloudAllowed ? '🔑 Einladungscode erstellen' : '⭐ Einladungscode (Pro)'}</button>
        <button type="button" class="btn btn-secondary btn-sm" id="sb-cockpit-check-subs" ${!bound || uiState.busy ? 'disabled' : ''}>📥 Zuarbeiten prüfen</button>
      </div>
      ${inviteBoxHtml}
      ${subsHtml}
      ${tripsSelectHtml}
      ${membersHtml}
      ${invitesHtml}
      ${joinByInviteHtml}
      ${debugBillingHtml}
      <div style="display:flex; gap:8px; flex-wrap:wrap; margin-top:10px; border-top:1px solid var(--border); padding-top:8px;">
        ${bound ? `<button type="button" class="btn btn-secondary btn-xs" id="sb-cockpit-delete-trip" style="color:var(--danger);" ${uiState.busy ? 'disabled' : ''}>🗑️ Reise aus Cloud löschen</button>` : ''}
        <button type="button" class="btn btn-secondary btn-xs" id="sb-cockpit-logout" ${uiState.busy ? 'disabled' : ''}>Abmelden</button>
        <button type="button" class="btn btn-secondary btn-xs" id="sb-cockpit-delete-account" style="color:var(--danger); margin-left:auto;" ${uiState.busy ? 'disabled' : ''}>🗑️ Cloud-Konto löschen</button>
      </div>
    `;
    updateHeaderCloudBadge();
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

  async function syncPendingPlayPurchaseIfSignedIn() {
    const sync = window.ReiseCloudSync;
    const pending = loadPendingPlayPurchase();
    if (!pending || !sync || !sync.getSession() || navigator.onLine === false) return false;
    try {
      await sync.verifyPlayPurchase(pending);
      savePendingPlayPurchase(null);
      return true;
    } catch (_) {
      return false;
    }
  }

  async function refreshCloudMeta() {
    const sync = window.ReiseCloudSync;
    if (!sync || !sync.isConfigured() || !sync.getSession()) return;
    await syncPendingPlayPurchaseIfSignedIn();
    uiState.myTrips = await sync.listMyTrips().catch(() => []);
    const cap = typeof sync.getRoleCapability === 'function' ? sync.getRoleCapability() : { isLeader: false, isMemberOnly: false };
    if (cap.isMemberOnly && !cap.isLeader) {
      try { localStorage.setItem('reisecockpit_play_role_v1', 'client'); } catch (_) {}
      window.location.replace('./client.html');
      return;
    }
    if (typeof sync.getMyEntitlementStatus === 'function') {
      uiState.entitlement = await sync.getMyEntitlementStatus().catch(() => uiState.entitlement);
    }
    const bound = sync.getBoundTrip(SCOPE);
    if (bound && bound.tripId) {
      const matched = uiState.myTrips.find(t => t.trip_id === bound.tripId);
      if (matched) uiState.remoteRevision = Number(matched.revision || 0);
      uiState.submissions = await sync.listSubmissions(bound.tripId).catch(() => []);
      uiState.pendingSubsCount = uiState.submissions.filter(s => s.status === 'pending').length;
      uiState.members = await sync.listMembers(bound.tripId).catch(() => []);
      uiState.invites = await sync.listInvites(bound.tripId).catch(() => []);
    } else {
      uiState.submissions = [];
      uiState.pendingSubsCount = 0;
      uiState.members = [];
      uiState.invites = [];
      uiState.remoteRevision = 0;
    }
    updateHeaderCloudBadge();
    renderPanel();
  }

  async function checkCloudStatusLightweight({ silent = true } = {}) {
    const sync = window.ReiseCloudSync;
    if (!sync || !sync.isConfigured() || !sync.getSession() || navigator.onLine === false) return;
    const bound = sync.getBoundTrip(SCOPE);
    if (!bound?.tripId) return;
    const now = Date.now();
    if (silent && now - uiState.lastStatusCheckMs < 30000) return;
    uiState.lastStatusCheckMs = now;

    const status = await sync.getTripSyncStatus(bound.tripId).catch(() => null);
    if (!status) return;
    const prevPending = uiState.pendingSubsCount;
    uiState.remoteRevision = Number(status.revision || 0);
    uiState.pendingSubsCount = Number(status.pending_submissions_count || 0);
    updateHeaderCloudBadge();
    if (uiState.pendingSubsCount > 0 && uiState.pendingSubsCount > prevPending) {
      toast(`📥 ${uiState.pendingSubsCount} neue Teilnehmer-Zuarbeit(en) eingegangen`);
      await refreshCloudMeta();
    } else if (uiState.remoteRevision > Number(bound.revision || 0)) {
      toast(`⬇️ Neuerer Cloud-Stand (Rev. ${uiState.remoteRevision}) verfügbar`);
      renderPanel();
    }
  }

  async function handlePushTrip() {
    if (!canUseLeaderCloud()) {
      openProModal();
      return;
    }
    const api = window.__ReiseCockpitApi;
    const sync = window.ReiseCloudSync;
    const st = api.exportStateJson();
    const bound = sync.getBoundTrip(SCOPE);

    let tripId = bound?.tripId || '';
    const expectedRev = Number(bound?.revision || 0);
    let nextRev = expectedRev + 1;

    if (!tripId) {
      const created = await sync.createTrip({
        tripName: st.tripName || 'Neue Reise',
        stateJson: st,
        participantName: st.tourLeader || ''
      });
      tripId = created.trip_id;
      nextRev = Number(created.revision || 1);
    } else {
      try {
        const updated = await sync.updateTrip({
          tripId,
          tripName: st.tripName || 'Neue Reise',
          stateJson: st,
          expectedRevision: expectedRev,
          nextRevision: nextRev
        });
        nextRev = Number(updated.revision || nextRev);
      } catch (err) {
        if (err && err.code === 'REVISION_CONFLICT') {
          const remoteRev = Number(err.remoteRevision || nextRev);
          const overwrite = confirm(
            `⚠️ Revisions-Konflikt!\n\nIn der Cloud liegt bereits Revision ${remoteRev} (dein lokaler Stand basiert auf Revision ${expectedRev}).\n\nOK = Cloud-Stand trotzdem mit deinem lokalen Stand überschreiben\nAbbrechen = Vorgang abbrechen, um zuerst „Aus Cloud laden“ auszuführen`
          );
          if (!overwrite) {
            uiState.remoteRevision = remoteRev;
            setStatus(`⚠️ Speichern abgebrochen – Cloud ist bereits auf Rev. ${remoteRev}. Lade ggf. zuerst den Cloud-Stand.`, 'error');
            return;
          }
          const updated = await sync.updateTrip({
            tripId,
            tripName: st.tripName || 'Neue Reise',
            stateJson: st,
            nextRevision: remoteRev + 1,
            force: true
          });
          nextRev = Number(updated.revision || (remoteRev + 1));
        } else {
          throw err;
        }
      }
    }

    // Delta-Upload: nur noch nicht hochgeladene Belegfotos übertragen
    const receiptIds = Array.from(new Set([
      ...(st.expenses || []).map(e => e && e.receiptId),
      ...(st.receiptInbox || []).map(i => i && i.receiptId)
    ].filter(Boolean)));
    const missingReceiptIds = receiptIds.filter(rid => !sync.hasUploadedFile(tripId, `receipts/${rid}.jpg`));
    let uploadedReceipts = 0;
    if (missingReceiptIds.length > 0 && typeof api.exportReceipts === 'function') {
      const recMap = await api.exportReceipts(missingReceiptIds);
      for (const [rid, rec] of Object.entries(recMap || {})) {
        if (rec && rec.dataUrl) {
          const relPath = `receipts/${rid}.jpg`;
          await sync.uploadDataUrl(`${tripId}/${relPath}`, rec.dataUrl);
          sync.markUploadedFile(tripId, relPath);
          uploadedReceipts++;
        }
      }
    }

    // Delta-Upload: nur noch nicht hochgeladene Reiseunterlagen (PDFs/Dokumente) übertragen
    const docIds = Array.from(new Set(
      (st.travelPlan?.documents || []).map(d => d && d.blobId).filter(Boolean)
    ));
    const missingDocIds = docIds.filter(did => !sync.hasUploadedFile(tripId, `docs/${did}.bin`));
    let uploadedDocs = 0;
    if (missingDocIds.length > 0 && typeof api.exportDocuments === 'function') {
      const docMap = await api.exportDocuments(missingDocIds);
      for (const [did, doc] of Object.entries(docMap || {})) {
        if (doc && doc.dataUrl) {
          const relPath = `docs/${did}.bin`;
          await sync.uploadDataUrl(`${tripId}/${relPath}`, doc.dataUrl);
          sync.markUploadedFile(tripId, relPath);
          uploadedDocs++;
        }
      }
    }

    if (typeof api.clearLocalDirtyFlag === 'function') api.clearLocalDirtyFlag();
    uiState.remoteRevision = nextRev;
    sync.setBoundTrip(SCOPE, {
      tripId,
      tripName: st.tripName || 'Neue Reise',
      revision: nextRev,
      syncedAt: new Date().toISOString()
    });
    await refreshCloudMeta();
    const extras = [];
    if (uploadedReceipts > 0) extras.push(`${uploadedReceipts} neue(s) Belegfoto(s)`);
    if (uploadedDocs > 0) extras.push(`${uploadedDocs} neue Unterlage(n)`);
    const extra = extras.length > 0 ? ` inkl. ${extras.join(' & ')}` : '';
    setStatus(`☁️ Reise „${st.tripName || 'Reise'}“ in der Cloud gespeichert (Rev. ${nextRev}${extra}) ✓`, 'ok');
    toast(`☁️ In Cloud gespeichert (Rev. ${nextRev}) ✓`);
  }

  async function pullSpecificTrip(tripId, { skipConfirm = false } = {}) {
    const api = window.__ReiseCockpitApi;
    const sync = window.ReiseCloudSync;
    if (!tripId) return;

    const bound = sync.getBoundTrip(SCOPE);
    if (!skipConfirm) {
      const status = await sync.getTripSyncStatus(tripId).catch(() => null);
      const localRev = Number(bound?.revision || 0);
      const remoteRev = status ? Number(status.revision || 0) : 0;
      const dirtyWarn = hasUnsavedLocalChanges()
        ? '\n⚠️ ACHTUNG: Du hast ungespeicherte lokale Änderungen, die dabei verloren gehen!'
        : '';
      const olderWarn = (remoteRev > 0 && bound?.tripId === tripId && remoteRev <= localRev)
        ? `\nℹ️ Hinweis: Cloud-Stand (Rev. ${remoteRev}) ist nicht neuer als dein lokaler Stand (Rev. ${localRev}).`
        : '';
      const revInfo = remoteRev > 0 ? `\nLokal: Rev. ${localRev} → Cloud: Rev. ${remoteRev}` : '';
      if (!confirm(`Lokalen Stand durch den Cloud-Stand ersetzen?${revInfo}${dirtyWarn}${olderWarn}`)) return;
    }

    const row = await sync.getTrip(tripId);
    const remoteState = row.state_json || {};
    const receiptIds = Array.from(new Set([
      ...(remoteState.expenses || []).map(e => e && e.receiptId),
      ...(remoteState.receiptInbox || []).map(i => i && i.receiptId)
    ].filter(Boolean)));
    for (const rid of receiptIds) {
      const relPath = `receipts/${rid}.jpg`;
      sync.markUploadedFile(row.id, relPath);
      const existing = await api.getReceipt(rid);
      if (!existing) {
        try {
          const dataUrl = await sync.downloadAsDataUrl(`${row.id}/${relPath}`);
          await api.saveReceipt({ id: rid, dataUrl, fileName: `${rid}.jpg`, ocrText: '' });
        } catch (_) {}
      }
    }

    if (typeof api.getDocument === 'function' && typeof api.saveDocument === 'function') {
      const docs = Array.isArray(remoteState.travelPlan?.documents) ? remoteState.travelPlan.documents : [];
      for (const doc of docs) {
        if (!doc || !doc.blobId) continue;
        const relPath = `docs/${doc.blobId}.bin`;
        sync.markUploadedFile(row.id, relPath);
        const existing = await api.getDocument(doc.blobId);
        if (!existing) {
          try {
            const dataUrl = await sync.downloadAsDataUrl(`${row.id}/${relPath}`);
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
    uiState.remoteRevision = Number(row.revision || 1);
    sync.setBoundTrip(SCOPE, {
      tripId: row.id,
      tripName: row.trip_name,
      revision: row.revision,
      syncedAt: new Date().toISOString()
    });
    await refreshCloudMeta();
    setStatus(`⬇️ Cloud-Stand „${row.trip_name}“ (Rev. ${row.revision}) geladen ✓`, 'ok');
    toast(`⬇️ Cloud-Stand geladen ✓`);
  }

  async function handlePullTrip() {
    const sync = window.ReiseCloudSync;
    const bound = sync.getBoundTrip(SCOPE);
    if (!bound?.tripId) return;
    await pullSpecificTrip(bound.tripId, { skipConfirm: false });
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
          const relPath = `receipts/${exp.receiptId}.jpg`;
          await sync.uploadDataUrl(`${bound.tripId}/${relPath}`, dataUrl).then(() => {
            sync.markUploadedFile(bound.tripId, relPath);
          }).catch(() => {});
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
    toast(`✅ Zuarbeit übernommen (${summaryText}) ✓`);
    if (confirm(`✅ Zuarbeit von ${sub.participant_name || 'Teilnehmer'} übernommen (${summaryText}).\n\nAktualisierten Reisestand jetzt direkt in der Cloud speichern, damit alle Teilnehmer ihn sofort sehen?`)) {
      await handlePushTrip();
    } else {
      setStatus(`✅ Zuarbeit von ${sub.participant_name || 'Teilnehmer'} übernommen (${summaryText}) – bitte bald „In Cloud speichern“ tippen.`, 'ok');
    }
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

    on('sb-cockpit-open-pro-prelogin', () => openProModal());
    on('sb-cockpit-buy-pro', () => openProModal());
    on('sb-cockpit-restore-pro', () => triggerPlayRestore());

    on('sb-debug-toggle-paywall', () => {
      if (!isDebugApk()) return;
      uiState.debugBilling.forcePaywall = !uiState.debugBilling.forcePaywall;
      saveDebugBillingState(uiState.debugBilling);
      setStatus(
        uiState.debugBilling.forcePaywall
          ? '🧪 Debug: Bezahlschranke aktiviert.'
          : '🧪 Debug: Bezahlschranke deaktiviert (freier Testmodus).',
        'ok'
      );
      toast(uiState.debugBilling.forcePaywall ? '🔒 Debug-Sperre AN' : '🔓 Debug-Sperre AUS');
    });

    on('sb-debug-toggle-pro', () => {
      if (!isDebugApk()) return;
      uiState.debugBilling.simulatedPro = !uiState.debugBilling.simulatedPro;
      saveDebugBillingState(uiState.debugBilling);
      setStatus(
        uiState.debugBilling.simulatedPro
          ? '🧪 Debug: Einmalkauf „Reiseleiter Pro“ simuliert – Cloud-Sync ist jetzt freigeschaltet ✓'
          : '🧪 Debug: Simulierter Testkauf zurückgesetzt – Bezahlschranke wieder aktiv.',
        'ok'
      );
      toast(uiState.debugBilling.simulatedPro ? '⭐ Debug-Testkauf aktiv ✓' : '🔄 Testkauf zurückgesetzt');
    });

    on('sb-cockpit-push', () => {
      if (!canUseLeaderCloud()) {
        openProModal();
        return;
      }
      withBusy(handlePushTrip);
    });
    on('sb-cockpit-pull', () => withBusy(handlePullTrip));

    on('sb-cockpit-invite', () => {
      if (!canUseLeaderCloud()) {
        openProModal();
        return;
      }
      withBusy(async () => {
        const bound = sync.getBoundTrip(SCOPE);
        if (!bound?.tripId) return;
        uiState.lastInvite = await sync.createInvite(bound.tripId, 72, 30);
        await refreshCloudMeta();
        setStatus('🔑 Einladungscode erstellt – teile ihn mit deinen Teilnehmern.', 'ok');
      });
    });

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
      const text = [
        `Einladung zur Reise „${bound?.tripName || 'ReiseCockpit Angelreisen'}“ (100 % kostenlos für Teilnehmer):`,
        '',
        '1. App öffnen / herunterladen:',
        '• Android (Google Play): https://play.google.com/store/apps/details?id=de.reisecockpit.app',
        '• iPhone / Browser: https://lasher0815.github.io/reisecockpit-angelreisen/?role=client',
        '',
        '2. „Teilnehmer“ wählen & unter Cloud-Sync mit deiner E-Mail anmelden',
        '3. Diesen Einladungscode eingeben:',
        '',
        uiState.lastInvite.code
      ].join('\n');
      if (window.AndroidBridge && typeof window.AndroidBridge.shareSettlement === 'function') {
        window.AndroidBridge.shareSettlement('ReiseCockpit Angelreisen Einladungscode', text);
      } else if (navigator.share) {
        navigator.share({ title: 'ReiseCockpit Angelreisen Einladungscode', text }).catch(() => {});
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
        const prevBound = sync.getBoundTrip(SCOPE);
        if (!val) {
          if (prevBound?.tripId && !confirm('Cloud-Verknüpfung lösen, um die aktuelle lokale Reise als neue Cloud-Reise anzulegen?')) {
            sel.value = prevBound.tripId;
            return;
          }
          sync.setBoundTrip(SCOPE, null);
          withBusy(refreshCloudMeta);
          return;
        }
        const found = uiState.myTrips.find(t => t.trip_id === val);
        const dirtyWarn = hasUnsavedLocalChanges()
          ? '\n⚠️ ACHTUNG: Ungespeicherte lokale Änderungen an deiner aktuellen Reise gehen dabei verloren!'
          : '';
        if (!confirm(`Cloud-Reise „${found?.trip_name || 'Reise'}“ (Rev. ${found?.revision || 1}) jetzt laden und den lokalen Stand ersetzen?${dirtyWarn}`)) {
          sel.value = prevBound?.tripId || '';
          return;
        }
        withBusy(() => pullSpecificTrip(val, { skipConfirm: true }));
      });
    }

    const joinInputEl = document.getElementById('sb-cockpit-join-code');
    if (joinInputEl) {
      joinInputEl.addEventListener('input', () => { uiState.inviteJoinInput = joinInputEl.value; });
    }
    on('sb-cockpit-join-btn', () => {
      const code = (document.getElementById('sb-cockpit-join-code')?.value || uiState.inviteJoinInput || '').trim();
      uiState.inviteJoinInput = code;
      withBusy(async () => {
        if (!code) throw new Error('Bitte einen Einladungscode eingeben.');
        const joined = await sync.joinTripByCode(code, '');
        uiState.inviteJoinInput = '';
        await sync.listMyTrips().catch(() => []);
        if (joined && joined.role !== 'leader') {
          try {
            localStorage.setItem('reisecockpit_sb_pending_client_pull_v1', joined.trip_id);
            const capNow = typeof sync.getRoleCapability === 'function' ? sync.getRoleCapability() : { isLeader: false };
            if (!capNow.isLeader) {
              localStorage.setItem('reisecockpit_play_role_v1', 'client');
            }
          } catch (_) {}
          sync.setBoundTrip('client', {
            tripId: joined.trip_id,
            tripName: joined.trip_name || 'Reise',
            revision: 0,
            role: 'member'
          });
          toast('✅ Beigetreten – wechsle in den Teilnehmer-Modus…');
          window.location.replace('./client.html');
          return;
        }
        if (joined && joined.trip_id) {
          toast('👑 Du bist bereits der Reiseleiter dieser Reise – lade Cloud-Stand…');
          await pullSpecificTrip(joined.trip_id, { skipConfirm: true });
        }
      });
    });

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
        const reason = prompt('Grund für die Ablehnung (optional – wird dem Teilnehmer angezeigt):', '');
        if (reason === null) return;
        await sync.updateSubmissionStatus(btn.getAttribute('data-sb-reject'), 'rejected', String(reason || '').trim() || 'Abgelehnt');
        await refreshCloudMeta();
        toast('Zuarbeit abgelehnt ✓');
      }));
    });
    document.querySelectorAll('[data-sb-reset-name]').forEach(btn => {
      btn.addEventListener('click', () => withBusy(async () => {
        const bound = sync.getBoundTrip(SCOPE);
        if (!bound?.tripId) return;
        if (!confirm('Teilnehmer-Zuordnung freigeben? Der Nutzer kann beim nächsten Abruf seinen Namen neu auswählen.')) return;
        await sync.leaderResetMemberName(bound.tripId, btn.getAttribute('data-sb-reset-name'));
        await refreshCloudMeta();
        toast('Namenszuordnung freigegeben ✓');
      }));
    });
    document.querySelectorAll('[data-sb-revoke-invite]').forEach(btn => {
      btn.addEventListener('click', () => withBusy(async () => {
        if (!confirm('Diesen Einladungscode sofort widerrufen? Neue Beitritte damit sind dann nicht mehr möglich.')) return;
        await sync.revokeInvite(btn.getAttribute('data-sb-revoke-invite'));
        uiState.lastInvite = null;
        await refreshCloudMeta();
        toast('Einladungscode widerrufen ✓');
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

  window.__onPlayBillingEvent = function (rawJson) {
    let ev = null;
    try {
      ev = typeof rawJson === 'string' ? JSON.parse(rawJson) : rawJson;
    } catch (_) {
      return;
    }
    if (!ev || !ev.event) return;
    const sync = window.ReiseCloudSync;

    if (ev.event === 'product') {
      uiState.playProductPrice = String(ev.formattedPrice || '');
      renderPanel();
      return;
    }
    if (ev.event === 'cancelled') {
      setStatus('Kauf abgebrochen.', 'ok');
      return;
    }
    if (ev.event === 'pending') {
      setStatus(`⏳ ${ev.message || 'Zahlung wird verarbeitet…'}`, 'ok');
      toast('⏳ Zahlung ausstehend…');
      return;
    }
    if (ev.event === 'error') {
      const msg = String(ev.message || 'Kauf konnte nicht durchgeführt werden.');
      setStatus(`Fehler: ${msg}`, 'error');
      toast(`❌ ${msg}`);
      return;
    }
    if (ev.event === 'restored' && !ev.found) {
      setStatus('ℹ️ Für dieses Google-Play-Konto wurde kein früherer Pro-Kauf gefunden.', 'ok');
      toast('Kein früherer Kauf gefunden');
      return;
    }
    if ((ev.event === 'purchased' || (ev.event === 'restored' && ev.found)) && ev.purchaseToken) {
      const purchaseObj = {
        productId: ev.productId || 'leader_pro_lifetime',
        purchaseToken: ev.purchaseToken,
        orderId: ev.orderId || ''
      };
      if (!sync.getSession()) {
        // Kauf VOR E-Mail-Anmeldung: sicher zwischenspeichern & nach Login automatisch verknüpfen
        savePendingPlayPurchase(purchaseObj);
        closeProModal();
        renderPanel();
        updateProHeaderButton();
        setStatus('⭐ Reiseleiter Pro gekauft! Melde dich jetzt unten per E-Mail an – dein Kauf wird automatisch mit deinem Cloud-Konto verknüpft.', 'ok');
        toast('⭐ Reiseleiter Pro gekauft ✓');
        return;
      }
      withBusy(async () => {
        await sync.verifyPlayPurchase(purchaseObj);
        savePendingPlayPurchase(null);
        await refreshCloudMeta();
        closeProModal();
        setStatus('⭐ Reiseleiter Pro erfolgreich freigeschaltet! Du kannst jetzt Reisen in der Cloud speichern & teilen.', 'ok');
        toast('⭐ Reiseleiter Pro freigeschaltet ✓');
      });
    }
  };

  window.__ReiseCockpitCloudUi = {
    openProModal,
    closeProModal
  };

  function boot() {
    const sync = window.ReiseCloudSync;
    if (sync && sync.getSession()) {
      const cap = typeof sync.getRoleCapability === 'function' ? sync.getRoleCapability() : { isLeader: false, isMemberOnly: false };
      if (cap.isMemberOnly && !cap.isLeader) {
        try { localStorage.setItem('reisecockpit_play_role_v1', 'client'); } catch (_) {}
        window.location.replace('./client.html');
        return;
      }
    }
    if (window.AndroidBridge && typeof window.AndroidBridge.queryLeaderProProduct === 'function') {
      try { window.AndroidBridge.queryLeaderProProduct(); } catch (_) {}
    }
    renderPanel();
    updateHeaderCloudBadge();
    window.addEventListener('rc-state-saved', () => updateHeaderCloudBadge());
    window.addEventListener('online', () => checkCloudStatusLightweight({ silent: true }).catch(() => {}));
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') {
        checkCloudStatusLightweight({ silent: true }).catch(() => {});
      }
    });
    if (sync && sync.isConfigured() && sync.getSession() && navigator.onLine !== false) {
      refreshCloudMeta().then(() => checkCloudStatusLightweight({ silent: true })).catch(() => {});
    }
  }

  if (document.readyState === 'loading') {
    window.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
