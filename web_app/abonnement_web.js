(function () {
  const SESSION_KEY = "gftv_cahier_session_v1";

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

  function nettoyerSlug(texte) {
    return String(texte || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, ".")
      .replace(/^\.+|\.+$/g, "");
  }

  function esc(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/"/g, "&quot;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");
  }

  function lireSession() {
    try {
      const raw = localStorage.getItem(SESSION_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (_) {
      return null;
    }
  }

  function enregistrerSession(data) {
    try {
      localStorage.setItem(SESSION_KEY, JSON.stringify(data));
    } catch (_) {}
  }

  function effacerSession() {
    try {
      localStorage.removeItem(SESSION_KEY);
      sessionStorage.removeItem(SESSION_KEY);
    } catch (_) {}
  }

  function estSessionValide(session) {
    if (!session || !session.identifiant) return false;
    if (session.est_illimite) return true;
    if (!session.date_expiration) return false;
    const expTime = new Date(session.date_expiration).getTime();
    return Number.isFinite(expTime) && expTime > Date.now();
  }

  function afficherApplication(autorise) {
    const appEl = document.getElementById("app-container");
    const gateEl = document.getElementById("abonnement-gate");
    if (autorise) {
      if (gateEl) gateEl.classList.add("hidden");
      if (appEl) {
        appEl.classList.remove("hidden");
        appEl.classList.remove("app-locked");
        appEl.removeAttribute("aria-hidden");
        appEl.inert = false;
      }
      assurerBoutonDeconnexion();
    } else {
      if (appEl) {
        appEl.classList.add("hidden");
        appEl.classList.add("app-locked");
        appEl.setAttribute("aria-hidden", "true");
        appEl.inert = true;
      }
      if (gateEl) gateEl.classList.remove("hidden");
    }
  }

  function assurerBoutonDeconnexion() {
    const topbarActions = document.querySelector("#app-container .topbar > div:last-child");
    if (!topbarActions || document.getElementById("btn-deconnexion-web")) return;

    const btnDeco = document.createElement("button");
    btnDeco.type = "button";
    btnDeco.id = "btn-deconnexion-web";
    btnDeco.className = "btn";
    btnDeco.style.backgroundColor = "#d97706";
    btnDeco.style.color = "#ffffff";
    btnDeco.textContent = "Redémarrer / Déconnexion";
    btnDeco.addEventListener("click", async () => {
      const ok = window.confirm(
        "Voulez-vous fermer la session actuelle et revenir à l'écran d'identifiant / abonnement ? (Les données déjà enregistrées en ligne restent sauvegardées.)"
      );
      if (!ok) return;
      effacerSession();
      if (typeof reinitialiserFormulaireEleve === "function") {
        reinitialiserFormulaireEleve();
      }
      await verifierAccesActuel();
    });
    topbarActions.appendChild(btnDeco);
  }

  async function chargerTarifsActifs() {
    const tarifsDefaut = [
      { code_formule: "1_MOIS", libelle: "Abonnement 1 Mois", duree_label: "1 Mois", montant_usd: 20 },
      { code_formule: "3_MOIS", libelle: "Abonnement 3 Mois", duree_label: "3 Mois", montant_usd: 50 },
      { code_formule: "1_AN", libelle: "Abonnement 1 Année", duree_label: "1 An", montant_usd: 150 },
      { code_formule: "A_VIE", libelle: "Enseignant À Vie", duree_label: "À vie", montant_usd: 800 },
      { code_formule: "ECOLE_3_ANS", libelle: "Formule École - 3 Ans", duree_label: "3 Ans", montant_usd: 1500 },
    ];
    const { url, key } = configSupabase();
    if (!key) return tarifsDefaut;

    try {
      const res = await fetch(
        `${url}/rest/v1/tarifs_abonnement?actif=eq.true&order=ordre_affichage.asc&select=*`,
        { headers: headersApi(key, false) }
      );
      if (res.ok) {
        const rows = await res.json();
        if (Array.isArray(rows) && rows.length > 0) {
          return rows;
        }
      }
    } catch (_) {}
    return tarifsDefaut;
  }

  function rendreEcranAbonnement(tarifs, messageAlerte = "") {
    const gateEl = document.getElementById("abonnement-gate");
    if (!gateEl) return;

    const lignesTarifs = tarifs
      .map(
        (t) =>
          `<li><strong>${esc(t.libelle)}</strong> (${esc(t.duree_label)}) : <strong>${esc(t.montant_usd)} $</strong></li>`
      )
      .join("");

    gateEl.innerHTML = `
      <div class="card" style="max-width: 780px; margin: 24px auto; padding: 20px;">
        <div style="text-align:center; margin-bottom:14px;">
          <img src="assets/photo_prof.jpg" alt="Grand François" style="width:76px; height:76px; border-radius:50%; object-fit:cover;" />
          <h2 style="margin:8px 0 4px;">Cahier de Cotes — Accès &amp; Abonnement</h2>
          <p class="hint-text" style="margin:0;">Développé par Grand François</p>
        </div>

        ${
          messageAlerte
            ? `<p class="feedback" style="color:#f87171; font-weight:bold; text-align:center;">${esc(messageAlerte)}</p>`
            : ""
        }

        <div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap:16px; margin:14px 0;">
          <div class="card" style="margin:0;">
            <h4>Tarifs d'abonnement</h4>
            <ul style="padding-left:18px; margin:8px 0;">${lignesTarifs}</ul>
          </div>
          <div class="card" style="margin:0;">
            <h4>Coordonnées de paiement</h4>
            <p style="margin:8px 0;"><strong>M-Pesa :</strong> 081 08 00 925<br />(BIENVENU MWAMBA MPALI)</p>
            <p style="margin:8px 0;"><strong>Airtel Money :</strong> 097 19 24 547<br />(MUKENDI FRANCOIS)</p>
            <p class="hint-text" style="margin:6px 0 0;">Envoyez la preuve de paiement + votre identifiant sur WhatsApp au 0810800925 pour recevoir votre code à 6 caractères.</p>
          </div>
        </div>

        <hr style="border-color:#334155; margin:16px 0;" />

        <h3>1. Se connecter (Identifiant + Code à 6 caractères)</h3>
        <form id="form-login-abonnement" class="form-grid" style="margin-top:8px;">
          <input type="text" id="login-identifiant" placeholder="Identifiant (ex: jean.mukendi)" required />
          <input
            type="password"
            id="login-code-6"
            placeholder="Code à 6 caractères"
            maxlength="6"
            minlength="6"
            required
          />
          <button type="submit" class="btn btn-primary">Se connecter</button>
        </form>
        <p id="login-feedback" class="feedback"></p>

        <hr style="border-color:#334155; margin:16px 0;" />

        <h3>2. Créer un compte (Statut initial : En attente)</h3>
        <form id="form-register-abonnement" class="form-grid" style="margin-top:8px;">
          <input type="text" id="reg-prenom" placeholder="Prénom" required />
          <input type="text" id="reg-nom" placeholder="Nom" required />
          <select id="reg-formule" title="Formule souhaitée">
            ${tarifs
              .map(
                (t) =>
                  `<option value="${esc(t.code_formule)}">${esc(t.libelle)} (${esc(t.montant_usd)} $)</option>`
              )
              .join("")}
          </select>
          <button type="submit" class="btn btn-success">Générer mon identifiant</button>
        </form>
        <p id="register-feedback" class="feedback"></p>
      </div>
    `;

    document.getElementById("form-login-abonnement")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      await traiterConnexion();
    });

    document.getElementById("form-register-abonnement")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      await traiterCreationCompte();
    });
  }

  async function traiterConnexion() {
    const fb = document.getElementById("login-feedback");
    const identifiant = (document.getElementById("login-identifiant")?.value || "").trim().toLowerCase();
    const code6 = (document.getElementById("login-code-6")?.value || "").trim().toUpperCase();

    if (!identifiant || code6.length !== 6) {
      if (fb) {
        fb.textContent = "Veuillez saisir votre identifiant et votre code exact de 6 caractères.";
        fb.style.color = "#f87171";
      }
      return;
    }

    const { url, key } = configSupabase();
    if (!key) {
      if (fb) {
        fb.textContent = "Configuration Supabase manquante.";
        fb.style.color = "#f87171";
      }
      return;
    }

    if (fb) {
      fb.textContent = "Vérification de l'abonnement en cours...";
      fb.style.color = "#94a3b8";
    }

    try {
      const res = await fetch(`${url}/rest/v1/rpc/verifier_connexion_web`, {
        method: "POST",
        headers: headersApi(key, false),
        body: JSON.stringify({
          p_identifiant: identifiant,
          p_code_6: code6,
        }),
      });

      if (!res.ok) {
        const txt = await res.text();
        if (fb) {
          fb.textContent = `Erreur de vérification : ${txt}`;
          fb.style.color = "#f87171";
        }
        return;
      }

      const rows = await res.json();
      const info = Array.isArray(rows) && rows.length > 0 ? rows[0] : null;

      if (!info || !info.autorise) {
        if (fb) {
          fb.textContent = info && info.raison ? info.raison : "Accès refusé.";
          fb.style.color = "#f87171";
        }
        return;
      }

      enregistrerSession({
        identifiant: info.identifiant,
        formule_code: info.formule_code,
        date_expiration: info.date_expiration,
        est_illimite: Boolean(info.est_illimite),
        checked_at: Date.now(),
      });

      afficherApplication(true);
      if (typeof chargerDonnees === "function") {
        await chargerDonnees();
      }
    } catch (err) {
      if (fb) {
        fb.textContent = `Erreur réseau : ${err.message}`;
        fb.style.color = "#f87171";
      }
    }
  }

  async function traiterCreationCompte() {
    const fb = document.getElementById("register-feedback");
    const prenom = (document.getElementById("reg-prenom")?.value || "").trim();
    const nom = (document.getElementById("reg-nom")?.value || "").trim();
    const formuleCode = document.getElementById("reg-formule")?.value || "1_MOIS";

    const pSlug = nettoyerSlug(prenom);
    const nSlug = nettoyerSlug(nom);
    if (!pSlug || !nSlug) {
      if (fb) {
        fb.textContent = "Veuillez saisir un prénom et un nom valides.";
        fb.style.color = "#f87171";
      }
      return;
    }

    const { url, key } = configSupabase();
    if (!key) return;

    let baseId = `${pSlug}.${nSlug}`;
    let identifiantFinal = baseId;

    try {
      const checkRes = await fetch(
        `${url}/rest/v1/abonnements_utilisateurs?identifiant=like.${encodeURIComponent(baseId + "*")}&select=identifiant`,
        { headers: headersApi(key, false) }
      );
      if (checkRes.ok) {
        const existants = await checkRes.json();
        const setIds = new Set((existants || []).map((x) => String(x.identifiant || "").toLowerCase()));
        let compteur = 2;
        while (setIds.has(identifiantFinal.toLowerCase())) {
          identifiantFinal = `${baseId}${compteur}`;
          compteur++;
        }
      }

      const resInsert = await fetch(`${url}/rest/v1/abonnements_utilisateurs`, {
        method: "POST",
        headers: headersApi(key, false),
        body: JSON.stringify({
          prenom,
          nom,
          identifiant: identifiantFinal,
          code_6_hash: "",
          formule_code: formuleCode,
          est_illimite: false,
          statut: "EN_ATTENTE",
        }),
      });

      if (!resInsert.ok) {
        const txt = await resInsert.text();
        if (fb) {
          fb.textContent = `Impossible de créer le compte : ${txt}`;
          fb.style.color = "#f87171";
        }
        return;
      }

      if (fb) {
        fb.innerHTML = `Compte créé avec le statut <strong>EN_ATTENTE</strong>.<br />Votre identifiant est : <strong>${esc(
          identifiantFinal
        )}</strong>.<br />Transmettez cet identifiant et votre preuve de paiement pour recevoir votre code à 6 caractères.`;
        fb.style.color = "#4ade80";
      }
    } catch (err) {
      if (fb) {
        fb.textContent = `Erreur réseau : ${err.message}`;
        fb.style.color = "#f87171";
      }
    }
  }

  async function verifierAccesActuel() {
    const tarifs = await chargerTarifsActifs();
    const session = lireSession();

    if (!estSessionValide(session)) {
      effacerSession();
      rendreEcranAbonnement(
        tarifs,
        session ? "Votre abonnement a expiré ou n'est plus valide. Veuillez renouveler." : ""
      );
      afficherApplication(false);
      return false;
    }

    afficherApplication(true);
    return true;
  }

  window.AbonnementWeb = {
    verifierAcces: verifierAccesActuel,
    deconnexion: async () => {
      effacerSession();
      await verifierAccesActuel();
    },
  };

  window.addEventListener("DOMContentLoaded", () => {
    setTimeout(verifierAccesActuel, 300);
    setInterval(verifierAccesActuel, 60000);
  });
})();