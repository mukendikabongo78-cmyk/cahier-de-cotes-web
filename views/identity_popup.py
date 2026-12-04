import os
import tkinter as tk
from tkinter import filedialog
from kivy.uix.popup import Popup
from kivy.uix.boxlayout import BoxLayout
from kivy.uix.gridlayout import GridLayout
from kivy.uix.label import Label
from kivy.uix.textinput import TextInput
from kivy.uix.button import Button
from kivy.metrics import dp


class IdentityPopup(Popup):
    def __init__(self, db_manager, eleve_id, nom_initial, postnom_initial, prenom_initial, classe_initiale, callback_refresh=None,
                 **kwargs):
        super(IdentityPopup, self).__init__(**kwargs)
        self.db_manager = db_manager
        self.eleve_id = eleve_id
        self.callback_refresh = callback_refresh

        self.title = "COMPLÉTER LA FICHE D'IDENTITÉ COMPLÈTE DE L'ÉLÈVE"
        self.size_hint = (0.9, 0.9)
        self.auto_dismiss = False

        # Layout principal du Popup
        main_layout = BoxLayout(orientation='vertical', spacing=dp(10), padding=dp(15))

        # Conteneur défilable ou grille des champs
        content_grid = GridLayout(cols=2, spacing=dp(10), size_hint_y=None)
        content_grid.bind(minimum_height=content_grid.setter('height'))

        # Dictionnaire pour stocker les champs de saisie
        self.inputs = {}

        # Champs administratifs basés sur le modèle officiel (sans le post-nom géré en haut)
        fields = [
            ("Sexe / Genre", "genre", "M"),
            ("Date de Naissance", "date_naissance", "JJ/MM/AAAA"),
            ("Lieu de Naissance", "lieu_naissance", ""),
            ("Nationalité", "nationalite", "Congolaise"),
            ("Adresse actuelle", "adresse", ""),
            ("Nom du Père", "nom_pere", ""),
            ("Nom de la Mère", "nom_mere", ""),
            ("Téléphone / Contact", "telephone", ""),
            ("Code Antenne", "code_antenne", ""),
            ("Code École", "code_ecole", ""),
            ("Code Niveau", "code_niveau", ""),
            ("Code Option", "code_option", ""),
            ("Année Scolaire", "annee_scolaire", "2025-2026"),
            ("Code Classe", "code_classe", classe_initiale),
            ("Province d'Origine", "province_origine", ""),
            ("Territoire", "territoire", ""),
            ("Secteur", "secteur", ""),
            ("Groupement", "groupement", ""),
            ("Village", "village", ""),
            ("Numéro Permanent", "num_permanent", ""),
            ("État de l'élève", "etat_eleve", "Effectif")
        ]

        # Champs pré-remplis fixes en haut (Nom, Post-nom, Prénom, Classe)
        content_grid.add_widget(Label(text="Nom :", size_hint_y=None, height=dp(30)))
        self.nom_input = TextInput(text=nom_initial, readonly=True, size_hint_y=None, height=dp(30))
        content_grid.add_widget(self.nom_input)

        content_grid.add_widget(Label(text="Post-nom :", size_hint_y=None, height=dp(30)))
        self.postnom_input = TextInput(text=postnom_initial, readonly=True, size_hint_y=None, height=dp(30))
        content_grid.add_widget(self.postnom_input)

        content_grid.add_widget(Label(text="Prénom :", size_hint_y=None, height=dp(30)))
        self.prenom_input = TextInput(text=prenom_initial, readonly=True, size_hint_y=None, height=dp(30))
        content_grid.add_widget(self.prenom_input)

        content_grid.add_widget(Label(text="Classe :", size_hint_y=None, height=dp(30)))
        self.classe_input = TextInput(text=classe_initiale, readonly=True, size_hint_y=None, height=dp(30))
        content_grid.add_widget(self.classe_input)

        # Génération dynamique des autres champs
        for label_text, key, default_val in fields:
            content_grid.add_widget(Label(text=label_text + " :", size_hint_y=None, height=dp(30)))
            txt_input = TextInput(text=default_val, multiline=False, size_hint_y=None, height=dp(30))
            content_grid.add_widget(txt_input)
            self.inputs[key] = txt_input

        # Section Gestion de la Photo de l'élève (Explorateur de fichiers natif Windows)
        self.photo_path = ""
        photo_layout = BoxLayout(orientation='horizontal', size_hint_y=None, height=dp(40), spacing=dp(10))
        photo_layout.add_widget(Label(text="Photo d'identité :"))

        self.btn_choisir_photo = Button(text="Sélectionner une photo...", background_color=(0.2, 0.6, 0.8, 1))
        self.btn_choisir_photo.bind(on_press=self.ouvrir_explorateur_photo)
        photo_layout.add_widget(self.btn_choisir_photo)

        content_grid.add_widget(photo_layout)

        # Ajout de la grille dans un ScrollView pour s'adapter à tous les écrans
        from kivy.uix.scrollview import ScrollView
        scroll = ScrollView(size_hint=(1, 1))
        scroll.add_widget(content_grid)
        main_layout.add_widget(scroll)

        # Boutons d'action (Enregistrer / Annuler)
        btn_layout = BoxLayout(orientation='horizontal', size_hint_y=None, height=dp(50), spacing=dp(20))

        btn_enregistrer = Button(text="ENREGISTRER L'IDENTITÉ", background_color=(0.1, 0.7, 0.2, 1), bold=True)
        btn_enregistrer.bind(on_press=self.sauvegarder_identite)

        btn_annuler = Button(text="IGNORER / FERMER", background_color=(0.8, 0.2, 0.2, 1))
        btn_annuler.bind(on_press=self.fermer_popup)

        btn_layout.add_widget(btn_enregistrer)
        btn_layout.add_widget(btn_annuler)
        main_layout.add_widget(btn_layout)

        self.content = main_layout

    def ouvrir_explorateur_photo(self, instance):
        """Ouvre directement l'explorateur de fichiers natif de l'ordinateur."""
        try:
            root = tk.Tk()
            root.withdraw()
            root.attributes('-topmost', True)

            fichier_selectionne = filedialog.askopenfilename(
                title="Sélectionner la photo de l'élève",
                filetypes=[
                    ("Fichiers Image", "*.jpg *.jpeg *.png"),
                    ("Tous les fichiers", "*.*")
                ]
            )

            root.destroy()

            if fichier_selectionne:
                self.photo_path = fichier_selectionne
                nom_fichier = os.path.basename(fichier_selectionne)
                self.btn_choisir_photo.text = f"Photo : {nom_fichier}"
                print(f"Photo sélectionnée avec succès : {self.photo_path}")
        except Exception as e:
            print(f"Erreur lors de l'ouverture de l'explorateur : {e}")

    def sauvegarder_identite(self, instance):
        """Met à jour la base de données avec toutes les informations complètes."""
        cursor = self.db_manager.conn.cursor()

        valeurs = {key: widget.text for key, widget in self.inputs.items()}
        valeurs['photo'] = self.photo_path
        valeurs['eleve_id'] = self.eleve_id

        try:
            cursor.execute("""
                UPDATE eleves SET
                    genre = :genre,
                    date_naissance = :date_naissance,
                    lieu_naissance = :lieu_naissance,
                    nationalite = :nationalite,
                    adresse = :adresse,
                    nom_pere = :nom_pere,
                    nom_mere = :nom_mere,
                    telephone = :telephone,
                    code_antenne = :code_antenne,
                    code_ecole = :code_ecole,
                    code_niveau = :code_niveau,
                    code_option = :code_option,
                    annee_scolaire = :annee_scolaire,
                    code_classe = :code_classe,
                    province_origine = :province_origine,
                    territoire = :territoire,
                    secteur = :secteur,
                    groupement = :groupement,
                    village = :village,
                    num_permanent = :num_permanent,
                    photo = :photo,
                    etat_eleve = :etat_eleve
                WHERE id = :eleve_id
            """, valeurs)
            self.db_manager.conn.commit()
            print("Fiche d'identité complète enregistrée avec succès !")
        except Exception as e:
            print(f"Erreur lors de l'enregistrement de l'identité : {e}")

        if self.callback_refresh:
            self.callback_refresh()
        self.dismiss()

    def fermer_popup(self, instance):
        if self.callback_refresh:
            self.callback_refresh()
        self.dismiss()