import os
import sqlite3

DB_NAME = os.path.join("database", "cahier_de_cotes.db")


class Eleve:

  def __init__(self, nom, prenom, classe, postnom="", genre="", id=None):
    self.id = id
    self.nom = nom
    self.postnom = postnom
    self.prenom = prenom
    self.genre = genre
    self.classe = classe

  @property
  def nom_complet(self):
    """Retourne le nom complet harmonisé : NOM POSTNOM PRENOM"""
    parties = [self.nom, self.postnom, self.prenom]
    return " ".join([p.strip() for p in parties if p and p.strip()]).upper()

  def enregistrer(self):
    conn = sqlite3.connect(DB_NAME)
    cursor = conn.cursor()
    cursor.execute(
        """
            INSERT INTO eleves (nom, postnom, prenom, genre, classe)
            VALUES (?, ?, ?, ?, ?)
        """,
        (self.nom, self.postnom, self.prenom, self.genre, self.classe),
    )
    conn.commit()
    self.id = cursor.lastrowid
    conn.close()
    return self.id

  @staticmethod
  def obtenir_tous():
    conn = sqlite3.connect(DB_NAME)
    cursor = conn.cursor()
    cursor.execute(
        "SELECT id, nom, postnom, prenom, genre, classe FROM eleves ORDER BY"
        " classe, nom"
    )
    lignes = cursor.fetchall()
    conn.close()
    return [
        Eleve(
            id=l[0],
            nom=l[1],
            postnom=l[2],
            prenom=l[3],
            genre=l[4],
            classe=l[5],
        )
        for l in lignes
    ]

  @staticmethod
  def obtenir_par_classe(classe):
    conn = sqlite3.connect(DB_NAME)
    cursor = conn.cursor()
    cursor.execute(
        "SELECT id, nom, postnom, prenom, genre, classe FROM eleves WHERE"
        " classe = ? ORDER BY nom",
        (classe,),
    )
    lignes = cursor.fetchall()
    conn.close()
    return [
        Eleve(
            id=l[0],
            nom=l[1],
            postnom=l[2],
            prenom=l[3],
            genre=l[4],
            classe=l[5],
        )
        for l in lignes
    ]

  @staticmethod
  def obtenir_classes_uniques():
    conn = sqlite3.connect(DB_NAME)
    cursor = conn.cursor()
    cursor.execute(
        "SELECT DISTINCT classe FROM eleves WHERE classe IS NOT NULL AND classe"
        " != '' ORDER BY classe"
    )
    lignes = cursor.fetchall()
    conn.close()
    return [l[0] for l in lignes]

  @staticmethod
  def supprimer_par_id(eleve_id):
    """Supprime un élève et ses cotes associées de la base de données."""
    conn = sqlite3.connect(DB_NAME)
    cursor = conn.cursor()
    cursor.execute("DELETE FROM eleves WHERE id = ?", (eleve_id,))
    cursor.execute("DELETE FROM cotes WHERE eleve_id = ?", (eleve_id,))
    conn.commit()
    conn.close()