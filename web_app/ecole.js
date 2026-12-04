(function () {
  let configEcole = {
    id: "ecole_principale",
    denomination: "COMPLEXE SCOLAIRE UJAMAA",
    code_ecole: "",
    pays: "RÉPUBLIQUE DÉMOCRATIQUE DU CONGO",
    ministere: "MINISTÈRE DE L'ENSEIGNEMENT PRIMAIRE, SECONDAIRE ET PROFESSIONNEL",
    niveau: "ENSEIGNEMENT SECONDAIRE",
    devise: "",
    telephones: "",
    adresse: "",
    ville: "",
    professeur: "Grand François",
    titulaires_json: "{}",
    logo_data: "",
  };
  let titulairesMap = {};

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

  function esc(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/"/g, "&quot;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");
  }

  function getClasses() {
    if (typeof tousLesEleves !== "undefined" && Array.isArray(tousLesEleves)) {
      return [...new Set(tousLesEleves.map((e) => e.classe).filter(Boolean))];
    }
    return [];
  }

  function afficherFeedbackEcole(msg, err = false) {
    const el = document.getElementById("ecole-feedback");
    if (!el) return;
    el.textContent = msg;
    el.style.color = err ? "#f87171" : "#4ade80";
  }

  async function chargerDepuisSupabase() {
    const { url, key } = configSupabase();
    if (!key) return configEcole;

    try {
      const res = await fetch(
        `${url}/rest/v1/ecole_config?id=eq.ecole_principale&select=*`,
        { headers: headersApi(key, false) }
      );
      if (res.ok) {
        const rows = await res.json();
        if (Array.isArray(rows) && rows.length > 0) {
          configEcole = { ...configEcole, ...rows[0] };
          try {
            titulairesMap = JSON.parse(configEcole.titulaires_json || "{}");
          } catch (_) {
            titulairesMap = {};
          }
        }
      }
    } catch (_) {
      // Conserver les valeurs locales en cas d'indisponibilité réseau
    }
    return configEcole;
  }

  function rendreFormulaireEcole() {
    const container = document.getElementById("ecole-container");
    if (!container) return;

    const classes = getClasses();
    const classeDefaut = classes[0] || "Général";
    const optionsClasses = classes
      .map((c) => `<option value="${esc(c)}" ${c === classeDefaut ? "selected" : ""}>${esc(c)}</option>`)
      .join("");

    container.innerHTML = `
      <div class="form-grid">
        <input type="text" id="ec-denomination" placeholder="Dénomination de l'école" value="${esc(configEcole.denomination)}" />
        <input type="text" id="ec-code-ecole" placeholder="Code École" value="${esc(configEcole.code_ecole)}" />
        <input type="text" id="ec-pays" placeholder="Nom du Pays" value="${esc(configEcole.pays)}" />
        <input type="text" id="ec-ministere" placeholder="Ministère de tutelle" value="${esc(configEcole.ministere)}" />
        <input type="text" id="ec-niveau" placeholder="Niveau d'enseignement" value="${esc(configEcole.niveau)}" />
        <input type="text" id="ec-devise" placeholder="Devise de l'école" value="${esc(configEcole.devise)}" />
        <input type="text" id="ec-telephones" placeholder="Téléphones" value="${esc(configEcole.telephones)}" />
        <input type="text" id="ec-adresse" placeholder="Adresse / Quartier / Commune" value="${esc(configEcole.adresse)}" />
        <input type="text" id="ec-ville" placeholder="Ville" value="${esc(configEcole.ville)}" />
        <input type="text" id="ec-professeur" placeholder="Professeur / Responsable" value="${esc(configEcole.professeur)}" />
      </div>

      <div class="form-grid" style="margin-top: 10px;">
        <select id="ec-classe-titulaire" title="Classe pour le titulaire">
          ${optionsClasses || `<option value="Général">Général</option>`}
        </select>
        <input
          type="text"
          id="ec-titulaire"
          placeholder="Titulaire de la classe sélectionnée"
          value="${esc(titulairesMap[classeDefaut] || "")}"
        />
      </div>

      <div class="form-grid" style="margin-top: 10px; align-items: center;">
        <input type="file" id="ec-logo-file" accept="image/*" />
        <img
          id="ec-logo-preview"
          src="${configEcole.logo_data ? esc(configEcole.logo_data) : ""}"
          alt="Logo de l'école"
          style="max-height: 64px; border-radius: 6px; ${configEcole.logo_data ? "" : "display:none;"}"
        />
      </div>

      <div style="margin-top: 14px;">
        <button type="button" id="ec-btn-enregistrer" class="btn btn-success" style="width:100%;">
          ENREGISTRER LES PARAMÈTRES DE L'ÉCOLE
        </button>
      </div>
    `;

    const selClasse = document.getElementById("ec-classe-titulaire");
    const inpTit = document.getElementById("ec-titulaire");
    if (selClasse && inpTit) {
      selClasse.addEventListener("change", () => {
        inpTit.value = titulairesMap[selClasse.value] || "";
      });
      inpTit.addEventListener("input", () => {
        if (selClasse.value) {
          titulairesMap[selClasse.value] = inpTit.value;
        }
      });
    }

    const fileLogo = document.getElementById("ec-logo-file");
    fileLogo?.addEventListener("change", () => {
      const f = fileLogo.files && fileLogo.files[0];
      if (!f) return;
      const reader = new FileReader();
      reader.onload = () => {
        configEcole.logo_data = String(reader.result || "");
        const img = document.getElementById("ec-logo-preview");
        if (img) {
          img.src = configEcole.logo_data;
          img.style.display = "inline-block";
        }
      };
      reader.readAsDataURL(f);
    });

    document.getElementById("ec-btn-enregistrer")?.addEventListener("click", sauvegarderEcole);
  }

  async function sauvegarderEcole() {
    const { url, key } = configSupabase();
    const clTit = document.getElementById("ec-classe-titulaire")?.value || "";
    const nomTit = (document.getElementById("ec-titulaire")?.value || "").trim();
    if (clTit) titulairesMap[clTit] = nomTit;

    configEcole = {
      id: "ecole_principale",
      denomination: (document.getElementById("ec-denomination")?.value || "").trim(),
      code_ecole: (document.getElementById("ec-code-ecole")?.value || "").trim(),
      pays: (document.getElementById("ec-pays")?.value || "").trim(),
      ministere: (document.getElementById("ec-ministere")?.value || "").trim(),
      niveau: (document.getElementById("ec-niveau")?.value || "").trim(),
      devise: (document.getElementById("ec-devise")?.value || "").trim(),
      telephones: (document.getElementById("ec-telephones")?.value || "").trim(),
      adresse: (document.getElementById("ec-adresse")?.value || "").trim(),
      ville: (document.getElementById("ec-ville")?.value || "").trim(),
      professeur: (document.getElementById("ec-professeur")?.value || "").trim(),
      titulaires_json: JSON.stringify(titulairesMap),
      logo_data: configEcole.logo_data || "",
      updated_at: new Date().toISOString(),
    };

    if (!key) {
      afficherFeedbackEcole("Paramètres mis à jour localement (clé Supabase non détectée).");
      return;
    }

    try {
      const res = await fetch(`${url}/rest/v1/ecole_config?on_conflict=id`, {
        method: "POST",
        headers: headersApi(key, true),
        body: JSON.stringify(configEcole),
      });
      if (!res.ok) {
        const txt = await res.text();
        afficherFeedbackEcole(`Erreur enregistrement école : ${txt}`, true);
        return;
      }
      afficherFeedbackEcole("Paramètres de l'école enregistrés dans Supabase avec succès.");
    } catch (e) {
      afficherFeedbackEcole(`Erreur réseau : ${e.message}`, true);
    }
  }

  async function initialiserOngletEcole() {
    await chargerDepuisSupabase();
    rendreFormulaireEcole();
  }

  window.EcoleModule = {
    initialiser: initialiserOngletEcole,
    obtenirConfig: () => ({ ...configEcole, titulairesMap: { ...titulairesMap } }),
  };

  window.addEventListener("DOMContentLoaded", () => {
    document.querySelectorAll('.tab-btn[data-tab="ecole"]').forEach((btn) => {
      btn.addEventListener("click", initialiserOngletEcole);
    });
    setTimeout(initialiserOngletEcole, 600);
  });
})();