import os
import sys
import sqlite3


def get_db_path():
    """Détermine le chemin absolu et sécurisé du fichier de base de données SQLite."""
    if getattr(sys, 'frozen', False):
        base_dir = os.path.dirname(sys.executable)
    else:
        base_dir = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

    db_dir = os.path.join(base_dir, "database")
    os.makedirs(db_dir, exist_ok=True)
    return os.path.join(db_dir, "cahier_de_cotes.db")


DB_PATH = get_db_path()


class Ecole:

    def __init__(self, nom_ecole="", devise="", telephones="", adresse="", ville="", logo_path="", professeur="", titulaire=""):
        self.nom_ecole = nom_ecole
        self.devise = devise
        self.telephones = telephones
        self.adresse = adresse
        self.ville = ville
        self.logo_path = logo_path
        self.professeur = professeur
        self.titulaire = titulaire

    @staticmethod
    def initialiser_table():
        """Crée la table ecole si elle n'existe pas déjà et ajoute les colonnes manquantes."""
        os.makedirs(os.path.dirname(DB_PATH), exist_ok=True)
        conn = sqlite3.connect(DB_PATH)
        cursor = conn.cursor()
        cursor.execute('''
            CREATE TABLE IF NOT EXISTS ecole (
                id INTEGER PRIMARY KEY CHECK (id = 1),
                nom_ecole TEXT,
                devise TEXT,
                telephones TEXT,
                adresse TEXT,
                ville TEXT,
                logo_path TEXT,
                professeur TEXT,
                titulaire TEXT DEFAULT ''
            )
        ''')

        # Migration sécurisée pour ajouter la colonne 'titulaire' si la table existait déjà
        try:
            cursor.execute("ALTER TABLE ecole ADD COLUMN titulaire TEXT DEFAULT ''")
        except sqlite3.OperationalError:
            pass  # La colonne existe déjà

        conn.commit()
        conn.close()

    @classmethod
    def init_db(cls):
        """Méthode de commodité pour l'initialisation au démarrage."""
        cls.initialiser_table()

    @classmethod
    def obtenir_infos(cls):
        """Récupère les informations enregistrées de l'école."""
        cls.initialiser_table()
        conn = sqlite3.connect(DB_PATH)
        cursor = conn.cursor()
        cursor.execute('SELECT nom_ecole, devise, telephones, adresse, ville, logo_path, professeur, titulaire FROM ecole WHERE id = 1')
        row = cursor.fetchone()
        conn.close()

        if row:
            return cls(
                nom_ecole=row[0] or "",
                devise=row[1] or "",
                telephones=row[2] or "",
                adresse=row[3] or "",
                ville=row[4] or "",
                logo_path=row[5] or "",
                professeur=row[6] or "",
                titulaire=row[7] or ""
            )
        else:
            return cls(
                nom_ecole="COMPLEXE SCOLAIRE UJAMAA",
                devise="Bâtir Ensemble l'Avenir",
                telephones="Phones : +243 8431126088   +243 840097242",
                adresse="N°74 rue X  Quartier Upemba   C/KATUBA",
                ville="Ville/LUBUMBASHI",
                logo_path="",
                professeur="Grand François",
                titulaire=""
            )

    def enregistrer(self):
        """Sauvegarde ou met à jour les informations de l'école dans la base."""
        Ecole.initialiser_table()
        conn = sqlite3.connect(DB_PATH)
        cursor = conn.cursor()
        cursor.execute('''
            INSERT INTO ecole (id, nom_ecole, devise, telephones, adresse, ville, logo_path, professeur, titulaire)
            VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(id) DO UPDATE SET
                nom_ecole=excluded.nom_ecole,
                devise=excluded.devise,
                telephones=excluded.telephones,
                adresse=excluded.adresse,
                ville=excluded.ville,
                logo_path=excluded.logo_path,
                professeur=excluded.professeur,
                titulaire=excluded.titulaire
        ''', (self.nom_ecole, self.devise, self.telephones, self.adresse, self.ville, self.logo_path, self.professeur, self.titulaire))
        conn.commit()
        conn.close()

    @classmethod
    def sauvegarder_infos(cls, nom_ecole, devise, telephones, adresse, ville, professeur, titulaire, logo_path):
        """Méthode alternative pour sauvegarder directement à partir des paramètres."""
        ecole = cls(
            nom_ecole=nom_ecole,
            devise=devise,
            telephones=telephones,
            adresse=adresse,
            ville=ville,
            professeur=professeur,
            titulaire=titulaire,
            logo_path=logo_path
        )
        ecole.enregistrer()