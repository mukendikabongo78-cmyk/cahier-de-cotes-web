(function () {
  const STORAGE_PONDERATIONS_KEY = "cahier_cotes_ponderations_v1";

  const ABREVIATIONS_NATURE = {
    DEVOIR: "DVR",
    INTERRO: "CE",
    INTERROGATION: "CE",
    "CONTROLE ECRIT": "CE",
    "CONTRÔLE ÉCRIT": "CE",
    CONDUITE: "C",
    CAHIER: "CC",
    "COTATION DE CAHIER": "CC",
  };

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

  function abregerNature(texte) {
    const propre = String(texte || "").trim().replace(/\s+/g, " ").toUpperCase();
    if (!propre) return "";
    if (ABREVIATIONS_NATURE[propre]) return ABREVIATIONS_NATURE[propre];
    for (const [cle, abbr] of Object.entries(ABREVIATIONS_NATURE)) {
      if (propre.includes(cle)) return abbr;
    }
    return propre.slice(0, 6);
  }

  function estNonNul(val) {
    if (val === null || val === undefined || val === "") return false;
    const n = Number(val);
    return !Number.isNaN(n) && Math.abs(n) > 1e-9;
  }

  function fmtNonZero(val) {
    if (!estNonNul(val)) return "";
    const n = Number(val);
    if (Math.abs(n - Math.round(n)) < 1e-9) return String(Math.round(n));
    return n.toFixed(1);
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

  function headersSupabase(key) {
    return {
      apikey: key,
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
    };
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

  async function chargerDonneesDistante() {
    const { url, key } = obtenirConfigSupabase();
    if (!key) {
      return {
        eleves: typeof tousLesEleves !== "undefined" && Array.isArray(tousLesEleves) ? tousLesEleves : [],
        evaluations: [],
        cotes: [],
        ponderationsDist: {},
      };
    }

    const [resEleves, resEval, resCotes, resPond] = await Promise.all([
      fetch(`${url}/rest/v1/eleves?select=*`, { headers: headersSupabase(key) }),
      fetch(`${url}/rest/v1/evaluations?select=*`, { headers: headersSupabase(key) }),
      fetch(`${url}/rest/v1/cotes?select=*`, { headers: headersSupabase(key) }),
      fetch(`${url}/rest/v1/config_ponderations?select=*`, { headers: headersSupabase(key) }).catch(() => null),
    ]);

    const eleves = resEleves.ok ? await resEleves.json() : [];
    const evaluations = resEval.ok ? await resEval.json() : [];
    const cotes = resCotes.ok ? await resCotes.json() : [];
    const ponderationsDist = {};

    if (resPond && resPond.ok) {
      const rowsPond = await resPond.json();
      if (Array.isArray(rowsPond)) {
        for (const r of rowsPond) {
          const val = Number(r.max_periode);
          if (!Number.isNaN(val) && val > 0) {
            const cle = `${normaliserClasse(r.classe || "GLOBAL")}|${normaliserCours(r.cours)}|${normaliserPeriode(r.periode)}`;
            ponderationsDist[cle] = val;
          }
        }
      }
    }

    return { eleves, evaluations, cotes, ponderationsDist };
  }

  function resoudrePonderation(pondJson, classe, cours, periode, maxObs, defaut = 10) {
    const cl = normaliserClasse(classe || "GLOBAL");
    const co = normaliserCours(cours || "");
    const pe = normaliserPeriode(periode || "P1");
    for (const cle of [
      `${cl}|${co}|${pe}`,
      `GLOBAL|${co}|${pe}`,
      `${cl}|${co}|P1`,
      `GLOBAL|${co}|P1`,
    ]) {
      const v = Number(pondJson[cle]);
      if (!Number.isNaN(v) && v > 0) return v;
    }
    if (maxObs && maxObs > 0) return maxObs;
    return defaut;
  }

  function nbColonnesUtiles(cours, periode, evalIndex, elevesCl) {
    let maxCol = 0;
    for (const el of elevesCl) {
      const eid = el.uuid || el.id;
      for (let t = 1; t <= 10; t++) {
        const ev = evalIndex.get(`${eid}|${cours}|${periode}|${t}`);
        if (ev && estNonNul(ev.note) && t > maxCol) maxCol = t;
      }
    }
    return Math.max(maxCol, 1);
  }

  function drawAutoFitText(doc, texte, x, y, w, h, opts = {}) {
    const str = String(texte || "");
    if (!str) return;
    const style = opts.style || "normal";
    const tailleMax = opts.tailleMax || 12;
    const tailleMin = opts.tailleMin || 6.5;
    const couleur = opts.couleur || [17, 17, 17];
    const align = opts.align || "center";

    let taille = tailleMax;
    doc.setFont("times", style);
    while (taille > tailleMin) {
      doc.setFontSize(taille);
      if (doc.getTextWidth(str) <= Math.max(w - 1.4, 1)) break;
      taille -= 0.5;
    }
    doc.setFontSize(taille);
    doc.setTextColor(couleur[0], couleur[1], couleur[2]);

    const yBaseline = y + h / 2 + taille * 0.12;
    if (align === "left") {
      doc.text(str, x + 1.0, yBaseline, { align: "left" });
    } else if (align === "right") {
      doc.text(str, x + w - 1.0, yBaseline, { align: "right" });
    } else {
      doc.text(str, x + w / 2, yBaseline, { align: "center" });
    }
  }

  function detecterFormatImage(dataUrl) {
    if (!dataUrl || typeof dataUrl !== "string") return null;
    if (dataUrl.includes("image/jpeg") || dataUrl.includes("image/jpg")) return "JPEG";
    return "PNG";
  }

  function dessinerCouverture(doc, cfg) {
    const W = 210;
    const H = 297;
    const m = 8;

    doc.setDrawColor(27, 54, 93);
    doc.setLineWidth(0.7);
    doc.rect(m, m, W - 2 * m, H - 2 * m);
    doc.setLineWidth(0.25);
    doc.rect(m + 2, m + 2, W - 2 * (m + 2), H - 2 * (m + 2));

    let y = 22;
    const ligne = (txt, style, size, rgb, step) => {
      doc.setFont("times", style);
      doc.setFontSize(size);
      doc.setTextColor(rgb[0], rgb[1], rgb[2]);
      doc.text(String(txt || ""), W / 2, y, { align: "center" });
      y += step;
    };

    ligne(cfg.republique, "bold", 16, [27, 54, 93], 6.5);
    ligne(cfg.ministere, "bold", 10.5, [43, 122, 184], 6);
    ligne(cfg.province, "bold", 11.5, [184, 29, 36], 5.8);
    ligne(cfg.division, "bold", 11.5, [184, 29, 36], 7);

    const yImg = y;
    const fmtPhoto = detecterFormatImage(cfg.photo_data);
    if (fmtPhoto) {
      try { doc.addImage(cfg.photo_data, fmtPhoto, m + 8, yImg, 24, 27); } catch (_) {}
    }
    const fmtLogo = detecterFormatImage(cfg.logo_data);
    if (fmtLogo) {
      try { doc.addImage(cfg.logo_data, fmtLogo, W - m - 32, yImg, 24, 27); } catch (_) {}
    }

    ligne(cfg.sous_division, "italic", 10, [43, 122, 184], 5.5);
    ligne(cfg.inspection, "bold", 10, [43, 122, 184], 16);

    y = Math.max(y, yImg + 34);
    ligne(cfg.ecole, "bold", 17, [30, 126, 52], 7.5);
    const coords = [cfg.devise, cfg.telephone, cfg.adresse].filter(Boolean).join(" | ");
    ligne(coords, "normal", 9, [17, 17, 17], 25);

    const boxX = 18;
    const boxY = H / 2 - 19;
    const boxW = W - 36;
    const boxH = 38;
    doc.setFillColor(238, 243, 248);
    doc.setDrawColor(27, 54, 93);
    doc.setLineWidth(0.5);
    doc.roundedRect(boxX, boxY, boxW, boxH, 4, 4, "FD");
    doc.setFont("times", "bold");
    doc.setFontSize(26);
    doc.setTextColor(27, 54, 93);
    doc.text(cfg.titre_document || "CAHIER DES CÔTES", W / 2, boxY + boxH / 2 + 3, { align: "center" });

    const basY = H - 56;
    const fmtSceau = detecterFormatImage(cfg.sceau_data);
    if (fmtSceau) {
      try { doc.addImage(cfg.sceau_data, fmtSceau, m + 14, basY - 24, 26, 22); } catch (_) {}
    }
    doc.setFont("times", "normal");
    doc.setFontSize(12);
    doc.setTextColor(17, 17, 17);
    doc.text("Sceau de l'école", m + 14, basY);

    doc.setFont("times", "bold");
    doc.text("TENU PAR", W - m - 14, basY - 10, { align: "right" });
    doc.setFont("times", "normal");
    doc.text(cfg.proprietaire || "GRAND FRANÇOIS", W - m - 14, basY, { align: "right" });

    const rubW = 125;
    const rubH = 12;
    const rubX = (W - rubW) / 2;
    const rubY = H - 34;
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(27, 54, 93);
    doc.rect(rubX, rubY, rubW, rubH, "FD");
    doc.setFont("times", "bold");
    doc.setFontSize(14);
    doc.setTextColor(27, 54, 93);
    doc.text(cfg.annee_scolaire || "Année Scolaire 2026 - 2027", W / 2, rubY + 8, { align: "center" });
  }

  function dessinerPageSemestre(
    doc,
    cfg,
    classe,
    cours,
    semestre,
    elevesCl,
    evalIndex,
    metaIndex,
    coteIndex,
    pondJson,
    pageNum,
    totalPages,
    pagination = {}
  ) {
    const W = 210;
    const H = 297;
    const m = 6;
    const startIdx = Number(pagination.startIdx || 0);
    const endIdx = Number(pagination.endIdx ?? Math.max(elevesCl.length, 10));
    const estSuite = Boolean(pagination.estSuite);

    doc.setDrawColor(27, 54, 93);
    doc.setLineWidth(0.45);
    doc.rect(m, m, W - 2 * m, H - 2 * m);

    doc.setFont("times", "bold");
    doc.setFontSize(12);
    doc.setTextColor(27, 54, 93);
    const suffixeSuite = estSuite ? " (suite)" : "";
    doc.text(`${cfg.ecole || ""} — ${classe} | ${cours} | S${semestre}${suffixeSuite}`, m + 2.5, m + 6.5);

    const pA = semestre === 1 ? "P1" : "P3";
    const pB = semestre === 1 ? "P2" : "P4";
    const nbA = nbColonnesUtiles(cours, pA, evalIndex, elevesCl);
    const nbB = nbColonnesUtiles(cours, pB, evalIndex, elevesCl);

    const maxObs = (pe) => {
      const vals = [];
      for (let t = 1; t <= 10; t++) {
        const meta = metaIndex.get(`${classe}|${cours}|${pe}|${t}`);
        if (meta && estNonNul(meta.max_note)) vals.push(Number(meta.max_note));
      }
      return vals.length ? Math.max(...vals) : null;
    };

    const pondA = resoudrePonderation(pondJson, classe, cours, pA, maxObs(pA), 10);
    const pondB = resoudrePonderation(pondJson, classe, cours, pB, maxObs(pB), pondA);
    const pondExam = pondA + pondB;
    const maxSem = pondExam * 2;
    const maxGen = maxSem * 2;

    const entetes = [
      "N°",
      "Élève",
      ...Array.from({ length: nbA }, (_, i) => `T${i + 1}`),
      `TOT ${pA}`,
      ...Array.from({ length: nbB }, (_, i) => `T${i + 1}`),
      `TOT ${pB}`,
      ...(semestre === 1 ? ["EX1", "TOT S1"] : ["EX2", "TOT S2", "TOT GEN"]),
    ];

    const ligneDate = ["", "DATE"];
    const ligneNature = ["", "NATURE"];
    const ligneMax = ["", "MAX"];

    for (const [pe, nbCols, pondVal] of [
      [pA, nbA, pondA],
      [pB, nbB, pondB],
    ]) {
      for (let t = 1; t <= nbCols; t++) {
        const meta = metaIndex.get(`${classe}|${cours}|${pe}|${t}`) || {};
        ligneDate.push(String(meta.date_eval || ""));
        ligneNature.push(abregerNature(meta.type_travail));
        ligneMax.push(fmtNonZero(meta.max_note) || "10");
      }
      ligneDate.push("");
      ligneNature.push("");
      ligneMax.push(`/${fmtNonZero(pondVal) || Math.round(pondVal)}`);
    }

    if (semestre === 1) {
      ligneDate.push("", "");
      ligneNature.push("EXAM", "S1");
      ligneMax.push(`/${fmtNonZero(pondExam)}`, `/${fmtNonZero(maxSem)}`);
    } else {
      ligneDate.push("", "", "");
      ligneNature.push("EXAM", "S2", "GEN");
      ligneMax.push(`/${fmtNonZero(pondExam)}`, `/${fmtNonZero(maxSem)}`, `/${fmtNonZero(maxGen)}`);
    }

    const rows = [entetes, ligneDate, ligneNature, ligneMax];
    const stylesCellules = [];

    for (let i = startIdx; i < endIdx; i++) {
      const rIdx = rows.length;
      const row = [String(i + 1)];
      if (i < elevesCl.length) {
        const el = elevesCl[i];
        const eid = el.uuid || el.id;
        const nom = [el.nom, el.postnom, el.prenom].filter(Boolean).join(" ").trim();
        row.push(nom);

        const calcBloc = (pe, nbCols, pondVal, colStart) => {
          let somme = 0;
          let sommeMax = 0;
          let aEuNote = false;
          const vals = [];
          for (let t = 1; t <= nbCols; t++) {
            const ev = evalIndex.get(`${eid}|${cours}|${pe}|${t}`);
            if (ev && estNonNul(ev.note)) {
              const noteV = Number(ev.note);
              const maxV = Number(ev.max_note) > 0 ? Number(ev.max_note) : 10;
              somme += noteV;
              sommeMax += maxV;
              aEuNote = true;
              const txt = fmtNonZero(noteV);
              vals.push(txt);
              if (txt && noteV < maxV / 2) {
                stylesCellules.push([rIdx, colStart + t - 1, [217, 4, 41], "normal"]);
              }
            } else {
              vals.push("");
            }
          }
          const totP = aEuNote && sommeMax > 0 ? Math.round((somme / sommeMax) * pondVal) : 0;
          const txtTot = aEuNote ? fmtNonZero(totP) : "";
          vals.push(txtTot);
          if (txtTot && totP < pondVal / 2) {
            stylesCellules.push([rIdx, colStart + nbCols, [217, 4, 41], "bold"]);
          }
          return { vals, totP };
        };

        const colTotA = 2 + nbA;
        const colTotB = colTotA + 1 + nbB;
        const blocA = calcBloc(pA, nbA, pondA, 2);
        const blocB = calcBloc(pB, nbB, pondB, colTotA + 1);
        const coteE = coteIndex.get(`${eid}|${cours}`) || {};

        const p1Bd = Number(coteE.p1 || 0);
        const p2Bd = Number(coteE.p2 || 0);
        const ex1Bd = Number(coteE.exam_s1 || 0);
        const p3Bd = Number(coteE.p3 || 0);
        const p4Bd = Number(coteE.p4 || 0);
        const ex2Bd = Number(coteE.exam_s2 || 0);

        const p1Eff = estNonNul(p1Bd) ? p1Bd : blocA.totP;
        const p2Eff = estNonNul(p2Bd) ? p2Bd : blocB.totP;
        const totS1Calc = p1Eff + p2Eff + ex1Bd;

        const p3Eff = estNonNul(p3Bd) ? p3Bd : blocA.totP;
        const p4Eff = estNonNul(p4Bd) ? p4Bd : blocB.totP;
        const totS2Calc = p3Eff + p4Eff + ex2Bd;

        if (semestre === 1) {
          blocA.vals[blocA.vals.length - 1] = fmtNonZero(p1Eff);
          blocB.vals[blocB.vals.length - 1] = fmtNonZero(p2Eff);
          const txtEx1 = fmtNonZero(ex1Bd);
          const txtS1 = fmtNonZero(totS1Calc);
          row.push(...blocA.vals, ...blocB.vals, txtEx1, txtS1);

          if (blocA.vals[blocA.vals.length - 1] && p1Eff < pondA / 2) {
            stylesCellules.push([rIdx, colTotA, [217, 4, 41], "bold"]);
          }
          if (blocB.vals[blocB.vals.length - 1] && p2Eff < pondB / 2) {
            stylesCellules.push([rIdx, colTotB, [217, 4, 41], "bold"]);
          }
          if (txtEx1 && ex1Bd < pondExam / 2) {
            stylesCellules.push([rIdx, colTotB + 1, [217, 4, 41], "bold"]);
          }
          if (txtS1 && totS1Calc < maxSem / 2) {
            stylesCellules.push([rIdx, colTotB + 2, [217, 4, 41], "bold"]);
          }
        } else {
          blocA.vals[blocA.vals.length - 1] = fmtNonZero(p3Eff);
          blocB.vals[blocB.vals.length - 1] = fmtNonZero(p4Eff);
          const txtEx2 = fmtNonZero(ex2Bd);
          const txtS2 = fmtNonZero(totS2Calc);
          const totGen = totS1Calc + totS2Calc;
          const txtGen = fmtNonZero(totGen);
          row.push(...blocA.vals, ...blocB.vals, txtEx2, txtS2, txtGen);

          if (blocA.vals[blocA.vals.length - 1] && p3Eff < pondA / 2) {
            stylesCellules.push([rIdx, colTotA, [217, 4, 41], "bold"]);
          }
          if (blocB.vals[blocB.vals.length - 1] && p4Eff < pondB / 2) {
            stylesCellules.push([rIdx, colTotB, [217, 4, 41], "bold"]);
          }
          if (txtEx2 && ex2Bd < pondExam / 2) {
            stylesCellules.push([rIdx, colTotB + 1, [217, 4, 41], "bold"]);
          }
          if (txtS2 && totS2Calc < maxSem / 2) {
            stylesCellules.push([rIdx, colTotB + 2, [217, 4, 41], "bold"]);
          }
          if (txtGen && totGen < maxGen / 2) {
            stylesCellules.push([rIdx, colTotB + 3, [217, 4, 41], "bold"]);
          }
        }
      } else {
        row.push(...Array.from({ length: entetes.length - 1 }, () => ""));
      }
      rows.push(row);
    }

    const dispoW = W - 2 * (m + 1.5);
    const wNum = 9;
    const wEleve = 46;
    const nbDyn = entetes.length - 2;
    const wDyn = (dispoW - wNum - wEleve) / Math.max(nbDyn, 1);
    const widths = [wNum, wEleve, ...Array.from({ length: nbDyn }, () => wDyn)];
    const hRow = 6.2;
    let y = m + 10.5;
    const yLimite = H - m - 8.5;

    const mapStyle = new Map();
    for (const [r, cIdx, rgb, st] of stylesCellules) {
      mapStyle.set(`${r}:${cIdx}`, { rgb, st });
    }

    for (let r = 0; r < rows.length; r++) {
      if (r >= 4 && y + hRow > yLimite) break;
      let x = m + 1.5;
      for (let cIdx = 0; cIdx < rows[r].length; cIdx++) {
        const wCell = widths[cIdx];
        let fill = null;
        let couleur = [17, 17, 17];
        let style = "normal";

        if (r === 0) {
          fill = [27, 54, 93];
          couleur = [255, 255, 255];
          style = "bold";
        } else if (r >= 1 && r <= 3) {
          fill = [241, 245, 249];
          style = r === 1 ? "normal" : "bold";
        } else if (cIdx >= 2 + nbA && (cIdx === 2 + nbA || cIdx === 2 + nbA + 1 + nbB || cIdx >= entetes.length - 3)) {
          style = "bold";
        }

        const custom = mapStyle.get(`${r}:${cIdx}`);
        if (custom) {
          couleur = custom.rgb;
          style = custom.st;
        }

        if (fill) {
          doc.setFillColor(fill[0], fill[1], fill[2]);
          doc.rect(x, y, wCell, hRow, "FD");
        } else {
          doc.setDrawColor(100, 116, 139);
          doc.setLineWidth(0.15);
          doc.rect(x, y, wCell, hRow, "S");
        }

        drawAutoFitText(doc, rows[r][cIdx], x, y, wCell, hRow, {
          style,
          tailleMax: 12,
          tailleMin: 6.5,
          couleur,
          align: r >= 4 && cIdx === 1 ? "left" : "center",
        });
        x += wCell;
      }
      y += hRow;
    }

    doc.setFont("times", "normal");
    doc.setFontSize(10);
    doc.setTextColor(71, 85, 105);
    doc.text(`Page ${pageNum} / ${totalPages}`, W - m - 2.5, H - 3.5, { align: "right" });
  }

  async function exporterPdf(configCouverture, options = {}) {
    const jspdfLib = window.jspdf && window.jspdf.jsPDF;
    if (!jspdfLib) {
      throw new Error("jsPDF n'est pas chargé dans index.html.");
    }

    const cfg = {
      ...(window.CahierOfficielPopup ? window.CahierOfficielPopup.chargerConfig() : {}),
      ...(configCouverture || {}),
    };

    const rawSelection =
      (options && Array.isArray(options.coursSelectionnes) ? options.coursSelectionnes : null) ||
      (Array.isArray(cfg.coursSelectionnes) ? cfg.coursSelectionnes : null);
    const coursSelectionnes = rawSelection
      ? new Set(rawSelection.map((c) => normaliserCours(c)).filter(Boolean))
      : null;

    const pondLocale = chargerPonderationsLocales();
    const { eleves, evaluations, cotes, ponderationsDist } = await chargerDonneesDistante();
    const pondJson = { ...(ponderationsDist || {}), ...(pondLocale || {}) };

    const elevesParClasse = new Map();
    const idVersClasse = new Map();
    for (const el of eleves || []) {
      const cl = normaliserClasse(el.classe);
      if (!cl) continue;
      if (!elevesParClasse.has(cl)) elevesParClasse.set(cl, []);
      elevesParClasse.get(cl).push(el);
      if (el.uuid) idVersClasse.set(el.uuid, cl);
      if (el.id) idVersClasse.set(el.id, cl);
    }

    const coursAvecNotes = new Map();
    const evalIndex = new Map();
    const metaIndex = new Map();

    for (const ev of evaluations || []) {
      const eid = ev.eleve_uuid || ev.eleve_id;
      const cl = idVersClasse.get(eid) || normaliserClasse(ev.classe);
      const co = normaliserCours(ev.cours);
      const pe = normaliserPeriode(ev.periode);
      const num = Number(ev.num_travail || 1);
      if (!cl || !co) continue;
      evalIndex.set(`${eid}|${co}|${pe}|${num}`, ev);
      const metaKey = `${cl}|${co}|${pe}|${num}`;
      if (!metaIndex.has(metaKey)) {
        metaIndex.set(metaKey, {
          date_eval: ev.date_eval,
          type_travail: ev.type_travail,
          max_note: ev.max_note,
        });
      }
      if (estNonNul(ev.note)) {
        if (!coursAvecNotes.has(cl)) coursAvecNotes.set(cl, new Set());
        coursAvecNotes.get(cl).add(co);
      }
    }

    const coteIndex = new Map();
    for (const ct of cotes || []) {
      const eid = ct.eleve_uuid || ct.eleve_id;
      const cl = idVersClasse.get(eid) || normaliserClasse(ct.classe);
      const co = normaliserCours(ct.cours);
      if (!cl || !co) continue;
      coteIndex.set(`${eid}|${co}`, ct);
      if (["p1", "p2", "exam_s1", "p3", "p4", "exam_s2"].some((k) => estNonNul(ct[k]))) {
        if (!coursAvecNotes.has(cl)) coursAvecNotes.set(cl, new Set());
        coursAvecNotes.get(cl).add(co);
      }
    }

    // Inclure également les associations [classe, cours] connues dans les pondérations pour les cours cochés
    if (coursSelectionnes && coursSelectionnes.size > 0) {
      for (const cle of Object.keys(pondJson)) {
        const parts = cle.split("|");
        if (parts.length < 2) continue;
        const cl = normaliserClasse(parts[0]);
        const co = normaliserCours(parts[1]);
        if (!cl || cl === "GLOBAL" || !co || !coursSelectionnes.has(co)) continue;
        if (elevesParClasse.has(cl)) {
          if (!coursAvecNotes.has(cl)) coursAvecNotes.set(cl, new Set());
          coursAvecNotes.get(cl).add(co);
        }
      }
    }

    const paires = [];
    for (const cl of [...elevesParClasse.keys()].sort((a, b) => a.localeCompare(b, "fr"))) {
      const setCo = coursAvecNotes.get(cl);
      if (!setCo || !setCo.size) continue;
      for (const co of [...setCo].sort((a, b) => a.localeCompare(b, "fr"))) {
        if (coursSelectionnes && !coursSelectionnes.has(co)) continue;
        paires.push([cl, co]);
      }
    }

    if (coursSelectionnes && paires.length === 0) {
      throw new Error(
        `Aucune donnée (notes, cotes ou pondérations) trouvée pour : ${[...coursSelectionnes].join(", ")}.`
      );
    }

    const hRow = 6.2;
    const yDebut = 6 + 10.5;
    const yLimite = 297 - 6 - 8.5;
    const lignesEnTete = 4;
    const maxElevesParPage = Math.max(1, Math.floor((yLimite - yDebut) / hRow) - lignesEnTete);

    const pagesPlan = [];
    for (const [cl, co] of paires) {
      const elevesCl = elevesParClasse.get(cl) || [];
      const totalEleves = Math.max(elevesCl.length, 10);
      for (const sem of [1, 2]) {
        let startIdx = 0;
        let part = 0;
        while (startIdx < totalEleves) {
          const endIdx = Math.min(startIdx + maxElevesParPage, totalEleves);
          pagesPlan.push({
            cl,
            co,
            sem,
            elevesCl,
            startIdx,
            endIdx,
            estSuite: part > 0,
          });
          startIdx = endIdx;
          part += 1;
        }
      }
    }

    const totalPages = pagesPlan.length;
    const doc = new jspdfLib({ orientation: "portrait", unit: "mm", format: "a4" });
    dessinerCouverture(doc, cfg);

    for (let idx = 0; idx < pagesPlan.length; idx++) {
      const p = pagesPlan[idx];
      doc.addPage("a4", "portrait");
      dessinerPageSemestre(
        doc,
        cfg,
        p.cl,
        p.co,
        p.sem,
        p.elevesCl,
        evalIndex,
        metaIndex,
        coteIndex,
        pondJson,
        idx + 1,
        totalPages,
        { startIdx: p.startIdx, endIdx: p.endIdx, estSuite: p.estSuite }
      );
    }

    const anneeSafe = String(cfg.annee_scolaire || "2026-2027").replace(/\s+/g, "_");
    const nomFichier = `Cahier_des_cotes_${anneeSafe}.pdf`;
    doc.save(nomFichier);
    return nomFichier;
  }

  window.CahierOfficielPDF = { exporterPdf };
})();