(function () {
  const NB_EVALUATIONS = 10;
  const BATCH_SIZE = 250;
  const STORAGE_PONDERATIONS_KEY = "cahier_cotes_ponderations_v1";
  const STORAGE_COURS_MASQUES_KEY = "cahier_cotes_cours_masques_v1";
  const COURS_PAR_DEFAUT = ["PEDAGOGIE", "EDUCATION CIVIQUE", "MATHEMATIQUES"];
  let periodeActuelle = "P1";
  let classeSelectionnee = "";
  let evaluationsCache = [];
  let coursEnBaseCache = [...COURS_PAR_DEFAUT];
  let coursMasquesCache = [];
  let ponderationsCache = {};
  let ponderationsChargeesDist = false;
  let modeRenommageCoursActif = false;
  let ancienCoursEnRenommage = "";

  function normaliserClasse(classe) {
    return String(classe || "")
      .trim()
      .replace(/1ème/gi, "1ère")
      .replace(/\s+/g, " ")
      .toUpperCase();
  }

  function normaliserCours(cours) {
    return String(cours || "").trim().replace(/\s+/g, " ").toUpperCase();
  }

  function normaliserPeriode(periode) {
    const p = String(periode || "P1").trim().toUpperCase();
    return ["P1", "P2", "P3", "P4"].includes(p) ? p : "P1";
  }

  function chargerCoursMasquesLocaux() {
    try {
      const raw = localStorage.getItem(STORAGE_COURS_MASQUES_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      return [...new Set(parsed.map((c) => normaliserCours(c)).filter(Boolean))];
    } catch (_) {
      return [];
    }
  }

  function sauvegarderCoursMasquesLocaux() {
    try {
      localStorage.setItem(
        STORAGE_COURS_MASQUES_KEY,
        JSON.stringify([...new Set(coursMasquesCache.map((c) => normaliserCours(c)).filter(Boolean))])
      );
    } catch (_) {}
  }

  function masquerCoursDansListe(cours) {
    const norm = normaliserCours(cours);
    if (!norm) return;
    coursMasquesCache = chargerCoursMasquesLocaux();
    if (!coursMasquesCache.includes(norm)) {
      coursMasquesCache.push(norm);
    }
    sauvegarderCoursMasquesLocaux();
  }

  function demasquerCoursDansListe(cours) {
    const norm = normaliserCours(cours);
    if (!norm) return;
    coursMasquesCache = chargerCoursMasquesLocaux().filter((c) => c !== norm);
    sauvegarderCoursMasquesLocaux();
  }

  function cleEleve(nom, prenom, classe, postnom = "") {
    return [
      String(nom || "").trim().toUpperCase(),
      String(postnom || "").trim().toUpperCase(),
      String(prenom || "").trim().toUpperCase(),
      normaliserClasse(classe),
    ].join("|");
  }

  function clePonderation(classe, cours, periode) {
    return [
      normaliserClasse(classe || "GLOBAL"),
      normaliserCours(cours || "PEDAGOGIE"),
      normaliserPeriode(periode || "P1"),
    ].join("|");
  }

  function chargerPonderationsLocales() {
    try {
      const raw = localStorage.getItem(STORAGE_PONDERATIONS_KEY);
      if (!raw) return {};
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === "object" ? parsed : {};
    } catch (_) {
      return {};
    }
  }

  function sauvegarderPonderationsLocales() {
    try {
      localStorage.setItem(STORAGE_PONDERATIONS_KEY, JSON.stringify(ponderationsCache));
    } catch (_) {}
  }

  function obtenirConfigSupabase() {
    const url =
      typeof SUPABASE_URL !== "undefined"
        ? SUPABASE_URL
        : "https://tnbgpxbxmbxnbicjxebp.supabase.co";
    const key =
      typeof SUPABASE_KEY !== "undefined" && SUPABASE_KEY
        ? SUPABASE_KEY
        : window.SUPABASE_PUBLISHABLE_KEY || "";
    return { url, key };
  }

  function headersJson(key, upsert = false) {
    const h = {
      apikey: key,
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
      Prefer: "return=representation",
    };
    if (upsert) {
      h.Prefer = "resolution=merge-duplicates,return=representation";
    }
    return h;
  }

  async function chargerPonderationsSupabase() {
    if (ponderationsChargeesDist) return;
    ponderationsCache = { ...chargerPonderationsLocales(), ...ponderationsCache };

    const { url, key } = obtenirConfigSupabase();
    if (!key) return;

    try {
      const res = await fetch(`${url}/rest/v1/config_ponderations?select=*`, {
        headers: headersJson(key, false),
      });
      if (!res.ok) return;
      const rows = await res.json();
      if (Array.isArray(rows)) {
        rows.forEach((r) => {
          const val = parseFloat(r.max_periode);
          if (!Number.isNaN(val) && val > 0) {
            const cle = clePonderation(r.classe, r.cours, r.periode);
            ponderationsCache[cle] = val;
          }
        });
        sauvegarderPonderationsLocales();
        ponderationsChargeesDist = true;
      }
    } catch (_) {
      // Table optionnelle côté Supabase : le repli localStorage reste actif
    }
  }

  async function enregistrerPonderation(classe, cours, periode, maxPeriode) {
    const val = parseFloat(maxPeriode);
    if (Number.isNaN(val) || val <= 0) return;

    const clNorm = normaliserClasse(classe || "GLOBAL");
    const coNorm = normaliserCours(cours || "PEDAGOGIE");
    const peNorm = normaliserPeriode(periode || "P1");
    const cle = clePonderation(clNorm, coNorm, peNorm);

    ponderationsCache = { ...chargerPonderationsLocales(), ...ponderationsCache };
    ponderationsCache[cle] = val;
    sauvegarderPonderationsLocales();

    const { url, key } = obtenirConfigSupabase();
    if (!key) return;

    try {
      await fetch(`${url}/rest/v1/config_ponderations?on_conflict=classe,cours,periode`, {
        method: "POST",
        headers: headersJson(key, true),
        body: JSON.stringify([
          {
            classe: clNorm,
            cours: coNorm,
            periode: peNorm,
            max_periode: val,
            updated_at: new Date().toISOString(),
          },
        ]),
      });
    } catch (_) {
      // Silencieux si la table config_ponderations n'existe pas encore dans Supabase
    }
  }

  function resoudrePonderation(classe, cours, periode) {
    ponderationsCache = { ...chargerPonderationsLocales(), ...ponderationsCache };
    const candidates = [
      clePonderation(classe, cours, periode),
      clePonderation("GLOBAL", cours, periode),
      clePonderation(classe, cours, "P1"),
      clePonderation("GLOBAL", cours, "P1"),
    ];
    for (const cle of candidates) {
      const val = parseFloat(ponderationsCache[cle]);
      if (!Number.isNaN(val) && val > 0) {
        return val;
      }
    }
    return null;
  }

  function appliquerPonderationPourContexte(classe, cours, periode) {
    const inp = document.getElementById("journal-max-periode");
    if (!inp) return lireMaxPeriodeActuel();
    const trouvée = resoudrePonderation(classe, cours, periode);
    if (trouvée !== null) {
      inp.value = String(Math.round(trouvée * 100) / 100);
      return trouvée;
    }
    return lireMaxPeriodeActuel();
  }

  function obtenirElevesDisponibles() {
    if (typeof tousLesEleves !== "undefined" && Array.isArray(tousLesEleves)) {
      return tousLesEleves;
    }
    return [];
  }

  function nomCompletEleve(e) {
    return `${e.nom || ""} ${e.postnom || ""} ${e.prenom || ""}`.trim() || "Élève";
  }

  function formaterEntier(val) {
    if (val === null || val === undefined || val === "") return "";
    const num = Number(val);
    if (Number.isNaN(num)) return "";
    return String(Math.round(num));
  }

  function lireMaxPeriodeActuel() {
    const inp = document.getElementById("journal-max-periode");
    const val = parseFloat(inp ? inp.value : "40");
    if (Number.isNaN(val) || val <= 0) {
      if (inp) inp.value = "40";
      return 40;
    }
    return val;
  }

  function afficherMessageJournal(texte, estErreur = false) {
    const el = document.getElementById("journal-feedback");
    if (!el) return;
    el.textContent = texte;
    el.style.color = estErreur ? "#f87171" : "#4ade80";
  }

  function maintenirOngletJournalVisible() {
    const btnJournal = document.querySelector('.tab-btn[data-tab="journal"]');
    const panelJournal = document.getElementById("tab-journal");
    if (btnJournal && btnJournal.classList.contains("active") && panelJournal) {
      panelJournal.classList.remove("hidden");
      panelJournal.classList.add("active");
    }
  }

  function synchroniserPeriode() {
    const sel = document.getElementById("journal-periode");
    if (sel && sel.value !== periodeActuelle) {
      sel.value = periodeActuelle;
    }
  }

  function escapeHtml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/"/g, "&quot;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");
  }

  function mettreAJourEtatBoutonRenommer() {
    const btn = document.getElementById("journal-btn-renommer-cours");
    const inp = document.getElementById("journal-cours");
    if (!btn) return;
    if (modeRenommageCoursActif) {
      btn.textContent = "Annuler renommage";
      btn.style.backgroundColor = "#b45309";
      btn.style.borderColor = "#f59e0b";
      btn.style.color = "#ffffff";
      if (inp) {
        inp.style.outline = "2px solid #f59e0b";
        inp.style.backgroundColor = "#1e293b";
      }
    } else {
      btn.textContent = "Modifier intitulé";
      btn.style.backgroundColor = "#334155";
      btn.style.borderColor = "#64748b";
      btn.style.color = "#ffffff";
      if (inp) {
        inp.style.outline = "";
        inp.style.backgroundColor = "";
      }
    }
  }

  function injecterBoutonRenommerCours() {
    if (document.getElementById("journal-btn-renommer-cours")) {
      mettreAJourEtatBoutonRenommer();
      return;
    }

    const inpCours = document.getElementById("journal-cours");
    const wrapCours = document.getElementById("journal-cours-box");
    const cible = wrapCours || inpCours;
    if (!cible || !cible.parentElement) return;

    const btn = document.createElement("button");
    btn.type = "button";
    btn.id = "journal-btn-renommer-cours";
    btn.className = "tab-btn";
    btn.title = "Renommer l'intitulé du cours sélectionné sans supprimer les notes";
    btn.style.cssText = "padding:8px 12px; white-space:nowrap; font-size:0.85rem;";

    cible.insertAdjacentElement("afterend", btn);
    mettreAJourEtatBoutonRenommer();

    btn.addEventListener("click", () => {
      const inp = document.getElementById("journal-cours");
      const sel = document.getElementById("journal-select-cours");
      const courant = normaliserCours(inp?.value || sel?.value || "");

      if (!modeRenommageCoursActif) {
        if (!courant) {
          afficherMessageJournal("Sélectionnez ou saisissez d'abord un cours à renommer.", true);
          return;
        }
        modeRenommageCoursActif = true;
        ancienCoursEnRenommage = courant;
        mettreAJourEtatBoutonRenommer();
        if (inp) {
          inp.focus();
          inp.select();
        }
        afficherMessageJournal(
          `Mode renommage actif pour "${ancienCoursEnRenommage}" : saisissez le nouvel intitulé puis cliquez sur Appliquer.`
        );
      } else {
        modeRenommageCoursActif = false;
        if (inp && ancienCoursEnRenommage) {
          inp.value = ancienCoursEnRenommage;
          rafraichirBandeDefilante("journal-cours-box");
        }
        ancienCoursEnRenommage = "";
        mettreAJourEtatBoutonRenommer();
        afficherMessageJournal("Renommage annulé.");
      }
    });
  }

  function injecterBoutonSupprimerCours() {
    if (document.getElementById("journal-btn-supprimer-cours")) {
      return;
    }

    const selCours = document.getElementById("journal-select-cours");
    if (!selCours || !selCours.parentElement) return;

    const btnSup = document.createElement("button");
    btnSup.type = "button";
    btnSup.id = "journal-btn-supprimer-cours";
    btnSup.className = "tab-btn";
    btnSup.textContent = "✕";
    btnSup.title = "Supprimer le cours sélectionné de la liste déroulante";
    btnSup.setAttribute("aria-label", "Supprimer le cours sélectionné");
    btnSup.style.cssText =
      "padding:8px 11px; white-space:nowrap; font-size:0.9rem; background-color:#7f1d1d; border-color:#ef4444; color:#ffffff;";

    selCours.insertAdjacentElement("afterend", btnSup);

    btnSup.addEventListener("click", async () => {
      const cibleCours = normaliserCours(selCours.value || document.getElementById("journal-cours")?.value || "");
      if (!cibleCours) {
        afficherMessageJournal("Aucun cours sélectionné à supprimer.", true);
        return;
      }

      const confirme = window.confirm(
        `Voulez-vous supprimer le cours "${cibleCours}" de la liste déroulante ?\n\nOK = Retirer proprement de la liste (les notes existantes restent protégées).`
      );
      if (!confirme) return;

      masquerCoursDansListe(cibleCours);
      coursEnBaseCache = coursEnBaseCache.filter((c) => normaliserCours(c) !== cibleCours);

      const suivant = coursEnBaseCache[0] || "";
      const inpCours = document.getElementById("journal-cours");
      if (inpCours) {
        inpCours.value = suivant;
        rafraichirBandeDefilante("journal-cours-box");
      }

      await chargerListeCoursEnBase();
      if (selCours && suivant) {
        selCours.value = suivant;
      }
      await chargerEvaluationsEtRendreGrille();
      afficherMessageJournal(
        `Cours "${cibleCours}" retiré de la liste déroulante. Liste harmonisée.`
      );
    });
  }

  async function renommerCoursEnBase(ancienCours, nouveauCours) {
    const ancienNorm = normaliserCours(ancienCours);
    const nouveauNorm = normaliserCours(nouveauCours);

    if (!ancienNorm || !nouveauNorm) {
      return { ok: false, message: "Intitulé de cours invalide." };
    }
    if (ancienNorm === nouveauNorm) {
      return { ok: true, message: `Intitulé inchangé (${nouveauNorm}).` };
    }

    const { url, key } = obtenirConfigSupabase();
    if (!key) {
      return { ok: false, message: "Clé Supabase manquante pour renommer le cours." };
    }

    // 1. Renommer dans evaluations (conserve toutes les notes, dates, max_note)
    const resEval = await fetch(
      `${url}/rest/v1/evaluations?cours=eq.${encodeURIComponent(ancienNorm)}`,
      {
        method: "PATCH",
        headers: headersJson(key, false),
        body: JSON.stringify({
          cours: nouveauNorm,
          updated_at: new Date().toISOString(),
        }),
      }
    );
    if (!resEval.ok) {
      const txt = await resEval.text();
      return { ok: false, message: `Erreur renommage évaluations : ${txt}` };
    }

    // 2. Migrer / renommer dans cotes (gère uuid = eleve_uuid_COURS si présent)
    try {
      const resCotesGet = await fetch(
        `${url}/rest/v1/cotes?cours=eq.${encodeURIComponent(ancienNorm)}&select=*`,
        { headers: headersJson(key, false) }
      );
      if (resCotesGet.ok) {
        const rowsCotes = await resCotesGet.json();
        if (Array.isArray(rowsCotes) && rowsCotes.length > 0) {
          const migrees = rowsCotes.map((r) => {
            const copie = { ...r, cours: nouveauNorm, updated_at: new Date().toISOString() };
            if (r.eleve_uuid) {
              copie.uuid = `${r.eleve_uuid}_${nouveauNorm}`;
            }
            delete copie.id;
            return copie;
          });

          for (let i = 0; i < migrees.length; i += BATCH_SIZE) {
            const lot = migrees.slice(i, i + BATCH_SIZE);
            const resUp = await fetch(`${url}/rest/v1/cotes?on_conflict=uuid`, {
              method: "POST",
              headers: headersJson(key, true),
              body: JSON.stringify(lot),
            });
            if (resUp.ok) {
              await fetch(
                `${url}/rest/v1/cotes?cours=eq.${encodeURIComponent(ancienNorm)}`,
                {
                  method: "DELETE",
                  headers: headersJson(key, false),
                }
              );
            }
          }
        }
      }
    } catch (_) {
      // Repli silencieux si la structure cotes diffère
    }

    // 3. Migrer config_ponderations côté Supabase + localStorage
    ponderationsCache = { ...chargerPonderationsLocales(), ...ponderationsCache };
    const nouvellesPond = {};
    const misesAJourDist = [];
    Object.keys(ponderationsCache).forEach((cle) => {
      const parts = cle.split("|");
      if (parts.length === 3 && parts[1] === ancienNorm) {
        const nouvelleCle = clePonderation(parts[0], nouveauNorm, parts[2]);
        nouvellesPond[nouvelleCle] = ponderationsCache[cle];
        misesAJourDist.push({
          classe: parts[0],
          cours: nouveauNorm,
          periode: parts[2],
          max_periode: ponderationsCache[cle],
          updated_at: new Date().toISOString(),
        });
      } else {
        nouvellesPond[cle] = ponderationsCache[cle];
      }
    });
    ponderationsCache = nouvellesPond;
    sauvegarderPonderationsLocales();

    if (misesAJourDist.length > 0) {
      try {
        await fetch(`${url}/rest/v1/config_ponderations?on_conflict=classe,cours,periode`, {
          method: "POST",
          headers: headersJson(key, true),
          body: JSON.stringify(misesAJourDist),
        });
        await fetch(
          `${url}/rest/v1/config_ponderations?cours=eq.${encodeURIComponent(ancienNorm)}`,
          {
            method: "DELETE",
            headers: headersJson(key, false),
          }
        );
      } catch (_) {}
    }

    // 4. Masquer l'ancien intitulé et mettre en avant le nouveau
    demasquerCoursDansListe(nouveauNorm);
    masquerCoursDansListe(ancienNorm);

    coursEnBaseCache = coursEnBaseCache
      .filter((c) => normaliserCours(c) !== ancienNorm)
      .concat(nouveauNorm)
      .filter((v, i, arr) => arr.indexOf(v) === i)
      .sort((a, b) => a.localeCompare(b, "fr"));

    return {
      ok: true,
      message: `Cours renommé : "${ancienNorm}" → "${nouveauNorm}" (ancien intitulé retiré, notes conservées).`,
    };
  }

  // Active une vraie bande défilante animée quand le texte dépasse la case et n'est pas en édition
  function rafraichirBandeDefilante(wrapperId) {
    const wrap = document.getElementById(wrapperId);
    if (!wrap) return;
    const inputEl = wrap.querySelector("input");
    const tickerEl = wrap.querySelector(".journal-ticker-track");
    if (!inputEl || !tickerEl) return;

    const texte = inputEl.value.trim();
    const estActif = document.activeElement === inputEl;

    if (!texte || estActif) {
      wrap.classList.remove("is-scrolling");
      return;
    }

    // Mesure réelle si le texte dépasse la largeur disponible
    const mesure = document.createElement("span");
    mesure.style.position = "fixed";
    mesure.style.visibility = "hidden";
    mesure.style.whiteSpace = "nowrap";
    mesure.style.font = getComputedStyle(inputEl).font;
    mesure.textContent = texte;
    document.body.appendChild(mesure);
    const depasse = mesure.getBoundingClientRect().width > wrap.clientWidth - 8;
    document.body.removeChild(mesure);

    if (depasse) {
      tickerEl.textContent = `${texte}   •   ${texte}`;
      wrap.classList.add("is-scrolling");
    } else {
      wrap.classList.remove("is-scrolling");
    }
  }

  function lierChampDefilant(wrapperId, onChangeCallback) {
    const wrap = document.getElementById(wrapperId);
    if (!wrap) return;
    const inputEl = wrap.querySelector("input");
    const tickerEl = wrap.querySelector(".journal-ticker-track");
    if (!inputEl) return;

    inputEl.addEventListener("focus", () => {
      wrap.classList.remove("is-scrolling");
    });

    inputEl.addEventListener("blur", () => {
      rafraichirBandeDefilante(wrapperId);
      if (typeof onChangeCallback === "function") onChangeCallback();
    });

    inputEl.addEventListener("input", () => {
      if (typeof onChangeCallback === "function") onChangeCallback();
    });

    if (tickerEl) {
      tickerEl.addEventListener("click", () => {
        wrap.classList.remove("is-scrolling");
        inputEl.focus();
      });
    }

    setTimeout(() => rafraichirBandeDefilante(wrapperId), 80);
  }

  function rendreCelluleDefilante(wrapperId, inputId, classeInput, valeur, placeholder, typeInput = "text", extraAttrs = "") {
    const safeVal = escapeHtml(valeur);
    const safePh = escapeHtml(placeholder);
    return `
      <div id="${wrapperId}" class="journal-scroll-box" title="${safeVal || safePh}">
        <input
          type="${typeInput}"
          id="${inputId}"
          class="${classeInput} journal-real-input"
          placeholder="${safePh}"
          value="${safeVal}"
          ${extraAttrs}
        />
        <div class="journal-ticker-track"></div>
      </div>
    `;
  }

  async function chargerListeCoursEnBase() {
    const { url, key } = obtenirConfigSupabase();
    coursMasquesCache = chargerCoursMasquesLocaux();
    const setMasques = new Set(coursMasquesCache.map((c) => normaliserCours(c)));
    const setCours = new Set(
      COURS_PAR_DEFAUT.filter((c) => !setMasques.has(normaliserCours(c)))
    );

    const coursInputVal = normaliserCours(document.getElementById("journal-cours")?.value || "");
    if (coursInputVal && !setMasques.has(coursInputVal)) {
      setCours.add(coursInputVal);
    }

    if (key) {
      try {
        const [resEval, resCotes] = await Promise.all([
          fetch(`${url}/rest/v1/evaluations?select=cours`, { headers: headersJson(key, false) }),
          fetch(`${url}/rest/v1/cotes?select=cours`, { headers: headersJson(key, false) }),
        ]);

        if (resEval.ok) {
          const rowsEval = await resEval.json();
          rowsEval.forEach((r) => {
            const c = normaliserCours(r.cours);
            if (c && !setMasques.has(c)) setCours.add(c);
          });
        }
        if (resCotes.ok) {
          const rowsCotes = await resCotes.json();
          rowsCotes.forEach((r) => {
            const c = normaliserCours(r.cours);
            if (c && !setMasques.has(c)) setCours.add(c);
          });
        }
      } catch (_) {
        // Conserver la liste locale en cas d'indisponibilité réseau ponctuelle
      }
    }

    coursEnBaseCache = [...setCours]
      .filter(Boolean)
      .sort((a, b) => a.localeCompare(b, "fr"));

    const datalist = document.getElementById("journal-liste-cours");
    if (datalist) {
      datalist.innerHTML = coursEnBaseCache
        .map((c) => `<option value="${escapeHtml(c)}"></option>`)
        .join("");
    }

    const selectCours = document.getElementById("journal-select-cours");
    if (selectCours) {
      const courant = normaliserCours(
        document.getElementById("journal-cours")?.value || coursEnBaseCache[0] || ""
      );
      selectCours.innerHTML = coursEnBaseCache
        .map((c) => {
          const esc = escapeHtml(c);
          const sel = normaliserCours(c) === courant ? "selected" : "";
          return `<option value="${esc}" ${sel}>${escapeHtml(c)}</option>`;
        })
        .join("");
    }

    injecterBoutonSupprimerCours();
    rafraichirBandeDefilante("journal-cours-box");
  }

  function rendreBoutonsClasses() {
    const container = document.getElementById("journal-classes-bar");
    if (!container) return;

    const eleves = obtenirElevesDisponibles();
    const classes = [...new Set(eleves.map((e) => e.classe).filter(Boolean))];

    if (!classes.length) {
      container.innerHTML = `<span class="hint-text">Aucune classe disponible.</span>`;
      classeSelectionnee = "";
      return;
    }

    const selectClasse = document.getElementById("journal-classe");
    if (
      selectClasse &&
      selectClasse.value &&
      selectClasse.value !== "Toutes" &&
      classes.includes(selectClasse.value)
    ) {
      classeSelectionnee = selectClasse.value;
    } else if (!classeSelectionnee || !classes.includes(classeSelectionnee)) {
      classeSelectionnee = classes[0];
    }

    container.innerHTML = "";
    classes.forEach((cl) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "tab-btn";
      btn.textContent = cl;
      const active = cl === classeSelectionnee;
      btn.style.backgroundColor = active ? "#2563eb" : "#0f172a";
      btn.style.borderColor = active ? "#3b82f6" : "#475569";
      btn.style.color = "#ffffff";
      btn.addEventListener("click", async () => {
        classeSelectionnee = cl;
        if (selectClasse && [...selectClasse.options].some((o) => o.value === cl)) {
          selectClasse.value = cl;
        }
        const coursCourant = normaliserCours(
          document.getElementById("journal-cours")?.value || "PEDAGOGIE"
        );
        appliquerPonderationPourContexte(classeSelectionnee, coursCourant, periodeActuelle);
        rendreBoutonsClasses();
        await chargerEvaluationsEtRendreGrille();
      });
      container.appendChild(btn);
    });
  }

  async function chargerEvaluationsSupabase(cours, periode) {
    const { url, key } = obtenirConfigSupabase();
    if (!key) {
      evaluationsCache = [];
      return [];
    }

    const coursNorm = normaliserCours(cours);
    const periodeNorm = normaliserPeriode(periode);

    const params = new URLSearchParams({
      select: "*",
      periode: `eq.${periodeNorm}`,
      order: "num_travail.asc",
    });

    try {
      const res = await fetch(`${url}/rest/v1/evaluations?${params.toString()}`, {
        headers: headersJson(key, false),
      });

      if (!res.ok) {
        evaluationsCache = [];
        return [];
      }

      const rows = await res.json();
      evaluationsCache = rows.filter(
        (r) =>
          normaliserCours(r.cours) === coursNorm &&
          normaliserPeriode(r.periode) === periodeNorm
      );
      return evaluationsCache;
    } catch (_) {
      evaluationsCache = [];
      return [];
    }
  }

  function calculerTotalLigne(eleveUuid, maxPeriode) {
    let totalObtenu = 0;
    let totalMax = 0;

    for (let i = 0; i < NB_EVALUATIONS; i++) {
      const inputNote = document.getElementById(`note-${eleveUuid}-${i}`);
      const inputMax = document.getElementById(`journal-max-${i}`);
      if (!inputNote || !inputMax) continue;

      const maxVal = parseFloat(inputMax.value);
      const maxCol = !Number.isNaN(maxVal) && maxVal > 0 ? maxVal : 10;
      const raw = inputNote.value.trim();

      if (raw !== "") {
        const noteVal = parseFloat(raw);
        if (!Number.isNaN(noteVal)) {
          totalObtenu += noteVal;
          totalMax += maxCol;
          inputNote.style.color = noteVal < maxCol / 2 ? "#f87171" : "#ffffff";
        } else {
          inputNote.style.color = "#ffffff";
        }
      } else {
        inputNote.style.color = "#ffffff";
      }
    }

    const lblTot = document.getElementById(`tot-${eleveUuid}`);
    if (!lblTot) return 0;

    if (totalMax > 0) {
      const moyenne = Math.round((totalObtenu / totalMax) * maxPeriode);
      lblTot.textContent = String(moyenne);
      lblTot.style.color = moyenne < maxPeriode / 2 ? "#f87171" : "#4ade80";
      return moyenne;
    }

    lblTot.textContent = "0";
    lblTot.style.color = "#ffffff";
    return 0;
  }

  function recalculerTousLesTotaux() {
    const maxPeriode = lireMaxPeriodeActuel();
    const lblMaxTot = document.getElementById("journal-lbl-max-tot");
    if (lblMaxTot) {
      lblMaxTot.textContent = `/${Math.round(maxPeriode)}`;
    }

    const eleves = obtenirElevesDisponibles().filter((e) => e.classe === classeSelectionnee);
    eleves.forEach((e) => {
      if (e.uuid) {
        calculerTotalLigne(e.uuid, maxPeriode);
      }
    });
  }

  function rendreGrilleJournal() {
    const container = document.getElementById("journal-grille-container");
    if (!container) return;

    maintenirOngletJournalVisible();
    injecterBoutonRenommerCours();
    injecterBoutonSupprimerCours();

    const cours = normaliserCours(document.getElementById("journal-cours")?.value || "PEDAGOGIE");
    const maxPeriode = appliquerPonderationPourContexte(
      classeSelectionnee,
      cours,
      periodeActuelle
    );

    const elevesDispo = obtenirElevesDisponibles();
    if (!classeSelectionnee && elevesDispo.length > 0) {
      const premiereClasse = elevesDispo.find((e) => e.classe)?.classe || "";
      if (premiereClasse) classeSelectionnee = premiereClasse;
    }

    if (!classeSelectionnee) {
      container.innerHTML = `<p class="hint-text">Aucune classe disponible pour afficher la grille des travaux (T1–T10).</p>`;
      return;
    }

    const elevesClasse = elevesDispo.filter((e) => e.classe === classeSelectionnee);

    const mapDates = {};
    const mapTravaux = {};
    const mapMaxs = {};
    const mapNotes = {};

    for (const row of evaluationsCache) {
      const numT = Number(row.num_travail);
      if (!numT || numT < 1 || numT > NB_EVALUATIONS) continue;
      const idx = numT - 1;

      if (row.date_eval) mapDates[idx] = row.date_eval;
      if (row.type_travail) mapTravaux[idx] = row.type_travail;
      if (row.max_note !== null && row.max_note !== undefined) mapMaxs[idx] = row.max_note;

      if (row.eleve_uuid) {
        if (!mapNotes[row.eleve_uuid]) mapNotes[row.eleve_uuid] = {};
        mapNotes[row.eleve_uuid][idx] = row.note;
      }
    }

    let html = `
      <div class="journal-table-wrap">
        <table class="journal-table">
          <thead>
            <tr>
              <th class="col-eleve">Élève (${escapeHtml(classeSelectionnee)})</th>
              ${Array.from({ length: NB_EVALUATIONS }, (_, i) => `<th>T${i + 1}</th>`).join("")}
              <th class="col-total">TOT ${periodeActuelle}</th>
            </tr>
            <tr>
              <td class="label-ligne">DATE :</td>
              ${Array.from({ length: NB_EVALUATIONS }, (_, i) => `
                <td>
                  ${rendreCelluleDefilante(
                    `journal-date-box-${i}`,
                    `journal-date-${i}`,
                    "journal-input-head",
                    mapDates[i] || "",
                    "JJ/MM",
                    "text"
                  )}
                </td>
              `).join("")}
              <td id="journal-lbl-max-tot" class="col-total">/${Math.round(maxPeriode)}</td>
            </tr>
            <tr>
              <td class="label-ligne">TRAVAIL :</td>
              ${Array.from({ length: NB_EVALUATIONS }, (_, i) => `
                <td>
                  ${rendreCelluleDefilante(
                    `journal-travail-box-${i}`,
                    `journal-travail-${i}`,
                    "journal-input-head",
                    mapTravaux[i] || "",
                    "Devoir...",
                    "text"
                  )}
                </td>
              `).join("")}
              <td class="col-total"></td>
            </tr>
            <tr>
              <td class="label-ligne">MAX :</td>
              ${Array.from({ length: NB_EVALUATIONS }, (_, i) => `
                <td>
                  <input
                    type="number"
                    id="journal-max-${i}"
                    class="journal-input-head journal-max-input"
                    min="1"
                    step="any"
                    value="${formaterEntier(mapMaxs[i] ?? 10) || "10"}"
                  />
                </td>
              `).join("")}
              <td class="col-total"></td>
            </tr>
          </thead>
          <tbody>
    `;

    if (!elevesClasse.length) {
      html += `
        <tr>
          <td colspan="${NB_EVALUATIONS + 2}" class="hint-text">
            Aucun élève enregistré dans la classe ${escapeHtml(classeSelectionnee)} pour ${escapeHtml(cours)}.
          </td>
        </tr>
      `;
    } else {
      for (const e of elevesClasse) {
        const uid = e.uuid || `${e.nom}-${e.prenom}-${e.classe}`;
        const notesEleve = e.uuid && mapNotes[e.uuid] ? mapNotes[e.uuid] : {};
        html += `<tr><td class="col-eleve"><strong>${escapeHtml(nomCompletEleve(e))}</strong></td>`;

        for (let i = 0; i < NB_EVALUATIONS; i++) {
          const valStr = formaterEntier(notesEleve[i]);
          html += `
            <td>
              <input
                type="number"
                id="note-${uid}-${i}"
                class="journal-input-note"
                step="any"
                value="${valStr}"
              />
            </td>
          `;
        }

        html += `<td id="tot-${uid}" class="col-total">0</td></tr>`;
      }
    }

    html += `
          </tbody>
        </table>
      </div>
    `;

    container.innerHTML = html;

    for (let i = 0; i < NB_EVALUATIONS; i++) {
      lierChampDefilant(`journal-date-box-${i}`);
      lierChampDefilant(`journal-travail-box-${i}`);
    }

    document.querySelectorAll(".journal-max-input").forEach((inp) => {
      inp.addEventListener("input", recalculerTousLesTotaux);
      inp.addEventListener("change", recalculerTousLesTotaux);
    });

    document.querySelectorAll(".journal-input-note").forEach((inp) => {
      inp.addEventListener("input", recalculerTousLesTotaux);
      inp.addEventListener("change", recalculerTousLesTotaux);
    });

    recalculerTousLesTotaux();
  }

  async function chargerEvaluationsEtRendreGrille() {
    maintenirOngletJournalVisible();
    injecterBoutonRenommerCours();
    injecterBoutonSupprimerCours();
    await chargerPonderationsSupabase();
    rendreBoutonsClasses();
    await chargerListeCoursEnBase();
    const cours = normaliserCours(document.getElementById("journal-cours")?.value || "PEDAGOGIE");
    appliquerPonderationPourContexte(classeSelectionnee, cours, periodeActuelle);
    await chargerEvaluationsSupabase(cours, periodeActuelle);
    rendreGrilleJournal();
  }

  async function sauvegarderTravauxJournal(silencieux = false) {
    const { url, key } = obtenirConfigSupabase();
    if (!key) {
      afficherMessageJournal("Clé Supabase manquante dans app.js.", true);
      return false;
    }

    const cours = normaliserCours(document.getElementById("journal-cours")?.value || "PEDAGOGIE");
    if (!cours || !classeSelectionnee) {
      afficherMessageJournal("Veuillez renseigner un cours et sélectionner une classe.", true);
      return false;
    }

    demasquerCoursDansListe(cours);
    await enregistrerPonderation(classeSelectionnee, cours, periodeActuelle, lireMaxPeriodeActuel());

    const elevesClasse = obtenirElevesDisponibles().filter(
      (e) => e.classe === classeSelectionnee && e.uuid
    );

    const rowsToUpsert = [];
    const suppressions = [];

    for (const e of elevesClasse) {
      for (let i = 0; i < NB_EVALUATIONS; i++) {
        const numTravail = i + 1;
        const inputNote = document.getElementById(`note-${e.uuid}-${i}`);
        if (!inputNote) continue;

        const rawNote = inputNote.value.trim();
        const dateEval = (document.getElementById(`journal-date-${i}`)?.value || "").trim();
        const typeTravail =
          (document.getElementById(`journal-travail-${i}`)?.value || "").trim() ||
          `Travail ${numTravail}`;
        const maxVal = parseFloat(document.getElementById(`journal-max-${i}`)?.value || "10");
        const maxNote = !Number.isNaN(maxVal) && maxVal > 0 ? maxVal : 10;

        if (rawNote !== "") {
          const noteNum = parseFloat(rawNote);
          if (!Number.isNaN(noteNum)) {
            rowsToUpsert.push({
              eleve_uuid: e.uuid,
              cours,
              periode: periodeActuelle,
              num_travail: numTravail,
              date_eval: dateEval,
              type_travail: typeTravail,
              note: noteNum,
              max_note: maxNote,
              updated_at: new Date().toISOString(),
            });
          }
        } else {
          suppressions.push({ eleve_uuid: e.uuid, num_travail: numTravail });
        }
      }
    }

    try {
      for (let i = 0; i < rowsToUpsert.length; i += BATCH_SIZE) {
        const lot = rowsToUpsert.slice(i, i + BATCH_SIZE);
        const resUpsert = await fetch(
          `${url}/rest/v1/evaluations?on_conflict=eleve_uuid,cours,periode,num_travail`,
          {
            method: "POST",
            headers: headersJson(key, true),
            body: JSON.stringify(lot),
          }
        );
        if (!resUpsert.ok) {
          const errText = await resUpsert.text();
          afficherMessageJournal(`Erreur sauvegarde travaux : ${errText}`, true);
          return false;
        }
      }

      for (const sup of suppressions) {
        const delUrl =
          `${url}/rest/v1/evaluations?eleve_uuid=eq.${encodeURIComponent(sup.eleve_uuid)}` +
          `&cours=eq.${encodeURIComponent(cours)}` +
          `&periode=eq.${encodeURIComponent(periodeActuelle)}` +
          `&num_travail=eq.${sup.num_travail}`;
        await fetch(delUrl, {
          method: "DELETE",
          headers: headersJson(key, false),
        });
      }

      await chargerEvaluationsSupabase(cours, periodeActuelle);
      await chargerListeCoursEnBase();
      rendreGrilleJournal();
      if (!silencieux) {
        afficherMessageJournal(
          `Travaux enregistrés pour ${cours} (${periodeActuelle} — ${classeSelectionnee}).`
        );
      }
      return true;
    } catch (err) {
      afficherMessageJournal(`Erreur réseau : ${err.message}`, true);
      return false;
    }
  }

  async function cloturerPeriodeVersA6() {
    const ok = await sauvegarderTravauxJournal(true);
    if (!ok) return;

    const { url, key } = obtenirConfigSupabase();
    const cours = normaliserCours(document.getElementById("journal-cours")?.value || "PEDAGOGIE");
    const maxPeriode = lireMaxPeriodeActuel();
    await enregistrerPonderation(classeSelectionnee, cours, periodeActuelle, maxPeriode);

    const colonnePeriode = {
      P1: "p1",
      P2: "p2",
      P3: "p3",
      P4: "p4",
    }[periodeActuelle];

    if (!colonnePeriode) {
      afficherMessageJournal("Période invalide pour la clôture.", true);
      return;
    }

    const elevesClasse = obtenirElevesDisponibles().filter(
      (e) => e.classe === classeSelectionnee && e.uuid
    );

    const cotesPayload = elevesClasse.map((e) => {
      const notePeriode = calculerTotalLigne(e.uuid, maxPeriode);
      return {
        uuid: `${e.uuid}_${cours}`,
        eleve_uuid: e.uuid,
        cours,
        [colonnePeriode]: notePeriode,
        max_periode: maxPeriode,
        updated_at: new Date().toISOString(),
      };
    });

    if (!cotesPayload.length) {
      afficherMessageJournal("Aucun élève à clôturer vers le Cahier (A6).", true);
      return;
    }

    try {
      for (let i = 0; i < cotesPayload.length; i += BATCH_SIZE) {
        const lot = cotesPayload.slice(i, i + BATCH_SIZE);
        const resCotes = await fetch(`${url}/rest/v1/cotes?on_conflict=uuid`, {
          method: "POST",
          headers: headersJson(key, true),
          body: JSON.stringify(lot),
        });

        if (!resCotes.ok) {
          const errTxt = await resCotes.text();
          afficherMessageJournal(`Erreur clôture Cahier (A6) : ${errTxt}`, true);
          return;
        }
      }

      if (typeof chargerDonnees === "function") {
        await chargerDonnees();
      }
      maintenirOngletJournalVisible();

      afficherMessageJournal(
        `Période ${periodeActuelle} clôturée et envoyée vers le Cahier (A6) pour ${cours} (${classeSelectionnee}).`
      );
    } catch (err) {
      afficherMessageJournal(`Erreur lors de la clôture : ${err.message}`, true);
    }
  }

  async function importerEvaluationsDepuisDb(db, mapUuidExterne = null) {
    const rapport = { lues: 0, envoyees: 0, ignorees: 0, erreurs: [] };
    if (!db) return rapport;

    const { url, key } = obtenirConfigSupabase();
    if (!key) {
      rapport.erreurs.push("Clé Supabase manquante pour importer evaluations.");
      return rapport;
    }

    let resSql = null;
    const queries = [
      `SELECT el.nom, el.postnom, el.prenom, el.classe,
              ev.cours, ev.periode, ev.date_eval, ev.type_travail,
              ev.note, ev.max_note, ev.num_travail
       FROM evaluations ev
       JOIN eleves el ON ev.eleve_id = el.id`,
      `SELECT el.nom, el.postnom, el.prenom, el.classe,
              ev.cours, ev.periode, ev.date_eval, ev.type_travail,
              ev.note, ev.max_note, NULL
       FROM evaluations ev
       JOIN eleves el ON ev.eleve_id = el.id`,
    ];

    for (const q of queries) {
      try {
        resSql = db.exec(q);
        break;
      } catch (_) {}
    }

    if (!resSql || !resSql.length || !resSql[0].values.length) {
      return rapport;
    }

    const mapUuid = new Map();
    if (mapUuidExterne instanceof Map) {
      mapUuidExterne.forEach((v, k) => mapUuid.set(k, v));
    }

    obtenirElevesDisponibles().forEach((e) => {
      if (!e.uuid) return;
      const kFull = cleEleve(e.nom, e.prenom, e.classe, e.postnom);
      const kBase = cleEleve(e.nom, e.prenom, e.classe, "");
      mapUuid.set(kFull, e.uuid);
      if (!mapUuid.has(kBase)) mapUuid.set(kBase, e.uuid);
    });

    const rows = resSql[0].values;
    rapport.lues = rows.length;
    const payload = [];

    for (let idx = 0; idx < rows.length; idx++) {
      const r = rows[idx];
      const nom = String(r[0] || "").trim();
      const postnom = String(r[1] || "").trim();
      const prenom = String(r[2] || "").trim();
      const classe = String(r[3] || "").trim();
      const cours = normaliserCours(r[4]);
      const periode = normaliserPeriode(r[5]);
      const numTravail = Number(r[10]) || (idx % NB_EVALUATIONS) + 1;

      let eleveUuid =
        mapUuid.get(cleEleve(nom, prenom, classe, postnom)) ||
        mapUuid.get(cleEleve(nom, prenom, classe, ""));

      if (!eleveUuid && typeof genererUuidV5 === "function" && (nom || prenom)) {
        eleveUuid = await genererUuidV5(nom, prenom, classe);
      }

      if (!eleveUuid || !cours) {
        rapport.ignorees++;
        continue;
      }

      payload.push({
        eleve_uuid: eleveUuid,
        cours,
        periode,
        num_travail: numTravail,
        date_eval: String(r[6] || ""),
        type_travail: String(r[7] || `Travail ${numTravail}`),
        note: Number(r[8] || 0),
        max_note: Number(r[9] || 10),
        updated_at: new Date().toISOString(),
      });
    }

    if (!payload.length) {
      return rapport;
    }

    for (let i = 0; i < payload.length; i += BATCH_SIZE) {
      const lot = payload.slice(i, i + BATCH_SIZE);
      const res = await fetch(
        `${url}/rest/v1/evaluations?on_conflict=eleve_uuid,cours,periode,num_travail`,
        {
          method: "POST",
          headers: headersJson(key, true),
          body: JSON.stringify(lot),
        }
      );
      if (!res.ok) {
        const txt = await res.text();
        const errMsg = `evaluations lot ${Math.floor(i / BATCH_SIZE) + 1} (${res.status}): ${txt}`;
        console.error("[JournalA2]", errMsg);
        rapport.erreurs.push(errMsg);
        afficherMessageJournal(`Erreur import evaluations : ${errMsg}`, true);
      } else {
        rapport.envoyees += lot.length;
      }
    }

    await chargerEvaluationsEtRendreGrille();
    afficherMessageJournal(
      `Import A2 : ${rapport.envoyees}/${rapport.lues} ligne(s) synchronisée(s)` +
        (rapport.ignorees ? ` (${rapport.ignorees} ignorée(s))` : "") +
        (rapport.erreurs.length ? ` — ${rapport.erreurs[0]}` : ""),
      rapport.erreurs.length > 0
    );
    return rapport;
  }

  async function synchroniserToutComplet() {
    ponderationsChargeesDist = false;
    if (typeof chargerDonnees === "function") {
      await chargerDonnees();
    }
    await chargerEvaluationsEtRendreGrille();
  }

  function initialiserEventsJournal() {
    ponderationsCache = chargerPonderationsLocales();
    coursMasquesCache = chargerCoursMasquesLocaux();
    injecterBoutonRenommerCours();
    injecterBoutonSupprimerCours();

    const btnPdfCahier = document.getElementById("journal-btn-pdf-cahier");
    if (btnPdfCahier) {
      btnPdfCahier.addEventListener("click", () => {
        if (window.CahierOfficielPopup && typeof window.CahierOfficielPopup.ouvrir === "function") {
          window.CahierOfficielPopup.ouvrir();
        } else {
          afficherMessageJournal("Module PDF Cahier indisponible.", true);
        }
      });
    }

    const selPeriode = document.getElementById("journal-periode");
    if (selPeriode) {
      periodeActuelle = normaliserPeriode(selPeriode.value || "P1");
      selPeriode.addEventListener("change", async () => {
        periodeActuelle = normaliserPeriode(selPeriode.value);
        const coursCourant = normaliserCours(
          document.getElementById("journal-cours")?.value || "PEDAGOGIE"
        );
        appliquerPonderationPourContexte(classeSelectionnee, coursCourant, periodeActuelle);
        await chargerEvaluationsEtRendreGrille();
      });
    }

    const selCours = document.getElementById("journal-select-cours");
    if (selCours) {
      selCours.addEventListener("change", async () => {
        modeRenommageCoursActif = false;
        ancienCoursEnRenommage = "";
        mettreAJourEtatBoutonRenommer();
        const inpCours = document.getElementById("journal-cours");
        if (inpCours && selCours.value) {
          inpCours.value = selCours.value;
          rafraichirBandeDefilante("journal-cours-box");
        }
        const coursCourant = normaliserCours(selCours.value || "PEDAGOGIE");
        appliquerPonderationPourContexte(classeSelectionnee, coursCourant, periodeActuelle);
        await chargerEvaluationsEtRendreGrille();
      });
    }

    lierChampDefilant("journal-cours-box", () => {
      const coursCourant = normaliserCours(
        document.getElementById("journal-cours")?.value || "PEDAGOGIE"
      );
      if (!modeRenommageCoursActif) {
        appliquerPonderationPourContexte(classeSelectionnee, coursCourant, periodeActuelle);
      }
      recalculerTousLesTotaux();
    });

    const selClasse = document.getElementById("journal-classe");
    if (selClasse) {
      selClasse.addEventListener("change", async () => {
        if (selClasse.value && selClasse.value !== "Toutes") {
          classeSelectionnee = selClasse.value;
        }
        const coursCourant = normaliserCours(
          document.getElementById("journal-cours")?.value || "PEDAGOGIE"
        );
        appliquerPonderationPourContexte(classeSelectionnee, coursCourant, periodeActuelle);
        rendreBoutonsClasses();
        await chargerEvaluationsEtRendreGrille();
      });
    }

    const btnAppliquer = document.getElementById("journal-btn-appliquer");
    if (btnAppliquer) {
      btnAppliquer.addEventListener("click", async () => {
        const val = lireMaxPeriodeActuel();
        const inpCours = document.getElementById("journal-cours");
        const coursCourant = normaliserCours(inpCours?.value || "PEDAGOGIE");

        if (modeRenommageCoursActif && ancienCoursEnRenommage) {
          const resRenom = await renommerCoursEnBase(ancienCoursEnRenommage, coursCourant);
          modeRenommageCoursActif = false;
          ancienCoursEnRenommage = "";
          mettreAJourEtatBoutonRenommer();
          if (!resRenom.ok) {
            afficherMessageJournal(resRenom.message, true);
            return;
          }
          await enregistrerPonderation(classeSelectionnee, coursCourant, periodeActuelle, val);
          if (window.CoteA6 && typeof window.CoteA6.rafraichir === "function") {
            await window.CoteA6.rafraichir();
          }
          await chargerEvaluationsEtRendreGrille();
          afficherMessageJournal(resRenom.message);
          return;
        }

        demasquerCoursDansListe(coursCourant);
        await enregistrerPonderation(classeSelectionnee, coursCourant, periodeActuelle, val);
        await chargerEvaluationsEtRendreGrille();
        afficherMessageJournal(
          `Pondération /${Math.round(val)} enregistrée pour ${coursCourant} (${periodeActuelle} — ${classeSelectionnee || "Toutes"}).`
        );
      });
    }

    const maxPeriodeInput = document.getElementById("journal-max-periode");
    if (maxPeriodeInput) {
      maxPeriodeInput.addEventListener("input", recalculerTousLesTotaux);
      maxPeriodeInput.addEventListener("change", async () => {
        const val = lireMaxPeriodeActuel();
        const coursCourant = normaliserCours(
          document.getElementById("journal-cours")?.value || "PEDAGOGIE"
        );
        await enregistrerPonderation(classeSelectionnee, coursCourant, periodeActuelle, val);
        recalculerTousLesTotaux();
      });
    }

    const btnEnregistrer = document.getElementById("journal-btn-enregistrer");
    if (btnEnregistrer) {
      btnEnregistrer.addEventListener("click", () => sauvegarderTravauxJournal(false));
    }

    const btnCloturer = document.getElementById("journal-btn-cloturer");
    if (btnCloturer) {
      btnCloturer.addEventListener("click", cloturerPeriodeVersA6);
    }

    document.querySelectorAll('.tab-btn[data-tab="journal"]').forEach((btn) => {
      btn.addEventListener("click", async () => {
        await chargerEvaluationsEtRendreGrille();
      });
    });

    synchroniserPeriode();
    chargerListeCoursEnBase();
  }

  window.JournalA2 = {
    rafraichir: chargerEvaluationsEtRendreGrille,
    recalculer: recalculerTousLesTotaux,
    importerEvaluationsDepuisDb,
    synchroniserToutComplet,
  };

  window.addEventListener("DOMContentLoaded", () => {
    initialiserEventsJournal();
    setTimeout(() => {
      chargerEvaluationsEtRendreGrille();
    }, 450);
  });
})();