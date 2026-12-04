import os
import sys
import sqlite3
from kivy.uix.screenmanager import Screen
from kivy.uix.boxlayout import BoxLayout
from kivy.uix.gridlayout import GridLayout
from kivy.uix.label import Label
from kivy.uix.textinput import TextInput
from kivy.uix.button import Button
from kivy.uix.popup import Popup
from kivy.uix.spinner import Spinner
from kivy.uix.filechooser import FileChooserIconView
from kivy.graphics import Color, Rectangle
from kivy.clock import Clock
from kivy.metrics import dp, sp

from models.ecole import Ecole
from models.eleve import Eleve

DB_NAME = os.path.join("database", "cahier_de_cotes.db")

# Tentative d'importation du sélecteur natif Windows
try:
    import tkinter as tk
    from tkinter import filedialog

    HAS_TKINTER = True
except ImportError:
    HAS_TKINTER = False


class SettingsScreen(Screen):

    def __init__(self, **kwargs):
        super().__init__(**kwargs)
        self.classe_active = "1ère CG"  # Classe par défaut modifiable
        self.init_db_banniere()
        self.build_ui()

    def init_db_banniere(self):
        """Crée la table de configuration pour le message défilant et les titulaires par classe si elles n'existent pas."""
        try:
            conn = sqlite3.connect(DB_NAME)
            cursor = conn.cursor()
            cursor.execute("""
                CREATE TABLE IF NOT EXISTS config_banniere (
                    id INTEGER PRIMARY KEY,
                    message TEXT
                )
            """)
            cursor.execute("""
                CREATE TABLE IF NOT EXISTS titulaires_classe (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    classe TEXT UNIQUE NOT NULL,
                    nom_titulaire TEXT
                )
            """)
            conn.commit()
            conn.close()
        except Exception as e:
            print(f"Erreur initialisation BDD : {e}")

    @staticmethod
    def obtenir_message_banniere():
        """Helper statique pour récupérer le message défilant sur n'importe quel écran."""
        msg_defaut = "Bienvenue dans l'application Cahier de Cotes développée par Grand François."
        try:
            conn = sqlite3.connect(DB_NAME)
            cursor = conn.cursor()
            cursor.execute("SELECT message FROM config_banniere WHERE id=1")
            row = cursor.fetchone()
            conn.close()
            if row and row[0]:
                return row[0]
        except Exception as e:
            print(f"Erreur lecture bannière : {e}")
        return msg_defaut

    def on_enter(self, *args):
        """Recharge les informations de l'école et les classes lors de l'affichage de l'écran."""
        self.charger_classes_disponibles()
        self.charger_donnees()

    def charger_classes_disponibles(self):
        """Met à jour la liste des classes dans le menu déroulant du titulaire."""
        try:
            classes = Eleve.obtenir_classes_uniques()
            if classes:
                self.spinner_classes.values = classes
                if self.classe_active not in classes:
                    self.classe_active = classes[0]
                self.spinner_classes.text = self.classe_active
            else:
                self.spinner_classes.values = ["Aucune classe"]
                self.spinner_classes.text = "Aucune classe"
        except Exception as e:
            print(f"Erreur chargement classes dans settings : {e}")

    def charger_titulaire_classe(self, classe):
        """Charge le nom du titulaire spécifique à la classe sélectionnée."""
        try:
            conn = sqlite3.connect(DB_NAME)
            cursor = conn.cursor()
            cursor.execute("SELECT nom_titulaire FROM titulaires_classe WHERE classe = ?", (classe,))
            row = cursor.fetchone()
            conn.close()
            if row:
                return row[0] or ""
        except Exception as e:
            print(f"Erreur lecture titulaire classe : {e}")
        return ""

    def sur_changement_classe_spinner(self, spinner, text):
        """Met à jour le champ du titulaire lorsqu'on change de classe dans le menu déroulant."""
        if text and text != "Aucune classe":
            self.classe_active = text
            self.input_titulaire.text = self.charger_titulaire_classe(text)

    def build_ui(self):
        # Fond sombre principal
        with self.canvas.before:
            Color(0.05, 0.05, 0.05, 1)
            self.rect = Rectangle(size=self.size, pos=self.pos)
        self.bind(size=self._update_rect, pos=self._update_rect)

        layout_principal = BoxLayout(orientation='vertical', padding=10, spacing=10)

        # --- En-tête ---
        header = BoxLayout(orientation='horizontal', size_hint_y=0.08, spacing=10)
        btn_retour = Button(
            text="< Retour",
            size_hint_x=0.2,
            background_color=(0.1, 0.2, 0.4, 1),
            color=(1, 1, 1, 1)
        )
        btn_retour.bind(on_release=self.retour_ecran)

        lbl_titre = Label(
            text="Paramètres de l'Établissement & En-tête PDF",
            font_size='18sp',
            bold=True,
            color=(0.2, 0.6, 1, 1)
        )
        header.add_widget(btn_retour)
        header.add_widget(lbl_titre)
        layout_principal.add_widget(header)

        # --- Formulaire ---
        grid = GridLayout(cols=2, spacing=10, padding=10, size_hint_y=0.82)

        def add_field(label_text):
            lbl = Label(text=label_text, halign='right', valign='middle', color=(1, 1, 1, 1))
            lbl.bind(size=lbl.setter('text_size'))
            txt_input = TextInput(
                multiline=False,
                write_tab=False,
                background_color=(0.9, 0.9, 0.9, 1),
                foreground_color=(0, 0, 0, 1),
                font_size='14sp'
            )
            grid.add_widget(lbl)
            grid.add_widget(txt_input)
            return txt_input

        self.input_nom = add_field("Nom de l'école (Ligne 1) :")
        self.input_devise = add_field("Devise de l'école (Ligne 2) :")
        self.input_phones = add_field("Téléphones (Ligne 3) :")
        self.input_adresse = add_field("Adresse / Rue / Quartier (Ligne 4) :")
        self.input_ville = add_field("Ville (Ligne 5) :")
        self.input_professeur = add_field("Nom du Professeur :")

        # --- SECTION SPÉCIALE : TITULAIRE PAR CLASSE (AVEC SÉLECTEUR) ---
        lbl_titulaire_titre = Label(text="Nom du Titulaire de la classe :", halign='right', valign='middle',
                                    color=(1, 1, 1, 1))
        lbl_titulaire_titre.bind(size=lbl_titulaire_titre.setter('text_size'))
        grid.add_widget(lbl_titulaire_titre)

        box_titulaire = BoxLayout(orientation='horizontal', spacing=5)
        classes_init = Eleve.obtenir_classes_uniques() or ["Aucune classe"]
        self.spinner_classes = Spinner(
            text=classes_init[0],
            values=classes_init,
            size_hint_x=0.4,
            background_color=(0.2, 0.4, 0.6, 1)
        )
        self.spinner_classes.bind(text=self.sur_changement_classe_spinner)

        self.input_titulaire = TextInput(
            text="",
            multiline=False,
            write_tab=False,
            background_color=(0.9, 0.9, 0.9, 1),
            foreground_color=(0, 0, 0, 1),
            font_size='14sp',
            size_hint_x=0.6
        )
        box_titulaire.add_widget(self.spinner_classes)
        box_titulaire.add_widget(self.input_titulaire)
        grid.add_widget(box_titulaire)
        # -------------------------------------------------------------

        self.input_banniere = add_field("Message de la bande déroulante :")

        # Champ Logo + Bouton Parcourir
        lbl_logo = Label(text="Logo de l'école (Image) :", halign='right', valign='middle', color=(1, 1, 1, 1))
        lbl_logo.bind(size=lbl_logo.setter('text_size'))

        box_logo = BoxLayout(orientation='horizontal', spacing=5)
        self.input_logo = TextInput(
            multiline=False,
            write_tab=False,
            background_color=(0.9, 0.9, 0.9, 1),
            foreground_color=(0, 0, 0, 1),
            font_size='14sp',
            size_hint_x=0.75
        )
        btn_parcourir = Button(
            text="Parcourir...",
            size_hint_x=0.25,
            background_color=(0.3, 0.3, 0.3, 1),
            color=(1, 1, 1, 1)
        )
        btn_parcourir.bind(on_release=self.ouvrir_selecteur_fichier)

        box_logo.add_widget(self.input_logo)
        box_logo.add_widget(btn_parcourir)

        grid.add_widget(lbl_logo)
        grid.add_widget(box_logo)

        layout_principal.add_widget(grid)

        # --- Bouton d'Enregistrement ---
        btn_enregistrer = Button(
            text="Enregistrer les paramètres",
            size_hint_y=0.1,
            background_color=(0.1, 0.5, 0.2, 1),
            color=(1, 1, 1, 1),
            bold=True,
            font_size='16sp'
        )
        btn_enregistrer.bind(on_release=self.sauvegarder_donnees)
        layout_principal.add_widget(btn_enregistrer)

        self.add_widget(layout_principal)

    def _update_rect(self, instance, value):
        self.rect.pos = instance.pos
        self.rect.size = instance.size

    def charger_donnees(self):
        """Remplit les champs avec les données stockées en BDD."""
        ecole = Ecole.obtenir_infos()
        if ecole:
            self.input_nom.text = ecole.nom_ecole or ""
            self.input_devise.text = ecole.devise or ""
            self.input_phones.text = ecole.telephones or ""
            self.input_adresse.text = ecole.adresse or ""
            self.input_ville.text = ecole.ville or ""
            self.input_professeur.text = ecole.professeur or ""
            self.input_logo.text = ecole.logo_path or ""

        # Charger le titulaire de la classe active par défaut
        self.input_titulaire.text = self.charger_titulaire_classe(self.spinner_classes.text)
        self.input_banniere.text = self.obtenir_message_banniere()

    def ouvrir_selecteur_fichier(self, instance):
        """Ouvre l'explorateur de fichiers natif Windows (Tkinter) ou le fallback Kivy."""
        if HAS_TKINTER:
            try:
                root = tk.Tk()
                root.withdraw()
                root.attributes('-topmost', True)

                dossier_initial = os.path.join(os.path.expanduser('~'), 'Pictures')
                if not os.path.exists(dossier_initial):
                    dossier_initial = os.path.join(os.path.expanduser('~'), 'Desktop')

                fichier_selectionne = filedialog.askopenfilename(
                    title="Choisir le logo de l'école",
                    initialdir=dossier_initial,
                    filetypes=[
                        ("Images", "*.png *.jpg *.jpeg *.bmp"),
                        ("Tous les fichiers", "*.*")
                    ]
                )
                root.destroy()

                if fichier_selectionne:
                    self.input_logo.text = fichier_selectionne
                return
            except Exception as e:
                print(f"Erreur avec Tkinter, passage au FileChooser Kivy : {e}")

        # Fallback Kivy
        dossier_depart = os.path.join(os.path.expanduser('~'), 'Pictures')
        if not os.path.exists(dossier_depart):
            dossier_depart = os.path.join(os.path.expanduser('~'), 'Desktop')

        content = BoxLayout(orientation='vertical', spacing=10, padding=10)
        filechooser = FileChooserIconView(
            path=dossier_depart,
            filters=['*.png', '*.jpg', '*.jpeg', '*.bmp']
        )
        content.add_widget(filechooser)

        box_btns = BoxLayout(orientation='horizontal', size_hint_y=0.15, spacing=10)
        btn_select = Button(text="Sélectionner", background_color=(0.1, 0.4, 0.7, 1))
        btn_cancel = Button(text="Annuler", background_color=(0.4, 0.4, 0.4, 1))

        box_btns.add_widget(btn_select)
        box_btns.add_widget(btn_cancel)
        content.add_widget(box_btns)

        popup = Popup(
            title="Choisir le logo de l'école",
            content=content,
            size_hint=(0.9, 0.9)
        )

        def valider_selection(btn):
            if filechooser.selection:
                self.input_logo.text = filechooser.selection[0]
            popup.dismiss()

        btn_select.bind(on_release=valider_selection)
        btn_cancel.bind(on_release=lambda x: popup.dismiss())
        popup.open()

    def sauvegarder_donnees(self, instance):
        """Enregistre les informations générales et le titulaire propre à la classe sélectionnée dans la BDD."""
        Ecole.sauvegarder_infos(
            nom_ecole=self.input_nom.text.strip(),
            devise=self.input_devise.text.strip(),
            telephones=self.input_phones.text.strip(),
            adresse=self.input_adresse.text.strip(),
            ville=self.input_ville.text.strip(),
            professeur=self.input_professeur.text.strip(),
            titulaire=self.input_titulaire.text.strip(),  # Reste conservé pour compatibilité
            logo_path=self.input_logo.text.strip()
        )

        # Enregistrement ou mise à jour du titulaire pour la classe choisie dans le Spinner
        classe_choisie = self.spinner_classes.text
        nom_titulaire_saisi = self.input_titulaire.text.strip()
        if classe_choisie and classe_choisie != "Aucune classe":
            try:
                conn = sqlite3.connect(DB_NAME)
                cursor = conn.cursor()
                cursor.execute("""
                    INSERT INTO titulaires_classe (classe, nom_titulaire) VALUES (?, ?)
                    ON CONFLICT(classe) DO UPDATE SET nom_titulaire = excluded.nom_titulaire
                """, (classe_choisie, nom_titulaire_saisi))
                conn.commit()
                conn.close()
            except Exception as e:
                print(f"Erreur sauvegarde titulaire par classe : {e}")

        # Sauvegarde du message défilant
        msg_saisi = self.input_banniere.text.strip() or "Bienvenue dans l'application Cahier de Cotes développée par Grand François."
        try:
            conn = sqlite3.connect(DB_NAME)
            cursor = conn.cursor()
            cursor.execute("""
                INSERT INTO config_banniere (id, message) VALUES (1, ?)
                ON CONFLICT(id) DO UPDATE SET message=excluded.message
            """, (msg_saisi,))
            conn.commit()
            conn.close()
        except Exception as e:
            print(f"Erreur sauvegarde bannière : {e}")

        # Notification de succès
        content = BoxLayout(orientation='vertical', padding=10, spacing=10)
        lbl = Label(text="Paramètres et titulaire de la classe enregistrés avec succès !")
        btn_ok = Button(text="OK", size_hint_y=0.4, background_color=(0.1, 0.5, 0.2, 1))
        content.add_widget(lbl)
        content.add_widget(btn_ok)

        pop = Popup(title="Succès", content=content, size_hint=(0.6, 0.4))
        btn_ok.bind(on_release=pop.dismiss)
        pop.open()

    def retour_ecran(self, instance):
        self.manager.current = 'cotes'


# ======================================================================
# COMPOSANT DU BANDEAU DÉFILANT
# ======================================================================
class BandeauDefilant(BoxLayout):

    def __init__(self, **kwargs):
        super().__init__(**kwargs)
        self.orientation = 'horizontal'
        self.size_hint_y = None
        self.height = dp(28)

        self.lbl = Label(
            text="",
            font_size=sp(13),
            bold=True,
            color=(0.0, 1.0, 0.8, 1),
            size_hint=(None, 1)
        )
        self.add_widget(self.lbl)
        Clock.schedule_interval(self.animer, 0.03)

    def on_parent(self, widget, parent):
        if parent:
            self.rafraichir_texte()

    def rafraichir_texte(self):
        msg = SettingsScreen.obtenir_message_banniere()
        self.lbl.text = f"   ★   {msg}   ★   "
        self.lbl.texture_update()
        self.lbl.width = self.lbl.texture_size[0]
        self.lbl.x = self.width

    def animer(self, dt):
        if not self.lbl.text:
            self.rafraichir_texte()
        self.lbl.x -= dp(2)
        if self.lbl.x + self.lbl.width < 0:
            self.lbl.x = self.width