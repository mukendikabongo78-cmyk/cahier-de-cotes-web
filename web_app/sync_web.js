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
  };

  window.addEventListener("DOMContentLoaded", initialiserSyncWeb);
})();