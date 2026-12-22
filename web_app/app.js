const SUPABASE_URL = "https://tnbgpxbxmbxnbicjxebp.supabase.co";
// Collez votre clé publishable Supabase entre les guillemets ci-dessous si nécessaire
const SUPABASE_KEY = "sb_publishable_wV9wKO0zNVTcqF8aRQUZBQ_etJELz4S";

let tousLesEleves = [];
let toutesLesCotes = [];
let eleveEnCoursModification = null;

const TITRES_ONGLETS = {
  eleves: "Gestion des Élèves",
  journal: "Journal des Travaux (Registre A2)",
  cahier: "Cahier des Cotes (A6)",
  ecole: "Informations de l'École",
  cartes: "Cartes Scolaires PDF",
};

function normaliserClasseWeb(classe) {
  return String(classe || "").trim().replace(/1ème/gi, "1ère").replace(/\s+/g, " ").toUpperCase();
}

function normaliserCoursWeb(cours) {
  return String(cours || "").trim().replace(/\s+/g, " ").toUpperCase();
}

function normaliserPeriodeWeb(periode) {
  const p = String(periode || "P1").trim().toUpperCase();
  return ["P1", "P2", "P3", "P4"].includes(p) ? p : "P1";
}

function cleEleveWeb(nom, prenom, classe, postnom = "") {
  return [
    String(nom || "").trim().toUpperCase(),
    String(postnom || "").trim().toUpperCase(),
    String(prenom || "").trim().toUpperCase(),
    normaliserClasseWeb(classe),
  ].join("|");
}

function headersSupabase(upsert = false) {
  const h = {
    apikey: SUPABASE_KEY,
    Authorization: `Bearer ${SUPABASE_KEY}`,
    "Content-Type": "application/json",
    Prefer: "return=representation",
  };
  if (upsert) {
    h.Prefer = "resolution=merge-duplicates,return=representation";
  }
  return h;
}

// Génération d'UUID v5 compatible avec uuid.uuid5(uuid.NAMESPACE_DNS, cle) en Python
async function genererUuidV5(nom, prenom, classe) {
  const classeNorm = normaliserClasseWeb(classe);
  const cle = `${nom || ""}-${prenom || ""}-${classeNorm}`.trim().toLowerCase();
  const namespaceBytes = Uint8Array.from([
    0x6b, 0xa7, 0xb8, 0x10, 0x9d, 0xad, 0x11, 0xd1,
    0x80, 0xb4, 0x00, 0xc0, 0x4f, 0xd4, 0x30, 0xc8,
  ]);
  const nameBytes = new TextEncoder().encode(cle);
  const combined = new Uint8Array(namespaceBytes.length + nameBytes.length);
  combined.set(namespaceBytes);
  combined.set(nameBytes, namespaceBytes.length);

  const hashBuffer = await crypto.subtle.digest("SHA-1", combined);
  const bytes = new Uint8Array(hashBuffer).slice(0, 16);

  bytes[6] = (bytes[6] & 0x0f) | 0x50;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;

  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}

async function envoyerParLots(endpoint, lignes, batchSize = 250) {
  let envoyees = 0;
  for (let i = 0; i < lignes.length; i += batchSize) {
    const lot = lignes.slice(i, i + batchSize);
    const res = await fetch(`${SUPABASE_URL}${endpoint}`, {
      method: "POST",
      headers: headersSupabase(true),
      body: JSON.stringify(lot),
    });
    if (!res.ok) {
      const txt = await res.text();
      throw new Error(`Supabase ${endpoint} (${res.status}) : ${txt}`);
    }
    envoyees += lot.length;
  }
  return envoyees;
}

async function chargerSqlJsSiBesoin() {
  if (typeof window.initSqlJs === "function") {
    return window.initSqlJs({
      locateFile: (file) => `https://cdnjs.cloudflare.com/ajax/libs/sql.js/1.10.3/${file}`,
    });
  }
  await new Promise((resolve, reject) => {
    const existing = document.querySelector('script[data-sqljs="1"]');
    if (existing) {
      existing.addEventListener("load", resolve, { once: true });
      existing.addEventListener("error", reject, { once: true });
      return;
    }
    const script = document.createElement("script");
    script.src = "https://cdnjs.cloudflare.com/ajax/libs/sql.js/1.10.3/sql-wasm.js";
    script.async = true;
    script.dataset.sqljs = "1";
    script.onload = resolve;
    script.onerror = () => reject(new Error("Impossible de charger sql.js depuis le CDN."));
    document.head.appendChild(script);
  });

  if (typeof window.initSqlJs !== "function") {
    throw new Error("initSqlJs indisponible après chargement.");
  }
  return window.initSqlJs({
    locateFile: (file) => `https://cdnjs.cloudflare.com/ajax/libs/sql.js/1.10.3/${file}`,
  });
}

// Splash screen d'environ 7 secondes (7 étapes x 1000 ms = ~7000 ms)
async function lancerSplashScreen() {
  const progressEl = document.getElementById("splash-progress");
  const statusEl = document.getElementById("splash-status");
  const splashEl = document.getElementById("splash-screen");
  const appEl = document.getElementById("app-container");

  const etapes = [
    [14, "Bienvenue — Cahier de Cotes par Grand François..."],
    [28, "Préparation de l'espace de travail..."],
    [42, "Connexion à Supabase..."],
    [57, "Vérification des classes et élèves..."],
    [71, "Chargement des cotes et du journal (A2)..."],
    [86, "Synchronisation de l'interface..."],
    [100, "Ouverture de l'application..."],
  ];

  for (const [pct, texte] of etapes) {
    if (progressEl) progressEl.style.width = `${pct}%`;
    if (statusEl) statusEl.textContent = texte;
    await new Promise((r) => setTimeout(r, 1000));
  }

  if (splashEl) splashEl.classList.add("hidden");
  if (window.AbonnementWeb && typeof window.AbonnementWeb.verifierAcces === "function") {
    const autorise = await window.AbonnementWeb.verifierAcces();
    if (!autorise) {
      if (appEl) {
        appEl.classList.add("hidden");
        appEl.classList.add("app-locked");
      }
      return;
    }
  }
}

function activerOnglet(nomOnglet) {
  document.querySelectorAll(".tab-btn").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.tab === nomOnglet);
  });

  document.querySelectorAll(".tab-panel").forEach((panel) => {
    const estCible = panel.id === `tab-${nomOnglet}`;
    panel.classList.toggle("hidden", !estCible);
    panel.classList.toggle("active", estCible);
  });

  const titreEl = document.getElementById("titre-onglet");
  if (titreEl && TITRES_ONGLETS[nomOnglet]) {
    titreEl.textContent = TITRES_ONGLETS[nomOnglet];
  }

  if (nomOnglet === "journal") {
    afficherApercuJournal();
    if (window.JournalA2 && typeof window.JournalA2.rafraichir === "function") {
      window.JournalA2.rafraichir();
    }
  }
}

function dedupliquerEleves(eleves) {
  const vus = new Set();
  return eleves.filter((e) => {
    const cle = cleEleveWeb(e.nom, e.prenom, e.classe, e.postnom);
    if (vus.has(cle)) return false;
    vus.add(cle);
    return true;
  });
}

async function chargerEleves() {
  if (!SUPABASE_KEY) return [];
  const resEleves = await fetch(`${SUPABASE_URL}/rest/v1/eleves?select=*&order=id.asc`, {
    headers: headersSupabase(false),
  });
  if (!resEleves.ok) {
    throw new Error(await resEleves.text());
  }
  const brutsEleves = await resEleves.json();
  tousLesEleves = dedupliquerEleves(brutsEleves);
  remplirFiltreClasses("filtre-classe", tousLesEleves);
  remplirFiltreClasses("journal-classe", tousLesEleves);
  mettreAJourBoutonClasse();
  afficherEleves();
  afficherApercuJournal();
  return tousLesEleves;
}

async function chargerDonnees() {
  const listeElevesEl = document.getElementById("liste-eleves");
  const listeCotesEl = document.getElementById("liste-cotes");

  if (!SUPABASE_KEY) {
    if (listeElevesEl) {
      listeElevesEl.innerHTML = `<p>Ajoutez votre clé publishable Supabase dans <code>web_app/app.js</code> pour charger les données en ligne.</p>`;
    }
    if (listeCotesEl) listeCotesEl.innerHTML = "";
    return;
  }

  try {
    const [resEleves, resCotes] = await Promise.all([
      fetch(`${SUPABASE_URL}/rest/v1/eleves?select=*&order=id.asc`, { headers: headersSupabase(false) }),
      fetch(`${SUPABASE_URL}/rest/v1/cotes?select=*&order=id.asc`, { headers: headersSupabase(false) }),
    ]);

    if (!resEleves.ok) {
      const errTxt = await resEleves.text();
      if (listeElevesEl) listeElevesEl.innerHTML = `<p>Erreur Supabase (${resEleves.status}) : ${errTxt}</p>`;
      return;
    }

    const brutsEleves = await resEleves.json();
    tousLesEleves = dedupliquerEleves(brutsEleves);
    toutesLesCotes = resCotes.ok ? await resCotes.json() : [];

    remplirFiltreClasses("filtre-classe", tousLesEleves);
    remplirFiltreClasses("journal-classe", tousLesEleves);
    mettreAJourBoutonClasse();
    afficherEleves();
    afficherCotes(toutesLesCotes);
    afficherApercuJournal();
  } catch (err) {
    if (listeElevesEl) listeElevesEl.innerHTML = `<p>Erreur de chargement : ${err.message}</p>`;
  }
}

function remplirFiltreClasses(selectId, eleves) {
  const select = document.getElementById(selectId);
  if (!select) return;
  const valeurActuelle = select.value;
  const classes = [...new Set(eleves.map((e) => e.classe).filter(Boolean))];

  select.innerHTML = `<option value="Toutes">Toutes les classes</option>`;
  for (const c of classes) {
    const opt = document.createElement("option");
    opt.value = c;
    opt.textContent = c;
    select.appendChild(opt);
  }
  if (classes.includes(valeurActuelle)) {
    select.value = valeurActuelle;
  }
}

function mettreAJourBoutonClasse() {
  const btnSupprClasse = document.getElementById("btn-supprimer-classe");
  const filtreSelect = document.getElementById("filtre-classe");
  if (!btnSupprClasse || !filtreSelect) return;

  const classeChoisie = filtreSelect.value;
  btnSupprClasse.disabled = !classeChoisie || classeChoisie === "Toutes";
  btnSupprClasse.textContent =
    classeChoisie && classeChoisie !== "Toutes"
      ? `Supprimer la classe (${classeChoisie})`
      : "Supprimer la classe sélectionnée";
}

function echapperHtml(valeur) {
  return String(valeur ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function trouverEleveParCle(cleEncoded) {
  const cle = decodeURIComponent(cleEncoded || "");
  return tousLesEleves.find((e, idx) => {
    const ref = e.uuid || e.id || `${e.nom || ""}|${e.postnom || ""}|${e.prenom || ""}|${e.classe || ""}|${idx}`;
    return String(ref) === cle;
  });
}

function preparerModificationEleve(cleEncoded) {
  const eleve = trouverEleveParCle(cleEncoded);
  if (!eleve) return;

  eleveEnCoursModification = eleve;
  document.getElementById("nom").value = eleve.nom || "";
  document.getElementById("postnom").value = eleve.postnom || "";
  document.getElementById("prenom").value = eleve.prenom || "";
  document.getElementById("classe").value = eleve.classe || "";

  const btnSubmit = document.querySelector("#form-eleve button[type='submit']");
  if (btnSubmit) {
    btnSubmit.textContent = "Mettre à jour l'élève";
  }

  let btnAnnuler = document.getElementById("btn-annuler-modif-eleve");
  if (!btnAnnuler && btnSubmit && btnSubmit.parentElement) {
    btnAnnuler = document.createElement("button");
    btnAnnuler.type = "button";
    btnAnnuler.id = "btn-annuler-modif-eleve";
    btnAnnuler.className = "btn btn-primary";
    btnAnnuler.textContent = "Annuler";
    btnAnnuler.addEventListener("click", reinitialiserFormulaireEleve);
    btnSubmit.parentElement.appendChild(btnAnnuler);
  }
  if (btnAnnuler) {
    btnAnnuler.classList.remove("hidden");
  }

  const feedback = document.getElementById("feedback-msg");
  if (feedback) {
    feedback.textContent = `Modification en cours : ${[eleve.nom, eleve.postnom, eleve.prenom].filter(Boolean).join(" ")}`;
  }

  document.getElementById("form-eleve").scrollIntoView({ behavior: "smooth", block: "center" });
}

function reinitialiserFormulaireEleve() {
  eleveEnCoursModification = null;
  const form = document.getElementById("form-eleve");
  if (form) form.reset();

  const btnSubmit = document.querySelector("#form-eleve button[type='submit']");
  if (btnSubmit) {
    btnSubmit.textContent = "Enregistrer en ligne";
  }

  const btnAnnuler = document.getElementById("btn-annuler-modif-eleve");
  if (btnAnnuler) {
    btnAnnuler.classList.add("hidden");
  }
}

async function supprimerEleve(cleEncoded) {
  const eleve = trouverEleveParCle(cleEncoded);
  const feedback = document.getElementById("feedback-msg");
  if (!eleve) return;

  const identite = [eleve.nom, eleve.postnom, eleve.prenom].filter(Boolean).join(" ") || "cet élève";
  const confirme = window.confirm(`Voulez-vous vraiment supprimer ${identite} (${eleve.classe || ""}) ?`);
  if (!confirme) return;

  try {
    let urlDelete = "";
    if (eleve.id !== undefined && eleve.id !== null) {
      urlDelete = `${SUPABASE_URL}/rest/v1/eleves?id=eq.${encodeURIComponent(eleve.id)}`;
    } else if (eleve.uuid) {
      urlDelete = `${SUPABASE_URL}/rest/v1/eleves?uuid=eq.${encodeURIComponent(eleve.uuid)}`;
    } else {
      const params = [
        `nom=eq.${encodeURIComponent(eleve.nom || "")}`,
        `prenom=eq.${encodeURIComponent(eleve.prenom || "")}`,
        `classe=eq.${encodeURIComponent(eleve.classe || "")}`,
      ].join("&");
      urlDelete = `${SUPABASE_URL}/rest/v1/eleves?${params}`;
    }

    const res = await fetch(urlDelete, {
      method: "DELETE",
      headers: headersSupabase(false),
    });

    if (!res.ok) {
      if (feedback) feedback.textContent = "Erreur lors de la suppression de l'élève.";
      return;
    }

    if (eleveEnCoursModification === eleve) {
      reinitialiserFormulaireEleve();
    }
    if (feedback) feedback.textContent = `Élève « ${identite} » supprimé.`;
    await chargerDonnees();
  } catch (err) {
    if (feedback) feedback.textContent = `Erreur suppression : ${err.message}`;
  }
}

async function supprimerClasseSelectionnee() {
  const filtreSelect = document.getElementById("filtre-classe");
  const feedback = document.getElementById("feedback-msg");
  const classeChoisie = filtreSelect ? filtreSelect.value : "Toutes";

  if (!classeChoisie || classeChoisie === "Toutes") {
    if (feedback) {
      feedback.textContent = "Sélectionnez d'abord une classe précise (autre que « Toutes les classes ») avant de supprimer.";
    }
    return;
  }

  const confirme = window.confirm(
    `Attention : voulez-vous supprimer la classe « ${classeChoisie} » et tous les élèves associés à cette classe ?`
  );
  if (!confirme) return;

  try {
    const res = await fetch(
      `${SUPABASE_URL}/rest/v1/eleves?classe=eq.${encodeURIComponent(classeChoisie)}`,
      {
        method: "DELETE",
        headers: headersSupabase(false),
      }
    );

    if (!res.ok) {
      if (feedback) feedback.textContent = `Erreur lors de la suppression de la classe « ${classeChoisie} ».`;
      return;
    }

    if (filtreSelect) filtreSelect.value = "Toutes";
    if (feedback) feedback.textContent = `Classe « ${classeChoisie} » supprimée avec succès.`;
    await chargerDonnees();
  } catch (err) {
    if (feedback) feedback.textContent = `Erreur suppression classe : ${err.message}`;
  }
}

function afficherEleves() {
  const filtre = document.getElementById("filtre-classe")?.value || "Toutes";
  const container = document.getElementById("liste-eleves");
  if (!container) return;

  const filtres = filtre === "Toutes"
    ? tousLesEleves
    : tousLesEleves.filter((e) => e.classe === filtre);

  if (!filtres.length) {
    container.innerHTML = `<p>Aucun élève trouvé.</p>`;
    return;
  }

  container.innerHTML = filtres
    .map((e, idx) => {
      const identite = `${e.nom || ""} ${e.postnom || ""} ${e.prenom || ""}`.trim();
      const ref = e.uuid || e.id || `${e.nom || ""}|${e.postnom || ""}|${e.prenom || ""}|${e.classe || ""}|${idx}`;
      const cleEncoded = encodeURIComponent(String(ref));
      return `
        <div class="item-row" style="display:flex; justify-content:space-between; align-items:center; gap:10px; flex-wrap:wrap;">
          <div>
            <strong>• ${echapperHtml(identite)}</strong>
            <span class="badge-classe">${echapperHtml(e.classe || "")}</span>
          </div>
          <div style="display:flex; gap:6px; align-items:center;">
            <button type="button" class="btn btn-primary btn-modifier-eleve" data-ref="${cleEncoded}">Modifier</button>
            <button type="button" class="btn btn-danger btn-supprimer-eleve" data-ref="${cleEncoded}" style="background-color:#dc2626; color:#ffffff;">Supprimer</button>
          </div>
        </div>
      `;
    })
    .join("");

  container.querySelectorAll(".btn-modifier-eleve").forEach((btn) => {
    btn.addEventListener("click", () => preparerModificationEleve(btn.dataset.ref));
  });

  container.querySelectorAll(".btn-supprimer-eleve").forEach((btn) => {
    btn.addEventListener("click", () => supprimerEleve(btn.dataset.ref));
  });
}

function afficherCotes(cotes) {
  const container = document.getElementById("liste-cotes");
  if (!container) return;
  if (!cotes.length) {
    container.innerHTML = `<p>Aucune cote trouvée.</p>`;
    return;
  }

  container.innerHTML = cotes
    .map((c) => {
      const total =
        Number(c.p1 || 0) +
        Number(c.p2 || 0) +
        Number(c.exam_s1 || 0) +
        Number(c.p3 || 0) +
        Number(c.p4 || 0) +
        Number(c.exam_s2 || 0);
      return `
        <div class="item-row">
          <span><strong>${c.cours || "Cours"}</strong> — P1: ${c.p1 ?? 0} | P2: ${c.p2 ?? 0} | Exam S1: ${c.exam_s1 ?? 0}</span>
          <span class="badge-classe">Total : ${total}</span>
        </div>
      `;
    })
    .join("");
}

function afficherApercuJournal() {
  const container = document.getElementById("journal-apercu");
  if (!container) return;

  const cours = (document.getElementById("journal-cours")?.value || "PEDAGOGIE").trim();
  const maxPeriode = document.getElementById("journal-max-periode")?.value || "40";
  const periode = document.getElementById("journal-periode")?.value || "P1";
  const classeFiltre = document.getElementById("journal-classe")?.value || "Toutes";

  const elevesCibles = classeFiltre === "Toutes"
    ? tousLesEleves
    : tousLesEleves.filter((e) => e.classe === classeFiltre);

  if (!elevesCibles.length) {
    container.innerHTML = `<p>Aucun élève disponible pour cette sélection.</p>`;
    return;
  }

  container.innerHTML = elevesCibles
    .map((e) => {
      const identite = `${e.nom || ""} ${e.postnom || ""} ${e.prenom || ""}`.trim();
      return `
        <div class="item-row">
          <span><strong>${identite}</strong> <span class="badge-classe">${e.classe || ""}</span></span>
          <span>Cours : <strong>${cours}</strong> (${periode}) — Max : <strong>${maxPeriode}</strong></span>
        </div>
      `;
    })
    .join("");
}

async function importerBaseSqliteEnLigne(fichier) {
  const feedback = document.getElementById("feedback-msg");
  if (!fichier) return;

  if (!SUPABASE_KEY) {
    if (feedback) feedback.textContent = "Clé Supabase manquante dans web_app/app.js.";
    return;
  }

  if (feedback) {
    feedback.textContent = `Lecture de « ${fichier.name} » en cours...`;
  }

  try {
    const buffer = await fichier.arrayBuffer();
    const SQL = await chargerSqlJsSiBesoin();
    const db = new SQL.Database(new Uint8Array(buffer));

    try {
      // 1. Importer d'abord tous les élèves du .db (avec UUID v5 aligné sur Python)
      const resEleves = db.exec("SELECT nom, postnom, prenom, genre, classe FROM eleves");
      const elevesPayload = [];
      const mapUuidLocal = new Map();

      if (resEleves.length && resEleves[0].values.length) {
        for (const row of resEleves[0].values) {
          const nom = String(row[0] || "").trim();
          const postnom = String(row[1] || "").trim();
          const prenom = String(row[2] || "").trim();
          const genre = String(row[3] || "").trim();
          const classe = String(row[4] || "").trim().replace(/1ème/gi, "1ère");
          if (!nom && !prenom) continue;

          const uuid = await genererUuidV5(nom, prenom, classe);
          elevesPayload.push({ uuid, nom, postnom, prenom, genre, classe });
          mapUuidLocal.set(cleEleveWeb(nom, prenom, classe, postnom), uuid);
          mapUuidLocal.set(cleEleveWeb(nom, prenom, classe, ""), uuid);
        }
      }

      if (elevesPayload.length) {
        await envoyerParLots("/rest/v1/eleves?on_conflict=uuid", elevesPayload, 200);
      }

      // Recharger la liste Supabase pour fusionner les UUID existants
      await chargerDonnees();
      tousLesEleves.forEach((e) => {
        if (e.uuid) {
          mapUuidLocal.set(cleEleveWeb(e.nom, e.prenom, e.classe, e.postnom), e.uuid);
          mapUuidLocal.set(cleEleveWeb(e.nom, e.prenom, e.classe, ""), e.uuid);
        }
      });

      // 2. Importer les cotes (A6) si présentes
      let nbCotes = 0;
      try {
        const resCotes = db.exec(`
          SELECT el.nom, el.postnom, el.prenom, el.classe,
                 c.cours, c.p1, c.p2, c.exam_s1, c.p3, c.p4, c.exam_s2
          FROM cotes c
          JOIN eleves el ON c.eleve_id = el.id
        `);
        if (resCotes.length && resCotes[0].values.length) {
          const cotesPayload = [];
          for (const row of resCotes[0].values) {
            const [nom, postnom, prenom, classe, cours, p1, p2, ex1, p3, p4, ex2] = row;
            const uid =
              mapUuidLocal.get(cleEleveWeb(nom, prenom, classe, postnom)) ||
              mapUuidLocal.get(cleEleveWeb(nom, prenom, classe, ""));
            const coursNorm = normaliserCoursWeb(cours);
            if (!uid || !coursNorm) continue;
            cotesPayload.push({
              uuid: `${uid}_${coursNorm}`,
              eleve_uuid: uid,
              cours: coursNorm,
              p1: p1 ?? 0,
              p2: p2 ?? 0,
              exam_s1: ex1 ?? 0,
              p3: p3 ?? 0,
              p4: p4 ?? 0,
              exam_s2: ex2 ?? 0,
              updated_at: new Date().toISOString(),
            });
          }
          if (cotesPayload.length) {
            nbCotes = await envoyerParLots("/rest/v1/cotes?on_conflict=uuid", cotesPayload, 250);
          }
        }
      } catch (_) {
        // Table cotes absente dans ce fichier
      }

      // 3. Importer toutes les évaluations P1-P4 (Journal A2) via JournalA2
      let nbEvals = 0;
      if (window.JournalA2 && typeof window.JournalA2.importerEvaluationsDepuisDb === "function") {
        nbEvals = await window.JournalA2.importerEvaluationsDepuisDb(db, mapUuidLocal);
      }

      await chargerDonnees();
      if (window.JournalA2 && typeof window.JournalA2.rafraichir === "function") {
        await window.JournalA2.rafraichir();
      }

      if (feedback) {
        feedback.textContent =
          `Import terminé (${fichier.name}) : ${elevesPayload.length} élève(s), ` +
          `${nbCotes} ligne(s) A6, ${nbEvals} travail(aux) P1-P4 synchronisé(s).`;
      }
    } finally {
      db.close();
    }
  } catch (err) {
    if (feedback) {
      feedback.textContent = `Erreur import .db : ${err.message}`;
    }
  }
}

function initialiserBoutonImportDb() {
  const inputFile = document.createElement("input");
  inputFile.type = "file";
  inputFile.accept = ".db,application/x-sqlite3";
  inputFile.style.display = "none";
  inputFile.id = "input-import-db-hidden";
  document.body.appendChild(inputFile);

  inputFile.addEventListener("change", async (e) => {
    const fichier = e.target.files && e.target.files[0];
    if (fichier) {
      await importerBaseSqliteEnLigne(fichier);
    }
    inputFile.value = "";
  });

  const candidats = Array.from(document.querySelectorAll("button, a")).filter((el) => {
    const txt = (el.textContent || "").trim().toLowerCase();
    return txt.includes("importer") && (txt.includes(".db") || txt.includes("db"));
  });

  candidats.forEach((btn) => {
    if (btn.dataset.importDbBound === "1") return;
    btn.dataset.importDbBound = "1";
    btn.addEventListener("click", (ev) => {
      ev.preventDefault();
      inputFile.click();
    });
  });
}

document.querySelectorAll(".tab-btn").forEach((btn) => {
  btn.addEventListener("click", () => activerOnglet(btn.dataset.tab));
});

document.getElementById("form-eleve")?.addEventListener("submit", async (e) => {
  e.preventDefault();
  const feedback = document.getElementById("feedback-msg");

  if (!SUPABASE_KEY) {
    feedback.textContent = "Renseignez d'abord votre clé publishable Supabase dans app.js.";
    return;
  }

  const nom = document.getElementById("nom").value.trim();
  const postnom = document.getElementById("postnom").value.trim();
  const prenom = document.getElementById("prenom").value.trim();
  const classe = document.getElementById("classe").value.trim();

  if (eleveEnCoursModification) {
    let urlPatch = "";
    if (eleveEnCoursModification.id !== undefined && eleveEnCoursModification.id !== null) {
      urlPatch = `${SUPABASE_URL}/rest/v1/eleves?id=eq.${encodeURIComponent(eleveEnCoursModification.id)}`;
    } else if (eleveEnCoursModification.uuid) {
      urlPatch = `${SUPABASE_URL}/rest/v1/eleves?uuid=eq.${encodeURIComponent(eleveEnCoursModification.uuid)}`;
    } else {
      const params = [
        `nom=eq.${encodeURIComponent(eleveEnCoursModification.nom || "")}`,
        `prenom=eq.${encodeURIComponent(eleveEnCoursModification.prenom || "")}`,
        `classe=eq.${encodeURIComponent(eleveEnCoursModification.classe || "")}`,
      ].join("&");
      urlPatch = `${SUPABASE_URL}/rest/v1/eleves?${params}`;
    }

    const resPatch = await fetch(urlPatch, {
      method: "PATCH",
      headers: headersSupabase(false),
      body: JSON.stringify({ nom, postnom, prenom, classe }),
    });

    if (resPatch.ok) {
      reinitialiserFormulaireEleve();
      feedback.textContent = "Élève modifié et synchronisé en ligne.";
      await chargerDonnees();
    } else {
      feedback.textContent = "Erreur lors de la modification en ligne.";
    }
    return;
  }

  const uuid = await genererUuidV5(nom, prenom, classe);

  const res = await fetch(`${SUPABASE_URL}/rest/v1/eleves?on_conflict=uuid`, {
    method: "POST",
    headers: headersSupabase(true),
    body: JSON.stringify([{ uuid, nom, postnom, prenom, classe }]),
  });

  if (res.ok) {
    reinitialiserFormulaireEleve();
    feedback.textContent = "Élève enregistré et synchronisé en ligne.";
    await chargerDonnees();
  } else {
    feedback.textContent = "Erreur lors de l'enregistrement en ligne.";
  }
});

document.getElementById("filtre-classe")?.addEventListener("change", () => {
  mettreAJourBoutonClasse();
  afficherEleves();
});

const btnSupprClasseEl = document.getElementById("btn-supprimer-classe");
if (btnSupprClasseEl) {
  btnSupprClasseEl.addEventListener("click", supprimerClasseSelectionnee);
}

["journal-cours", "journal-max-periode", "journal-periode", "journal-classe"].forEach((id) => {
  const el = document.getElementById(id);
  if (el) {
    el.addEventListener("change", afficherApercuJournal);
    el.addEventListener("input", afficherApercuJournal);
  }
});

window.AppWeb = {
  normaliserClasseWeb,
  normaliserCoursWeb,
  normaliserPeriodeWeb,
  cleEleveWeb,
  importerBaseSqliteEnLigne,
};

window.addEventListener("DOMContentLoaded", async () => {
  initialiserBoutonImportDb();
  await lancerSplashScreen();
  if (typeof chargerDonnees === "function") {
    await chargerDonnees();
  }
});