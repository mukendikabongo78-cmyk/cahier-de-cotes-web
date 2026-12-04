import os
import sqlite3
import sys
import uuid
from dotenv import load_dotenv
from supabase import Client, create_client

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ENV_PATH = os.path.join(BASE_DIR, ".env")

# Charge explicitement le fichier .env à la racine du projet s'il existe
load_dotenv(dotenv_path=ENV_PATH)

SUPABASE_URL = "https://tnbgpxbxmbxnbicjxebp.supabase.co"
SUPABASE_KEY = os.environ.get("SUPABASE_PUBLISHABLE_KEY", "").strip()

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


def get_db_path():
    """Détermine le chemin absolu du fichier SQLite, comme dans db_manager.py."""
    if getattr(sys, "frozen", False):
        base_dir = os.path.dirname(sys.executable)
    else:
        base_dir = BASE_DIR
    return os.path.join(base_dir, "database", "cahier_de_cotes.db")


def get_supabase_client() -> Client:
    if not SUPABASE_KEY:
        raise ValueError(
            "SUPABASE_PUBLISHABLE_KEY est introuvable. "
            "Vérifiez la ligne SUPABASE_PUBLISHABLE_KEY=... dans le fichier .env."
        )
    return create_client(SUPABASE_URL, SUPABASE_KEY)


def generer_uuid_eleve(nom, prenom, classe):
    """Génère un UUID déterministe identique partout à partir de (nom, prenom, classe)."""
    cle_unique = f"{nom or ''}-{prenom or ''}-{classe or ''}".strip().lower()
    return str(uuid.uuid5(uuid.NAMESPACE_DNS, cle_unique))


def envoyer_eleves_vers_supabase(limite=50):
    """Lit des élèves depuis SQLite et les envoie (upsert) vers la table 'eleves' sur Supabase."""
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
            supabase.table("eleves")
            .upsert(payload, on_conflict="uuid")
            .execute()
        )
        print(f"{len(payload)} élève(s) envoyé(s) avec succès vers Supabase !")
        print("Réponse Supabase :", response.data)
    except Exception as e:
        print("Erreur lors de l'envoi vers Supabase :", e)


def recuperer_eleves_depuis_supabase():
    """Récupère les élèves depuis Supabase et les met à jour ou insère dans SQLite sans doublon."""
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

        # Recherche d'un élève existant (par nom + prenom + classe)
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
        f"Récupération terminée : {nb_inseres} élève(s) ajouté(s), "
        f"{nb_mis_a_jour} élève(s) mis à jour dans SQLite."
    )


def synchroniser_tout(limite_eleves=50, limite_cotes=200, limite_config=500):
    """Synchronise élèves, cotes puis configuration cours/classe via les modules dédiés."""
    if BASE_DIR not in sys.path:
        sys.path.insert(0, BASE_DIR)

    from utils.sync_cotes import (
        envoyer_cotes_vers_supabase,
        recuperer_cotes_depuis_supabase,
    )
    from utils.sync_config import (
        envoyer_config_vers_supabase,
        recuperer_config_depuis_supabase,
    )
    from utils.sync_eleves import (
        envoyer_eleves_vers_supabase as envoyer_eleves_module,
        recuperer_eleves_depuis_supabase as recuperer_eleves_module,
    )

    print("=== 1. SYNCHRONISATION DES ÉLÈVES ===")
    envoyer_eleves_module(limite=limite_eleves)
    recuperer_eleves_module()

    print("\n=== 2. SYNCHRONISATION DES COTES ===")
    envoyer_cotes_vers_supabase(limite=limite_cotes)
    recuperer_cotes_depuis_supabase()

    print("\n=== 3. SYNCHRONISATION CONFIG COURS / CLASSE ===")
    envoyer_config_vers_supabase(limite=limite_config)
    recuperer_config_depuis_supabase()


if __name__ == "__main__":
    if BASE_DIR not in sys.path:
        sys.path.insert(0, BASE_DIR)
    synchroniser_tout()