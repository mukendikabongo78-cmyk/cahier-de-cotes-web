import os
import sqlite3
import sys

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if BASE_DIR not in sys.path:
  sys.path.insert(0, BASE_DIR)

from utils.cloud_bridge import (
    generer_uuid_eleve,
    get_db_path,
    get_supabase_client,
)

COLONNES_ELEVES = [
    "nom",
    "postnom",
    "prenom",
    "genre",
    "classe",
    "code_antenne",
    "code_ecole",
    "date_naissance",
    "lieu_naissance",
    "nationalite",
    "adresse",
    "nom_pere",
    "nom_mere",
    "telephone",
    "code_niveau",
    "code_option",
    "annee_scolaire",
    "code_classe",
    "province_origine",
    "territoire",
    "secteur",
    "groupement",
    "village",
    "num_permanent",
    "photo",
    "etat_eleve",
]


def envoyer_eleves_vers_supabase(limite=50):
  """Lit des élèves depuis SQLite et les envoie (upsert) vers 'eleves' sur Supabase."""
  db_path = get_db_path()
  if not os.path.exists(db_path):
    print(f"Base SQLite introuvable : {db_path}")
    return

  supabase = get_supabase_client()
  conn = sqlite3.connect(db_path)
  conn.row_factory = sqlite3.Row
  cursor = conn.cursor()

  cursor.execute("SELECT * FROM eleves ORDER BY id ASC LIMIT ?", (limite,))
  lignes = cursor.fetchall()
  conn.close()

  if not lignes:
    print("Aucun élève trouvé dans la table locale SQLite 'eleves'.")
    return

  payload = []
  for row in lignes:
    donnees = dict(row)
    eleve_uuid = generer_uuid_eleve(
        donnees.get("nom"),
        donnees.get("prenom"),
        donnees.get("classe"),
    )
    element = {"uuid": eleve_uuid}
    for col in COLONNES_ELEVES:
      element[col] = donnees.get(col)
    payload.append(element)

  try:
    response = (
        supabase.table("eleves").upsert(payload, on_conflict="uuid").execute()
    )
    print(f"{len(payload)} élève(s) envoyé(s) avec succès vers Supabase !")
    print("Réponse Supabase :", response.data)
  except Exception as e:
    print("Erreur lors de l'envoi vers Supabase :", e)


def recuperer_eleves_depuis_supabase():
  """Récupère les élèves depuis Supabase et les insère ou met à jour dans SQLite."""
  db_path = get_db_path()
  if not os.path.exists(db_path):
    print(f"Base SQLite introuvable : {db_path}")
    return

  supabase = get_supabase_client()

  try:
    response = supabase.table("eleves").select("*").execute()
    eleves_distants = response.data or []
  except Exception as e:
    print("Erreur lors de la lecture depuis Supabase :", e)
    return

  if not eleves_distants:
    print("Aucun élève trouvé sur Supabase.")
    return

  conn = sqlite3.connect(db_path)
  cursor = conn.cursor()

  nb_inseres = 0
  nb_mis_a_jour = 0

  for eleve in eleves_distants:
    nom = eleve.get("nom")
    postnom = eleve.get("postnom") or ""
    prenom = eleve.get("prenom")
    genre = eleve.get("genre") or ""
    classe = eleve.get("classe")
    valeurs_etendues = [eleve.get(col) for col in COLONNES_ELEVES[5:]]

    cursor.execute(
        "SELECT id FROM eleves WHERE nom = ? AND prenom = ? AND classe = ?",
        (nom, prenom, classe),
    )
    existant = cursor.fetchone()

    if existant:
      eleve_id = existant[0]
      assignments = ", ".join([f"{col} = ?" for col in COLONNES_ELEVES])
      params = [
          nom,
          postnom,
          prenom,
          genre,
          classe,
          *valeurs_etendues,
          eleve_id,
      ]
      cursor.execute(f"UPDATE eleves SET {assignments} WHERE id = ?", params)
      nb_mis_a_jour += 1
    else:
      colonnes_sql = ", ".join(COLONNES_ELEVES)
      placeholders = ", ".join(["?"] * len(COLONNES_ELEVES))
      params = [nom, postnom, prenom, genre, classe, *valeurs_etendues]
      cursor.execute(
          f"INSERT INTO eleves ({colonnes_sql}) VALUES ({placeholders})",
          params,
      )
      nb_inseres += 1

  conn.commit()
  conn.close()

  print(
      f"Récupération élèves terminée : {nb_inseres} ajouté(s), "
      f"{nb_mis_a_jour} mis à jour dans SQLite."
  )