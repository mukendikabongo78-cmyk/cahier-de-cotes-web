import os
import sqlite3
import sys
import uuid

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if BASE_DIR not in sys.path:
  sys.path.insert(0, BASE_DIR)

from utils.cloud_bridge import (
    generer_uuid_eleve,
    get_db_path,
    get_supabase_client,
)

COLONNES_COTES = [
    "cours",
    "p1",
    "p2",
    "exam_s1",
    "p3",
    "p4",
    "exam_s2",
    "max_periode",
    "max_exam",
]


def generer_uuid_cote(eleve_uuid, cours):
  """Génère un UUID unique pour le couple (élève, cours)."""
  cle = f"{eleve_uuid}-{(cours or '').strip().lower()}"
  return str(uuid.uuid5(uuid.NAMESPACE_DNS, cle))


def envoyer_cotes_vers_supabase(limite=200):
  """Envoie les cotes locales SQLite vers la table 'cotes' sur Supabase."""
  db_path = get_db_path()
  if not os.path.exists(db_path):
    print(f"Base SQLite introuvable : {db_path}")
    return

  supabase = get_supabase_client()
  conn = sqlite3.connect(db_path)
  conn.row_factory = sqlite3.Row
  cursor = conn.cursor()

  cursor.execute(
      """
        SELECT c.*, e.nom, e.prenom, e.classe
        FROM cotes c
        JOIN eleves e ON c.eleve_id = e.id
        ORDER BY c.id ASC
        LIMIT ?
        """,
      (limite,),
  )
  lignes = cursor.fetchall()
  conn.close()

  if not lignes:
    print("Aucune cote trouvée dans la table locale SQLite 'cotes'.")
    return

  payload = []
  for row in lignes:
    donnees = dict(row)
    eleve_uuid = generer_uuid_eleve(
        donnees.get("nom"),
        donnees.get("prenom"),
        donnees.get("classe"),
    )
    cote_uuid = generer_uuid_cote(eleve_uuid, donnees.get("cours"))

    element = {
        "uuid": cote_uuid,
        "eleve_uuid": eleve_uuid,
    }
    for col in COLONNES_COTES:
      element[col] = donnees.get(col)
    payload.append(element)

  try:
    response = (
        supabase.table("cotes").upsert(payload, on_conflict="uuid").execute()
    )
    print(f"{len(payload)} cote(s) envoyée(s) avec succès vers Supabase !")
    print("Réponse Supabase :", response.data)
  except Exception as e:
    print("Erreur lors de l'envoi des cotes vers Supabase :", e)


def recuperer_cotes_depuis_supabase():
  """Récupère les cotes depuis Supabase et les insère ou met à jour dans SQLite."""
  db_path = get_db_path()
  if not os.path.exists(db_path):
    print(f"Base SQLite introuvable : {db_path}")
    return

  supabase = get_supabase_client()

  try:
    response = supabase.table("cotes").select("*").execute()
    cotes_distantes = response.data or []
  except Exception as e:
    print("Erreur lors de la lecture des cotes depuis Supabase :", e)
    return

  if not cotes_distantes:
    print("Aucune cote trouvée sur Supabase.")
    return

  conn = sqlite3.connect(db_path)
  cursor = conn.cursor()

  cursor.execute("SELECT id, nom, prenom, classe FROM eleves")
  eleves_locaux = cursor.fetchall()
  map_uuid_vers_id = {
      generer_uuid_eleve(e_nom, e_prenom, e_classe): e_id
      for e_id, e_nom, e_prenom, e_classe in eleves_locaux
  }

  nb_inseres = 0
  nb_mis_a_jour = 0
  nb_ignores = 0

  for cote in cotes_distantes:
    eleve_uuid = cote.get("eleve_uuid")
    eleve_id = map_uuid_vers_id.get(eleve_uuid)
    cours = cote.get("cours")

    if not eleve_id or not cours:
      nb_ignores += 1
      continue

    valeurs = [cote.get(col) for col in COLONNES_COTES]

    cursor.execute(
        "SELECT id FROM cotes WHERE eleve_id = ? AND cours = ?",
        (eleve_id, cours),
    )
    existant = cursor.fetchone()

    if existant:
      assignments = ", ".join([f"{col} = ?" for col in COLONNES_COTES])
      cursor.execute(
          f"UPDATE cotes SET {assignments} WHERE id = ?",
          (*valeurs, existant[0]),
      )
      nb_mis_a_jour += 1
    else:
      colonnes_sql = "eleve_id, " + ", ".join(COLONNES_COTES)
      placeholders = ", ".join(["?"] * (1 + len(COLONNES_COTES)))
      cursor.execute(
          f"INSERT INTO cotes ({colonnes_sql}) VALUES ({placeholders})",
          (eleve_id, *valeurs),
      )
      nb_inseres += 1

  conn.commit()
  conn.close()

  print(
      f"Récupération des cotes terminée : {nb_inseres} ajoutée(s), "
      f"{nb_mis_a_jour} mise(s) à jour, {nb_ignores} ignorée(s)."
  )