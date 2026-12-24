(function () {
  const STORAGE_KEY = "cahier_officiel_config_v1";

  const DEFAUT_CONFIG = {
    republique: "RÉPUBLIQUE DÉMOCRATIQUE DU CONGO",
    ministere: "MINISTÈRE DE L'ÉDUCATION NATIONALE ET NOUVELLE CITOYENNETÉ",
    province: "PROVINCE DU HAUT-KATANGA",
    division: "DIVISION DU HAUT-KATANGA 1",
    sous_division: "SOUS-DIVISION : LUBUMBASHI II",
    inspection: "INSPOOL LUBUMBASHI II",
    ecole: "COMPLEXE SCOLAIRE UJAMAA",
    devise: "Bâtir Ensemble l'Avenir",
    telephone: "+243 8431126088 / +243 840097242",
    adresse: "N°74 rue X Quartier Upemba C/KATUBA Ville/LUBUMBASHI",
    titre_document: "CAHIER DES CÔTES",
    proprietaire: "GRAND FRANÇOIS",
    annee_scolaire: "Année Scolaire 2026 - 2027",
    photo_data: "",
    logo_data: "",
    sceau_data: "",
  };

  let brouillon = { ...DEFAUT_CONFIG };

  function chargerConfig() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return { ...DEFAUT_CONFIG };
      const parsed = JSON.parse(raw);
      return { ...DEFAUT_CONFIG, ...(parsed && typeof parsed === "object" ? parsed : {}) };
    } catch (_) {
      return { ...DEFAUT_CONFIG };
    }
  }

  function sauvegarderConfig(cfg) {
    const propre = { ...DEFAUT_CONFIG, ...cfg };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(propre));
    return propre;
  }

  function normaliserCours(cours) {
    return String(cours || "").trim().replace(/\s+/g, " ").toUpperCase();
  }

  function escapeHtml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/"/g, "&quot;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");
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

  async function recupererCoursDisponibles() {
    const setCours = new Set(["PEDAGOGIE", "EDUCATION CIVIQUE", "MATHEMATIQUES"]);

    document.querySelectorAll("#journal-select-cours option, #a6-select-cours option").forEach((opt) => {
      const c = normaliserCours(opt.value || opt.textContent);
      if (c) setCours.add(c);
    });

    const inpJournal = normaliserCours(document.getElementById("journal-cours")?.value || "");
    if (inpJournal) setCours.add(inpJournal);

    try {
      const rawPond = localStorage.getItem("cahier_cotes_ponderations_v1");
      if (rawPond) {
        const pond = JSON.parse(rawPond);
        if (pond && typeof pond === "object") {
          Object.keys(pond).forEach((cle) => {
            const parts = cle.split("|");
            if (parts.length >= 2) {
              const c = normaliserCours(parts[1]);
              if (c) setCours.add(c);
            }
          });
        }
      }
    } catch (_) {}

    const { url, key } = obtenirConfigSupabase();
    if (key) {
      const headers = {
        apikey: key,
        Authorization: `Bearer ${key}`,
      };
      try {
        const [resEval, resCotes] = await Promise.all([
          fetch(`${url}/rest/v1/evaluations?select=cours`, { headers }),
          fetch(`${url}/rest/v1/cotes?select=cours`, { headers }),
        ]);
        if (resEval.ok) {
          const rows = await resEval.json();
          if (Array.isArray(rows)) {
            rows.forEach((r) => {
              const c = normaliserCours(r.cours);
              if (c) setCours.add(c);
            });
          }
        }
        if (resCotes.ok) {
          const rows = await resCotes.json();
          if (Array.isArray(rows)) {
            rows.forEach((r) => {
              const c = normaliserCours(r.cours);
              if (c) setCours.add(c);
            });
          }
        }
      } catch (_) {}
    }

    return [...setCours].filter(Boolean).sort((a, b) => a.localeCompare(b, "fr"));
  }

  function demanderSelectionCours(coursDisponibles) {
    return new Promise((resolve) => {
      document.getElementById("co-select-cours-modal")?.remove();

      const overlay = document.createElement("div");
      overlay.id = "co-select-cours-modal";
      overlay.style.cssText = [
        "position:fixed; inset:0; z-index:10000;",
        "background:rgba(2,6,23,0.86); padding:16px;",
        "display:flex; align-items:center; justify-content:center;",
      ].join(" ");

      const coursActuel = normaliserCours(document.getElementById("journal-cours")?.value || "");

      overlay.innerHTML = `
        <div style="width:100%; max-width:480px; background:#0f172a; color:#f8fafc; border:1px solid #334155; border-radius:12px; padding:18px; box-shadow:0 24px 60px rgba(0,0,0,0.7);">
          <div style="display:flex; justify-content:space-between; align-items:center; border-bottom:1px solid #334155; padding-bottom:10px;">
            <h3 style="margin:0; font-size:1.02rem;">Sélectionner les cours à exporter</h3>
            <button type="button" id="co-sc-close" class="btn" style="background:#334155; color:#fff; padding:4px 10px;">✕</button>
          </div>
          <p style="margin:10px 0; font-size:0.84rem; color:#cbd5e1;">
            Cochez les cours souhaités. Toutes les classes où ces cours sont donnés et leurs pondérations seront incluses dans le PDF.
          </p>
          <div style="display:flex; gap:8px; margin-bottom:10px;">
            <button type="button" id="co-sc-all" class="btn btn-primary" style="padding:6px 12px; font-size:0.82rem;">Tout cocher</button>
            <button type="button" id="co-sc-none" class="btn" style="background:#334155; color:#fff; padding:6px 12px; font-size:0.82rem;">Tout décocher</button>
          </div>
          <div style="max-height:260px; overflow-y:auto; border:1px solid #1e293b; border-radius:8px; padding:8px; background:#020617; margin-bottom:12px;">
            ${coursDisponibles
              .map((cours, idx) => {
                const esc = escapeHtml(cours);
                const checked = coursActuel ? cours === coursActuel : idx === 0;
                return `
                  <label style="display:flex; align-items:center; gap:10px; padding:7px 6px; border-bottom:1px solid #0f172a; cursor:pointer; font-size:0.88rem;">
                    <input type="checkbox" class="co-sc-cb" value="${esc}" ${checked ? "checked" : ""} />
                    <span>${esc}</span>
                  </label>
                `;
              })
              .join("")}
          </div>
          <p id="co-sc-err" style="margin:0 0 10px; font-size:0.82rem; color:#f87171; min-height:18px;"></p>
          <div style="display:flex; justify-content:flex-end; gap:10px;">
            <button type="button" id="co-sc-cancel" class="btn" style="background:#475569; color:#fff;">Annuler</button>
            <button type="button" id="co-sc-confirm" class="btn btn-success">Télécharger le PDF</button>
          </div>
        </div>
      `;

      document.body.appendChild(overlay);

      const fermer = (resultat) => {
        overlay.remove();
        resolve(resultat);
      };

      overlay.querySelector("#co-sc-close").addEventListener("click", () => fermer(null));
      overlay.querySelector("#co-sc-cancel").addEventListener("click", () => fermer(null));
      overlay.querySelector("#co-sc-all").addEventListener("click", () => {
        overlay.querySelectorAll(".co-sc-cb").forEach((cb) => (cb.checked = true));
      });
      overlay.querySelector("#co-sc-none").addEventListener("click", () => {
        overlay.querySelectorAll(".co-sc-cb").forEach((cb) => (cb.checked = false));
      });
      overlay.querySelector("#co-sc-confirm").addEventListener("click", () => {
        const selection = Array.from(overlay.querySelectorAll(".co-sc-cb:checked")).map((cb) =>
          normaliserCours(cb.value)
        );
        if (!selection.length) {
          overlay.querySelector("#co-sc-err").textContent = "Veuillez cocher au moins un cours.";
          return;
        }
        fermer([...new Set(selection)]);
      });
    });
  }

  function lireFichierEnDataUrl(file, maxSize = 600) {
    return new Promise((resolve, reject) => {
      if (!file) return resolve("");
      const reader = new FileReader();
      reader.onload = () => {
        const img = new Image();
        img.onload = () => {
          const ratio = Math.min(maxSize / img.width, maxSize / img.height, 1);
          const canvas = document.createElement("canvas");
          canvas.width = Math.max(1, Math.round(img.width * ratio));
          canvas.height = Math.max(1, Math.round(img.height * ratio));
          const ctx = canvas.getContext("2d");
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          resolve(canvas.toDataURL("image/png"));
        };
        img.onerror = () => resolve(String(reader.result || ""));
        img.src = String(reader.result || "");
      };
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  }

  function assurerModal() {
    let modal = document.getElementById("cahier-officiel-modal");
    if (modal) return modal;

    modal = document.createElement("div");
    modal.id = "cahier-officiel-modal";
    modal.style.cssText = [
      "display:none; position:fixed; inset:0; z-index:9999;",
      "background:rgba(2,6,23,0.82); padding:16px; overflow-y:auto;",
      "align-items:center; justify-content:center;",
    ].join(" ");

    modal.innerHTML = `
      <div style="width:100%; max-width:740px; background:#0f172a; color:#f8fafc; border:1px solid #334155; border-radius:12px; padding:18px; box-shadow:0 20px 50px rgba(0,0,0,0.6);">
        <div style="display:flex; justify-content:space-between; align-items:center; gap:10px; border-bottom:1px solid #334155; padding-bottom:10px;">
          <h3 style="margin:0; font-size:1.1rem;">Paramètres du Cahier des Côtes Officiel (PDF)</h3>
          <button type="button" id="co-btn-fermer" class="btn" style="background:#334155; color:#fff; padding:6px 12px;">✕</button>
        </div>

        <div style="display:grid; grid-template-columns:repeat(auto-fit,minmax(210px,1fr)); gap:10px; margin-top:14px;">
          <label style="display:flex; flex-direction:column; gap:4px; font-size:0.82rem;">
            École
            <input type="text" id="co-ecole" style="padding:8px; border-radius:6px; border:1px solid #475569; background:#020617; color:#fff;" />
          </label>
          <label style="display:flex; flex-direction:column; gap:4px; font-size:0.82rem;">
            Devise
            <input type="text" id="co-devise" style="padding:8px; border-radius:6px; border:1px solid #475569; background:#020617; color:#fff;" />
          </label>
          <label style="display:flex; flex-direction:column; gap:4px; font-size:0.82rem;">
            Année scolaire
            <input type="text" id="co-annee" style="padding:8px; border-radius:6px; border:1px solid #475569; background:#020617; color:#fff;" />
          </label>
          <label style="display:flex; flex-direction:column; gap:4px; font-size:0.82rem;">
            Tenu par
            <input type="text" id="co-proprietaire" style="padding:8px; border-radius:6px; border:1px solid #475569; background:#020617; color:#fff;" />
          </label>
          <label style="display:flex; flex-direction:column; gap:4px; font-size:0.82rem;">
            Téléphones
            <input type="text" id="co-telephone" style="padding:8px; border-radius:6px; border:1px solid #475569; background:#020617; color:#fff;" />
          </label>
          <label style="display:flex; flex-direction:column; gap:4px; font-size:0.82rem;">
            Adresse
            <input type="text" id="co-adresse" style="padding:8px; border-radius:6px; border:1px solid #475569; background:#020617; color:#fff;" />
          </label>
          <label style="display:flex; flex-direction:column; gap:4px; font-size:0.82rem;">
            Province
            <input type="text" id="co-province" style="padding:8px; border-radius:6px; border:1px solid #475569; background:#020617; color:#fff;" />
          </label>
          <label style="display:flex; flex-direction:column; gap:4px; font-size:0.82rem;">
            Division
            <input type="text" id="co-division" style="padding:8px; border-radius:6px; border:1px solid #475569; background:#020617; color:#fff;" />
          </label>
          <label style="display:flex; flex-direction:column; gap:4px; font-size:0.82rem;">
            Sous-division &amp; Inspool
            <input type="text" id="co-sous-division" style="padding:8px; border-radius:6px; border:1px solid #475569; background:#020617; color:#fff;" />
          </label>
        </div>

        <div style="display:grid; grid-template-columns:repeat(3,1fr); gap:10px; margin-top:14px;">
          <div style="background:#020617; border:1px solid #334155; border-radius:8px; padding:10px; text-align:center;">
            <div style="font-size:0.82rem; margin-bottom:6px;">Photo titulaire</div>
            <img id="co-prev-photo" alt="Photo" style="width:68px; height:76px; object-fit:cover; border-radius:6px; background:#1e293b; display:block; margin:0 auto 8px;" />
            <button type="button" id="co-pick-photo" class="btn btn-primary" style="width:100%; padding:6px;">Choisir photo</button>
            <input type="file" id="co-file-photo" accept="image/*" style="display:none;" />
          </div>
          <div style="background:#020617; border:1px solid #334155; border-radius:8px; padding:10px; text-align:center;">
            <div style="font-size:0.82rem; margin-bottom:6px;">Logo école</div>
            <img id="co-prev-logo" alt="Logo" style="width:68px; height:76px; object-fit:contain; border-radius:6px; background:#1e293b; display:block; margin:0 auto 8px;" />
            <button type="button" id="co-pick-logo" class="btn btn-primary" style="width:100%; padding:6px;">Choisir logo</button>
            <input type="file" id="co-file-logo" accept="image/*" style="display:none;" />
          </div>
          <div style="background:#020617; border:1px solid #334155; border-radius:8px; padding:10px; text-align:center;">
            <div style="font-size:0.82rem; margin-bottom:6px;">Sceau école</div>
            <img id="co-prev-sceau" alt="Sceau" style="width:68px; height:76px; object-fit:contain; border-radius:6px; background:#1e293b; display:block; margin:0 auto 8px;" />
            <button type="button" id="co-pick-sceau" class="btn btn-primary" style="width:100%; padding:6px;">Choisir sceau</button>
            <input type="file" id="co-file-sceau" accept="image/*" style="display:none;" />
          </div>
        </div>

        <p id="co-status" style="margin:10px 0 0; font-size:0.85rem; color:#94a3b8;"></p>

        <div style="display:flex; justify-content:flex-end; gap:10px; flex-wrap:wrap; margin-top:14px;">
          <button type="button" id="co-btn-enregistrer" class="btn btn-primary">Enregistrer infos</button>
          <button type="button" id="co-btn-exporter" class="btn btn-success">Enregistrer &amp; Exporter PDF</button>
        </div>
      </div>
    `;

    document.body.appendChild(modal);

    const bindPicker = (btnId, inputId, prevId, champ) => {
      const btn = document.getElementById(btnId);
      const inp = document.getElementById(inputId);
      const prev = document.getElementById(prevId);
      btn.addEventListener("click", () => inp.click());
      inp.addEventListener("change", async () => {
        const f = inp.files && inp.files[0];
        if (!f) return;
        const dataUrl = await lireFichierEnDataUrl(f);
        brouillon[champ] = dataUrl;
        prev.src = dataUrl;
        document.getElementById("co-status").textContent = `Fichier sélectionné : ${f.name}`;
      });
    };

    bindPicker("co-pick-photo", "co-file-photo", "co-prev-photo", "photo_data");
    bindPicker("co-pick-logo", "co-file-logo", "co-prev-logo", "logo_data");
    bindPicker("co-pick-sceau", "co-file-sceau", "co-prev-sceau", "sceau_data");

    const lireForm = () => ({
      ...brouillon,
      ecole: document.getElementById("co-ecole").value.trim() || DEFAUT_CONFIG.ecole,
      devise: document.getElementById("co-devise").value.trim(),
      annee_scolaire: document.getElementById("co-annee").value.trim() || DEFAUT_CONFIG.annee_scolaire,
      proprietaire: document.getElementById("co-proprietaire").value.trim() || DEFAUT_CONFIG.proprietaire,
      telephone: document.getElementById("co-telephone").value.trim(),
      adresse: document.getElementById("co-adresse").value.trim(),
      province: document.getElementById("co-province").value.trim(),
      division: document.getElementById("co-division").value.trim(),
      sous_division: document.getElementById("co-sous-division").value.trim(),
    });

    document.getElementById("co-btn-fermer").addEventListener("click", () => {
      modal.style.display = "none";
    });

    document.getElementById("co-btn-enregistrer").addEventListener("click", () => {
      brouillon = sauvegarderConfig(lireForm());
      document.getElementById("co-status").textContent = "Informations enregistrées localement.";
      document.getElementById("co-status").style.color = "#4ade80";
    });

    document.getElementById("co-btn-exporter").addEventListener("click", async () => {
      brouillon = sauvegarderConfig(lireForm());
      const st = document.getElementById("co-status");
      st.style.color = "#38bdf8";
      st.textContent = "Chargement de la liste des cours...";
      try {
        if (!window.CahierOfficielPDF || typeof window.CahierOfficielPDF.exporterPdf !== "function") {
          throw new Error("Module cahier_officiel_pdf.js introuvable.");
        }
        const coursDisponibles = await recupererCoursDisponibles();
        const selection = await demanderSelectionCours(coursDisponibles);
        if (!selection || !selection.length) {
          st.style.color = "#94a3b8";
          st.textContent = "Export PDF annulé.";
          return;
        }
        st.style.color = "#38bdf8";
        st.textContent = `Génération du PDF (${selection.join(", ")}) en cours...`;
        const nomFichier =
          window.CahierOfficielPDF.exporterPdf.length >= 2
            ? await window.CahierOfficielPDF.exporterPdf(brouillon, { coursSelectionnes: selection })
            : await window.CahierOfficielPDF.exporterPdf({ ...brouillon, coursSelectionnes: selection });
        st.style.color = "#4ade80";
        st.textContent = `PDF généré et téléchargé : ${nomFichier}`;
      } catch (err) {
        st.style.color = "#f87171";
        st.textContent = `Erreur export PDF : ${err.message || err}`;
      }
    });

    return modal;
  }

  function ouvrir() {
    brouillon = chargerConfig();
    const modal = assurerModal();

    document.getElementById("co-ecole").value = brouillon.ecole || "";
    document.getElementById("co-devise").value = brouillon.devise || "";
    document.getElementById("co-annee").value = brouillon.annee_scolaire || "";
    document.getElementById("co-proprietaire").value = brouillon.proprietaire || "";
    document.getElementById("co-telephone").value = brouillon.telephone || "";
    document.getElementById("co-adresse").value = brouillon.adresse || "";
    document.getElementById("co-province").value = brouillon.province || "";
    document.getElementById("co-division").value = brouillon.division || "";
    document.getElementById("co-sous-division").value = brouillon.sous_division || "";

    document.getElementById("co-prev-photo").src = brouillon.photo_data || "assets/photo_prof.jpg";
    document.getElementById("co-prev-logo").src = brouillon.logo_data || "";
    document.getElementById("co-prev-sceau").src = brouillon.sceau_data || "";
    document.getElementById("co-status").textContent = "";

    modal.style.display = "flex";
  }

  window.CahierOfficielPopup = {
    ouvrir,
    chargerConfig,
    sauvegarderConfig,
  };
})();