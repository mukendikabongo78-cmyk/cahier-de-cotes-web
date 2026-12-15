import os
import sqlite3
from kivy.uix.boxlayout import BoxLayout
from kivy.uix.button import Button
from kivy.uix.label import Label
from kivy.uix.popup import Popup
from kivy.uix.screenmanager import Screen
from kivy.uix.scrollview import ScrollView
from kivy.uix.textinput import TextInput
from kivy.metrics import dp, sp
from kivy.graphics import Color, RoundedRectangle
from models.eleve import Eleve
from database.db_manager import DatabaseManager, get_db_path
from views.identity_popup import IdentityPopup
from views.school_config_popup import SchoolConfigPopup
from views.year_restore_popup import YearRestorePopup
from utils.id_card_pdf import IDCardPDFGenerator

# Importation exacte de SyncManager depuis utils/sync_manager.py
from utils.sync_manager import SyncManager
# Importation du bandeau défilant depuis le fichier settings_screen.py
from views.settings_screen import BandeauDefilant

# Utilisation du chemin absolu unifié de la base de données
DB_NAME = get_db_path()


class MainScreen(Screen):

    def __init__(self, **kwargs):
        super().__init__(**kwargs)
        self.classe_filtre = "Toutes"
        self.eleve_en_cours_edition = None  # Contient l'ID de l'élève en cours de modification

        # Auto-correction automatique de la base de données (1ème -> 1ère)
        self._corriger_nomenclature_classes()

        # Layout Principal
        main_layout = BoxLayout(
            orientation="vertical",
            padding=[dp(12), dp(12), dp(12), dp(12)],
            spacing=dp(10),
        )

        # AJOUT DU BANDEAU DÉFILANT TOUT EN HAUT DE L'INTERFACE
        main_layout.add_widget(BandeauDefilant())

        # ---------------------------------------------------------
        # 1. En-tête (Titre + Boutons de navigation et Synchronisation)
        # ---------------------------------------------------------
        self.header_layout = BoxLayout(
            orientation="horizontal",
            size_hint_y=None,
            height=dp(48),
            spacing=dp(8),
        )

        title = Label(
            text="Gestion des Élèves",
            font_size=sp(18),
            bold=True,
            color=(0.2, 0.6, 1, 1),
            halign="left",
            valign="middle",
        )
        title.bind(size=title.setter("text_size"))

        btn_sync = Button(
            text="🔄 Synchroniser",
            size_hint_x=None,
            width=dp(125),
            background_normal="",
            background_color=(0.1, 0.5, 0.8, 1),
            font_size=sp(13),
            bold=True,
        )
        btn_sync.bind(on_press=self.lancer_synchronisation)

        # BOUTON CONFIGURATION DE L'ÉCOLE
        btn_config_ecole = Button(
            text="⚙️ École",
            size_hint_x=None,
            width=dp(85),
            background_normal="",
            background_color=(0.5, 0.3, 0.7, 1),
            font_size=sp(13),
            bold=True,
        )
        btn_config_ecole.bind(on_press=self.ouvrir_configuration_ecole)

        # BOUTON GÉNÉRATION DES CARTES SCOLAIRES PDF (PHASE 3)
        btn_cartes = Button(
            text="🖨️ Cartes PDF",
            size_hint_x=None,
            width=dp(105),
            background_normal="",
            background_color=(0.8, 0.5, 0.1, 1),
            font_size=sp(13),
            bold=True,
        )
        btn_cartes.bind(on_press=self.ouvrir_choix_generation_cartes)

        btn_aller_journal = Button(
            text="Journal (A2)",
            size_hint_x=None,
            width=dp(110),
            background_normal="",
            background_color=(0.2, 0.6, 1, 1),
            font_size=sp(13),
            bold=True,
        )
        btn_aller_journal.bind(on_press=self.ouvrir_journal)

        btn_aller_cotes = Button(
            text="Cahier (A6)",
            size_hint_x=None,
            width=dp(110),
            background_normal="",
            background_color=(0.2, 0.7, 0.3, 1),
            font_size=sp(13),
            bold=True,
        )
        btn_aller_cotes.bind(on_press=self.ouvrir_cahier_de_cotes)

        btn_nouvelle_annee = Button(
            text="🔁 Nouvelle Année",
            size_hint_x=None,
            width=dp(135),
            background_normal="",
            background_color=(0.8, 0.35, 0.1, 1),
            font_size=sp(12),
            bold=True,
        )
        btn_nouvelle_annee.bind(on_press=self.ouvrir_nouvelle_annee_restauration)

        self.header_layout.add_widget(title)
        self.header_layout.add_widget(btn_sync)
        self.header_layout.add_widget(btn_config_ecole)
        self.header_layout.add_widget(btn_cartes)
        self.header_layout.add_widget(btn_aller_journal)
        self.header_layout.add_widget(btn_aller_cotes)
        self.header_layout.add_widget(btn_nouvelle_annee)
        main_layout.add_widget(self.header_layout)

        # ---------------------------------------------------------
        # 2. Formulaire de saisie / Modification (Adaptatif mobile / desktop)
        # ---------------------------------------------------------
        self.form_layout = BoxLayout(
            orientation="vertical", spacing=dp(8), size_hint_y=None
        )
        self.form_layout.bind(
            minimum_height=self.form_layout.setter("height")
        )

        self.input_nom = TextInput(
            hint_text="Nom de l'élève",
            multiline=False,
            write_tab=False,
            size_hint_y=None,
            height=dp(40),
            font_size=sp(14),
        )
        self.input_postnom = TextInput(
            hint_text="Post-nom de l'élève",
            multiline=False,
            write_tab=False,
            size_hint_y=None,
            height=dp(40),
            font_size=sp(14),
        )
        self.input_prenom = TextInput(
            hint_text="Prénom de l'élève",
            multiline=False,
            write_tab=False,
            size_hint_y=None,
            height=dp(40),
            font_size=sp(14),
        )
        self.input_classe = TextInput(
            hint_text="Classe (ex: 1ère HP, 3ème SC)",
            multiline=False,
            write_tab=False,
            size_hint_y=None,
            height=dp(40),
            font_size=sp(14),
        )

        self.btn_ajouter = Button(
            text="Enregistrer l'élève",
            background_normal="",
            background_color=(0.2, 0.7, 0.3, 1),
            bold=True,
            size_hint_y=None,
            height=dp(42),
            font_size=sp(14),
        )
        self.btn_ajouter.bind(on_press=self.ajouter_ou_modifier_eleve)

        self.form_layout.add_widget(self.input_nom)
        self.form_layout.add_widget(self.input_postnom)
        self.form_layout.add_widget(self.input_prenom)
        self.form_layout.add_widget(self.input_classe)
        self.form_layout.add_widget(self.btn_ajouter)
        main_layout.add_widget(self.form_layout)

        # ---------------------------------------------------------
        # 3. Zone de Filtres par Classe + Bouton Supprimer Classe
        # ---------------------------------------------------------
        self.filter_header = BoxLayout(
            orientation="horizontal",
            size_hint_y=None,
            height=dp(35),
            spacing=dp(10),
        )

        filter_label = Label(
            text="Filtrer par classe :",
            font_size=sp(14),
            bold=True,
            halign="left",
            valign="middle",
        )
        filter_label.bind(size=filter_label.setter("text_size"))

        btn_suppr_classe = Button(
            text="Supprimer la classe sélectionnée",
            size_hint_x=None,
            width=dp(230),
            background_normal="",
            background_color=(0.8, 0.2, 0.2, 1),
            font_size=sp(12),
            bold=True,
        )
        btn_suppr_classe.bind(on_press=self.confirmer_suppression_classe)

        self.filter_header.add_widget(filter_label)
        self.filter_header.add_widget(btn_suppr_classe)
        main_layout.add_widget(self.filter_header)

        self.scroll_filtres = ScrollView(
            size_hint_y=None, height=dp(45), do_scroll_x=True, do_scroll_y=False
        )

        self.container_filtres = BoxLayout(
            orientation="horizontal", spacing=dp(6), size_hint_x=None, height=dp(38)
        )
        self.container_filtres.bind(
            minimum_width=self.container_filtres.setter("width")
        )

        self.scroll_filtres.add_widget(self.container_filtres)
        main_layout.add_widget(self.scroll_filtres)

        # ---------------------------------------------------------
        # 4. Liste des élèves
        # ---------------------------------------------------------
        self.container_eleves = BoxLayout(
            orientation="vertical", spacing=dp(6), size_hint_y=None
        )
        self.container_eleves.bind(
            minimum_height=self.container_eleves.setter("height")
        )

        scroll = ScrollView()
        scroll.add_widget(self.container_eleves)
        main_layout.add_widget(scroll)

        self.add_widget(main_layout)

        self.bind(size=self._ajuster_layout_responsive)
        self.rafraichir_affichage()

    def ouvrir_nouvelle_annee_restauration(self, instance):
        """Ouvre la fenêtre d'archivage annuel, remise à zéro et réimportation."""
        popup_annee = YearRestorePopup(
            db_path=DB_NAME,
            callback_rafraichir=self.rafraichir_affichage,
        )
        popup_annee.open()

    def _corriger_nomenclature_classes(self):
        """Met à jour les anciennes entrées '1ème' en '1ère' directement dans SQLite."""
        try:
            conn = sqlite3.connect(DB_NAME)
            cur = conn.cursor()
            cur.execute("UPDATE eleves SET classe = REPLACE(classe, '1ème', '1ère') WHERE classe LIKE '%1ème%'")
            conn.commit()
            conn.close()
        except Exception as e:
            print(f"Erreur lors de la correction de nomenclature : {e}")

    def _ajuster_layout_responsive(self, instance, size):
        largeur = size[0]

        if largeur > dp(750):
            self.form_layout.orientation = "horizontal"
            self.input_nom.size_hint_x = 0.22
            self.input_postnom.size_hint_x = 0.22
            self.input_prenom.size_hint_x = 0.22
            self.input_classe.size_hint_x = 0.18
            self.btn_ajouter.size_hint_x = 0.16
            for child in self.form_layout.children:
                child.size_hint_y = None
                child.height = dp(40)
        else:
            self.form_layout.orientation = "vertical"
            self.input_nom.size_hint_x = 1
            self.input_postnom.size_hint_x = 1
            self.input_prenom.size_hint_x = 1
            self.input_classe.size_hint_x = 1
            self.btn_ajouter.size_hint_x = 1
            for child in self.form_layout.children:
                child.size_hint_y = None
                child.height = dp(40)

    def lancer_synchronisation(self, instance):
        """Ouvre le choix entre ancienne base locale (.db) et synchronisation cloud (Supabase)."""
        SyncManager.ouvrir_options_synchronisation(callback_rafraichir=self.rafraichir_affichage)

    def ouvrir_configuration_ecole(self, instance):
        """Ouvre le pop-up de configuration des paramètres de l'école."""
        popup_config = SchoolConfigPopup(db_path=DB_NAME)
        popup_config.open()

    def ouvrir_choix_generation_cartes(self, instance):
        """Ouvre la boîte de dialogue intelligente pour choisir le mode de génération des cartes PDF."""
        content = BoxLayout(orientation='vertical', padding=dp(15), spacing=dp(12))

        lbl = Label(
            text="Choisissez le mode de génération des cartes scolaires :",
            halign='center', valign='middle', font_size=sp(14)
        )
        lbl.bind(size=lbl.setter('text_size'))
        content.add_widget(lbl)

        btn_eleve = Button(text="1. Élève sélectionné (ou dernier édité)", size_hint_y=None, height=dp(40),
                           background_normal="", background_color=(0.2, 0.5, 0.8, 1), bold=True)
        btn_classe = Button(text=f"2. Toute la classe actuelle ({self.classe_filtre})", size_hint_y=None, height=dp(40),
                            background_normal="", background_color=(0.2, 0.7, 0.3, 1), bold=True)
        btn_ecole = Button(text="3. Toute l'école (Tous les élèves)", size_hint_y=None, height=dp(40),
                           background_normal="", background_color=(0.5, 0.3, 0.7, 1), bold=True)
        btn_annuler = Button(text="Annuler", size_hint_y=None, height=dp(40), background_normal="",
                             background_color=(0.8, 0.2, 0.2, 1), bold=True)

        popup = Popup(
            title="Génération des Cartes Scolaires (PDF Recto-Verso)",
            content=content,
            size_hint=(None, None),
            size=(dp(460), dp(290)),
            auto_dismiss=False
        )

        def generer_eleve_action(btn):
            popup.dismiss()
            eleves = Eleve.obtenir_tous() if self.classe_filtre == "Toutes" else Eleve.obtenir_par_classe(
                self.classe_filtre)
            if self.eleve_en_cours_edition:
                id_cible = self.eleve_en_cours_edition
            elif eleves:
                id_cible = eleves[0].id
            else:
                print("Aucun élève disponible.")
                return

            dossier_bureau = os.path.join(os.path.expanduser("~"), "Desktop", "Cartes_Scolaires")
            os.makedirs(dossier_bureau, exist_ok=True)

            output_path = os.path.join(dossier_bureau, f"carte_eleve_{id_cible}.pdf")
            generator = IDCardPDFGenerator(db_path=DB_NAME)
            generator.generer_carte_eleve(id_cible, output_path)
            print(f"Carte PDF générée dans le dossier Cartes_Scolaires : {output_path}")

        def generer_classe_action(btn):
            popup.dismiss()
            if self.classe_filtre == "Toutes":
                print("Veuillez d'abord filtrer et sélectionner une classe spécifique.")
                return
            eleves = Eleve.obtenir_par_classe(self.classe_filtre)
            if not eleves:
                print(f"Aucun élève trouvé dans la classe {self.classe_filtre}.")
                return

            ids_classe = [e.id for e in eleves]
            nom_classe_propre = self.classe_filtre.replace(" ", "_").replace("/", "_")

            dossier_bureau = os.path.join(os.path.expanduser("~"), "Desktop", "Cartes_Scolaires")
            os.makedirs(dossier_bureau, exist_ok=True)

            output_path = os.path.join(dossier_bureau, f"cartes_classe_{nom_classe_propre}.pdf")

            generator = IDCardPDFGenerator(db_path=DB_NAME)
            generator.generer_cartes_groupe(ids_classe, output_path)
            print(f"Fichier PDF unique de la classe {self.classe_filtre} généré dans Cartes_Scolaires : {output_path}")

        def generer_ecole_action(btn):
            popup.dismiss()
            eleves = Eleve.obtenir_tous()
            if not eleves:
                print("Aucun élève trouvé dans l'école.")
                return

            ids_ecole = [e.id for e in eleves]

            dossier_bureau = os.path.join(os.path.expanduser("~"), "Desktop", "Cartes_Scolaires")
            os.makedirs(dossier_bureau, exist_ok=True)

            output_path = os.path.join(dossier_bureau, "cartes_toute_l_ecole.pdf")

            generator = IDCardPDFGenerator(db_path=DB_NAME)
            generator.generer_cartes_groupe(ids_ecole, output_path)
            print(f"Fichier PDF unique et global de toute l'école généré dans Cartes_Scolaires : {output_path}")

        btn_eleve.bind(on_press=generer_eleve_action)
        btn_classe.bind(on_press=generer_classe_action)
        btn_ecole.bind(on_press=generer_ecole_action)
        btn_annuler.bind(on_press=popup.dismiss)

        content.add_widget(btn_eleve)
        content.add_widget(btn_classe)
        content.add_widget(btn_ecole)
        content.add_widget(btn_annuler)

        popup.open()

    def ouvrir_journal(self, instance):
        self.manager.current = "journal"

    def ouvrir_cahier_de_cotes(self, instance):
        self.manager.current = "cotes"

    def declencher_popup_confirmation_complet(self, eleve_id, nom, postnom, prenom, classe):
        """Ouvre le pop-up intelligent pour demander si l'on souhaite compléter les identités."""
        content_box = BoxLayout(orientation='vertical', padding=dp(15), spacing=dp(15))
        lbl_question = Label(
            text="Voulez-vous poursuivre l'enregistrement\ndes identités complètes de cet enfant ?",
            halign='center', valign='middle', font_size=sp(14)
        )
        lbl_question.bind(size=lbl_question.setter('text_size'))

        btn_box = BoxLayout(orientation='horizontal', spacing=dp(10), size_hint_y=None, height=dp(45))
        btn_oui = Button(text="OUI", background_normal="", background_color=(0.1, 0.7, 0.2, 1), bold=True)
        btn_non = Button(text="NON", background_normal="", background_color=(0.8, 0.2, 0.2, 1), bold=True)

        btn_box.add_widget(btn_oui)
        btn_box.add_widget(btn_non)

        content_box.add_widget(lbl_question)
        content_box.add_widget(btn_box)

        popup_conf = Popup(
            title="Confirmation d'enregistrement",
            content=content_box,
            size_hint=(None, None),
            size=(dp(420), dp(220)),
            auto_dismiss=False
        )

        def ouvrir_formulaire_complet(btn):
            popup_conf.dismiss()
            db_man = DatabaseManager()
            popup_id = IdentityPopup(
                db_manager=db_man,
                eleve_id=eleve_id,
                nom_initial=nom,
                postnom_initial=postnom,  # <-- Transmission correcte du post-nom vers l'IdentityPopup
                prenom_initial=prenom,
                classe_initiale=classe,
                callback_refresh=self.rafraichir_affichage
            )
            popup_id.open()

        def fermer_confirmation(btn):
            popup_conf.dismiss()

        btn_oui.bind(on_press=ouvrir_formulaire_complet)
        btn_non.bind(on_press=fermer_confirmation)

        popup_conf.open()

    def ajouter_ou_modifier_eleve(self, instance):
        nom = self.input_nom.text.strip()
        postnom = self.input_postnom.text.strip()
        prenom = self.input_prenom.text.strip()
        classe = self.input_classe.text.strip().replace("1ème", "1ère")

        if classe and (nom or postnom or prenom):
            if self.eleve_en_cours_edition:
                # Mode Modification
                eleve_id = self.eleve_en_cours_edition
                try:
                    conn = sqlite3.connect(DB_NAME)
                    cur = conn.cursor()
                    cur.execute(
                        "UPDATE eleves SET nom=?, postnom=?, prenom=?, classe=? WHERE id=?",
                        (nom, postnom, prenom, classe, eleve_id)
                    )
                    conn.commit()
                    conn.close()
                except Exception as e:
                    print(f"Erreur mise à jour élève : {e}")

                self.eleve_en_cours_edition = None
                self.btn_ajouter.text = "Enregistrer l'élève"
                self.btn_ajouter.background_color = (0.2, 0.7, 0.3, 1)

                self.declencher_popup_confirmation_complet(eleve_id, nom, postnom, prenom, classe)

            else:
                # Mode Ajout
                try:
                    conn = sqlite3.connect(DB_NAME)
                    cur = conn.cursor()
                    cur.execute(
                        "INSERT INTO eleves (nom, postnom, prenom, classe) VALUES (?, ?, ?, ?)",
                        (nom, postnom, prenom, classe)
                    )
                    conn.commit()
                    cur.execute("SELECT last_insert_rowid()")
                    eleve_id = cur.fetchone()[0]
                    conn.close()

                    self.declencher_popup_confirmation_complet(eleve_id, nom, postnom, prenom, classe)
                except Exception as e:
                    print(f"Erreur lors de l'enregistrement de l'élève : {e}")

            self.input_nom.text = ""
            self.input_postnom.text = ""
            self.input_prenom.text = ""
            self.input_classe.text = ""

            self.rafraichir_affichage()
        else:
            print("Erreur : La classe et au moins un champ d'identité sont obligatoires pour enregistrer l'élève.")

    def preparer_modification_eleve(self, eleve):
        """Remplit le formulaire avec les données de l'élève sélectionné pour modification."""
        self.eleve_en_cours_edition = eleve.id
        self.input_nom.text = eleve.nom or ""
        self.input_postnom.text = getattr(eleve, 'postnom', '') or ""
        self.input_prenom.text = eleve.prenom or ""
        self.input_classe.text = eleve.classe.replace("1ème", "1ère")

        self.btn_ajouter.text = "Mettre à jour l'élève"
        self.btn_ajouter.background_color = (0.2, 0.6, 1, 1)

    def filtrer_classe(self, instance):
        self.classe_filtre = instance.text
        self.rafraichir_affichage()

    def supprimer_eleve(self, eleve_id):
        Eleve.supprimer_par_id(eleve_id)
        self.rafraichir_affichage()

    def confirmer_suppression_classe(self, instance):
        if self.classe_filtre == "Toutes":
            popup = Popup(
                title="Action Impossible",
                content=Label(
                    text=(
                        "Veuillez sélectionner une classe spécifique\nà supprimer"
                        " (ex: 1ère HP)."
                    ),
                    halign="center",
                    valign="middle",
                    font_size=sp(14),
                ),
                size_hint=(None, None),
                size=(dp(350), dp(170)),
            )
            popup.open()
            return

        content_box = BoxLayout(
            orientation="vertical", padding=dp(10), spacing=dp(10)
        )
        lbl_msg = Label(
            text=(
                f"Voulez-vous vraiment supprimer la classe '{self.classe_filtre}'"
                "\net tous les élèves associés ?"
            ),
            halign="center",
            valign="middle",
            font_size=sp(13),
        )

        btn_box = BoxLayout(
            orientation="horizontal", spacing=dp(10), size_hint_y=0.4
        )
        btn_oui = Button(
            text="Oui, Supprimer",
            background_normal="",
            background_color=(0.8, 0.2, 0.2, 1),
            font_size=sp(13),
            bold=True,
        )
        btn_non = Button(
            text="Annuler",
            font_size=sp(13),
        )

        btn_box.add_widget(btn_oui)
        btn_box.add_widget(btn_non)

        content_box.add_widget(lbl_msg)
        content_box.add_widget(btn_box)

        popup = Popup(
            title=f"Supprimer la classe {self.classe_filtre}",
            content=content_box,
            size_hint=(None, None),
            size=(dp(380), dp(190)),
            auto_dismiss=False,
        )

        btn_oui.bind(
            on_press=lambda x: self.executer_suppression_classe(
                self.classe_filtre, popup
            )
        )
        btn_non.bind(on_press=popup.dismiss)
        popup.open()

    def executer_suppression_classe(self, nom_classe, popup_instance):
        eleves_classe = Eleve.obtenir_par_classe(nom_classe)
        for e in eleves_classe:
            Eleve.supprimer_par_id(e.id)

        popup_instance.dismiss()
        self.classe_filtre = "Toutes"
        self.rafraichir_affichage()

    def rafraichir_affichage(self):
        self._corriger_nomenclature_classes()
        self.container_filtres.clear_widgets()
        classes = Eleve.obtenir_classes_uniques()

        est_actif = self.classe_filtre == "Toutes"
        btn_tous = Button(
            text="Toutes",
            size_hint_x=None,
            width=dp(85),
            background_normal="",
            background_color=(0.2, 0.6, 1, 1) if est_actif else (0.3, 0.3, 0.35, 1),
            font_size=sp(13),
            bold=est_actif,
        )
        btn_tous.bind(on_press=self.filtrer_classe)
        self.container_filtres.add_widget(btn_tous)

        for c in classes:
            c_propre = c.replace("1ème", "1ère")
            est_actif_c = self.classe_filtre == c_propre
            btn_c = Button(
                text=c_propre,
                size_hint_x=None,
                width=dp(95),
                background_normal="",
                background_color=(
                    (0.2, 0.6, 1, 1) if est_actif_c else (0.3, 0.3, 0.35, 1)
                ),
                font_size=sp(13),
                bold=est_actif_c,
            )
            btn_c.bind(on_press=self.filtrer_classe)
            self.container_filtres.add_widget(btn_c)

        if self.classe_filtre == "Toutes":
            eleves = Eleve.obtenir_tous()
        else:
            eleves = Eleve.obtenir_par_classe(self.classe_filtre)

        self.container_eleves.clear_widgets()
        for e in eleves:
            e.classe = e.classe.replace("1ème", "1ère")

            # Affichage formaté Nom Post-nom Prénom
            nom_aff = e.nom or ""
            postnom_aff = getattr(e, 'postnom', '') or ""
            prenom_aff = e.prenom or ""
            identite_complete = f"{nom_aff} {postnom_aff} {prenom_aff}".strip()

            row = BoxLayout(
                orientation="horizontal",
                size_hint_y=None,
                height=dp(42),
                spacing=dp(8),
                padding=[dp(10), dp(4), dp(10), dp(4)],
            )

            with row.canvas.before:
                Color(0.2, 0.22, 0.26, 1)
                row.rect = RoundedRectangle(
                    pos=row.pos, size=row.size, radius=[dp(6)]
                )
            row.bind(
                pos=lambda inst, val: setattr(inst.rect, "pos", val),
                size=lambda inst, val: setattr(inst.rect, "size", val),
            )

            lbl = Label(
                text=f"• {identite_complete} ({e.classe})",
                halign="left",
                valign="middle",
                font_size=sp(14),
                color=(0.95, 0.95, 0.95, 1),
            )
            lbl.bind(size=lbl.setter("text_size"))

            btn_edit = Button(
                text="Modifier",
                size_hint_x=None,
                width=dp(90),
                background_normal="",
                background_color=(0.2, 0.5, 0.8, 1),
                font_size=sp(12),
                bold=True,
            )
            btn_edit.bind(on_press=lambda inst, el=e: self.preparer_modification_eleve(el))

            btn_del = Button(
                text="Supprimer",
                size_hint_x=None,
                width=dp(90),
                background_normal="",
                background_color=(0.8, 0.2, 0.2, 1),
                font_size=sp(12),
                bold=True,
            )
            btn_del.bind(on_press=lambda inst, id_e=e.id: self.supprimer_eleve(id_e))

            row.add_widget(lbl)
            row.add_widget(btn_edit)
            row.add_widget(btn_del)
            self.container_eleves.add_widget(row)