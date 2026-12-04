import os
import sqlite3
import sys
import uuid

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if BASE_DIR not in sys.path:
    sys.path.insert(0, BASE_DIR)

from utils.cloud_bridge import get_db_path, get_supabase_client


def generer_uuid_config(classe, cours):
    """Génère un UUID unique et stable pour le couple (classe, cours)."""
    cle = f"{(classe or '').strip().lower()}-{(cours or '').strip().lower()}"
    return str(uuid.uuid5(uuid.NAMESPACE_DNS, cle))


def _colonnes_table_config(cursor):
    """Retourne la liste des colonnes existantes de la table locale cours_classe_config."""
    cursor.execute("PRAGMA table_info(cours_classe_config)")
    return [row[1] for row in cursor.fetchall()]


def envoyer_config_vers_supabase(limite=500):
    """Envoie la configuration des cours par classe depuis SQLite vers Supabase."""
    db_path = get_db_path()
    if not os.path.exists(db_path):
        print(f"Base SQLite introuvable : {db_path}")
        return

    supabase = get_supabase_client()
    conn = sqlite3.connect(db_path)
    conn.row_factory = sqlite3.Row
    cursor = conn.cursor()

    try:
        cursor.execute(
            "SELECT * FROM cours_classe_config ORDER BY id ASC LIMIT ?",
            (limite,),
        )
        lignes = cursor.fetchall()
    except sqlite3.OperationalError as e:
        print(f"Table locale 'cours_classe_config' indisponible : {e}")
        conn.close()
        return

    conn.close()

    if not lignes:
        print("Aucune configuration trouvée dans 'cours_classe_config'.")
        return

    colonnes_possibles = [
        "classe",
        "cours",
        "max_periode",
        "max_exam",
        "ponderation",
        "ordre",
    ]

    payload = []
    for row in lignes:
        donnees = dict(row)
        classe = donnees.get("classe")
        cours = donnees.get("cours")
        if not classe or not cours:
            continue

        element = {
            "uuid": generer_uuid_config(classe, cours),
            "classe": classe,
            "cours": cours,
        }
        for col in colonnes_possibles[2:]:
            if col in donnees:
                element[col] = donnees.get(col)
        payload.append(element)

    if not payload:
        print("Aucune ligne valide à envoyer pour 'cours_classe_config'.")
        return

    try:
        response = (
            supabase.table("cours_classe_config")
            .upsert(payload, on_conflict="uuid")
            .execute()
        )
        print(
            f"{len(payload)} configuration(s) cours/classe envoyée(s) avec succès vers Supabase !"
        )
        print("Réponse Supabase :", response.data)
    except Exception as e:
        print("Erreur lors de l'envoi de 'cours_classe_config' vers Supabase :", e)


def recuperer_config_depuis_supabase():
    """Récupère la configuration cours/classe depuis Supabase et met à jour SQLite."""
    db_path = get_db_path()
    if not os.path.exists(db_path):
        print(f"Base SQLite introuvable : {db_path}")
        return

    supabase = get_supabase_client()

    try:
        response = supabase.table("cours_classe_config").select("*").execute()
        configs_distantes = response.data or []
    except Exception as e:
        print("Erreur lors de la lecture de 'cours_classe_config' depuis Supabase :", e)
        return

    if not configs_distantes:
        print("Aucune configuration trouvée sur Supabase.")
        return

    conn = sqlite3.connect(db_path)
    cursor = conn.cursor()

    try:
        cols_locales = set(_colonnes_table_config(cursor))
    except sqlite3.OperationalError as e:
        print(f"Table locale 'cours_classe_config' indisponible : {e}")
        conn.close()
        return

    if not cols_locales:
        print("Table locale 'cours_classe_config' vide de colonnes.")
        conn.close()
        return

    nb_inseres = 0
    nb_mis_a_jour = 0

    for cfg in configs_distantes:
        classe = cfg.get("classe")
        cours = cfg.get("cours")
        if not classe or not cours:
            continue

        champs_candidats = {
            "classe": classe,
            "cours": cours,
            "max_periode": cfg.get("max_periode"),
            "max_exam": cfg.get("max_exam"),
            "ponderation": cfg.get("ponderation"),
            "ordre": cfg.get("ordre"),
        }
        champs_utiles = {
            k: v for k, v in champs_candidats.items() if k in cols_locales and v is not None
        }

        cursor.execute(
            "SELECT id FROM cours_classe_config WHERE classe = ? AND cours = ?",
            (classe, cours),
        )
        existant = cursor.fetchone()

        if existant:
            maj_cols = [k for k in champs_utiles.keys() if k not in ("classe", "cours")]
            if maj_cols:
                assignments = ", ".join([f"{col} = ?" for col in maj_cols])
                params = [champs_utiles[col] for col in maj_cols] + [existant[0]]
                cursor.execute(
                    f"UPDATE cours_classe_config SET {assignments} WHERE id = ?",
                    params,
                )
            nb_mis_a_jour += 1
        else:
            colonnes_sql = ", ".join(champs_utiles.keys())
            placeholders = ", ".join(["?"] * len(champs_utiles))
            params = list(champs_utiles.values())
            cursor.execute(
                f"INSERT INTO cours_classe_config ({colonnes_sql}) VALUES ({placeholders})",
                params,
            )
            nb_inseres += 1

    conn.commit()
    conn.close()

    print(
        f"Récupération config terminée : {nb_inseres} ajoutée(s), "
        f"{nb_mis_a_jour} mise(s) à jour dans SQLite."
    )