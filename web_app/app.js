const SUPABASE_URL = "https://tnbgpxbxmbxnbicjxebp.supabase.co";
// Collez votre clé publishable Supabase entre les guillemets ci-dessous si nécessaire
const SUPABASE_KEY = "sb_publishable_wV9wKO0zNVTcqF8aRQUZBQ_etJELz4S";

let tousLesEleves = [];
let toutesLesCotes = [];

const TITRES_ONGLETS = {
  eleves: "Gestion des Élèves",
  journal: "Journal des Travaux (Registre A2)",
  cahier: "Cahier des Cotes (A6)",
  ecole: "Informations de l'École",
  cartes: "Cartes Scolaires PDF",
};

function headersSupabase() {
  return {
    "apikey": SUPABASE_KEY,
    "Authorization": `Bearer ${SUPABASE_KEY}`,
    "Content-Type": "application/json",
    "Prefer": "return=representation",
  };
}

// Génération d'UUID v5 compatible avec uuid.uuid5(uuid.NAMESPACE_DNS, cle) en Python
async function genererUuidV5(nom, prenom, classe) {
  const cle = `${nom || ""}-${prenom || ""}-${classe || ""}`.trim().toLowerCase();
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
    progressEl.style.width = `${pct}%`;
    statusEl.textContent = texte;
    await new Promise((r) => setTimeout(r, 1000));
  }

  splashEl.classList.add("hidden");
  appEl.classList.remove("hidden");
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
  }
}

function dedupliquerEleves(eleves) {
  const vus = new Set();
  return eleves.filter((e) => {
    const cle = `${e.nom || ""}|${e.prenom || ""}|${e.classe || ""}`
      .trim()
      .toLowerCase();
    if (vus.has(cle)) return false;
    vus.add(cle);
    return true;
  });
}

async function chargerDonnees() {
  const listeElevesEl = document.getElementById("liste-eleves");
  const listeCotesEl = document.getElementById("liste-cotes");

  if (!SUPABASE_KEY) {
    listeElevesEl.innerHTML = `<p>Ajoutez votre clé publishable Supabase dans <code>web_app/app.js</code> pour charger les données en ligne.</p>`;
    listeCotesEl.innerHTML = "";
    return;
  }

  try {
    const [resEleves, resCotes] = await Promise.all([
      fetch(`${SUPABASE_URL}/rest/v1/eleves?select=*&order=id.asc`, { headers: headersSupabase() }),
      fetch(`${SUPABASE_URL}/rest/v1/cotes?select=*&order=id.asc`, { headers: headersSupabase() }),
    ]);

    if (!resEleves.ok) {
      const errTxt = await resEleves.text();
      listeElevesEl.innerHTML = `<p>Erreur Supabase (${resEleves.status}) : ${errTxt}</p>`;
      return;
    }

    const brutsEleves = await resEleves.json();
    tousLesEleves = dedupliquerEleves(brutsEleves);
    toutesLesCotes = resCotes.ok ? await resCotes.json() : [];

    remplirFiltreClasses("filtre-classe", tousLesEleves);
    remplirFiltreClasses("journal-classe", tousLesEleves);
    afficherEleves();
    afficherCotes(toutesLesCotes);
    afficherApercuJournal();
  } catch (err) {
    listeElevesEl.innerHTML = `<p>Erreur de chargement : ${err.message}</p>`;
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

function afficherEleves() {
  const filtre = document.getElementById("filtre-classe").value;
  const container = document.getElementById("liste-eleves");

  const filtres = filtre === "Toutes"
    ? tousLesEleves
    : tousLesEleves.filter((e) => e.classe === filtre);

  if (!filtres.length) {
    container.innerHTML = `<p>Aucun élève trouvé.</p>`;
    return;
  }

  container.innerHTML = filtres
    .map((e) => {
      const identite = `${e.nom || ""} ${e.postnom || ""} ${e.prenom || ""}`.trim();
      return `
        <div class="item-row">
          <strong>• ${identite}</strong>
          <span class="badge-classe">${e.classe || ""}</span>
        </div>
      `;
    })
    .join("");
}

function afficherCotes(cotes) {
  const container = document.getElementById("liste-cotes");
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

document.querySelectorAll(".tab-btn").forEach((btn) => {
  btn.addEventListener("click", () => activerOnglet(btn.dataset.tab));
});

document.getElementById("form-eleve").addEventListener("submit", async (e) => {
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

  const uuid = await genererUuidV5(nom, prenom, classe);

  const res = await fetch(`${SUPABASE_URL}/rest/v1/eleves?on_conflict=uuid`, {
    method: "POST",
    headers: {
      ...headersSupabase(),
      "Prefer": "resolution=merge-duplicates,return=representation",
    },
    body: JSON.stringify([{ uuid, nom, postnom, prenom, classe }]),
  });

  if (res.ok) {
    e.target.reset();
    feedback.textContent = "Élève enregistré et synchronisé en ligne.";
    await chargerDonnees();
  } else {
    feedback.textContent = "Erreur lors de l'enregistrement en ligne.";
  }
});

document.getElementById("filtre-classe").addEventListener("change", afficherEleves);
document.getElementById("btn-refresh").addEventListener("click", chargerDonnees);

["journal-cours", "journal-max-periode", "journal-periode", "journal-classe"].forEach((id) => {
  const el = document.getElementById(id);
  if (el) {
    el.addEventListener("change", afficherApercuJournal);
    el.addEventListener("input", afficherApercuJournal);
  }
});

window.addEventListener("DOMContentLoaded", async () => {
  await lancerSplashScreen();
  await chargerDonnees();
});