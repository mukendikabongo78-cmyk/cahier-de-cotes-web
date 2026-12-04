import os
import sqlite3
import sys
import tkinter as tk
from tkinter import filedialog
from kivy.uix.popup import Popup
from kivy.uix.boxlayout import BoxLayout
from kivy.uix.button import Button
from kivy.uix.label import Label
from kivy.metrics import dp, sp

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if BASE_DIR not in sys.path:
    sys.path.insert(0, BASE_DIR)

DB_NOUVELLE = os.path.join("database", "cahier_de_cotes.db")


class SyncManager:

    @staticmethod
    def synchroniser(callback_rafraichir=None):
        """Point d'entrée principal appelé par le bouton Synchroniser de la vue."""
        SyncManager.ouvrir_options_synchronisation(callback_rafraichir)

    @staticmethod
    def ouvrir_options_synchronisation(callback_rafraichir=None):
        """Affiche le choix entre fusionner une ancienne base locale ou synchroniser avec le cloud."""
        contenu = BoxLayout(orientation="vertical", spacing=dp(12), padding=dp(14))

        contenu.add_widget(
            Label(
                text="Choisissez le mode de synchronisation :",
                font_size=sp(13),
                halign="center",
                valign="middle",
            )
        )

        btn_local = Button(
            text="Base locale (ancien fichier .db)",
            size_hint_y=None,
            height=dp(42),
        )
        btn_cloud = Button(
            text="Synchroniser avec le cloud (Supabase)",
            size_hint_y=None,
            height=dp(42),
        )
        btn_annuler = Button(
            text="Annuler",
            size_hint_y=None,
            height=dp(38),
        )

        popup = Popup(
            title="Synchronisation des données",
            content=contenu,
            size_hint=(None, None),
            size=(dp(390), dp(245)),
            auto_dismiss=False,
        )

        def _choisir_local(_instance):
            popup.dismiss()
            SyncManager.ouvrir_selecteur_fichier(callback_rafraichir)

        def _choisir_cloud(_instance):
            popup.dismiss()
            SyncManager.synchroniser_cloud(callback_rafraichir)

        btn_local.bind(on_release=_choisir_local)
        btn_cloud.bind(on_release=_choisir_cloud)
        btn_annuler.bind(on_release=popup.dismiss)

        contenu.add_widget(btn_local)
        contenu.add_widget(btn_cloud)
        contenu.add_widget(btn_annuler)
        popup.open()

    @staticmethod
    def synchroniser_cloud(callback_rafraichir=None):
        """Exécute la synchronisation bidirectionnelle avec Supabase puis rafraîchit l'écran."""
        try:
            from utils.cloud_bridge import synchroniser_tout

            synchroniser_tout()

            if callback_rafraichir:
                callback_rafraichir()

            SyncManager.afficher_popup(
                "Succès",
                "Synchronisation cloud (Supabase) terminée avec succès !\n\n"
                "• Élèves synchronisés\n"
                "• Cotes et cours synchronisés",
            )
        except Exception as e:
            SyncManager.afficher_popup(
                "Erreur cloud",
                f"Impossible de synchroniser avec le cloud :\n{str(e)}",
            )

    @staticmethod
    def ouvrir_selecteur_fichier(callback_rafraichir=None):
        """Ouvre directement l'explorateur de fichiers natif Windows pour choisir l'ancienne base."""
        try:
            root = tk.Tk()
            root.withdraw()
            root.attributes('-topmost', True)

            ancienne_db_path = filedialog.askopenfilename(
                title="Sélectionner l'ancien fichier 'cahier_de_cotes.db' à synchroniser",
                filetypes=[
                    ("Base de données SQLite", "*.db"),
                    ("Tous les fichiers", "*.*")
                ]
            )

            root.destroy()

            if ancienne_db_path:
                SyncManager.fusionner_bases(ancienne_db_path, callback_rafraichir)
        except Exception as e:
            SyncManager.afficher_popup("Erreur", f"Impossible d'ouvrir l'explorateur : {str(e)}")

    @staticmethod
    def fusionner_bases(ancienne_db_path, callback_rafraichir=None):
        """Fusionne les élèves, évaluations et cotes de l'ancienne base dans la nouvelle tout en préservant la licence locale."""
        if not os.path.exists(ancienne_db_path):
            SyncManager.afficher_popup("Erreur", "Le fichier sélectionné n'existe pas.")
            return

        try:
            conn_nouv = sqlite3.connect(DB_NOUVELLE)
            cur_nouv = conn_nouv.cursor()

            # ------------------------------------------------------------------
            # 0. SAUVEGARDE DE LA LICENCE LOCALE ACTUELLE DU PC
            # ------------------------------------------------------------------
            licence_sauvegardee = None
            try:
                cur_nouv.execute("SELECT hwid, license_key, period FROM license ORDER BY id DESC LIMIT 1")
                licence_sauvegardee = cur_nouv.fetchone()
            except sqlite3.OperationalError:
                pass  # Si la table license n'existe pas encore dans la base locale

            conn_anc = sqlite3.connect(ancienne_db_path)
            cur_anc = conn_anc.cursor()

            # 1. Importation des ÉLÈVES (éviter doublons sur NOM + PRENOM + CLASSE)
            cur_anc.execute("SELECT nom, postnom, prenom, genre, classe FROM eleves")
            eleves_anciens = cur_anc.fetchall()

            nb_eleves_importes = 0

            for elem in eleves_anciens:
                nom, postnom, prenom, genre, classe = elem

                # Vérifier si l'élève existe déjà dans la nouvelle base
                cur_nouv.execute(
                    "SELECT id FROM eleves WHERE nom=? AND prenom=? AND classe=?",
                    (nom, prenom, classe)
                )
                row = cur_nouv.fetchone()

                if not row:
                    cur_nouv.execute(
                        "INSERT INTO eleves (nom, postnom, prenom, genre, classe) VALUES (?, ?, ?, ?, ?)",
                        (nom, postnom, prenom, genre, classe)
                    )
                    nb_eleves_importes += 1

            # 2. Importation des COTES (A6)
            cur_anc.execute("""
                SELECT el.nom, el.prenom, el.classe, c.cours, c.p1, c.p2, c.exam_s1, c.p3, c.p4, c.exam_s2 
                FROM cotes c
                JOIN eleves el ON c.eleve_id = el.id
            """)
            cotes_anciennes = cur_anc.fetchall()

            nb_cotes_importees = 0
            for row_c in cotes_anciennes:
                nom, prenom, classe, cours, p1, p2, ex1, p3, p4, ex2 = row_c

                # Trouver l'ID de l'élève correspondant dans la nouvelle base
                cur_nouv.execute(
                    "SELECT id FROM eleves WHERE nom=? AND prenom=? AND classe=?",
                    (nom, prenom, classe)
                )
                e_row = cur_nouv.fetchone()
                if e_row:
                    eleve_id_nouv = e_row[0]
                    cur_nouv.execute("""
                        INSERT INTO cotes (eleve_id, cours, p1, p2, exam_s1, p3, p4, exam_s2)
                        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                        ON CONFLICT(eleve_id, cours) DO UPDATE SET
                            p1=excluded.p1, p2=excluded.p2, exam_s1=excluded.exam_s1,
                            p3=excluded.p3, p4=excluded.p4, exam_s2=excluded.exam_s2
                    """, (eleve_id_nouv, cours, p1, p2, ex1, p3, p4, ex2))
                    nb_cotes_importees += 1

            # 3. Importation des ÉVALUATIONS (Journal A2)
            try:
                cur_anc.execute("""
                    SELECT el.nom, el.prenom, el.classe, ev.cours, ev.periode, ev.date_eval, ev.type_travail, ev.note, ev.max_note
                    FROM evaluations ev
                    JOIN eleves el ON ev.eleve_id = el.id
                """)
                evals_anciennes = cur_anc.fetchall()

                for row_e in evals_anciennes:
                    nom, prenom, classe, cours, periode, date_eval, type_travail, note, max_note = row_e
                    cur_nouv.execute(
                        "SELECT id FROM eleves WHERE nom=? AND prenom=? AND classe=?",
                        (nom, prenom, classe)
                    )
                    e_row = cur_nouv.fetchone()
                    if e_row:
                        eleve_id_nouv = e_row[0]
                        # Empêcher les doublons exacts dans le journal des travaux
                        cur_nouv.execute("""
                            SELECT id FROM evaluations 
                            WHERE eleve_id=? AND cours=? AND periode=? AND type_travail=?
                        """, (eleve_id_nouv, cours, periode, type_travail))
                        ev_row = cur_nouv.fetchone()

                        if ev_row:
                            cur_nouv.execute("""
                                UPDATE evaluations 
                                SET date_eval=?, note=?, max_note=?
                                WHERE id=?
                            """, (date_eval, note, max_note, ev_row[0]))
                        else:
                            cur_nouv.execute("""
                                INSERT INTO evaluations (eleve_id, cours, periode, date_eval, type_travail, note, max_note)
                                VALUES (?, ?, ?, ?, ?, ?, ?)
                            """, (eleve_id_nouv, cours, periode, date_eval, type_travail, note, max_note))
            except sqlite3.OperationalError:
                pass  # La table evaluations n'existait pas sur une très ancienne version

            # 4. Importation de la configuration des cours (config_cours)
            try:
                cur_anc.execute("SELECT cours, max_periode FROM config_cours")
                configs_anciennes = cur_anc.fetchall()
                for cours, max_p in configs_anciennes:
                    cur_nouv.execute("""
                        INSERT INTO config_cours (cours, max_periode) VALUES (?, ?)
                        ON CONFLICT(cours) DO UPDATE SET max_periode = excluded.max_periode
                    """, (cours, max_p))
            except sqlite3.OperationalError:
                pass

            # ------------------------------------------------------------------
            # 5. RESTAURATION STRICTE DE LA LICENCE LOCALE
            # ------------------------------------------------------------------
            if licence_sauvegardee:
                hwid_loc, key_loc, period_loc = licence_sauvegardee
                cur_nouv.execute("""
                    CREATE TABLE IF NOT EXISTS license (
                        id INTEGER PRIMARY KEY AUTOINCREMENT,
                        hwid TEXT NOT NULL,
                        license_key TEXT NOT NULL,
                        period TEXT NOT NULL
                    )
                """)
                cur_nouv.execute("DELETE FROM license")
                cur_nouv.execute(
                    "INSERT INTO license (hwid, license_key, period) VALUES (?, ?, ?)",
                    (hwid_loc, key_loc, period_loc)
                )

            conn_nouv.commit()
            conn_anc.close()
            conn_nouv.close()

            SyncManager.afficher_popup(
                "Succès",
                f"Synchronisation terminée avec succès !\n\n"
                f"• Nouveau(x) élève(s) ajouté(s) : {nb_eleves_importes}\n"
                f"• Cotes et travaux mis à jour : {nb_cotes_importees}\n"
                f"• Licence de cet appareil conservée."
            )

            if callback_rafraichir:
                callback_rafraichir()

        except Exception as e:
            SyncManager.afficher_popup("Erreur lors de la fusion", f"Détails de l'erreur : {str(e)}")

    @staticmethod
    def afficher_popup(titre, message):
        """Affiche une boîte de dialogue d'information."""
        popup = Popup(
            title=titre,
            content=Label(text=message, font_size=sp(12), halign="center"),
            size_hint=(None, None),
            size=(dp(360), dp(200))
        )
        popup.open()