(function () {
  let eleveSelectionneId = "";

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

  function headersApi(key) {
    return {
      apikey: key,
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
      Prefer: "return=representation",
    };
  }

  function esc(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/"/g, "&quot;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");
  }

  function getEleves() {
    if (typeof tousLesEleves !== "undefined" && Array.isArray(tousLesEleves)) {
      return tousLesEleves;
    }
    return [];
  }

  function afficherFeedbackCartes(msg, err = false) {
    const el = document.getElementById("cartes-feedback");
    if (!el) return;
    el.textContent = msg;
    el.style.color = err ? "#f87171" : "#4ade80";
  }

  function rendreInterfaceCartes() {
    const container = document.getElementById("cartes-container");
    if (!container) return;

    const eleves = getEleves();
    const classes = [...new Set(eleves.map((e) => e.classe).filter(Boolean))];
    if (!eleveSelectionneId && eleves.length > 0) {
      eleveSelectionneId = String(eleves[eleves.length - 1].uuid || eleves[eleves.length - 1].id || "");
    }

    const optsEleves = eleves
      .map((e) => {
        const idVal = String(e.uuid || e.id || "");
        const sel = idVal === eleveSelectionneId ? "selected" : "";
        const nomAff = `${e.nom || ""} ${e.postnom || ""} ${e.prenom || ""} (${e.classe || ""})`.trim();
        return `<option value="${esc(idVal)}" ${sel}>${esc(nomAff)}</option>`;
      })
      .join("");

    const optsClasses = classes
      .map((c) => `<option value="${esc(c)}">${esc(c)}</option>`)
      .join("");

    container.innerHTML = `
      <div class="form-grid">
        <select id="cp-select-eleve" title="Élève sélectionné">
          ${optsEleves || `<option value="">Aucun élève disponible</option>`}
        </select>
        <select id="cp-select-classe" title="Classe">
          ${optsClasses || `<option value="">Aucune classe</option>`}
        </select>
      </div>

      <div id="cp-fiche-identite" class="card" style="margin-top: 12px;">
        <h4>Fiche d'Identité Complète &amp; Photo de l'Élève</h4>
        <div class="form-grid" style="margin-top: 8px;">
          <input type="text" id="cp-genre" placeholder="Sexe / Genre (ex: M)" value="M" />
          <input type="text" id="cp-date-naissance" placeholder="Date de naissance (JJ/MM/AAAA)" />
          <input type="text" id="cp-lieu-naissance" placeholder="Lieu de naissance" />
          <input type="text" id="cp-nationalite" placeholder="Nationalité" value="Congolaise" />
          <input type="text" id="cp-adresse" placeholder="Adresse actuelle" />
          <input type="text" id="cp-nom-pere" placeholder="Nom du père" />
          <input type="text" id="cp-nom-mere" placeholder="Nom de la mère" />
          <input type="text" id="cp-telephone" placeholder="Téléphone / Contact" />
          <input type="text" id="cp-province" placeholder="Province d'origine" />
          <input type="text" id="cp-territoire" placeholder="Territoire" />
          <input type="text" id="cp-secteur" placeholder="Secteur" />
          <input type="text" id="cp-village" placeholder="Village" />
          <input type="text" id="cp-num-permanent" placeholder="Numéro permanent" />
          <input type="text" id="cp-option-lib" placeholder="Option (ex: LATIN-PHILO)" value="LATIN-PHILO" />
          <input type="text" id="cp-code-option" placeholder="Code option (ex: 203)" value="203" />
          <input type="text" id="cp-annee-scolaire" placeholder="Année scolaire" value="2025-2026" />
        </div>

        <div class="form-grid" style="margin-top: 10px; align-items: center;">
          <input type="file" id="cp-photo-file" accept="image/*" />
          <img
            id="cp-photo-preview"
            alt="Photo élève"
            style="width: 64px; height: 80px; object-fit: cover; border-radius: 6px; display:none;"
          />
          <button type="button" id="cp-btn-save-identite" class="btn btn-primary">
            Enregistrer fiche identité
          </button>
        </div>
      </div>

      <div class="form-grid" style="margin-top: 14px;">
        <button type="button" id="cp-btn-gen-eleve" class="btn btn-primary">
          1. Élève sélectionné (ou dernier)
        </button>
        <button type="button" id="cp-btn-gen-classe" class="btn btn-success">
          2. Toute la classe sélectionnée
        </button>
        <button type="button" id="cp-btn-gen-ecole" class="btn btn-primary">
          3. Toute l'école (tous les élèves)
        </button>
      </div>

      <div id="cp-apercu-zone" style="margin-top: 16px;"></div>
    `;

    const selEleve = document.getElementById("cp-select-eleve");
    selEleve?.addEventListener("change", () => {
      eleveSelectionneId = selEleve.value;
      chargerChampsEleve(eleveSelectionneId);
    });

    if (eleveSelectionneId) {
      chargerChampsEleve(eleveSelectionneId);
    }

    const filePhoto = document.getElementById("cp-photo-file");
    filePhoto?.addEventListener("change", () => {
      const f = filePhoto.files && filePhoto.files[0];
      if (!f) return;
      const reader = new FileReader();
      reader.onload = () => {
        const el = getEleves().find((x) => String(x.uuid || x.id) === eleveSelectionneId);
        if (el) el.photo_data = String(reader.result || "");
        const img = document.getElementById("cp-photo-preview");
        if (img && el && el.photo_data) {
          img.src = el.photo_data;
          img.style.display = "inline-block";
        }
      };
      reader.readAsDataURL(f);
    });

    document.getElementById("cp-btn-save-identite")?.addEventListener("click", sauvegarderIdentiteEleve);
    document.getElementById("cp-btn-gen-eleve")?.addEventListener("click", () => {
      const el = getEleves().find((x) => String(x.uuid || x.id) === eleveSelectionneId);
      genererPdfCartes(el ? [el] : [], "eleve");
    });
    document.getElementById("cp-btn-gen-classe")?.addEventListener("click", () => {
      const cl = document.getElementById("cp-select-classe")?.value || "";
      const liste = getEleves().filter((x) => x.classe === cl);
      genererPdfCartes(liste, `classe_${cl || "toutes"}`);
    });
    document.getElementById("cp-btn-gen-ecole")?.addEventListener("click", () => {
      genererPdfCartes(getEleves(), "toute_ecole");
    });
  }

  function chargerChampsEleve(idVal) {
    const el = getEleves().find((x) => String(x.uuid || x.id) === String(idVal));
    if (!el) return;

    const setVal = (id, v) => {
      const inp = document.getElementById(id);
      if (inp) inp.value = v || "";
    };

    setVal("cp-genre", el.genre || "M");
    setVal("cp-date-naissance", el.date_naissance || "");
    setVal("cp-lieu-naissance", el.lieu_naissance || "");
    setVal("cp-nationalite", el.nationalite || "Congolaise");
    setVal("cp-adresse", el.adresse || "");
    setVal("cp-nom-pere", el.nom_pere || "");
    setVal("cp-nom-mere", el.nom_mere || "");
    setVal("cp-telephone", el.telephone || "");
    setVal("cp-province", el.province_origine || "");
    setVal("cp-territoire", el.territoire || "");
    setVal("cp-secteur", el.secteur || "");
    setVal("cp-village", el.village || "");
    setVal("cp-num-permanent", el.num_permanent || "");
    setVal("cp-option-lib", el.option_libelle || "LATIN-PHILO");
    setVal("cp-code-option", el.code_option || "203");
    setVal("cp-annee-scolaire", el.annee_scolaire || "2025-2026");

    const img = document.getElementById("cp-photo-preview");
    if (img) {
      if (el.photo_data) {
        img.src = el.photo_data;
        img.style.display = "inline-block";
      } else {
        img.removeAttribute("src");
        img.style.display = "none";
      }
    }
  }

  async function sauvegarderIdentiteEleve() {
    const el = getEleves().find((x) => String(x.uuid || x.id) === String(eleveSelectionneId));
    if (!el) {
      afficherFeedbackCartes("Sélectionnez un élève d'abord.", true);
      return;
    }

    el.genre = (document.getElementById("cp-genre")?.value || "M").trim();
    el.date_naissance = (document.getElementById("cp-date-naissance")?.value || "").trim();
    el.lieu_naissance = (document.getElementById("cp-lieu-naissance")?.value || "").trim();
    el.nationalite = (document.getElementById("cp-nationalite")?.value || "Congolaise").trim();
    el.adresse = (document.getElementById("cp-adresse")?.value || "").trim();
    el.nom_pere = (document.getElementById("cp-nom-pere")?.value || "").trim();
    el.nom_mere = (document.getElementById("cp-nom-mere")?.value || "").trim();
    el.telephone = (document.getElementById("cp-telephone")?.value || "").trim();
    el.province_origine = (document.getElementById("cp-province")?.value || "").trim();
    el.territoire = (document.getElementById("cp-territoire")?.value || "").trim();
    el.secteur = (document.getElementById("cp-secteur")?.value || "").trim();
    el.village = (document.getElementById("cp-village")?.value || "").trim();
    el.num_permanent = (document.getElementById("cp-num-permanent")?.value || "").trim();
    el.option_libelle = (document.getElementById("cp-option-lib")?.value || "").trim();
    el.code_option = (document.getElementById("cp-code-option")?.value || "").trim();
    el.annee_scolaire = (document.getElementById("cp-annee-scolaire")?.value || "").trim();

    const { url, key } = configSupabase();
    if (!key) {
      afficherFeedbackCartes("Fiche d'identité enregistrée localement.");
      return;
    }

    const filtreCol = el.uuid ? `uuid=eq.${encodeURIComponent(el.uuid)}` : `id=eq.${encodeURIComponent(el.id)}`;
    try {
      const res = await fetch(`${url}/rest/v1/eleves?${filtreCol}`, {
        method: "PATCH",
        headers: headersApi(key),
        body: JSON.stringify({
          genre: el.genre,
          date_naissance: el.date_naissance,
          lieu_naissance: el.lieu_naissance,
          nationalite: el.nationalite,
          adresse: el.adresse,
          nom_pere: el.nom_pere,
          nom_mere: el.nom_mere,
          telephone: el.telephone,
          province_origine: el.province_origine,
          territoire: el.territoire,
          secteur: el.secteur,
          village: el.village,
          num_permanent: el.num_permanent,
          option_libelle: el.option_libelle,
          code_option: el.code_option,
          annee_scolaire: el.annee_scolaire,
          photo_data: el.photo_data || "",
        }),
      });
      if (!res.ok) {
        const txt = await res.text();
        afficherFeedbackCartes(`Erreur sauvegarde identité : ${txt}`, true);
        return;
      }
      afficherFeedbackCartes("Fiche d'identité enregistrée dans Supabase.");
    } catch (e) {
      afficherFeedbackCartes(`Erreur réseau : ${e.message}`, true);
    }
  }

  function dessinerCasesGrillePdf(doc, xStart, yStart, nbCases, largeurCase, hauteurCase, texteValeur) {
    const chars = String(texteValeur || "").padEnd(nbCases, " ").slice(0, nbCases).split("");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8);
    for (let i = 0; i < nbCases; i++) {
      const cx = xStart + i * largeurCase;
      doc.rect(cx, yStart, largeurCase, hauteurCase);
      const ch = chars[i].trim();
      if (ch) {
        doc.text(ch, cx + largeurCase / 2, yStart + hauteurCase * 0.68, { align: "center" });
      }
    }
  }

  function genererPdfCartes(listeEleves, suffixeFichier) {
    if (!listeEleves || !listeEleves.length) {
      afficherFeedbackCartes("Aucun élève trouvé pour cette sélection.", true);
      return;
    }
    const jsPdfLib = window.jspdf && window.jspdf.jsPDF;
    if (!jsPdfLib) {
      afficherFeedbackCartes("Bibliothèque jsPDF non disponible.", true);
      return;
    }

    const cfg = window.EcoleModule ? window.EcoleModule.obtenirConfig() : {};
    const denom = cfg.denomination || "COMPLEXE SCOLAIRE UJAMAA";
    const codeEcole = cfg.code_ecole || "";
    const pays = (cfg.pays || "RÉPUBLIQUE DÉMOCRATIQUE DU CONGO").toUpperCase();
    const ministere = (
      cfg.ministere || "MINISTÈRE DE L'ENSEIGNEMENT PRIMAIRE, SECONDAIRE ET PROFESSIONNEL"
    ).toUpperCase();
    const niveau = (cfg.niveau || "ENSEIGNEMENT SECONDAIRE").toUpperCase();

    // Format carte verticale (~ A6 : 105 x 148.5 mm -> 297.64 x 420.94 pt)
    const doc = new jsPdfLib({ orientation: "portrait", unit: "pt", format: [297.64, 420.94] });
    const w = 297.64;
    const h = 420.94;

    listeEleves.forEach((eleve, idx) => {
      if (idx > 0) doc.addPage([w, h], "portrait");

      // --- Page 1 : Dénomination & Code École ---
      doc.rect(8, 8, w - 16, h - 16);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(9.5);
      doc.text("DÉNOMINATION DE L'ÉCOLE :", 18, 32);
      doc.setFontSize(11);
      doc.text(denom, w / 2, 52, { align: "center" });
      doc.setFontSize(9.5);
      doc.text("CODE ECOLE :", 18, 88);
      dessinerCasesGrillePdf(doc, 18, 96, 6, 18, 20, codeEcole);
      doc.setFont("helvetica", "normal");
      doc.setFontSize(8.5);
      doc.text("N° D'ORDRE : .................... / 20......", 18, h - 30);

      // --- Page 2 : Recto officiel (Pays, Logo, Ministère, Carte) ---
      doc.addPage([w, h], "portrait");
      doc.rect(8, 8, w - 16, h - 16);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(12);
      doc.text(pays, w / 2, 34, { align: "center" });

      if (cfg.logo_data) {
        try {
          const fmt = cfg.logo_data.includes("image/png") ? "PNG" : "JPEG";
          doc.addImage(cfg.logo_data, fmt, w / 2 - 32, 46, 64, 64);
        } catch (_) {}
      }

      doc.setFontSize(10);
      const minLines = doc.splitTextToSize(ministere, w - 36);
      doc.text(minLines, w / 2, 130, { align: "center" });
      doc.setFontSize(11);
      doc.text("CARTE D'IDENTIFICATION DE L'ÉLÈVE", w / 2, 185, { align: "center" });
      doc.setFontSize(10.5);
      doc.text(niveau, w / 2, 225, { align: "center" });

      // --- Page 3 : Identité & Photo ---
      doc.addPage([w, h], "portrait");
      doc.rect(8, 8, w - 16, h - 16);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(11);
      doc.text("IDENTITE DE L'ELEVE", w / 2, 26, { align: "center" });

      const lignes = [
        `NOM : ${(eleve.nom || "").toUpperCase()}`,
        `POST-NOM : ${(eleve.postnom || "").toUpperCase()}`,
        `PRENOM : ${(eleve.prenom || "").toUpperCase()}`,
        `SEXE : ${(eleve.genre || "M").toUpperCase()}`,
        `NE(E) A : ${(eleve.lieu_naissance || "").toUpperCase()}`,
        `LE : ${eleve.date_naissance || ""}`,
        `ADRESSE : ${(eleve.adresse || "").toUpperCase()}`,
        `PROVINCE : ${(eleve.province_origine || "").toUpperCase()}`,
        `TERRITOIRE : ${(eleve.territoire || "").toUpperCase()}`,
        `SECTEUR : ${(eleve.secteur || "").toUpperCase()}`,
        `VILLAGE : ${(eleve.village || "").toUpperCase()}`,
        `TELEPHONE : ${eleve.telephone || ""}`,
      ];

      doc.setFontSize(8.5);
      let yLigne = 46;
      lignes.forEach((txt) => {
        doc.setFont("helvetica", "bold");
        const parts = txt.split(" : ");
        doc.text(`${parts[0]} :`, 18, yLigne);
        doc.setFont("helvetica", "normal");
        doc.text(parts.slice(1).join(" : "), 88, yLigne);
        yLigne += 15;
      });

      doc.rect(w - 72, 42, 52, 65);
      if (eleve.photo_data) {
        try {
          const pFmt = eleve.photo_data.includes("image/png") ? "PNG" : "JPEG";
          doc.addImage(eleve.photo_data, pFmt, w - 71, 43, 50, 63);
        } catch (_) {}
      } else {
        doc.setFontSize(7.5);
        doc.text("[ Photo ]", w - 46, 76, { align: "center" });
      }

      doc.setFont("helvetica", "normal");
      doc.setFontSize(8.5);
      doc.text("Fait à ......................., le ......../......../20......", w / 2, h - 55, {
        align: "center",
      });
      doc.text("Nom et signature du Chef d'Établissement", w / 2, h - 38, { align: "center" });

      // --- Page 4 : Numéros & Parcours ---
      doc.addPage([w, h], "portrait");
      doc.rect(8, 8, w - 16, h - 16);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(9.5);
      doc.text("NUMERO D'IDENTIFICATION", w / 2, 26, { align: "center" });
      dessinerCasesGrillePdf(doc, 17, 33, 25, 10.5, 16, "");

      doc.text("NUMERO PERMANENT", w / 2, 66, { align: "center" });
      dessinerCasesGrillePdf(doc, 16, 73, 14, 19, 16, eleve.num_permanent || "");

      doc.text("DATE D'IDENTIFICATION", w / 2, 106, { align: "center" });
      dessinerCasesGrillePdf(doc, 29, 113, 6, 40, 16, "");

      doc.setFontSize(8.5);
      doc.text(`OPTION : ${(eleve.option_libelle || "LATIN-PHILO").toUpperCase()}`, 18, 148);
      doc.setFontSize(9.5);
      doc.text("CODE OPTION", w / 2, 166, { align: "center" });
      dessinerCasesGrillePdf(doc, w / 2 - 37.5, 173, 3, 25, 18, eleve.code_option || "203");

      doc.text("PARCOURS SCOLAIRE", w / 2, 212, { align: "center" });
      dessinerCasesGrillePdf(doc, 18, 219, 9, 29, 18, "");
    });

    const nomFichier = `cartes_scolaires_${suffixeFichier.replace(/\s+/g, "_")}.pdf`;
    doc.save(nomFichier);
    afficherFeedbackCartes(`PDF généré : ${nomFichier} (${listeEleves.length} carte(s)).`);
  }

  async function initialiserOngletCartes() {
    if (window.EcoleModule && typeof window.EcoleModule.initialiser === "function") {
      await window.EcoleModule.initialiser();
    }
    rendreInterfaceCartes();
  }

  window.CartesPdfModule = {
    rafraichir: rendreInterfaceCartes,
  };

  window.addEventListener("DOMContentLoaded", () => {
    document.querySelectorAll('.tab-btn[data-tab="cartes"]').forEach((btn) => {
      btn.addEventListener("click", initialiserOngletCartes);
    });
    setTimeout(rendreInterfaceCartes, 650);
  });
})();