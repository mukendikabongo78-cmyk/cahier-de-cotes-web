import os
import sqlite3

# Chemin exact vers la base de données du projet
DB_NAME = os.path.join("database", "cahier_de_cotes.db")


class Evaluation:

    def __init__(
            self,
            eleve_id,
            cours,
            periode,
            date_eval,
            type_travail,
            note,
            max_note,
            num_travail=1,
            id=None,
    ):
        self.id = id
        self.eleve_id = eleve_id
        self.cours = cours
        self.periode = periode  # 'P1', 'P2', 'P3', 'P4'
        self.date_eval = date_eval
        self.type_travail = type_travail
        self.note = float(note or 0)
        self.max_note = float(max_note or 10)
        self.num_travail = int(num_travail or 1)

    @staticmethod
    def init_db():
        """Crée la table des évaluations quotidiennes (Capture A2) si elle n'existe pas."""
        os.makedirs("database", exist_ok=True)
        conn = sqlite3.connect(DB_NAME)
        cursor = conn.cursor()
        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS evaluations (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                eleve_id INTEGER NOT NULL,
                cours TEXT NOT NULL,
                periode TEXT NOT NULL,
                date_eval TEXT,
                type_travail TEXT,
                note REAL DEFAULT 0,
                max_note REAL DEFAULT 10,
                num_travail INTEGER DEFAULT 1,
                FOREIGN KEY (eleve_id) REFERENCES eleves (id)
            )
        """
        )

        # Migration automatique au cas où les colonnes 'type_travail' ou 'num_travail' n'existeraient pas sur une ancienne base
        try:
            cursor.execute("ALTER TABLE evaluations ADD COLUMN type_travail TEXT DEFAULT ''")
        except sqlite3.OperationalError:
            pass

        try:
            cursor.execute("ALTER TABLE evaluations ADD COLUMN num_travail INTEGER DEFAULT 1")
        except sqlite3.OperationalError:
            pass

        # Table de configuration pour sauvegarder les max_periode par cours
        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS config_cours (
                cours TEXT PRIMARY KEY,
                max_periode REAL DEFAULT 10
            )
        """
        )
        conn.commit()
        conn.close()

    def enregistrer(self):
        """Insère ou met à jour un travail quotidien en évitant les doublons par colonne (num_travail)."""
        conn = sqlite3.connect(DB_NAME)
        cursor = conn.cursor()

        # Vérifier si ce travail existe déjà pour cet élève, cours, période et numéro de colonne (T1 à T10)
        cursor.execute(
            """
            SELECT id FROM evaluations 
            WHERE eleve_id=? AND cours=? AND periode=? AND num_travail=?
        """,
            (self.eleve_id, self.cours, self.periode, self.num_travail),
        )
        row = cursor.fetchone()

        if row:
            self.id = row[0]
            cursor.execute(
                """
                UPDATE evaluations 
                SET date_eval=?, type_travail=?, note=?, max_note=?
                WHERE id=?
            """,
                (self.date_eval, self.type_travail, self.note, self.max_note, self.id),
            )
        else:
            cursor.execute(
                """
                INSERT INTO evaluations (eleve_id, cours, periode, date_eval, type_travail, note, max_note, num_travail)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            """,
                (
                    self.eleve_id,
                    self.cours,
                    self.periode,
                    self.date_eval,
                    self.type_travail,
                    self.note,
                    self.max_note,
                    self.num_travail,
                ),
            )
            self.id = cursor.lastrowid

        conn.commit()
        conn.close()

    @staticmethod
    def obtenir_travaux_periode(classe, cours, periode):
        """Récupère toutes les évaluations saisies pour une classe, un cours et une période donnés avec leur index de colonne."""
        conn = sqlite3.connect(DB_NAME)
        cursor = conn.cursor()
        cursor.execute(
            """
            SELECT e.eleve_id, e.date_eval, e.type_travail, e.note, e.max_note, e.num_travail 
            FROM evaluations e
            JOIN eleves el ON e.eleve_id = el.id
            WHERE el.classe = ? AND e.cours = ? AND e.periode = ?
        """,
            (classe, cours, periode),
        )
        rows = cursor.fetchall()
        conn.close()
        return rows

    @staticmethod
    def sauvegarder_max_periode(cours, max_periode):
        """Enregistre la pondération max de la période pour un cours donné."""
        conn = sqlite3.connect(DB_NAME)
        cursor = conn.cursor()
        cursor.execute(
            """
            INSERT INTO config_cours (cours, max_periode) VALUES (?, ?)
            ON CONFLICT(cours) DO UPDATE SET max_periode = excluded.max_periode
        """,
            (cours, float(max_periode)),
        )
        conn.commit()
        conn.close()

    @staticmethod
    def obtenir_max_periode(cours):
        """Récupère la pondération max enregistrée pour un cours (10 par défaut)."""
        conn = sqlite3.connect(DB_NAME)
        cursor = conn.cursor()
        cursor.execute(
            "SELECT max_periode FROM config_cours WHERE cours = ?", (cours,)
        )
        row = cursor.fetchone()
        conn.close()
        return float(row[0]) if row else 10.0

    @staticmethod
    def cloturer_periode(classe, cours, periode, max_periode=10):
        """Calcule la moyenne de chaque élève pour la période et met à jour la table cotes (A6) avec des nombres entiers."""
        conn = sqlite3.connect(DB_NAME)
        cursor = conn.cursor()

        # Enregistrer d'abord le max_periode du cours
        Evaluation.sauvegarder_max_periode(cours, max_periode)

        # Récupérer tous les élèves de la classe
        cursor.execute("SELECT id FROM eleves WHERE classe = ?", (classe,))
        eleves = cursor.fetchall()

        for (eleve_id,) in eleves:
            cursor.execute(
                """
                SELECT note, max_note FROM evaluations 
                WHERE eleve_id = ? AND cours = ? AND periode = ?
            """,
                (eleve_id, cours, periode),
            )
            travaux = cursor.fetchall()

            if travaux:
                total_obtenu = sum(t[0] for t in travaux)
                total_max = sum(t[1] for t in travaux)

                if total_max > 0:
                    # Moyenne ramenée sur la pondération de la période et arrondie en ENTIER
                    moyenne_periode = round((total_obtenu / total_max) * max_periode)
                else:
                    moyenne_periode = 0
            else:
                moyenne_periode = 0

            # Mettre à jour directement la colonne de la période dans la table cotes (A6)
            colonne_periode = periode.lower()  # p1, p2, p3 ou p4
            cursor.execute(
                f"""
                INSERT INTO cotes (eleve_id, cours, {colonne_periode})
                VALUES (?, ?, ?)
                ON CONFLICT(eleve_id, cours) DO UPDATE SET {colonne_periode} = excluded.{colonne_periode}
            """,
                (eleve_id, cours, int(moyenne_periode)),
            )

        conn.commit()
        conn.close()

    @staticmethod
    def obtenir_tous_les_cours():
        """Récupère la liste de tous les cours enregistrés (tables evaluations + config_cours)."""
        conn = sqlite3.connect(DB_NAME)
        cursor = conn.cursor()

        cours_set = set()

        # 1. Récupérer depuis la table evaluations
        try:
            cursor.execute("SELECT DISTINCT cours FROM evaluations WHERE cours IS NOT NULL AND cours != ''")
            for row in cursor.fetchall():
                cours_set.add(row[0])
        except sqlite3.OperationalError:
            pass

        # 2. Récupérer depuis la table config_cours
        try:
            cursor.execute("SELECT DISTINCT cours FROM config_cours WHERE cours IS NOT NULL AND cours != ''")
            for row in cursor.fetchall():
                cours_set.add(row[0])
        except sqlite3.OperationalError:
            pass

        conn.close()
        return sorted(list(cours_set))