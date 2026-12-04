import os
from kivy.graphics import Color, Rectangle
from kivy.uix.boxlayout import BoxLayout
from kivy.uix.button import Button
from kivy.uix.dropdown import DropDown
from kivy.uix.gridlayout import GridLayout
from kivy.uix.label import Label
from kivy.uix.popup import Popup
from kivy.uix.screenmanager import Screen
from kivy.uix.scrollview import ScrollView
from kivy.uix.textinput import TextInput
from kivy.metrics import dp, sp
from kivy.uix.checkbox import CheckBox

from models.cote import Cote
from models.eleve import Eleve
from models.evaluation import Evaluation

# Importation du bandeau défilant depuis settings_screen
from views.settings_screen import BandeauDefilant

# Importation des fonctions de génération et d'impression PDF
try:
    from utils.pdf_generator import (
        generer_grille_pdf,
        generer_toutes_les_grilles_pdf,
        imprimer_fichier_pdf,
    )
except ImportError:
    # Au cas où le fichier utils n'est pas encore trouvé au même endroit
    pass


class CotesScreen(Screen):

    def __init__(self, **kwargs):
        super().__init__(**kwargs)
        self.classe_selectionnee = None
        self.cours_actuel = "PEDAGOGIE"  # Cours par défaut
        self.max_p = 10.0  # Max période par défaut

        main_layout = BoxLayout(
            orientation="vertical",
            padding=[dp(10), dp(10), dp(10), dp(10)],
            spacing=dp(10)
        )

        # AJOUT DU BANDEAU DÉFILANT TOUT EN HAUT DE L'INTERFACE
        main_layout.add_widget(BandeauDefilant())

        # ------------------------------------------------------------------
        # 1. EN-TÊTE (HAUT DE PAGE) - BOUTONS ET TITRE
        # ------------------------------------------------------------------
        header = BoxLayout(size_hint_y=None, height=dp(45), spacing=dp(8))

        btn_retour = Button(
            text="< Retour",
            size_hint=(None, 1),
            width=dp(90),
            background_color=(0.2, 0.4, 0.8, 1),
            bold=True,
            font_size=sp(13),
        )
        btn_retour.bind(on_press=self.retour_main)

        title = Label(
            text="Cahier de Cotes (A6)",
            font_size=sp(18),
            bold=True,
            color=(0.2, 0.6, 1, 1),
            size_hint=(1, 1),
            halign="center",
            valign="middle",
        )
        title.bind(size=title.setter("text_size"))

        btn_settings = Button(
            text="⚙ Paramètres",
            size_hint=(None, 1),
            width=dp(115),
            background_color=(0.4, 0.4, 0.6, 1),
            bold=True,
            font_size=sp(13),
        )
        btn_settings.bind(on_press=self.ouvrir_settings)

        btn_export = Button(
            text="Imprimer / PDF",
            size_hint=(None, 1),
            width=dp(125),
            background_color=(0.9, 0.5, 0.1, 1),
            bold=True,
            font_size=sp(13),
        )
        btn_export.bind(on_press=self.ouvrir_dialogue_export)

        header.add_widget(btn_retour)
        header.add_widget(title)
        header.add_widget(btn_settings)
        header.add_widget(btn_export)
        main_layout.add_widget(header)

        # ------------------------------------------------------------------
        # 2. BARRE DE FILTRES (COURS AVEC LISTE DÉROULANTE / DROPDOWN)
        # ------------------------------------------------------------------
        filter_bar = BoxLayout(size_hint_y=None, height=dp(40), spacing=dp(5))

        lbl_cours = Label(
            text="Cours :",
            size_hint=(None, 1),
            width=dp(60),
            font_size=sp(14)
        )

        self.input_cours = TextInput(
            text=self.cours_actuel,
            hint_text="Nom du cours",
            multiline=False,
            size_hint=(0.4, 1),
            halign="center",
            font_size=sp(14),
        )

        # Création de la liste déroulante pour la sélection des cours
        self.dropdown_cours = DropDown()

        # Bouton flèche pour ouvrir le menu des cours enregistrés
        btn_liste_cours = Button(
            text="▼",
            size_hint=(None, 1),
            width=dp(35),
            background_color=(0.3, 0.5, 0.7, 1),
            bold=True,
            font_size=sp(12),
        )
        btn_liste_cours.bind(on_release=self.ouvrir_liste_cours)

        btn_valider_cours = Button(
            text="Appliquer Cours",
            size_hint=(0.3, 1),
            background_color=(0.2, 0.6, 1, 1),
            bold=True,
            font_size=sp(13),
        )
        btn_valider_cours.bind(on_press=self.changer_cours)

        filter_bar.add_widget(lbl_cours)
        filter_bar.add_widget(self.input_cours)
        filter_bar.add_widget(btn_liste_cours)
        filter_bar.add_widget(btn_valider_cours)

        main_layout.add_widget(filter_bar)

        # ------------------------------------------------------------------
        # 3. BARRE DE SÉLECTION DES CLASSES (AVEC SCROLLVIEW HORIZONTAL)
        # ------------------------------------------------------------------
        scroll_classes = ScrollView(
            do_scroll_x=True,
            do_scroll_y=False,
            size_hint=(1, None),
            height=dp(42)
        )
        self.container_classes = BoxLayout(
            size_hint=(None, None),
            height=dp(38),
            spacing=dp(5)
        )
        self.container_classes.bind(minimum_width=self.container_classes.setter("width"))
        scroll_classes.add_widget(self.container_classes)
        main_layout.add_widget(scroll_classes)

        # ------------------------------------------------------------------
        # 4. STRUCTURE TABLEAU AVEC DÉFILEMENT HORIZONTAL ET VERTICAL
        # ------------------------------------------------------------------
        self.col_widths = {
            "eleve": dp(260),
            "p1": dp(85),
            "p2": dp(85),
            "ex1": dp(95),
            "tot_s1": dp(95),
            "p3": dp(85),
            "p4": dp(85),
            "ex2": dp(95),
            "tot_s2": dp(95),
            "tot_gen": dp(105),
        }
        self.largeur_data_cols = sum(self.col_widths.values()) - self.col_widths["eleve"]

        table_container = BoxLayout(orientation="vertical", spacing=dp(2))

        header_table = BoxLayout(orientation="horizontal", size_hint_y=None, height=dp(36), spacing=dp(2))

        self.header_eleve = Label(
            text="Élève",
            bold=True,
            size_hint=(None, None),
            width=self.col_widths["eleve"],
            height=dp(36),
            color=(1, 1, 0.6, 1),
            font_size=sp(14),
            halign="center",
            valign="middle",
        )
        self.header_eleve.bind(size=self.header_eleve.setter("text_size"))
        header_table.add_widget(self.header_eleve)

        self.scroll_header = ScrollView(do_scroll_x=False, do_scroll_y=False, size_hint=(1, 1))
        self.grid_header_data = GridLayout(rows=1, size_hint=(None, None), height=dp(36), spacing=dp(2))
        self.grid_header_data.width = self.largeur_data_cols
        self.scroll_header.add_widget(self.grid_header_data)
        header_table.add_widget(self.scroll_header)

        table_container.add_widget(header_table)

        body_table = BoxLayout(orientation="horizontal", spacing=dp(2))

        self.scroll_eleves = ScrollView(
            do_scroll_x=False,
            do_scroll_y=True,
            size_hint=(None, 1),
            width=self.col_widths["eleve"],
            bar_width=0
        )
        self.grid_eleves = GridLayout(cols=1, size_hint_y=None, spacing=dp(2))
        self.grid_eleves.bind(minimum_height=self.grid_eleves.setter("height"))
        self.scroll_eleves.add_widget(self.grid_eleves)
        body_table.add_widget(self.scroll_eleves)

        self.scroll_data = ScrollView(do_scroll_x=True, do_scroll_y=True, size_hint=(1, 1))
        self.grid_data = GridLayout(cols=9, size_hint=(None, None), spacing=dp(2))
        self.grid_data.width = self.largeur_data_cols
        self.grid_data.bind(minimum_height=self.grid_data.setter("height"))
        self.scroll_data.add_widget(self.grid_data)
        body_table.add_widget(self.scroll_data)

        self.scroll_data.bind(scroll_y=self._sync_scroll_y)
        self.scroll_eleves.bind(scroll_y=self._sync_scroll_y_eleves)
        self.scroll_data.bind(scroll_x=self._sync_scroll_x)

        table_container.add_widget(body_table)
        main_layout.add_widget(table_container)

        # ------------------------------------------------------------------
        # 5. BOUTON ENREGISTRER
        # ------------------------------------------------------------------
        btn_save = Button(
            text="Enregistrer toutes les cotes",
            size_hint_y=None,
            height=dp(45),
            background_color=(0.2, 0.7, 0.3, 1),
            bold=True,
            font_size=sp(14),
        )
        btn_save.bind(on_press=self.sauvegarder_cotes)
        main_layout.add_widget(btn_save)

        self.add_widget(main_layout)
        self.inputs_cotes = {}

    def ouvrir_liste_cours(self, instance):
        """Remplit et ouvre la liste déroulante des cours enregistrés dans le Journal et le Cahier de Cotes"""
        self.dropdown_cours.clear_widgets()

        cours_set = set()

        # 1. Récupération des cours depuis le Journal des travaux (table evaluations)
        try:
            if hasattr(Evaluation, "obtenir_tous_les_cours"):
                cours_eval = Evaluation.obtenir_tous_les_cours()
                if cours_eval:
                    cours_set.update(cours_eval)
        except Exception as e:
            print(f"Erreur chargement cours Evaluation: {e}")

        # 2. Récupération des cours depuis le Cahier de cotes (table cotes)
        try:
            if hasattr(Cote, "obtenir_cours_uniques"):
                cours_cotes = Cote.obtenir_cours_uniques()
                if cours_cotes:
                    cours_set.update(cours_cotes)
        except Exception as e:
            print(f"Erreur chargement cours Cote: {e}")

        # Si aucun cours n'est trouvé en BD, conserver au moins le cours actuel
        liste_cours = sorted(list(cours_set)) if cours_set else [self.cours_actuel]

        # Ajout des boutons dans le menu déroulant
        for c in liste_cours:
            btn = Button(
                text=str(c),
                size_hint_y=None,
                height=dp(38),
                background_color=(0.2, 0.3, 0.4, 1),
                font_size=sp(13)
            )
            btn.bind(on_release=lambda btn_obj: self.selectionner_cours_depuis_liste(btn_obj.text))
            self.dropdown_cours.add_widget(btn)

        self.dropdown_cours.open(self.input_cours)

    def selectionner_cours_depuis_liste(self, nom_cours):
        """Sélectionne un cours depuis la liste et met à jour l'affichage"""
        self.input_cours.text = nom_cours
        self.dropdown_cours.dismiss()
        self.changer_cours(None)

    def _sync_scroll_y(self, instance, value):
        """Synchronise le défilement vertical du corps des notes vers la colonne des élèves"""
        if abs(self.scroll_eleves.scroll_y - value) > 0.001:
            self.scroll_eleves.scroll_y = value

    def _sync_scroll_y_eleves(self, instance, value):
        """Synchronise le défilement vertical de la colonne élèves vers les notes"""
        if abs(self.scroll_data.scroll_y - value) > 0.001:
            self.scroll_data.scroll_y = value

    def _sync_scroll_x(self, instance, value):
        """Synchronise le défilement horizontal de la grille des cotes avec ses en-têtes"""
        self.scroll_header.scroll_x = value

    def on_pre_enter(self):
        """Exécuté à chaque fois que l'écran du cahier de cotes apparaît"""
        self.cours_actuel = self.input_cours.text.strip() or "PEDAGOGIE"
        self.max_p = Evaluation.obtenir_max_periode(self.cours_actuel)
        self.charger_classes()

    def charger_classes(self):
        """Génère les boutons de sélection des classes disponibles dans la BD"""
        self.container_classes.clear_widgets()
        classes = Eleve.obtenir_classes_uniques()

        if classes and not self.classe_selectionnee:
            self.classe_selectionnee = classes[0]

        for c in classes:
            btn = Button(
                text=c,
                size_hint=(None, None),
                width=dp(120),
                height=dp(38),
                font_size=sp(13),
                background_color=(
                    (0.2, 0.6, 1, 1)
                    if c == self.classe_selectionnee
                    else (0.4, 0.4, 0.4, 1)
                ),
            )
            btn.bind(on_press=lambda inst, cl=c: self.selectionner_classe(cl))
            self.container_classes.add_widget(btn)

        self.afficher_grille()

    def selectionner_classe(self, classe):
        """Change la classe active et met à jour la grille"""
        self.classe_selectionnee = classe
        self.charger_classes()

    def changer_cours(self, instance):
        """Met à jour la grille selon le cours saisi"""
        cours = self.input_cours.text.strip()
        if cours:
            self.cours_actuel = cours
            self.max_p = Evaluation.obtenir_max_periode(self.cours_actuel)
            self.afficher_grille()

    def _formater_entier(self, valeur):
        """Helper pour convertir proprement une valeur numérique en entier"""
        try:
            val = float(valeur or 0)
            return str(int(round(val))) if val > 0 else "0"
        except (ValueError, TypeError):
            return "0"

    def afficher_grille(self):
        """Construit la grille de saisie pour les élèves de la classe sélectionnée"""
        self.grid_header_data.clear_widgets()
        self.grid_eleves.clear_widgets()
        self.grid_data.clear_widgets()
        self.inputs_cotes.clear()

        if not self.classe_selectionnee:
            return

        self.max_p = Evaluation.obtenir_max_periode(self.cours_actuel)

        m = int(self.max_p)
        m_exam = m * 2
        m_sem = m * 4
        m_gen = m * 8

        data_headers = [
            (f"P1 (/{m})", self.col_widths["p1"]),
            (f"P2 (/{m})", self.col_widths["p2"]),
            (f"Ex1 (/{m_exam})", self.col_widths["ex1"]),
            ("TOT S1", self.col_widths["tot_s1"]),
            (f"P3 (/{m})", self.col_widths["p3"]),
            (f"P4 (/{m})", self.col_widths["p4"]),
            (f"Ex2 (/{m_exam})", self.col_widths["ex2"]),
            ("TOT S2", self.col_widths["tot_s2"]),
            ("TOT GEN", self.col_widths["tot_gen"]),
        ]
        for title, w in data_headers:
            lbl = Label(
                text=title,
                bold=True,
                size_hint=(None, None),
                width=w,
                height=dp(36),
                color=(1, 1, 0.6, 1),
                font_size=sp(13),
                halign="center",
                valign="middle",
            )
            lbl.bind(size=lbl.setter("text_size"))
            self.grid_header_data.add_widget(lbl)

        eleves = Eleve.obtenir_par_classe(self.classe_selectionnee)

        for e in eleves:
            cote = Cote.obtenir_par_eleve_et_cours(e.id, self.cours_actuel)

            lbl_nom = Label(
                text=e.nom_complet,
                size_hint=(None, None),
                width=self.col_widths["eleve"],
                height=dp(36),
                font_size=sp(13),
                halign="left",
                valign="middle",
            )
            lbl_nom.bind(size=lbl_nom.setter("text_size"))
            self.grid_eleves.add_widget(lbl_nom)

            in_p1 = TextInput(
                text=self._formater_entier(cote.p1),
                multiline=False,
                size_hint=(None, None),
                width=self.col_widths["p1"],
                height=dp(36),
                halign="center",
                font_size=sp(13),
            )
            in_p2 = TextInput(
                text=self._formater_entier(cote.p2),
                multiline=False,
                size_hint=(None, None),
                width=self.col_widths["p2"],
                height=dp(36),
                halign="center",
                font_size=sp(13),
            )
            in_ex1 = TextInput(
                text=self._formater_entier(cote.exam_s1),
                multiline=False,
                size_hint=(None, None),
                width=self.col_widths["ex1"],
                height=dp(36),
                halign="center",
                font_size=sp(13),
            )

            lbl_tot_s1 = Label(
                text=self._formater_entier(cote.total_s1),
                bold=True,
                size_hint=(None, None),
                width=self.col_widths["tot_s1"],
                height=dp(36),
                font_size=sp(13),
                halign="center",
                valign="middle",
                color=(1, 0, 0, 1) if cote.total_s1 < (m_sem / 2.0) else (1, 1, 1, 1),
            )
            lbl_tot_s1.bind(size=lbl_tot_s1.setter("text_size"))

            in_p3 = TextInput(
                text=self._formater_entier(cote.p3),
                multiline=False,
                size_hint=(None, None),
                width=self.col_widths["p3"],
                height=dp(36),
                halign="center",
                font_size=sp(13),
            )
            in_p4 = TextInput(
                text=self._formater_entier(cote.p4),
                multiline=False,
                size_hint=(None, None),
                width=self.col_widths["p4"],
                height=dp(36),
                halign="center",
                font_size=sp(13),
            )
            in_ex2 = TextInput(
                text=self._formater_entier(cote.exam_s2),
                multiline=False,
                size_hint=(None, None),
                width=self.col_widths["ex2"],
                height=dp(36),
                halign="center",
                font_size=sp(13),
            )

            lbl_tot_s2 = Label(
                text=self._formater_entier(cote.total_s2),
                bold=True,
                size_hint=(None, None),
                width=self.col_widths["tot_s2"],
                height=dp(36),
                font_size=sp(13),
                halign="center",
                valign="middle",
                color=(1, 0, 0, 1) if cote.total_s2 < (m_sem / 2.0) else (1, 1, 1, 1),
            )
            lbl_tot_s2.bind(size=lbl_tot_s2.setter("text_size"))

            lbl_tot_gen = Label(
                text=self._formater_entier(cote.total_general),
                bold=True,
                size_hint=(None, None),
                width=self.col_widths["tot_gen"],
                height=dp(36),
                font_size=sp(13),
                halign="center",
                valign="middle",
                color=(1, 0, 0, 1) if cote.total_general < (m_gen / 2.0) else (0, 1, 0, 1),
            )
            lbl_tot_gen.bind(size=lbl_tot_gen.setter("text_size"))

            self.appliquer_couleur_note(in_p1, cote.p1, m)
            self.appliquer_couleur_note(in_p2, cote.p2, m)
            self.appliquer_couleur_note(in_ex1, cote.exam_s1, m_exam)
            self.appliquer_couleur_note(in_p3, cote.p3, m)
            self.appliquer_couleur_note(in_p4, cote.p4, m)
            self.appliquer_couleur_note(in_ex2, cote.exam_s2, m_exam)

            self.grid_data.add_widget(in_p1)
            self.grid_data.add_widget(in_p2)
            self.grid_data.add_widget(in_ex1)
            self.grid_data.add_widget(lbl_tot_s1)
            self.grid_data.add_widget(in_p3)
            self.grid_data.add_widget(in_p4)
            self.grid_data.add_widget(in_ex2)
            self.grid_data.add_widget(lbl_tot_s2)
            self.grid_data.add_widget(lbl_tot_gen)

            self.inputs_cotes[e.id] = {
                "p1": in_p1,
                "p2": in_p2,
                "exam_s1": in_ex1,
                "p3": in_p3,
                "p4": in_p4,
                "exam_s2": in_ex2,
            }

    def appliquer_couleur_note(self, text_input, note, max_valeur):
        """Affiche le texte en rouge si la note est inférieure à la moyenne (échec)."""
        if note < (max_valeur / 2.0):
            text_input.foreground_color = (1, 0.2, 0.2, 1)
        else:
            text_input.foreground_color = (0, 0, 0, 1)

    def sauvegarder_cotes(self, instance):
        """Enregistre l'ensemble des notes présentes dans la grille en base de données."""
        for eleve_id, inputs in self.inputs_cotes.items():
            try:
                p1 = float(inputs["p1"].text or 0)
                p2 = float(inputs["p2"].text or 0)
                ex1 = float(inputs["exam_s1"].text or 0)
                p3 = float(inputs["p3"].text or 0)
                p4 = float(inputs["p4"].text or 0)
                ex2 = float(inputs["exam_s2"].text or 0)

                cote = Cote(
                    eleve_id=eleve_id,
                    cours=self.cours_actuel,
                    p1=p1,
                    p2=p2,
                    exam_s1=ex1,
                    p3=p3,
                    p4=p4,
                    exam_s2=ex2,
                )
                cote.enregistrer_ou_mettre_a_jour()
            except ValueError:
                pass

        self.afficher_grille()

    def ouvrir_settings(self, instance):
        """Redirige vers l'écran des paramètres de l'école d'origine (settings)."""
        self.manager.current = "settings"

    # ------------------------------------------------------------------
    # DIALOGUE DE CHOIX IMPRESSION ET EXPORTATION PDF (AVEC CHOIX DE PÉRIODE ET MULTI-CLASSES)
    # ------------------------------------------------------------------
    def ouvrir_dialogue_export(self, instance):
        """Affiche la boite de dialogue pour choisir l'action (Imprimer ou PDF) et la portée."""
        content = BoxLayout(
            orientation='vertical',
            padding=[dp(15), dp(15), dp(15), dp(15)],
            spacing=dp(10)
        )

        lbl_titre_dialogue = Label(
            text="Options d'Impression / Exportation",
            bold=True,
            font_size=sp(15),
            color=(0.2, 0.6, 1, 1),
            size_hint_y=None,
            height=dp(30),
            halign="center",
            valign="middle"
        )
        lbl_titre_dialogue.bind(size=lbl_titre_dialogue.setter("text_size"))
        content.add_widget(lbl_titre_dialogue)

        btn_pdf_sel = Button(
            text=f"Exporter PDF ({self.classe_selectionnee or 'Classe active'})",
            background_color=(0.2, 0.6, 1, 1),
            size_hint_y=None,
            height=dp(38),
            font_size=sp(13),
            bold=True,
        )
        btn_pdf_toutes = Button(
            text="Exporter PDF (Toutes les classes)",
            background_color=(0.1, 0.4, 0.8, 1),
            size_hint_y=None,
            height=dp(38),
            font_size=sp(13),
            bold=True,
        )
        # Ajout de l'option de sélection multiple des classes demandée
        btn_pdf_multi = Button(
            text="Exporter PDF (Sélection de classes...)",
            background_color=(0.3, 0.7, 0.3, 1),
            size_hint_y=None,
            height=dp(38),
            font_size=sp(13),
            bold=True,
        )
        btn_print_sel = Button(
            text=f"Imprimer ({self.classe_selectionnee or 'Classe active'})",
            background_color=(0.9, 0.6, 0.2, 1),
            size_hint_y=None,
            height=dp(38),
            font_size=sp(13),
            bold=True,
        )
        btn_print_toutes = Button(
            text="Imprimer (Toutes les classes)",
            background_color=(0.8, 0.4, 0.1, 1),
            size_hint_y=None,
            height=dp(38),
            font_size=sp(13),
            bold=True,
        )

        btn_fermer = Button(
            text="Annuler",
            size_hint_y=None,
            height=dp(35),
            background_color=(0.5, 0.5, 0.5, 1),
            font_size=sp(13),
        )

        popup = Popup(
            title="",
            title_size=0,
            content=content,
            size_hint=(None, None),
            size=(dp(400), dp(410)),
            auto_dismiss=True
        )

        btn_pdf_sel.bind(on_press=lambda x: self._demander_periode_export(popup, action='pdf', portee='actuelle'))
        btn_pdf_toutes.bind(on_press=lambda x: self._demander_periode_export(popup, action='pdf', portee='toutes'))
        btn_pdf_multi.bind(on_press=lambda x: self._ouvrir_selection_multiple_classes(popup, action='pdf'))
        btn_print_sel.bind(on_press=lambda x: self._demander_periode_export(popup, action='print', portee='actuelle'))
        btn_print_toutes.bind(on_press=lambda x: self._demander_periode_export(popup, action='print', portee='toutes'))
        btn_fermer.bind(on_press=popup.dismiss)

        content.add_widget(btn_pdf_sel)
        content.add_widget(btn_pdf_toutes)
        content.add_widget(btn_pdf_multi)
        content.add_widget(btn_print_sel)
        content.add_widget(btn_print_toutes)
        content.add_widget(btn_fermer)

        popup.open()

    def _ouvrir_selection_multiple_classes(self, popup_parent, action):
        """Ouvre une interface avec des cases à cocher pour choisir plusieurs classes à exporter."""
        popup_parent.dismiss()

        content = BoxLayout(orientation='vertical', padding=dp(12), spacing=dp(10))

        lbl = Label(
            text="Cochez les classes à regrouper dans le PDF :",
            bold=True,
            font_size=sp(13),
            color=(0.2, 0.6, 1, 1),
            size_hint_y=None,
            height=dp(25)
        )
        content.add_widget(lbl)

        scroll_chk = ScrollView(size_hint=(1, 1))
        grid_chk = GridLayout(cols=1, spacing=dp(5), size_hint_y=None)
        grid_chk.bind(minimum_height=grid_chk.setter('height'))

        classes = Eleve.obtenir_classes_uniques()
        checkboxes_dict = {}

        for c in classes:
            row_box = BoxLayout(orientation='horizontal', size_hint_y=None, height=dp(35), spacing=dp(10))
            chk = CheckBox(size_hint_x=None, width=dp(40))
            lbl_c = Label(text=c, halign='left', font_size=sp(13))
            lbl_c.bind(size=lbl_c.setter('text_size'))

            row_box.add_widget(chk)
            row_box.add_widget(lbl_c)
            grid_chk.add_widget(row_box)
            checkboxes_dict[c] = chk

        scroll_chk.add_widget(grid_chk)
        content.add_widget(scroll_chk)

        btn_valider_multi = Button(
            text="Générer pour la sélection",
            size_hint_y=None,
            height=dp(40),
            background_color=(0.2, 0.7, 0.3, 1),
            bold=True,
            font_size=sp(13)
        )

        popup_multi = Popup(
            title="Sélection Multiple des Classes",
            content=content,
            size_hint=(None, None),
            size=(dp(380), dp(400)),
            auto_dismiss=True
        )

        def valider_multi_action(btn):
            classes_selectionnees = [cls for cls, chk in checkboxes_dict.items() if chk.active]
            popup_multi.dismiss()
            if classes_selectionnees:
                self._demander_periode_export_multi(classes_selectionnees, action)

        btn_valider_multi.bind(on_press=valider_multi_action)
        content.add_widget(btn_valider_multi)

        popup_multi.open()

    def _demander_periode_export_multi(self, classes_selectionnees, action):
        """Demande la période pour les classes sélectionnées en bloc."""
        content = BoxLayout(orientation='vertical', padding=dp(12), spacing=dp(8))
        lbl = Label(text="Sélectionnez la période :", bold=True, font_size=sp(13), color=(0.2, 0.6, 1, 1),
                    size_hint_y=None, height=dp(25))
        content.add_widget(lbl)

        grid_periodes = GridLayout(cols=2, spacing=dp(6), size_hint_y=None, height=dp(120))
        options = [("Grille Complète", "TOUT"), ("P1", "P1"), ("P2", "P2"), ("S1", "S1"), ("P3", "P3"), ("P4", "P4"),
                   ("S2", "S2")]

        popup_p = Popup(title="Choix Période (Multi-Classes)", content=content, size_hint=(None, None),
                        size=(dp(360), dp(230)))

        for libelle, code_p in options:
            btn_p = Button(text=libelle, font_size=sp(12), background_color=(0.2, 0.5, 0.8, 1))
            btn_p.bind(
                on_press=lambda x, p_val=code_p: self._executer_export_multi(popup_p, classes_selectionnees, action,
                                                                             p_val))
            grid_periodes.add_widget(btn_p)

        content.add_widget(grid_periodes)
        popup_p.open()

    def _executer_export_multi(self, popup, classes_selectionnees, action, periode_filtre):
        popup.dismiss()
        try:
            chemin_pdf = generer_toutes_les_grilles_pdf(classes_selectionnees, self.cours_actuel,
                                                        periode_filtre=periode_filtre)
            if action == 'print' and chemin_pdf:
                imprimer_fichier_pdf(chemin_pdf)
        except Exception as e:
            print(f"Erreur génération PDF multi-classes : {e}")

    def _demander_periode_export(self, popup_parent, action, portee):
        """Ouvre un second popup pour sélectionner la période exacte à exporter."""
        popup_parent.dismiss()

        content = BoxLayout(
            orientation='vertical',
            padding=[dp(12), dp(12), dp(12), dp(12)],
            spacing=dp(8)
        )

        lbl = Label(
            text="Sélectionnez la rubrique à exporter :",
            bold=True,
            font_size=sp(14),
            color=(0.2, 0.6, 1, 1),
            size_hint_y=None,
            height=dp(28),
            halign="center"
        )
        content.add_widget(lbl)

        grid_periodes = GridLayout(cols=2, spacing=dp(6), size_hint_y=None, height=dp(130))

        options = [
            ("Grille Complète (P1-TG)", "TOUT"),
            ("Période P1", "P1"),
            ("Période P2", "P2"),
            ("1er Trimestre (S1)", "S1"),
            ("Période P3", "P3"),
            ("Période P4", "P4"),
            ("2ème Trimestre (S2)", "S2")
        ]

        popup_p = Popup(
            title="Choix de la Période",
            content=content,
            size_hint=(None, None),
            size=(dp(380), dp(250)),
            auto_dismiss=True
        )

        for libelle, code_p in options:
            btn_p = Button(
                text=libelle,
                font_size=sp(12),
                background_color=(0.2, 0.5, 0.8, 1) if code_p == "TOUT" else (0.3, 0.4, 0.5, 1)
            )
            btn_p.bind(on_press=lambda x, p_val=code_p: self._action_export(popup_p, action, portee, p_val))
            grid_periodes.add_widget(btn_p)

        content.add_widget(grid_periodes)

        btn_annuler = Button(
            text="Annuler",
            size_hint_y=None,
            height=dp(35),
            background_color=(0.5, 0.5, 0.5, 1),
            font_size=sp(12)
        )
        btn_annuler.bind(on_press=popup_p.dismiss)
        content.add_widget(btn_annuler)

        popup_p.open()

    def _action_export(self, popup, action, portee, periode_filtre="TOUT"):
        """Exécute la génération du fichier PDF et/ou son impression selon la période choisie."""
        popup.dismiss()

        if portee == 'actuelle':
            if not self.classe_selectionnee:
                return
            chemin_pdf = generer_grille_pdf(self.classe_selectionnee, self.cours_actuel, periode_filtre=periode_filtre)
        else:
            classes = Eleve.obtenir_classes_uniques()
            if not classes:
                return
            chemin_pdf = generer_toutes_les_grilles_pdf(classes, self.cours_actuel, periode_filtre=periode_filtre)

        if action == 'print':
            imprimer_fichier_pdf(chemin_pdf)

    def retour_main(self, instance):
        """Permet de revenir à la vue Gestion des Élèves (main_screen)."""
        self.manager.current = "main"