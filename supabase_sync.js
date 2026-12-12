// ReiseCockpit Play Store – Lokaler Supabase REST Sync Client (Variante 1A)
// 100 % lokales JavaScript (pure fetch(), keine externen CDN-Skripte)
(function (global) {
  'use strict';

  const SESSION_KEY = 'reisecockpit_sb_session_v1';
  const BOUND_PREFIX = 'reisecockpit_sb_trip_v1_';
  const ROLE_LOCK_KEY = 'reisecockpit_sb_role_lock_v1';
  const UPLOADED_FILES_KEY = 'reisecockpit_sb_uploaded_files_v1';
  const STORAGE_BUCKET = 'trip-files';

  function getConfig() {
    const raw = (global.REISECOCKPIT_SUPABASE_CONFIG && typeof global.REISECOCKPIT_SUPABASE_CONFIG === 'object')
      ? global.REISECOCKPIT_SUPABASE_CONFIG
      : {};
    const url = String(raw.url || '').trim().replace(/\/+$/, '');
    const anonKey = String(raw.anonKey || '').trim();
    return { url, anonKey };
  }

  function isConfigured() {
    const cfg = getConfig();
    return Boolean(cfg.url && cfg.anonKey && /^https:\/\//i.test(cfg.url));
  }

  function loadSession() {
    try {
      const raw = localStorage.getItem(SESSION_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || !parsed.access_token || !parsed.user) return null;
      return parsed;
    } catch (_) {
      return null;
    }
  }

  function saveSession(session) {
    try {
      if (!session) {
        localStorage.removeItem(SESSION_KEY);
        return;
      }
      const expiresIn = Number(session.expires_in || 3600);
      const expiresAt = session.expires_at
        ? Number(session.expires_at)
        : Math.floor(Date.now() / 1000) + expiresIn;
      const normalized = {
        access_token: session.access_token,
        refresh_token: session.refresh_token || '',
        expires_at: expiresAt,
        user: {
          id: session.user?.id || '',
          email: session.user?.email || ''
        }
      };
      localStorage.setItem(SESSION_KEY, JSON.stringify(normalized));
    } catch (_) {}
  }

  function getBoundTrip(scope) {
    try {
      const raw = localStorage.getItem(BOUND_PREFIX + scope);
      return raw ? JSON.parse(raw) : null;
    } catch (_) {
      return null;
    }
  }

  function setBoundTrip(scope, meta) {
    try {
      if (!meta) localStorage.removeItem(BOUND_PREFIX + scope);
      else localStorage.setItem(BOUND_PREFIX + scope, JSON.stringify(meta));
    } catch (_) {}
  }

  function getRoleCapability() {
    try {
      const raw = localStorage.getItem(ROLE_LOCK_KEY);
      if (!raw) return { isLeader: false, isMemberOnly: false };
      const parsed = JSON.parse(raw);
      return {
        isLeader: Boolean(parsed?.isLeader),
        isMemberOnly: Boolean(parsed?.isMemberOnly)
      };
    } catch (_) {
      return { isLeader: false, isMemberOnly: false };
    }
  }

  function saveRoleCapability(cap) {
    try {
      if (!cap) localStorage.removeItem(ROLE_LOCK_KEY);
      else localStorage.setItem(ROLE_LOCK_KEY, JSON.stringify({
        isLeader: Boolean(cap.isLeader),
        isMemberOnly: Boolean(cap.isMemberOnly)
      }));
    } catch (_) {}
  }

  function syncRoleCapabilityFromTrips(trips) {
    const list = Array.isArray(trips) ? trips : [];
    const hasLeader = list.some(t => t && t.role === 'leader');
    const hasMember = list.some(t => t && t.role === 'member');
    saveRoleCapability({ isLeader: hasLeader, isMemberOnly: !hasLeader && hasMember });
  }

  function loadUploadedFilesMap() {
    try {
      const raw = localStorage.getItem(UPLOADED_FILES_KEY);
      const parsed = raw ? JSON.parse(raw) : {};
      return (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) ? parsed : {};
    } catch (_) {
      return {};
    }
  }

  function hasUploadedFile(tripId, relPath) {
    if (!tripId || !relPath) return false;
    const map = loadUploadedFilesMap();
    const list = map[tripId];
    return Array.isArray(list) && list.includes(relPath);
  }

  function markUploadedFile(tripId, relPath) {
    if (!tripId || !relPath) return;
    try {
      const map = loadUploadedFilesMap();
      const set = new Set(Array.isArray(map[tripId]) ? map[tripId] : []);
      set.add(relPath);
      map[tripId] = Array.from(set);
      localStorage.setItem(UPLOADED_FILES_KEY, JSON.stringify(map));
    } catch (_) {}
  }

  function clearUploadedFiles(tripId) {
    try {
      if (!tripId) {
        localStorage.removeItem(UPLOADED_FILES_KEY);
        return;
      }
      const map = loadUploadedFilesMap();
      delete map[tripId];
      localStorage.setItem(UPLOADED_FILES_KEY, JSON.stringify(map));
    } catch (_) {}
  }

  function assertOnlineAndConfigured() {
    if (!isConfigured()) {
      throw new Error('Cloud-Sync ist in dieser App-Version noch nicht mit einem Supabase-Projekt verbunden (web/supabase_config.js).');
    }
    if (navigator.onLine === false) {
      throw new Error('Keine Internetverbindung. Deine Daten bleiben lokal gespeichert – synchronisiere einfach später.');
    }
  }

  async function parseErrorMessage(res) {
    try {
      const text = await res.text();
      if (!text) return `HTTP ${res.status}`;
      try {
        const j = JSON.parse(text);
        return j.msg || j.error_description || j.message || j.error || j.hint || `HTTP ${res.status}`;
      } catch (_) {
        return text.slice(0, 220);
      }
    } catch (_) {
      return `HTTP ${res.status}`;
    }
  }

  async function refreshSessionIfNeeded() {
    const sess = loadSession();
    if (!sess) return null;
    const nowSec = Math.floor(Date.now() / 1000);
    if (sess.expires_at && (sess.expires_at - nowSec) > 90) {
      return sess;
    }
    if (!sess.refresh_token) return sess;

    const cfg = getConfig();
    const res = await fetch(`${cfg.url}/auth/v1/token?grant_type=refresh_token`, {
      method: 'POST',
      headers: {
        apikey: cfg.anonKey,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ refresh_token: sess.refresh_token })
    });
    if (!res.ok) {
      saveSession(null);
      throw new Error('Sitzung abgelaufen – bitte erneut per E-Mail-Code anmelden.');
    }
    const data = await res.json();
    saveSession(data);
    return loadSession();
  }

  async function authedFetch(path, options = {}) {
    assertOnlineAndConfigured();
    const cfg = getConfig();
    const sess = await refreshSessionIfNeeded();
    if (!sess || !sess.access_token) {
      throw new Error('Bitte zuerst mit deiner E-Mail-Adresse anmelden.');
    }
    const headers = Object.assign(
      {
        apikey: cfg.anonKey,
        Authorization: `Bearer ${sess.access_token}`
      },
      options.headers || {}
    );
    const res = await fetch(`${cfg.url}${path}`, Object.assign({}, options, { headers, cache: 'no-store' }));
    if (!res.ok) {
      const msg = await parseErrorMessage(res);
      throw new Error(msg);
    }
    return res;
  }

  // --- Auth (E-Mail + 6-stelliger Einmalcode) ---

  async function requestEmailOtp(email) {
    assertOnlineAndConfigured();
    const clean = String(email || '').trim().toLowerCase();
    if (!clean || !clean.includes('@')) {
      throw new Error('Bitte eine gültige E-Mail-Adresse eingeben.');
    }
    const cfg = getConfig();
    const res = await fetch(`${cfg.url}/auth/v1/otp`, {
      method: 'POST',
      headers: {
        apikey: cfg.anonKey,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ email: clean, create_user: true })
    });
    if (!res.ok) {
      throw new Error(await parseErrorMessage(res));
    }
    return { email: clean };
  }

  async function verifyEmailOtp(email, code) {
    assertOnlineAndConfigured();
    const cleanEmail = String(email || '').trim().toLowerCase();
    const cleanCode = String(code || '').replace(/\s+/g, '').trim();
    if (!cleanEmail || !cleanCode) {
      throw new Error('Bitte E-Mail-Adresse und den Anmeldecode aus der E-Mail eingeben.');
    }
    const cfg = getConfig();
    const typesToTry = ['email', 'signup', 'magiclink'];
    let lastError = 'Anmeldung fehlgeschlagen – bitte neuen Code anfordern.';

    for (const otpType of typesToTry) {
      const res = await fetch(`${cfg.url}/auth/v1/verify`, {
        method: 'POST',
        headers: {
          apikey: cfg.anonKey,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          email: cleanEmail,
          token: cleanCode,
          type: otpType
        })
      });
      if (res.ok) {
        const data = await res.json();
        if (data && data.access_token) {
          saveSession(data);
          return loadSession();
        }
      } else {
        lastError = await parseErrorMessage(res);
      }
    }
    throw new Error(lastError);
  }

  async function signOut() {
    const sess = loadSession();
    try {
      if (sess && isConfigured() && navigator.onLine !== false) {
        const cfg = getConfig();
        await fetch(`${cfg.url}/auth/v1/logout`, {
          method: 'POST',
          headers: {
            apikey: cfg.anonKey,
            Authorization: `Bearer ${sess.access_token}`
          }
        }).catch(() => {});
      }
    } finally {
      saveSession(null);
      saveRoleCapability(null);
    }
  }

  async function deleteMyAccount() {
    const res = await authedFetch('/functions/v1/delete-account', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}'
    });
    const data = await res.json().catch(() => ({ deleted: true }));
    saveSession(null);
    saveRoleCapability(null);
    clearUploadedFiles(null);
    setBoundTrip('cockpit', null);
    setBoundTrip('client', null);
    return data;
  }

  // --- Trips & RPCs ---

  async function listMyTrips() {
    const res = await authedFetch('/rest/v1/rpc/list_my_trips', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}'
    });
    const rows = await res.json();
    const list = Array.isArray(rows) ? rows : [];
    syncRoleCapabilityFromTrips(list);
    return list;
  }

  async function createTrip({ tripName, stateJson, participantName }) {
    const res = await authedFetch('/rest/v1/rpc/create_trip_with_leader', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        p_trip_name: String(tripName || 'Neue Reise'),
        p_state_json: stateJson || {},
        p_participant_name: String(participantName || '')
      })
    });
    saveRoleCapability({ isLeader: true, isMemberOnly: false });
    return await res.json();
  }

  async function updateTrip({ tripId, tripName, stateJson, expectedRevision, nextRevision, force }) {
    const useLock = Number(expectedRevision || 0) > 0 && !force;
    const query = useLock
      ? `/rest/v1/trips?id=eq.${encodeURIComponent(tripId)}&revision=eq.${Number(expectedRevision)}`
      : `/rest/v1/trips?id=eq.${encodeURIComponent(tripId)}`;
    const res = await authedFetch(query, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Prefer: 'return=representation'
      },
      body: JSON.stringify({
        trip_name: String(tripName || 'Neue Reise'),
        state_json: stateJson || {},
        revision: Number(nextRevision || 1),
        updated_at: new Date().toISOString()
      })
    });
    const rows = await res.json();
    if (!Array.isArray(rows) || rows.length === 0) {
      if (useLock) {
        const status = await getTripSyncStatus(tripId).catch(() => null);
        if (status && Number(status.revision) !== Number(expectedRevision)) {
          const err = new Error(
            `Revisions-Konflikt: In der Cloud liegt bereits Revision ${status.revision} (lokal basiert auf Revision ${expectedRevision}).`
          );
          err.code = 'REVISION_CONFLICT';
          err.remoteRevision = Number(status.revision);
          throw err;
        }
      }
      throw new Error('Reise konnte nicht aktualisiert werden (fehlende Reiseleiter-Rechte oder gelöscht).');
    }
    return rows[0];
  }

  async function getTrip(tripId) {
    try {
      const res = await authedFetch('/rest/v1/rpc/get_trip_for_member', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ p_trip_id: tripId })
      });
      const row = await res.json();
      if (!row || !row.id) {
        throw new Error('Reise in der Cloud nicht gefunden oder kein Zugriff mehr.');
      }
      return row;
    } catch (rpcErr) {
      // Fallback falls die neue SQL-Funktion get_trip_for_member noch nicht eingespielt wurde
      const msg = String(rpcErr?.message || '');
      if (!msg.includes('get_trip_for_member') && !msg.includes('404')) {
        throw rpcErr;
      }
      const res = await authedFetch(
        `/rest/v1/trips?id=eq.${encodeURIComponent(tripId)}&select=id,trip_name,state_json,revision,updated_at,leader_user_id`,
        { method: 'GET' }
      );
      const rows = await res.json();
      if (!Array.isArray(rows) || rows.length === 0) {
        throw new Error('Reise in der Cloud nicht gefunden oder kein Zugriff mehr.');
      }
      return rows[0];
    }
  }

  async function getTripSyncStatus(tripId) {
    const res = await authedFetch('/rest/v1/rpc/get_trip_sync_status', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_trip_id: tripId })
    });
    return await res.json();
  }

  async function getMyEntitlementStatus() {
    try {
      const res = await authedFetch('/rest/v1/rpc/get_my_entitlement_status', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{}'
      });
      const data = await res.json();
      if (data && typeof data === 'object') return data;
    } catch (err) {
      const msg = String(err?.message || '');
      if (!msg.includes('get_my_entitlement_status') && !msg.includes('404')) {
        throw err;
      }
    }
    return {
      paywall_enabled: false,
      product_id: 'leader_pro_lifetime',
      has_leader_pro: false,
      can_use_leader_cloud: true,
      plan: null,
      purchased_at: null
    };
  }

  async function verifyPlayPurchase({ productId, purchaseToken, orderId }) {
    const res = await authedFetch('/functions/v1/verify-play-purchase', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        productId: String(productId || 'leader_pro_lifetime'),
        purchaseToken: String(purchaseToken || ''),
        orderId: String(orderId || '')
      })
    });
    return await res.json();
  }

  async function listStorageFolder(prefix) {
    const res = await authedFetch(`/storage/v1/object/list/${STORAGE_BUCKET}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prefix: String(prefix || ''), limit: 1000, offset: 0 })
    });
    const rows = await res.json();
    return Array.isArray(rows) ? rows : [];
  }

  async function removeStoragePaths(paths) {
    const clean = (Array.isArray(paths) ? paths : []).filter(Boolean);
    if (clean.length === 0) return;
    await authedFetch(`/storage/v1/object/${STORAGE_BUCKET}`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prefixes: clean })
    });
  }

  async function cleanupTripStorage(tripId) {
    const cleanFolder = async (folder) => {
      const files = await listStorageFolder(folder).catch(() => []);
      const paths = files
        .filter(f => f && f.name && f.id !== null)
        .map(f => `${folder}/${f.name}`);
      if (paths.length > 0) {
        await removeStoragePaths(paths).catch(() => {});
      }
    };
    await cleanFolder(`${tripId}/receipts`);
    await cleanFolder(`${tripId}/docs`);
    const subFolders = await listStorageFolder(`${tripId}/submissions`).catch(() => []);
    for (const folder of subFolders) {
      if (folder && folder.name) {
        await cleanFolder(`${tripId}/submissions/${folder.name}`);
      }
    }
  }

  async function deleteTrip(tripId) {
    await cleanupTripStorage(tripId).catch(() => {});
    await authedFetch(`/rest/v1/trips?id=eq.${encodeURIComponent(tripId)}`, {
      method: 'DELETE'
    });
    clearUploadedFiles(tripId);
  }

  // --- Einladungen & Mitglieder ---

  async function createInvite(tripId, expiresHours, maxUses) {
    const res = await authedFetch('/rest/v1/rpc/create_trip_invite', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        p_trip_id: tripId,
        p_expires_hours: Number(expiresHours || 72),
        p_max_uses: Number(maxUses || 30)
      })
    });
    return await res.json();
  }

  async function listInvites(tripId) {
    const res = await authedFetch(
      `/rest/v1/trip_invites?trip_id=eq.${encodeURIComponent(tripId)}&order=created_at.desc&select=id,code_hint,expires_at,max_uses,uses,revoked,created_at`,
      { method: 'GET' }
    );
    return await res.json();
  }

  async function revokeInvite(inviteId) {
    await authedFetch(`/rest/v1/trip_invites?id=eq.${encodeURIComponent(inviteId)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ revoked: true })
    });
  }

  async function joinTripByCode(code, participantName) {
    const res = await authedFetch('/rest/v1/rpc/join_trip_by_code', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        p_code: String(code || '').trim(),
        p_participant_name: String(participantName || '').trim()
      })
    });
    const data = await res.json();
    const curCap = getRoleCapability();
    if (data && data.role === 'leader') {
      saveRoleCapability({ isLeader: true, isMemberOnly: false });
    } else if (!curCap.isLeader) {
      saveRoleCapability({ isLeader: false, isMemberOnly: true });
    }
    return data;
  }

  async function updateMyParticipantName(tripId, participantName) {
    await authedFetch('/rest/v1/rpc/update_my_participant_name', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        p_trip_id: tripId,
        p_participant_name: String(participantName || '').trim()
      })
    });
  }

  async function claimMyParticipantName(tripId, participantName) {
    try {
      const res = await authedFetch('/rest/v1/rpc/claim_my_participant_name', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          p_trip_id: tripId,
          p_participant_name: String(participantName || '').trim()
        })
      });
      return await res.json();
    } catch (err) {
      const msg = String(err?.message || '');
      if (msg.includes('claim_my_participant_name') || msg.includes('404')) {
        await updateMyParticipantName(tripId, participantName);
        return { participant_name: String(participantName || '').trim() };
      }
      throw err;
    }
  }

  async function leaderResetMemberName(tripId, userId) {
    await authedFetch('/rest/v1/rpc/leader_reset_member_name', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        p_trip_id: tripId,
        p_user_id: userId
      })
    });
  }

  async function listMembers(tripId) {
    const res = await authedFetch(
      `/rest/v1/trip_members?trip_id=eq.${encodeURIComponent(tripId)}&order=joined_at.asc&select=trip_id,user_id,role,participant_name,joined_at,last_seen_at`,
      { method: 'GET' }
    );
    return await res.json();
  }

  async function removeMember(tripId, userId) {
    await authedFetch(
      `/rest/v1/trip_members?trip_id=eq.${encodeURIComponent(tripId)}&user_id=eq.${encodeURIComponent(userId)}`,
      { method: 'DELETE' }
    );
  }

  // --- Zuarbeits-Postfach (Teilnehmer -> Reiseleiter) ---

  async function upsertMySubmission({ tripId, participantName, payloadJson }) {
    const sess = await refreshSessionIfNeeded();
    if (!sess || !sess.user?.id) {
      throw new Error('Bitte zuerst anmelden.');
    }
    const res = await authedFetch('/rest/v1/trip_submissions?on_conflict=trip_id,user_id', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Prefer: 'resolution=merge-duplicates,return=representation'
      },
      body: JSON.stringify({
        trip_id: tripId,
        user_id: sess.user.id,
        participant_name: String(participantName || ''),
        payload_json: payloadJson || {},
        status: 'pending',
        updated_at: new Date().toISOString()
      })
    });
    const rows = await res.json();
    return Array.isArray(rows) ? rows[0] : rows;
  }

  async function listSubmissions(tripId) {
    const res = await authedFetch(
      `/rest/v1/trip_submissions?trip_id=eq.${encodeURIComponent(tripId)}&order=updated_at.desc&select=id,trip_id,user_id,participant_name,payload_json,status,review_note,updated_at`,
      { method: 'GET' }
    );
    return await res.json();
  }

  async function updateSubmissionStatus(submissionId, status, reviewNote) {
    await authedFetch(`/rest/v1/trip_submissions?id=eq.${encodeURIComponent(submissionId)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        status,
        review_note: String(reviewNote || ''),
        updated_at: new Date().toISOString()
      })
    });
  }

  async function deleteSubmission(submissionId) {
    await authedFetch(`/rest/v1/trip_submissions?id=eq.${encodeURIComponent(submissionId)}`, {
      method: 'DELETE'
    });
  }

  // --- Privater Dateispeicher (Belegfotos & PDFs) ---

  function dataUrlToBlob(dataUrl) {
    const raw = String(dataUrl || '');
    const comma = raw.indexOf(',');
    if (comma === -1) throw new Error('Ungültige Data-URL');
    const meta = raw.slice(0, comma);
    const mimeMatch = meta.match(/^data:([^;]+);base64$/i);
    const mime = mimeMatch ? mimeMatch[1] : 'application/octet-stream';
    const binary = atob(raw.slice(comma + 1));
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return { blob: new Blob([bytes], { type: mime }), mime };
  }

  function blobToDataUrl(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('Datei konnte nicht gelesen werden'));
      reader.readAsDataURL(blob);
    });
  }

  async function uploadDataUrl(storagePath, dataUrl) {
    const { blob, mime } = dataUrlToBlob(dataUrl);
    const encodedPath = storagePath.split('/').map(encodeURIComponent).join('/');
    await authedFetch(`/storage/v1/object/${STORAGE_BUCKET}/${encodedPath}`, {
      method: 'POST',
      headers: {
        'Content-Type': mime,
        'x-upsert': 'true'
      },
      body: blob
    });
    return storagePath;
  }

  async function downloadAsDataUrl(storagePath) {
    const encodedPath = storagePath.split('/').map(encodeURIComponent).join('/');
    const res = await authedFetch(`/storage/v1/object/authenticated/${STORAGE_BUCKET}/${encodedPath}`, {
      method: 'GET'
    });
    const blob = await res.blob();
    return await blobToDataUrl(blob);
  }

  global.ReiseCloudSync = {
    getConfig,
    isConfigured,
    getSession: loadSession,
    getBoundTrip,
    setBoundTrip,
    getRoleCapability,
    saveRoleCapability,
    hasUploadedFile,
    markUploadedFile,
    clearUploadedFiles,
    requestEmailOtp,
    verifyEmailOtp,
    signOut,
    deleteMyAccount,
    listMyTrips,
    createTrip,
    updateTrip,
    getTrip,
    getTripSyncStatus,
    getMyEntitlementStatus,
    verifyPlayPurchase,
    deleteTrip,
    createInvite,
    listInvites,
    revokeInvite,
    joinTripByCode,
    updateMyParticipantName,
    claimMyParticipantName,
    leaderResetMemberName,
    listMembers,
    removeMember,
    upsertMySubmission,
    listSubmissions,
    updateSubmissionStatus,
    deleteSubmission,
    uploadDataUrl,
    downloadAsDataUrl
  };
})(window);
