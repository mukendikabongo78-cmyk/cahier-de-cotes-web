(function () {
  let classeActiveA6 = "";
  let cotesCache = [];
  let coursCacheA6 = ["PEDAGOGIE", "EDUCATION CIVIQUE", "MATHEMATIQUES"];
  let parametresEcole = {
    id: "ecole_principale",
    nom_ecole: "",
    devise: "",
    telephones: "",
    adresse: "",
    ville: "",
    nom_professeur: "",
    titulaires_json: "{}",
    bandeau_message: "",
    logo_data: "",
  };
  let titulairesParClasse = {};
  let sousVueA6 = "grille"; // "grille" | "parametres" | "export"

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

  function escapeHtml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/"/g, "&quot;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");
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
    const num = Number(val || 0);
    if (Number.isNaN(num)) return "0";
    return String(Math.round(num));
  }

  function estEchecNote(val, maxBareme) {
    const n = Number(val || 0);
    const maxN = Number(maxBareme || 0);
    return n > 0 && maxN > 0 && n < maxN / 2;
  }

  function calculerLigneExportA6(row) {
    const r = row || {};
    const p1 = Number(r.p1 || 0);
    const p2 = Number(r.p2 || 0);
    const ex1 = Number(r.exam_s1 || 0);
    const p3 = Number(r.p3 || 0);
    const p4 = Number(r.p4 || 0);
    const ex2 = Number(r.exam_s2 || 0);

    const s1Complet = p1 > 0 && p2 > 0 && ex1 > 0;
    const s2Complet = p3 > 0 && p4 > 0 && ex2 > 0;
    const tgComplet = s1Complet && s2Complet;

    const t1Val = p1 + p2 + ex1;
    const t2Val = p3 + p4 + ex2;
    const tgVal = t1Val + t2Val;

    return {
      p1,
      p2,
      ex1,
      p3,
      p4,
      ex2,
      s1Complet,
      s2Complet,
      tgComplet,
      t1Val,
      t2Val,
      tgVal,
      vP1: p1 > 0 ? formaterEntier(p1) : "",
      vP2: p2 > 0 ? formaterEntier(p2) : "",
      vEx1: ex1 > 0 ? formaterEntier(ex1) : "",
      vT1: s1Complet && t1Val > 0 ? formaterEntier(t1Val) : "",
      vP3: p3 > 0 ? formaterEntier(p3) : "",
      vP4: p4 > 0 ? formaterEntier(p4) : "",
      vEx2: ex2 > 0 ? formaterEntier(ex2) : "",
      vT2: s2Complet && t2Val > 0 ? formaterEntier(t2Val) : "",
      vTG: tgComplet && tgVal > 0 ? formaterEntier(tgVal) : "",
    };
  }

  function lireCoursActuelA6() {
    const inp = document.getElementById("a6-input-cours");
    const val = (inp ? inp.value : "").trim();
    return val || "PEDAGOGIE";
  }

  function afficherMessageA6(texte, estErreur = false) {
    const el = document.getElementById("a6-feedback");
    if (!el) return;
    el.textContent = texte;
    el.style.color = estErreur ? "#f87171" : "#4ade80";
  }

  function maintenirOngletA6Visible() {
    const btnA6 = document.querySelector('.tab-btn[data-tab="cahier"]');
    const panelA6 = document.getElementById("tab-cahier");
    if (btnA6 && btnA6.classList.contains("active") && panelA6) {
      panelA6.classList.remove("hidden");
      panelA6.classList.add("active");
    }
  }

  function basculerSousVueA6(vue) {
    sousVueA6 = vue;
    maintenirOngletA6Visible();

    const vueGrille = document.getElementById("a6-vue-grille");
    const vueParams = document.getElementById("a6-vue-parametres");
    const vueExport = document.getElementById("a6-vue-export");

    if (vueGrille) vueGrille.classList.toggle("hidden", vue !== "grille");
    if (vueParams) vueParams.classList.toggle("hidden", vue !== "parametres");
    if (vueExport) vueExport.classList.toggle("hidden", vue !== "export");

    if (vue === "parametres") {
      rendreFormulaireParametres();
    } else if (vue === "export") {
      rendrePanneauExportA6();
    } else {
      rendreGrilleA6();
    }
  }

  async function chargerCoursEtMaxPeriodeA6(cours) {
    const { url, key } = obtenirConfigSupabase();
    const setCours = new Set(["PEDAGOGIE", "EDUCATION CIVIQUE", "MATHEMATIQUES"]);
    if (cours) setCours.add(cours);

    let maxPeriodeDetecte = 10;

    if (key) {
      try {
        const [resCotes, resEval] = await Promise.all([
          fetch(`${url}/rest/v1/cotes?select=cours,max_periode`, {
            headers: headersJson(key, false),
          }),
          fetch(`${url}/rest/v1/evaluations?select=cours,max_note`, {
            headers: headersJson(key, false),
          }),
        ]);

        if (resCotes.ok) {
          const rowsC = await resCotes.json();
          rowsC.forEach((r) => {
            if (r.cours) setCours.add(String(r.cours).trim());
            if (
              r.cours &&
              String(r.cours).trim().toUpperCase() === cours.toUpperCase() &&
              Number(r.max_periode) > 0
            ) {
              maxPeriodeDetecte = Number(r.max_periode);
            }
          });
        }

        if (resEval.ok) {
          const rowsE = await resEval.json();
          rowsE.forEach((r) => {
            if (r.cours) setCours.add(String(r.cours).trim());
          });
        }
      } catch (_) {
        // Garder valeurs par défaut en cas d'erreur réseau
      }
    }

    coursCacheA6 = [...setCours]
      .filter(Boolean)
      .sort((a, b) => a.localeCompare(b, "fr"));

    const selectCours = document.getElementById("a6-select-cours");
    if (selectCours) {
      selectCours.innerHTML = coursCacheA6
        .map((c) => {
          const esc = escapeHtml(c);
          const sel = c === cours ? "selected" : "";
          return `<option value="${esc}" ${sel}>${escapeHtml(c)}</option>`;
        })
        .join("");
    }

    const datalist = document.getElementById("a6-datalist-cours");
    if (datalist) {
      datalist.innerHTML = coursCacheA6
        .map((c) => `<option value="${escapeHtml(c)}"></option>`)
        .join("");
    }

    return maxPeriodeDetecte;
  }

  async function chargerCotesSupabase(cours) {
    const { url, key } = obtenirConfigSupabase();
    if (!key) {
      cotesCache = [];
      return [];
    }

    const params = new URLSearchParams({
      select: "*",
      cours: `eq.${cours}`,
    });

    try {
      const res = await fetch(`${url}/rest/v1/cotes?${params.toString()}`, {
        headers: headersJson(key, false),
      });
      if (!res.ok) {
        cotesCache = [];
        return [];
      }
      cotesCache = await res.json();
      return cotesCache;
    } catch (_) {
      cotesCache = [];
      return [];
    }
  }

  async function chargerParametresEcoleSupabase() {
    const { url, key } = obtenirConfigSupabase();
    if (!key) return parametresEcole;

    try {
      const res = await fetch(
        `${url}/rest/v1/parametres_ecole?id=eq.ecole_principale&select=*`,
        { headers: headersJson(key, false) }
      );
      if (res.ok) {
        const rows = await res.json();
        if (Array.isArray(rows) && rows.length > 0) {
          parametresEcole = { ...parametresEcole, ...rows[0] };
          try {
            titulairesParClasse = JSON.parse(parametresEcole.titulaires_json || "{}");
          } catch (_) {
            titulairesParClasse = {};
          }
          appliquerBandeauPersonnalise();
        }
      }
    } catch (_) {
      // Conserver les paramètres locaux
    }
    return parametresEcole;
  }

  function appliquerBandeauPersonnalise() {
    if (!parametresEcole.bandeau_message) return;
    const track = document.querySelector(".marquee-track");
    if (track) {
      track.innerHTML = `${escapeHtml(parametresEcole.bandeau_message)} &nbsp;&nbsp;&bull;&nbsp;&nbsp; Synchronisation Supabase active`;
    }
  }

  function rendreClassesA6() {
    const container = document.getElementById("a6-classes-bar");
    if (!container) return;

    const eleves = obtenirElevesDisponibles();
    const classes = [...new Set(eleves.map((e) => e.classe).filter(Boolean))];

    if (!classes.length) {
      container.innerHTML = `<span class="hint-text">Aucune classe disponible.</span>`;
      classeActiveA6 = "";
      return;
    }

    if (!classeActiveA6 || !classes.includes(classeActiveA6)) {
      classeActiveA6 = classes[0];
    }

    container.innerHTML = "";
    classes.forEach((cl) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "tab-btn";
      btn.textContent = cl;
      const active = cl === classeActiveA6;
      btn.style.backgroundColor = active ? "#2563eb" : "#0f172a";
      btn.style.borderColor = active ? "#3b82f6" : "#475569";
      btn.style.color = "#ffffff";
      btn.addEventListener("click", async () => {
        classeActiveA6 = cl;
        rendreClassesA6();
        rendreGrilleA6();
      });
      container.appendChild(btn);
    });
  }

  function calculerTotauxEleveA6(uid, maxP) {
    const m = maxP > 0 ? maxP : 10;
    const mExam = m * 2;
    const mSem = m * 4;
    const mGen = m * 8;

    const lire = (id, maxCol) => {
      const el = document.getElementById(id);
      if (!el) return 0;
      const val = parseFloat(el.value || "0");
      const n = Number.isNaN(val) ? 0 : val;
      el.style.color = n < maxCol / 2 ? "#f87171" : "#ffffff";
      return n;
    };

    const p1 = lire(`a6-p1-${uid}`, m);
    const p2 = lire(`a6-p2-${uid}`, m);
    const ex1 = lire(`a6-ex1-${uid}`, mExam);
    const p3 = lire(`a6-p3-${uid}`, m);
    const p4 = lire(`a6-p4-${uid}`, m);
    const ex2 = lire(`a6-ex2-${uid}`, mExam);

    const totS1 = p1 + p2 + ex1;
    const totS2 = p3 + p4 + ex2;
    const totGen = totS1 + totS2;

    const lblS1 = document.getElementById(`a6-tots1-${uid}`);
    const lblS2 = document.getElementById(`a6-tots2-${uid}`);
    const lblGen = document.getElementById(`a6-totgen-${uid}`);

    if (lblS1) {
      lblS1.textContent = formaterEntier(totS1);
      lblS1.style.color = totS1 < mSem / 2 ? "#f87171" : "#ffffff";
    }
    if (lblS2) {
      lblS2.textContent = formaterEntier(totS2);
      lblS2.style.color = totS2 < mSem / 2 ? "#f87171" : "#ffffff";
    }
    if (lblGen) {
      lblGen.textContent = formaterEntier(totGen);
      lblGen.style.color = totGen < mGen / 2 ? "#f87171" : "#4ade80";
    }

    return { p1, p2, ex1, totS1, p3, p4, ex2, totS2, totGen };
  }

  function rendreGrilleA6() {
    const container = document.getElementById("a6-grille-container");
    if (!container) return;

    maintenirOngletA6Visible();
    const cours = lireCoursActuelA6();
    const eleves = obtenirElevesDisponibles();

    if (!classeActiveA6 && eleves.length > 0) {
      classeActiveA6 = eleves.find((e) => e.classe)?.classe || "";
    }

    if (!classeActiveA6) {
      container.innerHTML = `<p class="hint-text">Aucune classe disponible pour afficher le Cahier de Cotes (A6).</p>`;
      return;
    }

    const elevesClasse = eleves.filter((e) => e.classe === classeActiveA6);

    const mapParEleve = {};
    cotesCache.forEach((row) => {
      if (row.eleve_uuid) {
        mapParEleve[row.eleve_uuid] = row;
      } else if (row.uuid && row.uuid.endsWith(`_${cours}`)) {
        const prefixUuid = row.uuid.slice(0, -(cours.length + 1));
        mapParEleve[prefixUuid] = row;
      }
    });

    const maxFromRow = cotesCache.find((r) => Number(r.max_periode) > 0)?.max_periode;
    const m = Math.round(Number(maxFromRow || 40));
    const mExam = m * 2;

    let html = `
      <div class="journal-table-wrap">
        <table class="journal-table a6-table">
          <thead>
            <tr>
              <th class="col-eleve">Élève (${escapeHtml(classeActiveA6)})</th>
              <th>P1 (/${m})</th>
              <th>P2 (/${m})</th>
              <th>Ex1 (/${mExam})</th>
              <th class="col-total">TOT S1</th>
              <th>P3 (/${m})</th>
              <th>P4 (/${m})</th>
              <th>Ex2 (/${mExam})</th>
              <th class="col-total">TOT S2</th>
              <th class="col-total">TOT GEN</th>
            </tr>
          </thead>
          <tbody>
    `;

    if (!elevesClasse.length) {
      html += `
        <tr>
          <td colspan="10" class="hint-text">
            Aucun élève dans la classe ${escapeHtml(classeActiveA6)} pour ${escapeHtml(cours)}.
          </td>
        </tr>
      `;
    } else {
      for (const e of elevesClasse) {
        const uid = e.uuid || `${e.nom}-${e.prenom}-${e.classe}`;
        const rowCote = (e.uuid && mapParEleve[e.uuid]) || {};

        html += `
          <tr>
            <td class="col-eleve"><strong>${escapeHtml(nomCompletEleve(e))}</strong></td>
            <td><input type="number" id="a6-p1-${uid}" class="journal-input-note a6-note-inp" data-uid="${uid}" step="any" value="${formaterEntier(rowCote.p1)}" /></td>
            <td><input type="number" id="a6-p2-${uid}" class="journal-input-note a6-note-inp" data-uid="${uid}" step="any" value="${formaterEntier(rowCote.p2)}" /></td>
            <td><input type="number" id="a6-ex1-${uid}" class="journal-input-note a6-note-inp" data-uid="${uid}" step="any" value="${formaterEntier(rowCote.exam_s1)}" /></td>
            <td id="a6-tots1-${uid}" class="col-total">0</td>
            <td><input type="number" id="a6-p3-${uid}" class="journal-input-note a6-note-inp" data-uid="${uid}" step="any" value="${formaterEntier(rowCote.p3)}" /></td>
            <td><input type="number" id="a6-p4-${uid}" class="journal-input-note a6-note-inp" data-uid="${uid}" step="any" value="${formaterEntier(rowCote.p4)}" /></td>
            <td><input type="number" id="a6-ex2-${uid}" class="journal-input-note a6-note-inp" data-uid="${uid}" step="any" value="${formaterEntier(rowCote.exam_s2)}" /></td>
            <td id="a6-tots2-${uid}" class="col-total">0</td>
            <td id="a6-totgen-${uid}" class="col-total">0</td>
          </tr>
        `;
      }
    }

    html += `
          </tbody>
        </table>
      </div>
    `;

    container.innerHTML = html;

    document.querySelectorAll(".a6-note-inp").forEach((inp) => {
      const maj = () => calculerTotauxEleveA6(inp.dataset.uid, m);
      inp.addEventListener("input", maj);
      inp.addEventListener("change", maj);
    });

    elevesClasse.forEach((e) => {
      const uid = e.uuid || `${e.nom}-${e.prenom}-${e.classe}`;
      calculerTotauxEleveA6(uid, m);
    });
  }

  async function chargerEtAfficherA6() {
    maintenirOngletA6Visible();
    const cours = lireCoursActuelA6();
    await chargerCoursEtMaxPeriodeA6(cours);
    await chargerCotesSupabase(cours);
    rendreClassesA6();
    if (sousVueA6 === "grille") {
      rendreGrilleA6();
    }
  }

  async function sauvegarderToutesLesCotesA6() {
    const { url, key } = obtenirConfigSupabase();
    if (!key) {
      afficherMessageA6("Clé Supabase manquante.", true);
      return;
    }

    const cours = lireCoursActuelA6();
    const elevesClasse = obtenirElevesDisponibles().filter(
      (e) => e.classe === classeActiveA6 && e.uuid
    );

    if (!elevesClasse.length) {
      afficherMessageA6("Aucun élève à enregistrer pour cette classe.", true);
      return;
    }

    const maxFromRow = cotesCache.find((r) => Number(r.max_periode) > 0)?.max_periode;
    const maxP = Number(maxFromRow || 40);

    const payload = elevesClasse.map((e) => {
      const tot = calculerTotauxEleveA6(e.uuid, maxP);
      return {
        uuid: `${e.uuid}_${cours}`,
        eleve_uuid: e.uuid,
        cours,
        p1: tot.p1,
        p2: tot.p2,
        exam_s1: tot.ex1,
        p3: tot.p3,
        p4: tot.p4,
        exam_s2: tot.ex2,
        max_periode: maxP,
        max_exam: maxP * 2,
        updated_at: new Date().toISOString(),
      };
    });

    try {
      const res = await fetch(`${url}/rest/v1/cotes?on_conflict=uuid`, {
        method: "POST",
        headers: headersJson(key, true),
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const errTxt = await res.text();
        afficherMessageA6(`Erreur enregistrement cotes : ${errTxt}`, true);
        return;
      }
      await chargerCotesSupabase(cours);
      rendreGrilleA6();
      afficherMessageA6(
        `Toutes les cotes (${cours} — ${classeActiveA6}) ont été enregistrées dans Supabase.`
      );
    } catch (err) {
      afficherMessageA6(`Erreur réseau : ${err.message}`, true);
    }
  }

  function rendreFormulaireParametres() {
    const container = document.getElementById("a6-vue-parametres");
    if (!container) return;

    const classes = [...new Set(obtenirElevesDisponibles().map((e) => e.classe).filter(Boolean))];
    const classeTitulaireDefaut = classeActiveA6 || classes[0] || "";

    const optionsClassesHtml = classes
      .map(
        (c) =>
          `<option value="${escapeHtml(c)}" ${c === classeTitulaireDefaut ? "selected" : ""}>${escapeHtml(c)}</option>`
      )
      .join("");

    container.innerHTML = `
      <div class="card" style="margin-top: 12px;">
        <div class="section-header" style="display:flex; justify-content:space-between; align-items:center; gap:10px; flex-wrap:wrap;">
          <h3>Paramètres de l'Établissement &amp; En-tête PDF</h3>
          <button type="button" id="a6-btn-retour-params" class="btn btn-primary">&lt; Retour au Cahier (A6)</button>
        </div>

        <div class="form-grid" style="margin-top: 12px;">
          <input type="text" id="param-nom-ecole" placeholder="Nom de l'école (Ligne 1)" value="${escapeHtml(parametresEcole.nom_ecole)}" />
          <input type="text" id="param-devise" placeholder="Devise de l'école (Ligne 2)" value="${escapeHtml(parametresEcole.devise)}" />
          <input type="text" id="param-telephones" placeholder="Téléphones (Ligne 3)" value="${escapeHtml(parametresEcole.telephones)}" />
          <input type="text" id="param-adresse" placeholder="Adresse / Rue / Quartier (Ligne 4)" value="${escapeHtml(parametresEcole.adresse)}" />
          <input type="text" id="param-ville" placeholder="Ville (Ligne 5)" value="${escapeHtml(parametresEcole.ville)}" />
          <input type="text" id="param-professeur" placeholder="Nom du Professeur" value="${escapeHtml(parametresEcole.nom_professeur)}" />
        </div>

        <div class="form-grid" style="margin-top: 10px;">
          <select id="param-classe-titulaire" title="Classe du titulaire">
            ${optionsClassesHtml || `<option value="">Aucune classe</option>`}
          </select>
          <input
            type="text"
            id="param-nom-titulaire"
            placeholder="Nom du Titulaire de la classe"
            value="${escapeHtml(titulairesParClasse[classeTitulaireDefaut] || "")}"
          />
          <input
            type="text"
            id="param-bandeau"
            placeholder="Message de la bande défilante"
            value="${escapeHtml(parametresEcole.bandeau_message)}"
          />
        </div>

        <div class="form-grid" style="margin-top: 10px; align-items: center;">
          <input
            type="text"
            id="param-logo-apercu-txt"
            readonly
            placeholder="Logo de l'école (Image)"
            value="${parametresEcole.logo_data ? "Logo chargé (image sélectionnée)" : ""}"
          />
          <input type="file" id="param-logo-file" accept="image/*" style="display:none;" />
          <button type="button" id="param-btn-parcourir-logo" class="btn btn-primary">Parcourir...</button>
          <img
            id="param-logo-img"
            src="${parametresEcole.logo_data ? escapeHtml(parametresEcole.logo_data) : ""}"
            alt="Logo école"
            style="max-height:56px; border-radius:6px; ${parametresEcole.logo_data ? "" : "display:none;"}"
          />
        </div>

        <div style="margin-top: 14px;">
          <button type="button" id="param-btn-enregistrer" class="btn btn-success" style="width:100%;">
            Enregistrer les paramètres
          </button>
        </div>
        <p id="a6-params-feedback" class="feedback"></p>
      </div>
    `;

    document.getElementById("a6-btn-retour-params")?.addEventListener("click", () => {
      basculerSousVueA6("grille");
    });

    const selClasseTit = document.getElementById("param-classe-titulaire");
    const inpNomTit = document.getElementById("param-nom-titulaire");
    if (selClasseTit && inpNomTit) {
      selClasseTit.addEventListener("change", () => {
        inpNomTit.value = titulairesParClasse[selClasseTit.value] || "";
      });
      inpNomTit.addEventListener("input", () => {
        if (selClasseTit.value) {
          titulairesParClasse[selClasseTit.value] = inpNomTit.value;
        }
      });
    }

    const fileInput = document.getElementById("param-logo-file");
    document.getElementById("param-btn-parcourir-logo")?.addEventListener("click", () => {
      fileInput?.click();
    });

    fileInput?.addEventListener("change", () => {
      const fichier = fileInput.files && fileInput.files[0];
      if (!fichier) return;
      const reader = new FileReader();
      reader.onload = () => {
        parametresEcole.logo_data = String(reader.result || "");
        const txt = document.getElementById("param-logo-apercu-txt");
        const img = document.getElementById("param-logo-img");
        if (txt) txt.value = fichier.name;
        if (img) {
          img.src = parametresEcole.logo_data;
          img.style.display = "inline-block";
        }
      };
      reader.readAsDataURL(fichier);
    });

    document.getElementById("param-btn-enregistrer")?.addEventListener("click", enregistrerParametresEcole);
  }

  async function enregistrerParametresEcole() {
    const { url, key } = obtenirConfigSupabase();
    const selClasseTit = document.getElementById("param-classe-titulaire")?.value || "";
    const nomTit = (document.getElementById("param-nom-titulaire")?.value || "").trim();
    if (selClasseTit) {
      titulairesParClasse[selClasseTit] = nomTit;
    }

    parametresEcole = {
      id: "ecole_principale",
      nom_ecole: (document.getElementById("param-nom-ecole")?.value || "").trim(),
      devise: (document.getElementById("param-devise")?.value || "").trim(),
      telephones: (document.getElementById("param-telephones")?.value || "").trim(),
      adresse: (document.getElementById("param-adresse")?.value || "").trim(),
      ville: (document.getElementById("param-ville")?.value || "").trim(),
      nom_professeur: (document.getElementById("param-professeur")?.value || "").trim(),
      titulaires_json: JSON.stringify(titulairesParClasse),
      bandeau_message: (document.getElementById("param-bandeau")?.value || "").trim(),
      logo_data: parametresEcole.logo_data || "",
      updated_at: new Date().toISOString(),
    };

    appliquerBandeauPersonnalise();

    const fb = document.getElementById("a6-params-feedback");
    if (!key) {
      if (fb) {
        fb.textContent = "Paramètres appliqués localement (clé Supabase absente).";
        fb.style.color = "#4ade80";
      }
      return;
    }

    try {
      const res = await fetch(`${url}/rest/v1/parametres_ecole?on_conflict=id`, {
        method: "POST",
        headers: headersJson(key, true),
        body: JSON.stringify(parametresEcole),
      });
      if (!res.ok) {
        const errTxt = await res.text();
        if (fb) {
          fb.textContent = `Erreur sauvegarde paramètres : ${errTxt}`;
          fb.style.color = "#f87171";
        }
        return;
      }
      if (fb) {
        fb.textContent = "Paramètres de l'établissement enregistrés avec succès.";
        fb.style.color = "#4ade80";
      }
    } catch (err) {
      if (fb) {
        fb.textContent = `Erreur réseau : ${err.message}`;
        fb.style.color = "#f87171";
      }
    }
  }

  function rendrePanneauExportA6() {
    const container = document.getElementById("a6-vue-export");
    if (!container) return;

    const classes = [...new Set(obtenirElevesDisponibles().map((e) => e.classe).filter(Boolean))];
    const optionsPeriode = [
      ["Grille Complète (P1-TG)", "TOUT"],
      ["Période P1", "P1"],
      ["Période P2", "P2"],
      ["1er Semestre (S1)", "S1"],
      ["Période P3", "P3"],
      ["Période P4", "P4"],
      ["2ème Semestre (S2)", "S2"],
    ];

    container.innerHTML = `
      <div class="card" style="margin-top: 12px;">
        <div class="section-header" style="display:flex; justify-content:space-between; align-items:center; gap:10px; flex-wrap:wrap;">
          <h3>Options d'Impression / Exportation PDF</h3>
          <button type="button" id="a6-btn-retour-export" class="btn btn-primary">&lt; Retour au Cahier (A6)</button>
        </div>

        <div class="form-grid" style="margin-top: 12px;">
          <select id="a6-export-periode" title="Rubrique ou période">
            ${optionsPeriode
              .map(([lib, code]) => `<option value="${code}">${escapeHtml(lib)}</option>`)
              .join("")}
          </select>
        </div>

        <div style="margin-top: 12px;">
          <strong>Sélection multiple de classes :</strong>
          <div id="a6-multi-classes-list" style="display:flex; flex-wrap:wrap; gap:10px; margin-top:8px;">
            ${classes
              .map(
                (c) => `
              <label style="display:inline-flex; align-items:center; gap:6px; background:#0f172a; padding:6px 10px; border-radius:6px; border:1px solid #475569;">
                <input type="checkbox" class="a6-chk-classe" value="${escapeHtml(c)}" />
                <span>${escapeHtml(c)}</span>
              </label>
            `
              )
              .join("")}
          </div>
        </div>

        <div class="form-grid" style="margin-top: 14px;">
          <button type="button" id="a6-btn-exp-active" class="btn btn-primary">
            Exporter / Imprimer (${escapeHtml(classeActiveA6 || "Classe active")})
          </button>
          <button type="button" id="a6-btn-exp-toutes" class="btn btn-primary">
            Exporter / Imprimer (Toutes les classes)
          </button>
          <button type="button" id="a6-btn-exp-multi" class="btn btn-success">
            Exporter / Imprimer (Sélection de classes)
          </button>
        </div>
        <div id="a6-apercu-impression" style="margin-top: 16px;"></div>
      </div>
    `;

    document.getElementById("a6-btn-retour-export")?.addEventListener("click", () => {
      basculerSousVueA6("grille");
    });

    document.getElementById("a6-btn-exp-active")?.addEventListener("click", () => {
      const p = document.getElementById("a6-export-periode")?.value || "TOUT";
      genererApercuEtImprimerA6(classeActiveA6 ? [classeActiveA6] : [], p);
    });

    document.getElementById("a6-btn-exp-toutes")?.addEventListener("click", () => {
      const p = document.getElementById("a6-export-periode")?.value || "TOUT";
      genererApercuEtImprimerA6(classes, p);
    });

    document.getElementById("a6-btn-exp-multi")?.addEventListener("click", () => {
      const p = document.getElementById("a6-export-periode")?.value || "TOUT";
      const coches = [...document.querySelectorAll(".a6-chk-classe:checked")].map((el) => el.value);
      genererApercuEtImprimerA6(coches, p);
    });
  }

  function obtenirBaremesA6() {
    const maxFromRow = cotesCache.find((r) => Number(r.max_periode) > 0)?.max_periode;
    const m = Math.round(Number(maxFromRow || 40));
    return {
      m,
      ex: m * 2,
      t1: m * 4,
      t2: m * 4,
      tg: m * 8,
    };
  }

  function construireHtmlPageGrilleOfficielle(cl, cours, periodeFiltre, elevesCl, mapParEleve, baremes) {
    const titulaire = titulairesParClasse[cl] || "";
    const professeur = parametresEcole.nom_professeur || "";
    const minLignes = 10;
    const totalLignes = Math.max(elevesCl.length, minLignes);

    let lignesHtml = "";
    for (let idx = 0; idx < totalLignes; idx++) {
      const numStr = String(idx + 1).padStart(2, "0");
      const e = elevesCl[idx];

      if (e) {
        const r = (e.uuid && mapParEleve[e.uuid]) || {};
        const c = calculerLigneExportA6(r);

        const stP1 = estEchecNote(c.p1, baremes.m) ? "color:#dc2626;font-weight:bold;" : "";
        const stP2 = estEchecNote(c.p2, baremes.m) ? "color:#dc2626;font-weight:bold;" : "";
        const stEx1 = estEchecNote(c.ex1, baremes.ex) ? "color:#dc2626;font-weight:bold;" : "";
        const stT1 =
          c.s1Complet && estEchecNote(c.t1Val, baremes.t1) ? "color:#dc2626;font-weight:bold;" : "";
        const stP3 = estEchecNote(c.p3, baremes.m) ? "color:#dc2626;font-weight:bold;" : "";
        const stP4 = estEchecNote(c.p4, baremes.m) ? "color:#dc2626;font-weight:bold;" : "";
        const stEx2 = estEchecNote(c.ex2, baremes.ex) ? "color:#dc2626;font-weight:bold;" : "";
        const stT2 =
          c.s2Complet && estEchecNote(c.t2Val, baremes.t2) ? "color:#dc2626;font-weight:bold;" : "";
        const stTG =
          c.tgComplet && estEchecNote(c.tgVal, baremes.tg) ? "color:#dc2626;font-weight:bold;" : "";

        lignesHtml += `
          <tr>
            <td style="border:1px solid #1e293b;padding:4px;text-align:center;">${numStr}</td>
            <td style="border:1px solid #1e293b;padding:4px 6px;text-align:left;white-space:nowrap;">${escapeHtml(nomCompletEleve(e))}</td>
            <td style="border:1px solid #1e293b;padding:4px;text-align:center;${stP1}">${c.vP1}</td>
            <td style="border:1px solid #1e293b;padding:4px;text-align:center;${stP2}">${c.vP2}</td>
            <td style="border:1px solid #1e293b;padding:4px;text-align:center;${stEx1}">${c.vEx1}</td>
            <td style="border:1px solid #1e293b;padding:4px;text-align:center;${stT1}">${c.vT1}</td>
            <td style="border:1px solid #1e293b;padding:4px;text-align:center;${stP3}">${c.vP3}</td>
            <td style="border:1px solid #1e293b;padding:4px;text-align:center;${stP4}">${c.vP4}</td>
            <td style="border:1px solid #1e293b;padding:4px;text-align:center;${stEx2}">${c.vEx2}</td>
            <td style="border:1px solid #1e293b;padding:4px;text-align:center;${stT2}">${c.vT2}</td>
            <td style="border:1px solid #1e293b;padding:4px;text-align:center;${stTG}">${c.vTG}</td>
          </tr>
        `;
      } else {
        lignesHtml += `
          <tr>
            <td style="border:1px solid #1e293b;padding:5px;text-align:center;">${numStr}</td>
            <td style="border:1px solid #1e293b;padding:5px 6px;"></td>
            <td style="border:1px solid #1e293b;padding:5px;"></td>
            <td style="border:1px solid #1e293b;padding:5px;"></td>
            <td style="border:1px solid #1e293b;padding:5px;"></td>
            <td style="border:1px solid #1e293b;padding:5px;"></td>
            <td style="border:1px solid #1e293b;padding:5px;"></td>
            <td style="border:1px solid #1e293b;padding:5px;"></td>
            <td style="border:1px solid #1e293b;padding:5px;"></td>
            <td style="border:1px solid #1e293b;padding:5px;"></td>
            <td style="border:1px solid #1e293b;padding:5px;"></td>
          </tr>
        `;
      }
    }

    const logoHtml = parametresEcole.logo_data
      ? `<img src="${escapeHtml(parametresEcole.logo_data)}" alt="Logo" style="width:74px;height:74px;object-fit:contain;" />`
      : `<div style="width:74px;height:74px;"></div>`;

    return `
      <div class="a6-pdf-page" style="background:#ffffff;color:#0f172a;padding:22px 26px;font-family:'Times New Roman',Georgia,serif;page-break-after:always;break-after:page;">
        <div style="display:grid;grid-template-columns:84px 1fr 84px;align-items:center;gap:8px;margin-bottom:14px;">
          <div>${logoHtml}</div>
          <div style="text-align:center;line-height:1.35;">
            <div style="font-size:17px;font-weight:bold;text-transform:uppercase;">${escapeHtml(parametresEcole.nom_ecole || "ÉTABLISSEMENT SCOLAIRE")}</div>
            ${parametresEcole.devise ? `<div style="font-size:12px;font-style:italic;">${escapeHtml(parametresEcole.devise)}</div>` : ""}
            ${parametresEcole.telephones ? `<div style="font-size:12px;">Tél : ${escapeHtml(parametresEcole.telephones)}</div>` : ""}
            ${parametresEcole.adresse ? `<div style="font-size:12px;">${escapeHtml(parametresEcole.adresse)}</div>` : ""}
            ${parametresEcole.ville ? `<div style="font-size:12px;">${escapeHtml(parametresEcole.ville)}</div>` : ""}
          </div>
          <div></div>
        </div>

        <div style="display:flex;justify-content:space-between;font-size:13px;font-weight:bold;margin-bottom:6px;">
          <span>PROFESSEUR : ${escapeHtml(professeur)}</span>
          <span>COURS : ${escapeHtml(cours)}</span>
        </div>

        <div style="display:flex;justify-content:space-between;font-size:13px;font-weight:bold;margin-bottom:14px;">
          <span>CLASSE : ${escapeHtml(cl)}</span>
          <span>TITULAIRE : ${escapeHtml(titulaire)}</span>
        </div>

        <div style="text-align:center;font-size:15px;font-weight:bold;letter-spacing:0.5px;margin-bottom:10px;">
          GRILLE DES POINTS (${escapeHtml(periodeFiltre)})
        </div>

        <table style="width:100%;border-collapse:collapse;font-size:12px;">
          <thead>
            <tr>
              <th rowspan="2" style="border:1px solid #1e293b;padding:5px;width:36px;">N°</th>
              <th rowspan="2" style="border:1px solid #1e293b;padding:5px;text-align:center;">NOM &amp; POST-NOM</th>
              <th style="border:1px solid #1e293b;padding:4px;width:44px;">P1</th>
              <th style="border:1px solid #1e293b;padding:4px;width:44px;">P2</th>
              <th style="border:1px solid #1e293b;padding:4px;width:48px;">EX1</th>
              <th style="border:1px solid #1e293b;padding:4px;width:46px;">T1</th>
              <th style="border:1px solid #1e293b;padding:4px;width:44px;">P3</th>
              <th style="border:1px solid #1e293b;padding:4px;width:44px;">P4</th>
              <th style="border:1px solid #1e293b;padding:4px;width:48px;">EX2</th>
              <th style="border:1px solid #1e293b;padding:4px;width:46px;">T2</th>
              <th style="border:1px solid #1e293b;padding:4px;width:52px;">T.G</th>
            </tr>
            <tr style="font-weight:bold;">
              <th style="border:1px solid #1e293b;padding:3px;">${baremes.m}</th>
              <th style="border:1px solid #1e293b;padding:3px;">${baremes.m}</th>
              <th style="border:1px solid #1e293b;padding:3px;">${baremes.ex}</th>
              <th style="border:1px solid #1e293b;padding:3px;">${baremes.t1}</th>
              <th style="border:1px solid #1e293b;padding:3px;">${baremes.m}</th>
              <th style="border:1px solid #1e293b;padding:3px;">${baremes.m}</th>
              <th style="border:1px solid #1e293b;padding:3px;">${baremes.ex}</th>
              <th style="border:1px solid #1e293b;padding:3px;">${baremes.t2}</th>
              <th style="border:1px solid #1e293b;padding:3px;">${baremes.tg}</th>
            </tr>
          </thead>
          <tbody>
            ${lignesHtml}
          </tbody>
        </table>
      </div>
    `;
  }

  async function telechargerPdfOfficielA6(listeClasses, periodeFiltre) {
    const cours = lireCoursActuelA6();
    const eleves = obtenirElevesDisponibles();
    const baremes = obtenirBaremesA6();
    const mapParEleve = {};
    cotesCache.forEach((row) => {
      if (row.eleve_uuid) mapParEleve[row.eleve_uuid] = row;
    });

    const jsPdfLib = window.jspdf && window.jspdf.jsPDF;
    if (!jsPdfLib) {
      afficherMessageA6("Bibliothèque PDF non chargée : vérifiez la connexion internet.", true);
      return;
    }

    const doc = new jsPdfLib({ orientation: "portrait", unit: "mm", format: "a4" });
    const pageWidth = doc.internal.pageSize.getWidth();
    const minLignes = 10;

    listeClasses.forEach((cl, pageIdx) => {
      if (pageIdx > 0) doc.addPage();

      const elevesCl = eleves.filter((e) => e.classe === cl);
      const titulaire = titulairesParClasse[cl] || "";
      const professeur = parametresEcole.nom_professeur || "";
      let y = 14;

      if (parametresEcole.logo_data) {
        try {
          const fmt = parametresEcole.logo_data.includes("image/png") ? "PNG" : "JPEG";
          doc.addImage(parametresEcole.logo_data, fmt, 15, 11, 22, 22);
        } catch (_) {
          // Ignorer si format image non supporté
        }
      }

      doc.setFont("times", "bold");
      doc.setFontSize(13);
      doc.text((parametresEcole.nom_ecole || "ÉTABLISSEMENT SCOLAIRE").toUpperCase(), pageWidth / 2, y, {
        align: "center",
      });
      y += 5;

      doc.setFont("times", "italic");
      doc.setFontSize(9.5);
      if (parametresEcole.devise) {
        doc.text(parametresEcole.devise, pageWidth / 2, y, { align: "center" });
        y += 4.5;
      }

      doc.setFont("times", "normal");
      doc.setFontSize(9.5);
      if (parametresEcole.telephones) {
        doc.text(`Tél : ${parametresEcole.telephones}`, pageWidth / 2, y, { align: "center" });
        y += 4.5;
      }
      if (parametresEcole.adresse) {
        doc.text(parametresEcole.adresse, pageWidth / 2, y, { align: "center" });
        y += 4.5;
      }
      if (parametresEcole.ville) {
        doc.text(parametresEcole.ville, pageWidth / 2, y, { align: "center" });
        y += 6;
      } else {
        y += 3;
      }

      y = Math.max(y, 38);
      doc.setFont("times", "bold");
      doc.setFontSize(10);
      doc.text(`PROFESSEUR : ${professeur}`, 15, y);
      doc.text(`COURS : ${cours}`, pageWidth - 15, y, { align: "right" });
      y += 5.5;

      doc.text(`CLASSE : ${cl}`, 15, y);
      doc.text(`TITULAIRE : ${titulaire}`, pageWidth - 15, y, { align: "right" });
      y += 8;

      doc.setFontSize(12);
      doc.text(`GRILLE DES POINTS (${periodeFiltre})`, pageWidth / 2, y, { align: "center" });
      y += 6;

      const cols = [
        { label: "N°", w: 10, max: 0, checkEchec: true },
        { label: "NOM & POST-NOM", w: 68, max: 0, checkEchec: true },
        { label: "P1", sub: String(baremes.m), w: 11, max: baremes.m, checkEchec: true },
        { label: "P2", sub: String(baremes.m), w: 11, max: baremes.m, checkEchec: true },
        { label: "EX1", sub: String(baremes.ex), w: 12, max: baremes.ex, checkEchec: true },
        { label: "T1", sub: String(baremes.t1), w: 12, max: baremes.t1, checkEchec: false },
        { label: "P3", sub: String(baremes.m), w: 11, max: baremes.m, checkEchec: true },
        { label: "P4", sub: String(baremes.m), w: 11, max: baremes.m, checkEchec: true },
        { label: "EX2", sub: String(baremes.ex), w: 12, max: baremes.ex, checkEchec: true },
        { label: "T2", sub: String(baremes.t2), w: 12, max: baremes.t2, checkEchec: false },
        { label: "T.G", sub: String(baremes.tg), w: 12, max: baremes.tg, checkEchec: false },
      ];

      let x = 15;
      doc.setFont("times", "bold");
      doc.setFontSize(8.5);
      cols.forEach((c) => {
        doc.rect(x, y, c.w, 9);
        doc.text(c.label, x + c.w / 2, y + 3.6, { align: "center" });
        if (c.sub) {
          doc.text(c.sub, x + c.w / 2, y + 7.6, { align: "center" });
        }
        x += c.w;
      });
      y += 9;

      const totalLignes = Math.max(elevesCl.length, minLignes);
      doc.setFontSize(8.5);

      for (let i = 0; i < totalLignes; i++) {
        if (y > 276) {
          doc.addPage();
          y = 16;
        }
        const numStr = String(i + 1).padStart(2, "0");
        const e = elevesCl[i];
        let vals = [numStr, "", "", "", "", "", "", "", "", "", ""];
        let rawNums = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
        let echecFlags = [false, false, false, false, false, false, false, false, false, false, false];

        if (e) {
          const r = (e.uuid && mapParEleve[e.uuid]) || {};
          const c = calculerLigneExportA6(r);

          rawNums = [0, 0, c.p1, c.p2, c.ex1, c.t1Val, c.p3, c.p4, c.ex2, c.t2Val, c.tgVal];
          vals = [
            numStr,
            nomCompletEleve(e),
            c.vP1,
            c.vP2,
            c.vEx1,
            c.vT1,
            c.vP3,
            c.vP4,
            c.vEx2,
            c.vT2,
            c.vTG,
          ];
          echecFlags = [
            false,
            false,
            estEchecNote(c.p1, baremes.m),
            estEchecNote(c.p2, baremes.m),
            estEchecNote(c.ex1, baremes.ex),
            c.s1Complet && estEchecNote(c.t1Val, baremes.t1),
            estEchecNote(c.p3, baremes.m),
            estEchecNote(c.p4, baremes.m),
            estEchecNote(c.ex2, baremes.ex),
            c.s2Complet && estEchecNote(c.t2Val, baremes.t2),
            c.tgComplet && estEchecNote(c.tgVal, baremes.tg),
          ];
        }

        x = 15;
        cols.forEach((c, idxCol) => {
          doc.rect(x, y, c.w, 6.2);
          const txt = vals[idxCol] || "";
          if (idxCol >= 2 && echecFlags[idxCol]) {
            doc.setTextColor(220, 38, 38);
            doc.setFont("times", "bold");
          } else {
            doc.setTextColor(15, 23, 42);
            doc.setFont("times", "normal");
          }
          if (idxCol === 1) {
            doc.text(txt, x + 1.5, y + 4.1);
          } else {
            doc.text(txt, x + c.w / 2, y + 4.1, { align: "center" });
          }
          x += c.w;
        });
        doc.setTextColor(15, 23, 42);
        doc.setFont("times", "normal");
        y += 6.2;
      }
    });

    const nomClassesFichier = listeClasses.join("_").replace(/\s+/g, "_");
    const nomCoursFichier = cours.replace(/\s+/g, "_");
    doc.save(`Grille_${nomClassesFichier}_${nomCoursFichier}_${periodeFiltre}.pdf`);
  }

  function genererApercuEtImprimerA6(listeClasses, periodeFiltre) {
    const zone = document.getElementById("a6-apercu-impression");
    if (!zone) return;

    if (!listeClasses.length) {
      zone.innerHTML = `<p class="feedback" style="color:#f87171;">Sélectionnez au moins une classe.</p>`;
      return;
    }

    const cours = lireCoursActuelA6();
    const eleves = obtenirElevesDisponibles();
    const baremes = obtenirBaremesA6();
    const mapParEleve = {};
    cotesCache.forEach((row) => {
      if (row.eleve_uuid) mapParEleve[row.eleve_uuid] = row;
    });

    const pagesHtml = listeClasses
      .map((cl) => {
        const elevesCl = eleves.filter((e) => e.classe === cl);
        return construireHtmlPageGrilleOfficielle(
          cl,
          cours,
          periodeFiltre,
          elevesCl,
          mapParEleve,
          baremes
        );
      })
      .join("");

    zone.innerHTML = `
      <div style="background:#1e293b;padding:14px;border-radius:8px;">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:12px;">
          <strong style="color:#ffffff;">Aperçu officiel PDF (${listeClasses.length} classe(s))</strong>
          <button type="button" id="a6-btn-telecharger-pdf" class="btn btn-success">
            Télécharger / Enregistrer le PDF
          </button>
        </div>
        <div style="max-height:540px;overflow:auto;border-radius:6px;">
          ${pagesHtml}
        </div>
      </div>
    `;

    document.getElementById("a6-btn-telecharger-pdf")?.addEventListener("click", async () => {
      await telechargerPdfOfficielA6(listeClasses, periodeFiltre);
    });
  }

  function initialiserEventsA6() {
    document.getElementById("a6-btn-appliquer-cours")?.addEventListener("click", async () => {
      sousVueA6 = "grille";
      const vueGrille = document.getElementById("a6-vue-grille");
      const vueParams = document.getElementById("a6-vue-parametres");
      const vueExport = document.getElementById("a6-vue-export");
      if (vueGrille) vueGrille.classList.remove("hidden");
      if (vueParams) vueParams.classList.add("hidden");
      if (vueExport) vueExport.classList.add("hidden");
      await chargerEtAfficherA6();
    });

    document.getElementById("a6-select-cours")?.addEventListener("change", async (e) => {
      const inp = document.getElementById("a6-input-cours");
      if (inp && e.target.value) inp.value = e.target.value;
      await chargerEtAfficherA6();
    });

    document.getElementById("a6-btn-parametres")?.addEventListener("click", () => {
      basculerSousVueA6("parametres");
    });

    document.getElementById("a6-btn-export")?.addEventListener("click", () => {
      basculerSousVueA6("export");
    });

    document.getElementById("a6-btn-save-cotes")?.addEventListener("click", sauvegarderToutesLesCotesA6);

    document.querySelectorAll('.tab-btn[data-tab="cahier"]').forEach((btn) => {
      btn.addEventListener("click", async () => {
        sousVueA6 = "grille";
        await chargerParametresEcoleSupabase();
        await chargerEtAfficherA6();
        basculerSousVueA6("grille");
      });
    });
  }

  window.CoteA6 = {
    rafraichir: chargerEtAfficherA6,
  };

  window.addEventListener("DOMContentLoaded", () => {
    initialiserEventsA6();
    setTimeout(async () => {
      await chargerParametresEcoleSupabase();
      await chargerEtAfficherA6();
    }, 550);
  });
})();