(function () {
  function configSupabase() {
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

  function headersApi(key, upsert = false) {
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

  function afficherStatutSync(msg, estErreur = false) {
    const el = document.getElementById("feedback-msg") || document.getElementById("a6-feedback");
    if (el) {
      el.textContent = msg;
      el.style.color = estErreur ? "#f87171" : "#4ade80";
    }
  }

  function declencherTelechargement(contenu, nomFichier, typeMime) {
    try {
      const blob = new Blob([contenu], { type: typeMime });
      const urlObj = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = urlObj;
      a.download = nomFichier;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(urlObj), 1200);
    } catch (_) {}
  }

  function telechargerArchivesAnnee(eleves, cotes) {
    const annee = new Date().getFullYear();
    const listeEleves = Array.isArray(eleves) ? eleves : [];
    const listeCotes = Array.isArray(cotes) ? cotes : [];

    // 1. Archive JSON complète pour réimportation
    declencherTelechargement(
      JSON.stringify(
        {
          annee,
          date_archivage: new Date().toISOString(),
          eleves: listeEleves,
          cotes: listeCotes,
        },
        null,
        2
      ),
      `archive_cahier_cotes_${annee}.json`,
      "application/json;charset=utf-8"
    );

    // 2. Fichier CSV par classe (ouvrable dans Excel / réimportable)
    const lignesCsv = ["\uFEFFClasse;Nom;Post-nom;Prenom"];
    const tries = [...listeEleves].sort((a, b) =>
      String(a.classe || "").localeCompare(String(b.classe || ""))
    );
    for (const e of tries) {
      const esc = (v) => `"${String(v || "").replace(/"/g, '""')}"`;
      lignesCsv.push(`${esc(e.classe)};${esc(e.nom)};${esc(e.postnom)};${esc(e.prenom)}`);
    }
    declencherTelechargement(
      lignesCsv.join("\n"),
      `eleves_par_classe_${annee}.csv`,
      "text/csv;charset=utf-8"
    );
  }

  function fermerModaleRestauration() {
    const modal = document.getElementById("modal-restauration-web");
    if (modal) {
      modal.remove();
    }
  }

  function ouvrirModaleRestauration() {
    fermerModaleRestauration();
    const annee = new Date().getFullYear();

    const overlay = document.createElement("div");
    overlay.id = "modal-restauration-web";
    overlay.style.cssText = [
      "position:fixed",
      "inset:0",
      "background:rgba(2,6,23,0.82)",
      "display:flex",
      "align-items:center",
      "justify-content:center",
      "z-index:9999",
      "padding:16px",
    ].join(";");

    const carte = document.createElement("div");
    carte.style.cssText = [
      "background:#0f172a",
      "border:1px solid #334155",
      "border-radius:12px",
      "max-width:480px",
      "width:100%",
      "padding:20px",
      "color:#f8fafc",
      "box-shadow:0 20px 45px rgba(0,0,0,0.6)",
      "display:flex",
      "flex-direction:column",
      "gap:12px",
    ].join(";");

    carte.innerHTML = `
      <h3 style="margin:0; font-size:1.1rem; color:#f97316;">Nouvelle Année / Restauration (${annee})</h3>
      <p style="margin:0; font-size:0.9rem; color:#cbd5e1; line-height:1.45;">
        Choisissez une option :<br/>
        <strong>1. Archiver &amp; Vider :</strong> crée les fichiers d'archive (.json et .csv) sur votre appareil/téléphone puis remet les données de travail à zéro.<br/>
        <strong>2. Importer une archive :</strong> ouvre l'explorateur de fichiers pour réimporter un fichier (.json, .csv ou .db).
      </p>
      <div id="modal-restaurer-feedback" style="font-size:0.85rem; color:#4ade80; min-height:18px;"></div>
      <button type="button" id="btn-opt-archiver-vider" class="btn" style="background:#c2410c; color:#fff; width:100%; padding:10px 14px; font-weight:bold;">
        1. Archiver (créer fichier) &amp; Vider (Nouvelle année)
      </button>
      <button type="button" id="btn-opt-importer-archive" class="btn btn-primary" style="width:100%; padding:10px 14px; font-weight:bold;">
        2. Importer une archive (.json / .csv / .db)
      </button>
      <button type="button" id="btn-opt-fermer-modale" class="btn" style="background:#334155; color:#fff; width:100%; padding:9px 14px;">
        Fermer
      </button>
    `;

    overlay.appendChild(carte);
    document.body.appendChild(overlay);

    document.getElementById("btn-opt-fermer-modale")?.addEventListener("click", fermerModaleRestauration);

    document.getElementById("btn-opt-importer-archive")?.addEventListener("click", () => {
      fermerModaleRestauration();
      document.getElementById("input-import-db")?.click();
    });

    document.getElementById("btn-opt-archiver-vider")?.addEventListener("click", async () => {
      const confirme = window.confirm(
        `ATTENTION : Cette action va créer les fichiers d'archive de l'année ${annee} sur votre appareil et vider les élèves et cotes actuels dans Supabase.\n\nConfirmez-vous la remise à zéro ?`
      );
      if (!confirme) return;

      const { url, key } = configSupabase();
      if (!key) {
        afficherStatutSync("Clé Supabase manquante pour restaurer l'application.", true);
        fermerModaleRestauration();
        return;
      }

      const fbModal = document.getElementById("modal-restaurer-feedback");
      if (fbModal) fbModal.textContent = "Création des fichiers d'archive et remise à zéro...";

      try {
        const [resEl, resCo] = await Promise.all([
          fetch(`${url}/rest/v1/eleves?select=*`, { headers: headersApi(key, false) }),
          fetch(`${url}/rest/v1/cotes?select=*`, { headers: headersApi(key, false) }),
        ]);
        const elevesAvant = resEl.ok ? await resEl.json() : [];
        const cotesAvant = resCo.ok ? await resCo.json() : [];

        telechargerArchivesAnnee(elevesAvant, cotesAvant);

        await fetch(`${url}/rest/v1/cotes?id=gt.0`, {
          method: "DELETE",
          headers: headersApi(key, false),
        });
        await fetch(`${url}/rest/v1/eleves?id=gt.0`, {
          method: "DELETE",
          headers: headersApi(key, false),
        });

        if (typeof reinitialiserFormulaireEleve === "function") {
          reinitialiserFormulaireEleve();
        }
        await actualiserDonneesEnLigne();
        fermerModaleRestauration();
        afficherStatutSync(
          `Archive créée et base remise à zéro pour l'année ${annee}. Vous pouvez réimporter le fichier à tout moment.`
        );
      } catch (err) {
        if (fbModal) {
          fbModal.style.color = "#f87171";
          fbModal.textContent = `Erreur : ${err.message}`;
        }
        afficherStatutSync(`Erreur lors de la restauration : ${err.message}`, true);
      }
    });
  }

  async function importerArchiveJsonOuCsv(fichier) {
    const { url, key } = configSupabase();
    if (!key) {
      afficherStatutSync("Clé Supabase manquante pour importer l'archive.", true);
      return;
    }

    const texte = await fichier.text();
    let elevesImporter = [];

    if (fichier.name.toLowerCase().endsWith(".json")) {
      const parsed = JSON.parse(texte);
      elevesImporter = Array.isArray(parsed.eleves) ? parsed.eleves : [];
    } else {
      const lignes = texte.split(/\r?\n/).filter((l) => l.trim());
      if (lignes.length > 1) {
        for (let i = 1; i < lignes.length; i++) {
          const cols = lignes[i].split(";").map((c) => c.trim().replace(/^"|"$/g, ""));
          const classe = (cols[0] || "").replace(/1ème/g, "1ère");
          const nom = cols[1] || "";
          const postnom = cols[2] || "";
          const prenom = cols[3] || "";
          if (classe && (nom || postnom || prenom)) {
            elevesImporter.push({ nom, postnom, prenom, classe });
          }
        }
      }
    }

    let nbEleves = 0;
    for (const e of elevesImporter) {
      const nom = String(e.nom || "").trim();
      const postnom = String(e.postnom || "").trim();
      const prenom = String(e.prenom || "").trim();
      const classe = String(e.classe || "").trim().replace(/1ème/g, "1ère");
      if (!classe && !nom && !prenom) continue;

      const uuidGen =
        e.uuid ||
        (typeof genererUuidV5 === "function"
          ? await genererUuidV5(nom, prenom, classe)
          : typeof crypto !== "undefined" && crypto.randomUUID
            ? crypto.randomUUID()
            : `imp-${Date.now()}-${nbEleves}`);

      await fetch(`${url}/rest/v1/eleves?on_conflict=uuid`, {
        method: "POST",
        headers: headersApi(key, true),
        body: JSON.stringify([{ uuid: uuidGen, nom, postnom, prenom, classe }]),
      });
      nbEleves++;
    }

    await actualiserDonneesEnLigne();
    afficherStatutSync(`Importation terminée : ${nbEleves} élève(s) synchronisé(s).`);
  }

  async function actualiserDonneesEnLigne() {
    afficherStatutSync("Actualisation et synchronisation depuis Supabase en cours...");
    try {
      if (typeof chargerDonnees === "function") {
        await chargerDonnees();
      } else if (typeof chargerEleves === "function") {
        await chargerEleves();
      }
      if (window.EcoleModule && typeof window.EcoleModule.initialiser === "function") {
        await window.EcoleModule.initialiser();
      }
      if (window.CoteA6 && typeof window.CoteA6.rafraichir === "function") {
        await window.CoteA6.rafraichir();
      }
      if (window.CartesPdfModule && typeof window.CartesPdfModule.rafraichir === "function") {
        window.CartesPdfModule.rafraichir();
      }
      afficherStatutSync("Données actualisées et synchronisées avec succès depuis Supabase.");
    } catch (err) {
      afficherStatutSync(`Erreur lors de l'actualisation : ${err.message}`, true);
    }
  }

  async function importerAncienneBaseDb(fichier) {
    if (!fichier) return;
    if (fichier.name.toLowerCase().endsWith(".json") || fichier.name.toLowerCase().endsWith(".csv")) {
      try {
        await importerArchiveJsonOuCsv(fichier);
      } catch (err) {
        afficherStatutSync(`Erreur lors de l'importation de l'archive : ${err.message}`, true);
      }
      return;
    }

    if (typeof initSqlJs !== "function") {
      afficherStatutSync("Bibliothèque sql.js non chargée pour lire le fichier .db.", true);
      return;
    }

    const { url, key } = configSupabase();
    if (!key) {
      afficherStatutSync("Clé Supabase manquante pour envoyer les données importées.", true);
      return;
    }

    afficherStatutSync(`Lecture de '${fichier.name}' et fusion vers Supabase...`);

    try {
      const SQL = await initSqlJs({
        locateFile: (file) => `https://cdnjs.cloudflare.com/ajax/libs/sql.js/1.10.3/${file}`,
      });
      const buffer = await fichier.arrayBuffer();
      const db = new SQL.Database(new Uint8Array(buffer));

      let nbEleves = 0;
      let nbCotes = 0;

      // 1. Récupérer les élèves existants dans Supabase pour éviter les doublons
      const resExist = await fetch(`${url}/rest/v1/eleves?select=id,uuid,nom,postnom,prenom,classe`, {
        headers: headersApi(key, false),
      });
      const existants = resExist.ok ? await resExist.json() : [];
      const indexCle = new Map();
      existants.forEach((e) => {
        const cle = `${(e.nom || "").trim().toUpperCase()}|${(e.prenom || "")
          .trim()
          .toUpperCase()}|${(e.classe || "").trim().toUpperCase()}`;
        indexCle.set(cle, e);
      });

      const resSqlEleves = db.exec("SELECT nom, postnom, prenom, classe FROM eleves");
      if (resSqlEleves.length > 0 && resSqlEleves[0].values.length > 0) {
        const nouveauxEleves = [];
        for (const row of resSqlEleves[0].values) {
          const nom = String(row[0] || "").trim();
          const postnom = String(row[1] || "").trim();
          const prenom = String(row[2] || "").trim();
          const classe = String(row[3] || "").trim().replace(/1ème/g, "1ère");
          if (!nom && !prenom && !classe) continue;

          const cle = `${nom.toUpperCase()}|${prenom.toUpperCase()}|${classe.toUpperCase()}`;
          if (!indexCle.has(cle)) {
            const uuidGen =
              typeof crypto !== "undefined" && crypto.randomUUID
                ? crypto.randomUUID()
                : `db-${Date.now()}-${nbEleves}`;
            const item = { uuid: uuidGen, nom, postnom, prenom, classe };
            nouveauxEleves.push(item);
            indexCle.set(cle, item);
            nbEleves++;
          }
        }

        if (nouveauxEleves.length > 0) {
          await fetch(`${url}/rest/v1/eleves`, {
            method: "POST",
            headers: headersApi(key, true),
            body: JSON.stringify(nouveauxEleves),
          });
        }
      }

      // Recharger la liste des élèves après import
      if (typeof chargerEleves === "function") {
        await chargerEleves();
      }
      const resMaj = await fetch(`${url}/rest/v1/eleves?select=id,uuid,nom,prenom,classe`, {
        headers: headersApi(key, false),
      });
      const elevesMaj = resMaj.ok ? await resMaj.json() : [];
      const mapUuidParEleve = new Map();
      elevesMaj.forEach((e) => {
        const cle = `${(e.nom || "").trim().toUpperCase()}|${(e.prenom || "")
          .trim()
          .toUpperCase()}|${(e.classe || "").trim().toUpperCase()}`;
        if (e.uuid) mapUuidParEleve.set(cle, e.uuid);
      });

      // 2. Fusionner les cotes si la table existe dans l'ancien .db
      try {
        const resSqlCotes = db.exec(`
          SELECT el.nom, el.prenom, el.classe, c.cours, c.p1, c.p2, c.exam_s1, c.p3, c.p4, c.exam_s2
          FROM cotes c
          JOIN eleves el ON c.eleve_id = el.id
        `);
        if (resSqlCotes.length > 0 && resSqlCotes[0].values.length > 0) {
          const payloadCotes = [];
          for (const r of resSqlCotes[0].values) {
            const cle = `${String(r[0] || "").trim().toUpperCase()}|${String(r[1] || "")
              .trim()
              .toUpperCase()}|${String(r[2] || "").trim().replace(/1ème/g, "1ère").toUpperCase()}`;
            const eleveUuid = mapUuidParEleve.get(cle);
            const cours = String(r[3] || "").trim();
            if (eleveUuid && cours) {
              payloadCotes.push({
                uuid: `${eleveUuid}_${cours}`,
                eleve_uuid: eleveUuid,
                cours,
                p1: Number(r[4] || 0),
                p2: Number(r[5] || 0),
                exam_s1: Number(r[6] || 0),
                p3: Number(r[7] || 0),
                p4: Number(r[8] || 0),
                exam_s2: Number(r[9] || 0),
                updated_at: new Date().toISOString(),
              });
              nbCotes++;
            }
          }
          if (payloadCotes.length > 0) {
            await fetch(`${url}/rest/v1/cotes?on_conflict=uuid`, {
              method: "POST",
              headers: headersApi(key, true),
              body: JSON.stringify(payloadCotes),
            });
          }
        }
      } catch (_) {
        // Ignorer si la table cotes n'est pas présente dans l'ancien fichier
      }

      db.close();
      await actualiserDonneesEnLigne();
      afficherStatutSync(
        `Fusion terminée : ${nbEleves} élève(s) ajouté(s), ${nbCotes} ligne(s) de cotes synchronisée(s).`
      );
    } catch (err) {
      afficherStatutSync(`Erreur lors de l'importation du .db : ${err.message}`, true);
    }
  }

  function initialiserSyncWeb() {
    document.getElementById("btn-refresh")?.addEventListener("click", actualiserDonneesEnLigne);
    document.getElementById("btn-restaurer-app")?.addEventListener("click", ouvrirModaleRestauration);

    const btnImport = document.getElementById("btn-import-db");
    const inpImport = document.getElementById("input-import-db");
    btnImport?.addEventListener("click", () => inpImport?.click());
    inpImport?.addEventListener("change", async () => {
      const f = inpImport.files && inpImport.files[0];
      if (f) {
        await importerAncienneBaseDb(f);
        inpImport.value = "";
      }
    });
  }

  window.SyncWeb = {
    actualiser: actualiserDonneesEnLigne,
    importerDb: importerAncienneBaseDb,
    restaurer: ouvrirModaleRestauration,
  };

  window.addEventListener("DOMContentLoaded", initialiserSyncWeb);
})();