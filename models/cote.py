import os
import sqlite3

DB_NAME = os.path.join("database", "cahier_de_cotes.db")


class Cote:

  def __init__(
      self,
      eleve_id,
      cours,
      p1=0.0,
      p2=0.0,
      exam_s1=0.0,
      p3=0.0,
      p4=0.0,
      exam_s2=0.0,
      max_periode=10.0,
      max_exam=20.0,
      id=None,
  ):
    self.id = id
    self.eleve_id = eleve_id
    self.cours = cours
    self.p1 = float(p1)
    self.p2 = float(p2)
    self.exam_s1 = float(exam_s1)
    self.p3 = float(p3)
    self.p4 = float(p4)
    self.exam_s2 = float(exam_s2)
    self.max_periode = float(max_periode)
    self.max_exam = float(max_exam)

  @property
  def total_p1(self):
    return self.p1

  @property
  def total_p2(self):
    return self.p2

  @property
  def total_s1(self):
    return self.p1 + self.p2 + self.exam_s1

  @property
  def total_s2(self):
    return self.p3 + self.p4 + self.exam_s2

  @property
  def total_general(self):
    return self.total_s1 + self.total_s2

  @property
  def max_s1(self):
    return (self.max_periode * 2) + self.max_exam

  @property
  def max_general(self):
    return self.max_s1 * 2

  def est_echec(self, note, max_valeur):
    """Retourne True si la note est strictement inférieure à la moitié de la maxima."""
    return note < (max_valeur / 2.0)

  def enregistrer_ou_mettre_a_jour(self):
    conn = sqlite3.connect(DB_NAME)
    cursor = conn.cursor()

    cursor.execute(
        "SELECT id FROM cotes WHERE eleve_id = ? AND cours = ?",
        (self.eleve_id, self.cours),
    )
    row = cursor.fetchone()

    if row:
      cursor.execute(
          """
                UPDATE cotes 
                SET p1=?, p2=?, exam_s1=?, p3=?, p4=?, exam_s2=?, max_periode=?, max_exam=?
                WHERE id=?
            """,
          (
              self.p1,
              self.p2,
              self.exam_s1,
              self.p3,
              self.p4,
              self.exam_s2,
              self.max_periode,
              self.max_exam,
              row[0],
          ),
      )
      self.id = row[0]
    else:
      cursor.execute(
          """
                INSERT INTO cotes (eleve_id, cours, p1, p2, exam_s1, p3, p4, exam_s2, max_periode, max_exam)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
          (
              self.eleve_id,
              self.cours,
              self.p1,
              self.p2,
              self.exam_s1,
              self.p3,
              self.p4,
              self.exam_s2,
              self.max_periode,
              self.max_exam,
          ),
      )
      self.id = cursor.lastrowid

    conn.commit()
    conn.close()

  @staticmethod
  def obtenir_par_eleve_et_cours(eleve_id, cours):
    conn = sqlite3.connect(DB_NAME)
    cursor = conn.cursor()
    cursor.execute(
        "SELECT id, p1, p2, exam_s1, p3, p4, exam_s2, max_periode, max_exam"
        " FROM cotes WHERE eleve_id = ? AND cours = ?",
        (eleve_id, cours),
    )
    row = cursor.fetchone()
    conn.close()

    if row:
      return Cote(
          id=row[0],
          eleve_id=eleve_id,
          cours=cours,
          p1=row[1],
          p2=row[2],
          exam_s1=row[3],
          p3=row[4],
          p4=row[5],
          exam_s2=row[6],
          max_periode=row[7],
          max_exam=row[8],
      )
    return Cote(eleve_id=eleve_id, cours=cours)