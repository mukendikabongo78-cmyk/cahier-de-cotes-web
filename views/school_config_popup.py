import os
import sqlite3
import tkinter as tk
from tkinter import filedialog
from kivy.uix.popup import Popup
from kivy.uix.boxlayout import BoxLayout
from kivy.uix.gridlayout import GridLayout
from kivy.uix.label import Label
from kivy.uix.textinput import TextInput
from kivy.uix.button import Button
from kivy.metrics import dp, sp


class SchoolConfigPopup(Popup):
    def __init__(self, db_path, classe_actuelle=None, callback_refresh=None, **kwargs):
        super(SchoolConfigPopup, self).__init__(**kwargs)
        self.db_path = db_path
        self.classe_actuelle = classe_actuelle or "Général"
        self.callback_refresh = callback_refresh

        self.title = f"PARAMÈTRES DE L'ÉCOLE & TITULAIRE (Classe : {self.classe_actuelle})"
        self.size_hint = (0.85, 0.88)
        self.auto_dismiss = False

        # Layout principal
        main_layout = BoxLayout(orientation='vertical', spacing=dp(12), padding=dp(15))

        # Grille des champs de configuration
        content_grid = GridLayout(cols=2, spacing=dp(10), size_hint_y=None)
        content_grid.bind(minimum_height=content_grid.setter('height'))

        self.inputs = {}

        champs = [
            ("Dénomination de l'école", "denomination", "Collège Saint André"),
            ("Code École", "code_ecole", ""),
            ("Nom du Pays", "pays", "République Démocratique du Congo"),
            ("Ministère de tutelle", "ministere", "Ministère de l'Enseignement Primaire, Secondaire et Professionnel"),
            ("Niveau d'enseignement", "niveau", "ENSEIGNEMENT SECONDAIRE")
        ]

        # Charger les valeurs actuelles depuis la base de données
        config_actuelle = self.charger_configuration()

        for label_text, key, default_val in champs:
            content_grid.add_widget(Label(text=label_text + " :", size_hint_y=None, height=dp(35)))
            valeur_initiale = config_actuelle.get(key, default_val)
            txt_input = TextInput(text=valeur_initiale, multiline=False, size_hint_y=None, height=dp(35))
            content_grid.add_widget(txt_input)
            self.inputs[key] = txt_input

        # --- GESTION DU TITULAIRE SPÉCIFIQUE À LA CLASSE ACTIVE ---
        content_grid.add_widget(
            Label(text=f"Titulaire de la classe ({self.classe_actuelle}) :", size_hint_y=None, height=dp(35)))

        titulaire_actuel = self.charger_titulaire_pour_classe(self.classe_actuelle)
        self.input_titulaire = TextInput(
            text=titulaire_actuel,
            multiline=False,
            size_hint_y=None,
            height=dp(35)
        )
        content_grid.add_widget(self.input_titulaire)

        # Section Logo / Armoiries de l'école
        self.logo_path = config_actuelle.get("logo_path", "")
        logo_layout = BoxLayout(orientation='horizontal', size_hint_y=None, height=dp(40), spacing=dp(10))
        logo_layout.add_widget(Label(text="Logo / Armoiries :"))

        nom_logo_actuel = os.path.basename(self.logo_path) if self.logo_path else "Aucun logo sélectionné"
        self.btn_choisir_logo = Button(text=nom_logo_actuel, background_color=(0.2, 0.6, 0.8, 1))
        self.btn_choisir_logo.bind(on_press=self.ouvrir_explorateur_logo)
        logo_layout.add_widget(self.btn_choisir_logo)
        content_grid.add_widget(logo_layout)

        from kivy.uix.scrollview import ScrollView
        scroll = ScrollView(size_hint=(1, 1))
        scroll.add_widget(content_grid)
        main_layout.add_widget(scroll)

        # Boutons d'action
        btn_layout = BoxLayout(orientation='horizontal', size_hint_y=None, height=dp(50), spacing=dp(15))

        btn_enregistrer = Button(text="ENREGISTRER LES PARAMÈTRES", background_color=(0.1, 0.7, 0.2, 1), bold=True,
                                 font_size=sp(12))
        btn_enregistrer.bind(on_press=self.sauvegarder_configuration)

        btn_fermer = Button(text="FERMER", background_color=(0.8, 0.2, 0.2, 1), bold=True, font_size=sp(12))
        btn_fermer.bind(on_press=self.fermer_popup)

        btn_layout.add_widget(btn_enregistrer)
        btn_layout.add_widget(btn_fermer)
        main_layout.add_widget(btn_layout)

        self.content = main_layout

    def charger_titulaire_pour_classe(self, nom_classe):
        titulaire = ""
        try:
            conn = sqlite3.connect(self.db_path)
            cur = conn.cursor()
            cur.execute("SELECT nom_titulaire FROM titulaires_classe WHERE classe = ?", (nom_classe,))
            row = cur.fetchone()
            conn.close()
            if row:
                titulaire = row[0] or ""
        except Exception as e:
            print(f"Erreur chargement titulaire pour la classe {nom_classe} : {e}")
        return titulaire

    def charger_configuration(self):
        config = {}
        try:
            conn = sqlite3.connect(self.db_path)
            cur = conn.cursor()
            cur.execute("PRAGMA table_info(ecole_config)")
            cols = [info[1] for info in cur.fetchall()]

            query = "SELECT denomination, code_ecole, pays, ministere"
            if "niveau" in cols:
                query += ", niveau"
            else:
                query += ", '' as niveau"
            query += ", logo_path FROM ecole_config LIMIT 1"

            cur.execute(query)
            row = cur.fetchone()
            conn.close()
            if row:
                config = {
                    "denomination": row[0] or "",
                    "code_ecole": row[1] or "",
                    "pays": row[2] or "",
                    "ministere": row[3] or "",
                    "niveau": row[4] or "",
                    "logo_path": row[5] or ""
                }
        except Exception as e:
            print(f"Erreur chargement configuration école : {e}")
        return config

    def ouvrir_explorateur_logo(self, instance):
        try:
            root = tk.Tk()
            root.withdraw()
            root.attributes('-topmost', True)

            fichier = filedialog.askopenfilename(
                title="Sélectionner le logo ou les armoiries",
                filetypes=[("Images", "*.jpg *.jpeg *.png"), ("Tous les fichiers", "*.*")]
            )
            root.destroy()

            if fichier:
                self.logo_path = fichier
                self.btn_choisir_logo.text = f"Logo : {os.path.basename(fichier)}"
        except Exception as e:
            print(f"Erreur sélection logo : {e}")

    def sauvegarder_configuration(self, instance):
        try:
            conn = sqlite3.connect(self.db_path)
            cur = conn.cursor()

            cur.execute("""
                CREATE TABLE IF NOT EXISTS titulaires_classe (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    classe TEXT UNIQUE NOT NULL,
                    nom_titulaire TEXT
                )
            """)

            nom_titulaire = self.input_titulaire.text.strip()
            cur.execute("""
                INSERT INTO titulaires_classe (classe, nom_titulaire) VALUES (?, ?)
                ON CONFLICT(classe) DO UPDATE SET nom_titulaire = excluded.nom_titulaire
            """, (self.classe_actuelle, nom_titulaire))

            cur.execute("PRAGMA table_info(ecole_config)")
            cols = [info[1] for info in cur.fetchall()]
            if "niveau" not in cols:
                cur.execute("ALTER TABLE ecole_config ADD COLUMN niveau TEXT")

            cur.execute("SELECT COUNT(*) FROM ecole_config")
            count = cur.fetchone()[0]

            denomination = self.inputs['denomination'].text
            code_ecole = self.inputs['code_ecole'].text
            pays = self.inputs['pays'].text
            ministere = self.inputs['ministere'].text
            niveau = self.inputs['niveau'].text

            if count == 0:
                cur.execute("""
                    INSERT INTO ecole_config (denomination, code_ecole, pays, ministere, niveau, logo_path)
                    VALUES (?, ?, ?, ?, ?, ?)
                """, (denomination, code_ecole, pays, ministere, niveau, self.logo_path))
            else:
                cur.execute("""
                    UPDATE ecole_config SET
                        denomination = ?,
                        code_ecole = ?,
                        pays = ?,
                        ministere = ?,
                        niveau = ?,
                        logo_path = ?
                """, (denomination, code_ecole, pays, ministere, niveau, self.logo_path))

            conn.commit()
            conn.close()
            print(f"Paramètres enregistrés avec succès pour la classe {self.classe_actuelle} !")
        except Exception as e:
            print(f"Erreur lors de la sauvegarde : {e}")

        if self.callback_refresh:
            self.callback_refresh()
        self.dismiss()

    def fermer_popup(self, instance):
        self.dismiss()