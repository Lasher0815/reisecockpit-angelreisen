/* =========================================================================
 * ReiseCockpit Angelreisen – Zentrale i18n-Engine (DE Standard, EN, IT, PL)
 * =========================================================================
 * - 100 % offline-fähig, 0 externe Abhängigkeiten
 * - Speichert gewählte Sprache in localStorage ('reisecockpit_lang_v1')
 * - Bewahrt Nutzereingaben, Namen, IDs & Cloud-Daten 100 % unverändert
 * - Stellt beim Zurückwechseln auf Deutsch alle Originaltexte verlustfrei wieder her
 * ========================================================================= */
(function () {
  'use strict';

  const STORAGE_KEY = 'reisecockpit_lang_v1';
  const SUPPORTED = ['de', 'en', 'it', 'pl'];
  const LANG_META = {
    de: { code: 'DE', flag: '🇩🇪', native: 'Deutsch', hint: 'Standard' },
    en: { code: 'EN', flag: '🇬🇧', native: 'English', hint: 'English' },
    it: { code: 'IT', flag: '🇮🇹', native: 'Italiano', hint: 'Italiano' },
    pl: { code: 'PL', flag: '🇵🇱', native: 'Polski', hint: 'Polski' }
  };

  const MODAL_TITLES = {
    de: { title: '🌐 Sprache wählen', sub: 'Gilt sofort für alle Ansichten dieser App.', close: 'Schließen', active: 'Aktiv' },
    en: { title: '🌐 Choose language', sub: 'Applies immediately across the entire app.', close: 'Close', active: 'Active' },
    it: { title: '🌐 Scegli lingua', sub: 'Si applica subito a tutta l’app.', close: 'Chiudi', active: 'Attiva' },
    pl: { title: '🌐 Wybierz język', sub: 'Działa natychmiast w całej aplikacji.', close: 'Zamknij', active: 'Aktywny' }
  };

  const DICTS = (window.RC_I18N_DICTS = window.RC_I18N_DICTS || {});
  const BUILTIN_EXTRAS = {
    en: {
      'Sprache': 'Language',
      'Sprache wählen': 'Choose language',
      'Sprache wählen (DE / EN / IT / PL)': 'Choose language (DE / EN / IT / PL)',
      'Du wirst automatisch zur kostenlosen': 'You will be redirected automatically to the free',
      'Teilnehmer-App': 'Participant App',
      'Teilnehmer-App öffnen': 'Open Participant App',
      'Reiseleiter-Cockpit exklusiv in der Android-App im': 'Trip Leader Cockpit exclusively in the Android app on',
      'Reiseleiter-Cockpit ist nur in der Android-App verfügbar.': 'Trip Leader Cockpit is only available in the Android app.'
    },
    it: {
      'Sprache': 'Lingua',
      'Sprache wählen': 'Scegli lingua',
      'Sprache wählen (DE / EN / IT / PL)': 'Scegli lingua (DE / EN / IT / PL)',
      'Du wirst automatisch zur kostenlosen': 'Verrai reindirizzato automaticamente all’app gratuita',
      'Teilnehmer-App': 'App Partecipanti',
      'Teilnehmer-App öffnen': 'Apri App Partecipanti',
      'Reiseleiter-Cockpit exklusiv in der Android-App im': 'Cockpit Capogruppo in esclusiva nell’app Android su',
      'Reiseleiter-Cockpit ist nur in der Android-App verfügbar.': 'Il Cockpit Capogruppo è disponibile solo nell’app Android.'
    },
    pl: {
      'Sprache': 'Język',
      'Sprache wählen': 'Wybierz język',
      'Sprache wählen (DE / EN / IT / PL)': 'Wybierz język (DE / EN / IT / PL)',
      'Du wirst automatisch zur kostenlosen': 'Zostaniesz automatycznie przekierowany do darmowej',
      'Teilnehmer-App': 'Aplikacji Uczestnika',
      'Teilnehmer-App öffnen': 'Otwórz Aplikację Uczestnika',
      'Reiseleiter-Cockpit exklusiv in der Android-App im': 'Kokpit Organizatora wyłącznie w aplikacji Android w',
      'Reiseleiter-Cockpit ist nur in der Android-App verfügbar.': 'Kokpit Organizatora jest dostępny tylko w aplikacji Android.'
    }
  };
  Object.keys(BUILTIN_EXTRAS).forEach((l) => {
    DICTS[l] = Object.assign({}, BUILTIN_EXTRAS[l], DICTS[l] || {});
  });

  // Dynamische Muster für Template-Strings (Cloud-Sync, Zähler, Abrechnung, Status)
  const PATTERNS = [
    // Cloud-Sync & Fehler
    {
      re: /^Fehler:\s*(.+)$/i,
      fn: {
        en: (m, t) => `Error: ${t(m[1])}`,
        it: (m, t) => `Errore: ${t(m[1])}`,
        pl: (m, t) => `Błąd: ${t(m[1])}`
      }
    },
    {
      re: /^📥\s*(\d+)\s+neue Teilnehmer-Zuarbeit\(en\) eingegangen$/,
      fn: {
        en: (m) => `📥 ${m[1]} new participant submission(s) received`,
        it: (m) => `📥 ${m[1]} nuovo/i contributo/i dei partecipanti ricevuto/i`,
        pl: (m) => `📥 Otrzymano ${m[1]} nowe zgłoszenie(a) uczestników`
      }
    },
    {
      re: /^⬇️\s*Neuerer Cloud-Stand \(Rev\.\s*(\d+)\) verfügbar$/,
      fn: {
        en: (m) => `⬇️ Newer cloud version (Rev. ${m[1]}) available`,
        it: (m) => `⬇️ Versione cloud più recente (Rev. ${m[1]}) disponibile`,
        pl: (m) => `⬇️ Dostępna nowsza wersja w chmurze (Rev. ${m[1]})`
      }
    },
    {
      re: /^⚠️\s*Speichern abgebrochen\s*[–-]\s*Cloud ist bereits auf Rev\.\s*(\d+)\.\s*Lade ggf\. zuerst den Cloud-Stand\.$/,
      fn: {
        en: (m) => `⚠️ Save cancelled – cloud is already at Rev. ${m[1]}. Please pull the cloud version first.`,
        it: (m) => `⚠️ Salvataggio annullato – il cloud è già alla Rev. ${m[1]}. Scarica prima la versione cloud.`,
        pl: (m) => `⚠️ Zapis anulowany – chmura ma już Rev. ${m[1]}. Najpierw pobierz stan z chmury.`
      }
    },
    {
      re: /^☁️\s*Reise „(.+?)“ in der Cloud gespeichert \(Rev\.\s*(\d+)(.*?)\)\s*✓$/,
      fn: {
        en: (m) => `☁️ Trip “${m[1]}” saved to cloud (Rev. ${m[2]}${m[3]}) ✓`,
        it: (m) => `☁️ Viaggio “${m[1]}” salvato nel cloud (Rev. ${m[2]}${m[3]}) ✓`,
        pl: (m) => `☁️ Wyjazd „${m[1]}” zapisany w chmurze (Rev. ${m[2]}${m[3]}) ✓`
      }
    },
    {
      re: /^☁️\s*In Cloud gespeichert \(Rev\.\s*(\d+)\)\s*✓$/,
      fn: {
        en: (m) => `☁️ Saved to cloud (Rev. ${m[1]}) ✓`,
        it: (m) => `☁️ Salvato nel cloud (Rev. ${m[1]}) ✓`,
        pl: (m) => `☁️ Zapisano w chmurze (Rev. ${m[1]}) ✓`
      }
    },
    {
      re: /^⬇️\s*(?:Cloud-)?Stand „(.+?)“ \(Rev\.\s*(\d+)\) geladen\s*✓$/,
      fn: {
        en: (m) => `⬇️ Loaded “${m[1]}” (Rev. ${m[2]}) ✓`,
        it: (m) => `⬇️ Caricato “${m[1]}” (Rev. ${m[2]}) ✓`,
        pl: (m) => `⬇️ Wczytano „${m[1]}” (Rev. ${m[2]}) ✓`
      }
    },
    {
      re: /^☁️\s*Reisestand automatisch aktualisiert \(Rev\.\s*(\d+)\)\s*✓$/,
      fn: {
        en: (m) => `☁️ Trip status updated automatically (Rev. ${m[1]}) ✓`,
        it: (m) => `☁️ Stato del viaggio aggiornato automaticamente (Rev. ${m[1]}) ✓`,
        pl: (m) => `☁️ Stan wyjazdu zaktualizowany automatycznie (Rev. ${m[1]}) ✓`
      }
    },
    {
      re: /^✅\s*Zuarbeit übernommen \((.+?)\)\s*✓$/,
      fn: {
        en: (m, t) => `✅ Submission applied (${t(m[1])}) ✓`,
        it: (m, t) => `✅ Contributo applicato (${t(m[1])}) ✓`,
        pl: (m, t) => `✅ Zgłoszenie zaakceptowane (${t(m[1])}) ✓`
      }
    },
    {
      re: /^✅\s*Zuarbeit von (.+?) übernommen \((.+?)\)\s*[–-]\s*bitte bald „In Cloud speichern“ tippen\.$/,
      fn: {
        en: (m, t) => `✅ Submission from ${m[1]} applied (${t(m[2])}) – please tap “Save to cloud” soon.`,
        it: (m, t) => `✅ Contributo di ${m[1]} applicato (${t(m[2])}) – tocca presto “Salva nel cloud”.`,
        pl: (m, t) => `✅ Zgłoszenie od ${m[1]} przyjęte (${t(m[2])}) – kliknij wkrótce „Zapisz w chmurze”.`
      }
    },
    {
      re: /^📤\s*Zuarbeit \((.+?)\) an den Reiseleiter gesendet\s*✓$/,
      fn: {
        en: (m, t) => `📤 Submission (${t(m[1])}) sent to trip leader ✓`,
        it: (m, t) => `📤 Contributo (${t(m[1])}) inviato al capogruppo ✓`,
        pl: (m, t) => `📤 Zgłoszenie (${t(m[1])}) wysłane do organizatora ✓`
      }
    },
    {
      re: /^📤\s*Zuarbeit gesendet \((.+?)\)\s*✓$/,
      fn: {
        en: (m, t) => `📤 Submission sent (${t(m[1])}) ✓`,
        it: (m, t) => `📤 Contributo inviato (${t(m[1])}) ✓`,
        pl: (m, t) => `📤 Zgłoszenie wysłane (${t(m[1])}) ✓`
      }
    },
    {
      re: /^📧\s*Ein Anmeldecode wurde an (.+?) gesendet\.\s*Bitte Postfach \(auch Spam\) prüfen\.$/,
      fn: {
        en: (m) => `📧 A login code was sent to ${m[1]}. Please check your inbox (and spam folder).`,
        it: (m) => `📧 Un codice di accesso è stato inviato a ${m[1]}. Controlla la posta (anche lo spam).`,
        pl: (m) => `📧 Kod logowania wysłano na ${m[1]}. Sprawdź skrzynkę (również spam).`
      }
    },
    {
      re: /^📧\s*Code an (.+?) gesendet$/,
      fn: {
        en: (m) => `📧 Code sent to ${m[1]}`,
        it: (m) => `📧 Codice inviato a ${m[1]}`,
        pl: (m) => `📧 Kod wysłany na ${m[1]}`
      }
    },
    {
      re: /^📋\s*Code (.+?) kopiert\s*✓$/,
      fn: {
        en: (m) => `📋 Code ${m[1]} copied ✓`,
        it: (m) => `📋 Codice ${m[1]} copiato ✓`,
        pl: (m) => `📋 Kod ${m[1]} skopiowany ✓`
      }
    },
    {
      re: /^🔄\s*(\d+)\s+Cloud-Reise\(n\) gefunden\.$/,
      fn: {
        en: (m) => `🔄 ${m[1]} cloud trip(s) found.`,
        it: (m) => `🔄 ${m[1]} viaggio/i nel cloud trovato/i.`,
        pl: (m) => `🔄 Znaleziono ${m[1]} wyjazd(y) w chmurze.`
      }
    },
    {
      re: /^⚠️\s*Deine letzte Zuarbeit wurde abgelehnt(.*)$/,
      fn: {
        en: (m) => `⚠️ Your last submission was rejected${m[1]}`,
        it: (m) => `⚠️ Il tuo ultimo contributo è stato rifiutato${m[1]}`,
        pl: (m) => `⚠️ Twoje ostatnie zgłoszenie zostało odrzucone${m[1]}`
      }
    },
    {
      re: /^Angemeldet als\s+(.+)$/,
      fn: {
        en: (m) => `Signed in as ${m[1]}`,
        it: (m) => `Connesso come ${m[1]}`,
        pl: (m) => `Zalogowano jako ${m[1]}`
      }
    },
    {
      re: /^(\d+)\s+Teilnehmer(?:\s*\((.+)\))?$/,
      fn: {
        en: (m) => `${m[1]} participants${m[2] ? ` (${m[2]})` : ''}`,
        it: (m) => `${m[1]} partecipanti${m[2] ? ` (${m[2]})` : ''}`,
        pl: (m) => `${m[1]} uczestników${m[2] ? ` (${m[2]})` : ''}`
      }
    },
    {
      re: /^(\d+)\s+Ausgabe(?:n)?$/,
      fn: {
        en: (m) => `${m[1]} expense${m[1] === '1' ? '' : 's'}`,
        it: (m) => `${m[1]} spes${m[1] === '1' ? 'a' : 'e'}`,
        pl: (m) => `${m[1]} wydatk${m[1] === '1' ? 'u' : 'ów'}`
      }
    },
    {
      re: /^(\d+)\s+Tage?$/,
      fn: {
        en: (m) => `${m[1]} day${m[1] === '1' ? '' : 's'}`,
        it: (m) => `${m[1]} giorn${m[1] === '1' ? 'o' : 'i'}`,
        pl: (m) => `${m[1]} ${m[1] === '1' ? 'dzień' : 'dni'}`
      }
    },
    {
      re: /^(\d+)\s+Beleg(?:e)?$/,
      fn: {
        en: (m) => `${m[1]} receipt${m[1] === '1' ? '' : 's'}`,
        it: (m) => `${m[1]} ricevut${m[1] === '1' ? 'a' : 'e'}`,
        pl: (m) => `${m[1]} paragon${m[1] === '1' ? '' : 'ów'}`
      }
    },
    {
      re: /^(\d+)\s+Eintr(?:ag|äge)$/,
      fn: {
        en: (m) => `${m[1]} entr${m[1] === '1' ? 'y' : 'ies'}`,
        it: (m) => `${m[1]} voc${m[1] === '1' ? 'e' : 'i'}`,
        pl: (m) => `${m[1]} wpis${m[1] === '1' ? '' : 'ów'}`
      }
    },
    {
      re: /^Stand:\s*(.+)$/,
      fn: {
        en: (m) => `Updated: ${m[1]}`,
        it: (m) => `Aggiornato: ${m[1]}`,
        pl: (m) => `Stan: ${m[1]}`
      }
    },
    {
      re: /^Gesamt:\s*(.+)$/,
      fn: {
        en: (m) => `Total: ${m[1]}`,
        it: (m) => `Totale: ${m[1]}`,
        pl: (m) => `Razem: ${m[1]}`
      }
    },
    {
      re: /^Offen:\s*(.+)$/,
      fn: {
        en: (m) => `Open: ${m[1]}`,
        it: (m) => `Aperto: ${m[1]}`,
        pl: (m) => `Otwarte: ${m[1]}`
      }
    },
    {
      re: /^Erledigt:\s*(.+)$/,
      fn: {
        en: (m) => `Done: ${m[1]}`,
        it: (m) => `Completato: ${m[1]}`,
        pl: (m) => `Gotowe: ${m[1]}`
      }
    },
    {
      re: /^Noch (\d+) Tage? bis zur Abreise$/,
      fn: {
        en: (m) => `${m[1]} day${m[1] === '1' ? '' : 's'} until departure`,
        it: (m) => `Mancano ${m[1]} giorn${m[1] === '1' ? 'o' : 'i'} alla partenza`,
        pl: (m) => `Pozostało ${m[1]} dni do wyjazdu`
      }
    },
    {
      re: /^(\d+) Ausgaben?-Änderung\(en\)$/,
      fn: {
        en: (m) => `${m[1]} expense change(s)`,
        it: (m) => `${m[1]} modifica/he spese`,
        pl: (m) => `${m[1]} zmian(y) wydatków`
      }
    },
    {
      re: /^(\d+) Einkaufslisten-Änderung\(en\)$/,
      fn: {
        en: (m) => `${m[1]} shopping list change(s)`,
        it: (m) => `${m[1]} modifica/he lista spesa`,
        pl: (m) => `${m[1]} zmian(y) listy zakupów`
      }
    },
    {
      re: /^(\d+) Packlisten-Änderung\(en\)$/,
      fn: {
        en: (m) => `${m[1]} packing list change(s)`,
        it: (m) => `${m[1]} modifica/he lista bagagli`,
        pl: (m) => `${m[1]} zmian(y) listy pakowania`
      }
    }
  ];

  // RegExp zum Abtrennen führender/nachfolgender Emojis & Satzzeichen
  const LEAD_RE = /^([\s\u{1F300}-\u{1FAFF}\u2600-\u27BF\u2300-\u23FF\u2B00-\u2BFF\uFE0F\u200D•·→←↑↓✓✔✕✖✗⚠ℹ⭐★☆➕➖✏️🗑️🔒🔓🔑☁️📤📥🔄🔀📋📄📑📊📈📌📍🧭🐟🎣⚓🚤🚗✈️🏠🍽️🛒🎒💰💶🧾📧🆘📞🗺️]+)(.*)$/su;
  const TRAIL_RE = /^(.*?)([\s\u{1F300}-\u{1FAFF}\u2600-\u27BF\u2300-\u23FF\u2B00-\u2BFF\uFE0F\u200D•·→←↑↓✓✔✕✖✗⚠ℹ⭐★☆]+)$/su;
  const PUNCT_TRAIL_RE = /^(.*?)(\s*(?:[:…*]+|\.\.\.|\?|\!))$/s;

  const origTextNodes = new WeakMap();
  const origAttrs = new WeakMap();
  let origDocTitle = document.title;
  let currentLang = loadSavedLang();
  let isApplying = false;
  let scheduled = false;
  let observer = null;

  function loadSavedLang() {
    try {
      const saved = (localStorage.getItem(STORAGE_KEY) || '').toLowerCase();
      if (SUPPORTED.includes(saved)) return saved;
    } catch (_) {}
    return 'de';
  }

  function saveLang(lang) {
    try {
      localStorage.setItem(STORAGE_KEY, lang);
    } catch (_) {}
  }

  function getLang() {
    return currentLang;
  }

  function lookupExact(dict, key) {
    if (!dict || !key) return null;
    if (Object.prototype.hasOwnProperty.call(dict, key)) return dict[key];
    return null;
  }

  function translateText(input, langOverride) {
    const lang = langOverride || currentLang;
    if (lang === 'de' || typeof input !== 'string' || !input) return input;
    const dict = DICTS[lang];
    if (!dict) return input;

    const leadWs = (input.match(/^\s*/) || [''])[0];
    const trailWs = (input.match(/\s*$/) || [''])[0];
    const trimmed = input.trim();
    if (!trimmed || trimmed.length < 2) return input;

    // 1. Direkter Treffer (Whitespace normalisiert)
    const normTrim = trimmed.replace(/\s+/g, ' ');
    let hit = lookupExact(dict, normTrim);
    if (hit !== null) return leadWs + hit + trailWs;

    // 2. Muster-Regeln (dynamische Strings)
    for (let i = 0; i < PATTERNS.length; i++) {
      const p = PATTERNS[i];
      const m = normTrim.match(p.re);
      if (m && p.fn[lang]) {
        return leadWs + p.fn[lang](m, (s) => translateText(s, lang)) + trailWs;
      }
    }

    // 3. Führende/nachfolgende Emojis & Satzzeichen abtrennen
    let leadSym = '';
    let trailSym = '';
    let body = normTrim;

    const lm = body.match(LEAD_RE);
    if (lm && lm[2]) {
      leadSym = lm[1];
      body = lm[2];
    }
    const tm = body.match(TRAIL_RE);
    if (tm && tm[1]) {
      body = tm[1];
      trailSym = tm[2];
    }

    hit = lookupExact(dict, body);
    if (hit !== null) {
      return leadWs + leadSym + hit + trailSym + trailWs;
    }

    // 4. Abschließendes Satzzeichen (:, …, ..., *, ?, !) separat bewahren
    const pm = body.match(PUNCT_TRAIL_RE);
    if (pm && pm[1] && pm[1].length >= 2) {
      const core = pm[1].trim();
      const punct = pm[2];
      hit = lookupExact(dict, core);
      if (hit !== null) {
        return leadWs + leadSym + hit + punct + trailSym + trailWs;
      }
    }

    // 5. Teil-Match bei " · " getrennten Chips/Meta-Zeilen (nur wenn >=1 Teil übersetzt wird)
    if (normTrim.includes(' · ') && normTrim.length <= 160) {
      const parts = normTrim.split(' · ');
      let changed = false;
      const mapped = parts.map((part) => {
        const tr = translateText(part, lang);
        if (tr !== part) changed = true;
        return tr;
      });
      if (changed) return leadWs + mapped.join(' · ') + trailWs;
    }

    return input;
  }

  function isSkippedElement(el) {
    if (!el || el.nodeType !== 1) return false;
    const tag = el.tagName;
    if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'NOSCRIPT' || tag === 'SVG' || tag === 'TEXTAREA' || tag === 'CODE' || tag === 'PRE') {
      return true;
    }
    if (el.hasAttribute('data-no-i18n') || el.isContentEditable) return true;
    return false;
  }

  function hasSkippedAncestor(node) {
    let cur = node.nodeType === 1 ? node : node.parentElement;
    while (cur && cur !== document.body && cur !== document.documentElement) {
      if (isSkippedElement(cur)) return true;
      cur = cur.parentElement;
    }
    return false;
  }

  const TRANSLATABLE_ATTRS = ['placeholder', 'title', 'aria-label', 'label'];

  function processElementAttrs(el) {
    if (isSkippedElement(el)) return;
    let map = origAttrs.get(el);
    for (let i = 0; i < TRANSLATABLE_ATTRS.length; i++) {
      const attr = TRANSLATABLE_ATTRS[i];
      if (!el.hasAttribute(attr)) continue;
      const curVal = el.getAttribute(attr);
      if (!map) {
        map = {};
        origAttrs.set(el, map);
      }
      if (!Object.prototype.hasOwnProperty.call(map, attr)) {
        map[attr] = curVal;
      }
      const baseVal = map[attr];
      const nextVal = currentLang === 'de' ? baseVal : translateText(baseVal, currentLang);
      if (nextVal !== curVal) {
        el.setAttribute(attr, nextVal);
      }
    }
  }

  function processTextNode(node) {
    const val = node.nodeValue;
    if (!val || !val.trim()) return;
    if (hasSkippedAncestor(node)) return;

    let baseVal = origTextNodes.get(node);
    if (baseVal === undefined) {
      baseVal = val;
      origTextNodes.set(node, baseVal);
    } else if (currentLang !== 'de' && val !== translateText(baseVal, currentLang) && val !== baseVal) {
      // Dynamisch vom App-Code neu gesetzter deutscher Text auf existierendem TextNode
      baseVal = val;
      origTextNodes.set(node, baseVal);
    }

    const target = currentLang === 'de' ? baseVal : translateText(baseVal, currentLang);
    if (target !== val) {
      node.nodeValue = target;
    }
  }

  function applyDom(root) {
    const targetRoot = root || document.body;
    if (!targetRoot) return;
    isApplying = true;
    try {
      document.documentElement.lang = currentLang;
      if (origDocTitle) {
        document.title = currentLang === 'de' ? origDocTitle : translateText(origDocTitle, currentLang);
      }

      if (targetRoot.nodeType === 1) {
        processElementAttrs(targetRoot);
      }

      const walker = document.createTreeWalker(
        targetRoot,
        NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT,
        {
          acceptNode: function (node) {
            if (node.nodeType === 1) {
              return isSkippedElement(node) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT;
            }
            return NodeFilter.FILTER_ACCEPT;
          }
        }
      );

      let n = walker.nextNode();
      while (n) {
        if (n.nodeType === 1) {
          processElementAttrs(n);
        } else if (n.nodeType === 3) {
          processTextNode(n);
        }
        n = walker.nextNode();
      }
      updateLanguageBadges();
    } finally {
      isApplying = false;
    }
  }

  function scheduleApply() {
    if (scheduled || isApplying) return;
    scheduled = true;
    const run = () => {
      scheduled = false;
      if (currentLang !== 'de') {
        applyDom(document.body);
      }
    };
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(run);
    } else {
      setTimeout(run, 16);
    }
  }

  function startObserver() {
    if (observer || !document.body || typeof MutationObserver === 'undefined') return;
    observer = new MutationObserver((mutations) => {
      if (isApplying || currentLang === 'de') return;
      let needsWork = false;
      for (let i = 0; i < mutations.length; i++) {
        const m = mutations[i];
        if (m.type === 'childList' && m.addedNodes && m.addedNodes.length > 0) {
          needsWork = true;
          break;
        }
        if (m.type === 'characterData') {
          needsWork = true;
          break;
        }
      }
      if (needsWork) scheduleApply();
    });
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      characterData: true
    });
  }

  function setLang(lang) {
    const clean = String(lang || 'de').toLowerCase();
    if (!SUPPORTED.includes(clean)) return;
    currentLang = clean;
    saveLang(clean);
    applyDom(document.body);
    try {
      window.dispatchEvent(new CustomEvent('rc-lang-change', { detail: { lang: clean } }));
    } catch (_) {}
  }

  function updateLanguageBadges() {
    const meta = LANG_META[currentLang] || LANG_META.de;
    document.querySelectorAll('[data-rc-lang-badge]').forEach((el) => {
      el.textContent = `${meta.flag} ${meta.code}`;
    });
    document.querySelectorAll('[data-rc-lang-label]').forEach((el) => {
      el.textContent = `${meta.flag} ${meta.native}`;
    });
    document.querySelectorAll('[data-rc-lang-btn]').forEach((btn) => {
      const bLang = btn.getAttribute('data-rc-lang-btn');
      const active = bLang === currentLang;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
    document.querySelectorAll('select[data-rc-lang-select]').forEach((sel) => {
      if (sel.value !== currentLang) sel.value = currentLang;
    });
  }

  function ensureModalStyles() {
    if (document.getElementById('rc-i18n-modal-style')) return;
    const style = document.createElement('style');
    style.id = 'rc-i18n-modal-style';
    style.textContent = `
      #rc-lang-modal-overlay {
        position: fixed; inset: 0; z-index: 99999;
        background: rgba(15, 23, 42, 0.58);
        backdrop-filter: blur(3px);
        display: none; align-items: center; justify-content: center;
        padding: 16px;
      }
      #rc-lang-modal-overlay.open { display: flex; }
      #rc-lang-modal-card {
        width: 100%; max-width: 360px;
        background: var(--card-bg, var(--bg-card, #ffffff));
        color: var(--text, var(--text-main, #0f172a));
        border: 1px solid var(--border, #e2e8f0);
        border-radius: 16px; padding: 18px;
        box-shadow: 0 20px 44px rgba(0,0,0,0.32);
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      }
      .rc-lang-head { display:flex; align-items:center; justify-content:space-between; gap:8px; margin-bottom:4px; }
      .rc-lang-head h3 { margin:0; font-size:17px; font-weight:800; }
      .rc-lang-close {
        background: transparent; border: 1px solid var(--border, #cbd5e1);
        color: inherit; border-radius: 8px; padding: 4px 9px; cursor: pointer; font-weight: 700;
      }
      .rc-lang-sub { margin: 0 0 12px; font-size: 12.5px; color: var(--text-muted, #64748b); }
      .rc-lang-list { display: flex; flex-direction: column; gap: 8px; }
      .rc-lang-option {
        display: flex; align-items: center; justify-content: space-between;
        width: 100%; padding: 11px 14px; border-radius: 12px;
        border: 2px solid var(--border, #e2e8f0);
        background: var(--bg-soft, var(--surface, rgba(148,163,184,0.08)));
        color: inherit; font-size: 15px; font-weight: 700; cursor: pointer;
        text-align: left; transition: border-color 0.15s ease, transform 0.1s ease;
      }
      .rc-lang-option:active { transform: scale(0.985); }
      .rc-lang-option.selected {
        border-color: #0284c7;
        background: rgba(2, 132, 199, 0.12);
      }
      .rc-lang-opt-left { display:flex; align-items:center; gap:10px; }
      .rc-lang-flag { font-size: 20px; line-height: 1; }
      .rc-lang-tag { font-size: 11.5px; font-weight: 700; opacity: 0.78; }
      .rc-lang-pill-bar {
        display: inline-flex; align-items: center; gap: 4px;
        background: rgba(15, 23, 42, 0.22);
        border: 1px solid rgba(255, 255, 255, 0.28);
        border-radius: 999px; padding: 3px;
      }
      .rc-lang-pill-btn {
        border: none; background: transparent; color: #ffffff;
        font-size: 12px; font-weight: 700; padding: 4px 9px;
        border-radius: 999px; cursor: pointer; line-height: 1.2;
      }
      .rc-lang-pill-btn.is-active {
        background: #ffffff; color: #0f4c81;
        box-shadow: 0 1px 4px rgba(0,0,0,0.18);
      }
    `;
    document.head.appendChild(style);
  }

  function closeModal() {
    const ov = document.getElementById('rc-lang-modal-overlay');
    if (ov) ov.classList.remove('open');
  }

  function openModal() {
    ensureModalStyles();
    const overflowMenu = document.getElementById('header-overflow-menu');
    if (overflowMenu) overflowMenu.classList.remove('open');
    const menuBtn = document.getElementById('header-menu-btn');
    if (menuBtn) menuBtn.setAttribute('aria-expanded', 'false');
    let ov = document.getElementById('rc-lang-modal-overlay');
    if (!ov) {
      ov = document.createElement('div');
      ov.id = 'rc-lang-modal-overlay';
      ov.setAttribute('data-no-i18n', '1');
      ov.addEventListener('click', (e) => {
        if (e.target === ov) closeModal();
      });
      document.body.appendChild(ov);
    }
    const mt = MODAL_TITLES[currentLang] || MODAL_TITLES.de;
    const optionsHtml = SUPPORTED.map((code) => {
      const m = LANG_META[code];
      const sel = code === currentLang;
      const right = sel ? `✓ ${mt.active}` : m.code;
      return `<button type="button" class="rc-lang-option ${sel ? 'selected' : ''}" data-pick-lang="${code}">
        <span class="rc-lang-opt-left"><span class="rc-lang-flag">${m.flag}</span><span>${m.native}${code === 'de' ? ' (Standard)' : ''}</span></span>
        <span class="rc-lang-tag">${right}</span>
      </button>`;
    }).join('');
    ov.innerHTML = `<div id="rc-lang-modal-card" role="dialog" aria-modal="true" aria-label="${mt.title}">
      <div class="rc-lang-head">
        <h3>${mt.title}</h3>
        <button type="button" class="rc-lang-close" id="rc-lang-close-btn" aria-label="${mt.close}">✕</button>
      </div>
      <p class="rc-lang-sub">${mt.sub}</p>
      <div class="rc-lang-list">${optionsHtml}</div>
    </div>`;
    ov.querySelector('#rc-lang-close-btn').addEventListener('click', closeModal);
    ov.querySelectorAll('[data-pick-lang]').forEach((btn) => {
      btn.addEventListener('click', () => {
        setLang(btn.getAttribute('data-pick-lang'));
        closeModal();
      });
    });
    ov.classList.add('open');
  }

  function mountPillBar(container) {
    if (!container) return;
    ensureModalStyles();
    container.setAttribute('data-no-i18n', '1');
    container.className = 'rc-lang-pill-bar';
    container.innerHTML = SUPPORTED.map((code) => {
      const m = LANG_META[code];
      return `<button type="button" class="rc-lang-pill-btn ${code === currentLang ? 'is-active' : ''}" data-rc-lang-btn="${code}" title="${m.native}">${m.flag} ${m.code}</button>`;
    }).join('');
    container.querySelectorAll('[data-rc-lang-btn]').forEach((btn) => {
      btn.addEventListener('click', () => setLang(btn.getAttribute('data-rc-lang-btn')));
    });
  }

  // Native alert() & confirm() automatisch übersetzen
  if (typeof window.alert === 'function') {
    const origAlert = window.alert.bind(window);
    window.alert = function (msg) {
      return origAlert(currentLang === 'de' ? msg : translateText(String(msg), currentLang));
    };
  }
  if (typeof window.confirm === 'function') {
    const origConfirm = window.confirm.bind(window);
    window.confirm = function (msg) {
      return origConfirm(currentLang === 'de' ? msg : translateText(String(msg), currentLang));
    };
  }

  function boot() {
    origDocTitle = document.title;
    ensureModalStyles();
    document.querySelectorAll('[data-rc-lang-mount="pills"]').forEach(mountPillBar);
    document.querySelectorAll('select[data-rc-lang-select]').forEach((sel) => {
      sel.value = currentLang;
      sel.addEventListener('change', () => setLang(sel.value));
    });
    document.addEventListener('click', (e) => {
      const trigger = e.target && e.target.closest ? e.target.closest('[data-action="open-language-modal"]') : null;
      if (trigger) {
        e.preventDefault();
        openModal();
      }
    });
    updateLanguageBadges();
    if (currentLang !== 'de') {
      applyDom(document.body);
    }
    startObserver();
  }

  window.RC_I18N = {
    getLang,
    setLang,
    t: translateText,
    applyDom,
    openModal,
    closeModal,
    mountPillBar,
    SUPPORTED,
    LANG_META
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
