import os
import threading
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

from models.cote import Cote
from models.eleve import Eleve
from models.evaluation import Evaluation

# Importation du bandeau défilant depuis settings_screen
from views.settings_screen import BandeauDefilant


class JournalScreen(Screen):

    def __init__(self, **kwargs):
        super().__init__(**kwargs)
        self.classe_selectionnee = None
        self.cours_actuel = "PEDAGOGIE"
        self.periode_actuelle = "P1"  # P1, P2, P3 ou P4 par défaut
        self.max_periode = 10.0  # Pondération par défaut (rechargée dynamiquement)

        # Nombre maximum de colonnes d'évaluations par période (10 colonnes)
        self.nb_evaluations = 10

        main_layout = BoxLayout(
            orientation="vertical",
            padding=[dp(10), dp(10), dp(10), dp(10)],
            spacing=dp(8)
        )

        # AJOUT DU BANDEAU DÉFILANT TOUT EN HAUT DE L'INTERFACE
        main_layout.add_widget(BandeauDefilant())

        # ------------------------------------------------------------------
        # 1. EN-TÊTE (HAUT DE PAGE)
        # ------------------------------------------------------------------
        header = BoxLayout(size_hint_y=None, height=dp(45), spacing=dp(10))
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
            text="Journal des Travaux (Registre A2)",
            font_size=sp(16),
            bold=True,
            color=(0.2, 0.6, 1, 1),
            size_hint=(1, 1),
            halign="center",
            valign="middle",
        )
        title.bind(size=title.setter("text_size"))

        header.add_widget(btn_retour)
        header.add_widget(title)
        main_layout.add_widget(header)

        # ------------------------------------------------------------------
        # 2. BARRE DE FILTRES (Cours avec DropDown, Max Période, Choix Période P1-P4)
        # ------------------------------------------------------------------
        filter_bar = BoxLayout(size_hint_y=None, height=dp(38), spacing=dp(4))

        lbl_cours = Label(text="Cours:", size_hint=(None, 1), width=dp(45), font_size=sp(13))

        self.input_cours = TextInput(
            text=self.cours_actuel, multiline=False, size_hint=(0.3, 1), halign="center", font_size=sp(13)
        )

        # Création de la liste déroulante pour la sélection des cours enregistrés
        self.dropdown_cours = DropDown()

        btn_liste_cours = Button(
            text="▼",
            size_hint=(None, 1),
            width=dp(30),
            background_color=(0.3, 0.5, 0.7, 1),
            bold=True,
            font_size=sp(12),
        )
        btn_liste_cours.bind(on_release=self.ouvrir_liste_cours)

        lbl_max = Label(text="Max Période:", size_hint=(None, 1), width=dp(85), font_size=sp(13))
        self.input_max_periode = TextInput(
            text=str(int(self.max_periode)), multiline=False, size_hint=(0.18, 1), halign="center", font_size=sp(13)
        )

        btn_appliquer = Button(
            text="Appliquer", size_hint=(0.22, 1), background_color=(0.2, 0.6, 1, 1), bold=True, font_size=sp(12)
        )
        btn_appliquer.bind(on_press=self.changer_filtres)

        filter_bar.add_widget(lbl_cours)
        filter_bar.add_widget(self.input_cours)
        filter_bar.add_widget(btn_liste_cours)
        filter_bar.add_widget(lbl_max)
        filter_bar.add_widget(self.input_max_periode)
        filter_bar.add_widget(btn_appliquer)

        main_layout.add_widget(filter_bar)

        # ------------------------------------------------------------------
        # 3. CHOIX DES PÉRIODES (P1, P2, P3, P4)
        # ------------------------------------------------------------------
        periode_bar = BoxLayout(size_hint_y=None, height=dp(36), spacing=dp(5))
        lbl_p = Label(text="Sélection Période :", size_hint=(None, 1), width=dp(130), bold=True, font_size=sp(13))
        periode_bar.add_widget(lbl_p)

        self.btns_periodes = {}
        for p in ["P1", "P2", "P3", "P4"]:
            btn_p = Button(
                text=p,
                size_hint=(0.2, 1),
                font_size=sp(13),
                background_color=(
                    (0.2, 0.7, 0.3, 1)
                    if p == self.periode_actuelle
                    else (0.4, 0.4, 0.4, 1)
                ),
                bold=True,
            )
            btn_p.bind(
                on_press=lambda inst, p_val=p: self.selectionner_periode(p_val)
            )
            self.btns_periodes[p] = btn_p
            periode_bar.add_widget(btn_p)

        main_layout.add_widget(periode_bar)

        # ------------------------------------------------------------------
        # 4. CHOIX DES CLASSES (BOUTONS DYNAMIQUES AVEC SCROLLVIEW HORIZONTAL)
        # ------------------------------------------------------------------
        scroll_classes = ScrollView(
            do_scroll_x=True,
            do_scroll_y=False,
            size_hint=(1, None),
            height=dp(40)
        )
        self.container_classes = BoxLayout(
            size_hint=(None, None),
            height=dp(36),
            spacing=dp(5)
        )
        self.container_classes.bind(minimum_width=self.container_classes.setter("width"))
        scroll_classes.add_widget(self.container_classes)
        main_layout.add_widget(scroll_classes)

        # ------------------------------------------------------------------
        # 5. GRILLE DE SAISIE A2 AVEC SCROLLVIEW SYNCHRONISÉ
        # ------------------------------------------------------------------
        self.col_widths = {
            "eleve": dp(230),
            "travail": dp(75),
            "total": dp(85)
        }
        self.largeur_data_cols = (self.nb_evaluations * self.col_widths["travail"]) + self.col_widths["total"]

        table_container = BoxLayout(orientation="vertical", spacing=dp(2))

        # Body du tableau (Gauche = Noms élèves, Droite = Grille de travaux défilante)
        body_table = BoxLayout(orientation="horizontal", spacing=dp(2))

        # Colonne gauche fixe : Élèves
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

        # Grille droite défilante : Travaux et Totaux
        self.scroll_data = ScrollView(do_scroll_x=True, do_scroll_y=True, size_hint=(1, 1))
        self.grid_data = GridLayout(cols=self.nb_evaluations + 1, size_hint=(None, None), spacing=dp(2))
        self.grid_data.width = self.largeur_data_cols
        self.grid_data.bind(minimum_height=self.grid_data.setter("height"))
        self.scroll_data.add_widget(self.grid_data)
        body_table.add_widget(self.scroll_data)

        # Synchronisation du défilement vertical entre la liste des noms et les données
        self.scroll_data.bind(scroll_y=self._sync_scroll_y)
        self.scroll_eleves.bind(scroll_y=self._sync_scroll_y_eleves)

        table_container.add_widget(body_table)
        main_layout.add_widget(table_container)

        # ------------------------------------------------------------------
        # 6. BARRE D'ACTIONS AU BAS (Enregistrer & Clôturer - Responsif)
        # ------------------------------------------------------------------
        actions_bar = BoxLayout(
            orientation="horizontal",
            size_hint_y=None,
            height=dp(48),
            spacing=dp(8)
        )

        btn_enregistrer = Button(
            text="ENREGISTRER LES TRAVAUX",
            size_hint=(0.5, 1),
            background_color=(0.2, 0.6, 0.3, 1),
            bold=True,
            font_size=sp(12),
        )
        btn_enregistrer.bind(on_press=self.sauvegarder_travaux)

        btn_cloturer = Button(
            text="CLÔTURER LA PÉRIODE (A6)",
            size_hint=(0.5, 1),
            background_color=(0.9, 0.3, 0.2, 1),
            bold=True,
            font_size=sp(12),
        )
        btn_cloturer.bind(on_press=self.cloturer_et_sauvegarder)

        actions_bar.add_widget(btn_enregistrer)
        actions_bar.add_widget(btn_cloturer)

        main_layout.add_widget(actions_bar)

        self.add_widget(main_layout)

        # Structures de stockage des champs
        self.header_dates = []  # TextInputs pour les dates des travaux
        self.header_travaux = []  # TextInputs pour les natures des travaux
        self.header_maxs = []  # TextInputs pour les max des travaux
        self.inputs_evals = {}  # eleve_id -> dict

    def ouvrir_liste_cours(self, instance):
        """Remplit et ouvre la liste déroulante des cours enregistrés dans le Journal et le Cahier de Cotes."""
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
        """Sélectionne un cours depuis la liste et met à jour l'affichage."""
        self.input_cours.text = nom_cours
        self.dropdown_cours.dismiss()
        self.changer_filtres(None)

    def _sync_scroll_y(self, instance, value):
        """Synchronise le défilement vertical du corps des notes vers la colonne des élèves."""
        if abs(self.scroll_eleves.scroll_y - value) > 0.001:
            self.scroll_eleves.scroll_y = value

    def _sync_scroll_y_eleves(self, instance, value):
        """Synchronise le défilement vertical de la colonne élèves vers les notes."""
        if abs(self.scroll_data.scroll_y - value) > 0.001:
            self.scroll_data.scroll_y = value

    def on_pre_enter(self):
        """S'exécute à chaque affichage de l'écran : rechargement de la config et des classes."""
        self.cours_actuel = self.input_cours.text.strip() or "PEDAGOGIE"
        self.max_periode = Evaluation.obtenir_max_periode(self.cours_actuel)
        self.input_max_periode.text = str(int(self.max_periode))
        self.charger_classes()

    def charger_classes(self):
        """Génère dynamiquement les boutons de classes à l'intérieur du ScrollView horizontal."""
        self.container_classes.clear_widgets()
        classes = Eleve.obtenir_classes_uniques()

        if classes and not self.classe_selectionnee:
            self.classe_selectionnee = classes[0]

        for c in classes:
            btn = Button(
                text=c,
                size_hint=(None, None),
                width=dp(110),
                height=dp(36),
                font_size=sp(12),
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
        self.classe_selectionnee = classe
        self.charger_classes()

    def selectionner_periode(self, periode):
        self.periode_actuelle = periode
        for p, btn in self.btns_periodes.items():
            btn.background_color = (
                (0.2, 0.7, 0.3, 1) if p == periode else (0.4, 0.4, 0.4, 1)
            )
        self.afficher_grille()

    def changer_filtres(self, instance):
        cours = self.input_cours.text.strip()
        try:
            max_p = float(self.input_max_periode.text.strip() or 10)
            self.max_periode = max_p
            if cours:
                Evaluation.sauvegarder_max_periode(cours, max_p)
        except ValueError:
            pass

        if cours:
            self.cours_actuel = cours
            self.afficher_grille()

    def _formater_entier(self, valeur):
        """Helper pour convertir une valeur numérique en entier propre."""
        try:
            return str(int(round(float(valeur))))
        except (ValueError, TypeError):
            return ""

    def appliquer_couleur_note_eleve(self, text_input, note_str):
        """Met le texte en rouge si inférieur à la moitié du max du travail, sinon en noir."""
        try:
            val = float(note_str)
            if val < 5.0:
                text_input.foreground_color = (1, 0.2, 0.2, 1)
            else:
                text_input.foreground_color = (0, 0, 0, 1)
        except ValueError:
            text_input.foreground_color = (0, 0, 0, 1)

    def calculer_total_eleve(self, eleve_id):
        """Calcule le total en direct pour un élève ramené sur le Max Période."""
        if eleve_id not in self.inputs_evals:
            return

        data = self.inputs_evals[eleve_id]
        total_obtenu = 0.0
        total_max = 0.0

        for idx, in_note in enumerate(data["inputs"]):
            note_str = in_note.text.strip()
            if note_str:
                try:
                    note_val = float(note_str)
                    max_val = float(self.header_maxs[idx].text.strip() or 10)
                    total_obtenu += note_val
                    total_max += max_val

                    # Application dynamique de la couleur rouge/noir en direct
                    if note_val < (max_val / 2.0):
                        in_note.foreground_color = (1, 0.2, 0.2, 1)
                    else:
                        in_note.foreground_color = (0, 0, 0, 1)
                except ValueError:
                    pass

        if total_max > 0:
            moyenne = round((total_obtenu / total_max) * self.max_periode)
            data["lbl_total"].text = str(int(moyenne))

            # Application dynamique de la couleur rouge pour le total si en dessous de la moyenne de la période
            if moyenne < (self.max_periode / 2.0):
                data["lbl_total"].color = (1, 0.2, 0.2, 1)
            else:
                data["lbl_total"].color = (1, 1, 1, 1)
        else:
            data["lbl_total"].text = "0"
            data["lbl_total"].color = (1, 1, 1, 1)

    def reelement_recalculer_tous(self, instance, value):
        """Recalcule tous les totaux si le max d'un travail change."""
        for eleve_id in self.inputs_evals:
            self.calculer_total_eleve(eleve_id)

    def afficher_grille(self):
        self.grid_eleves.clear_widgets()
        self.grid_data.clear_widgets()
        self.header_dates.clear()
        self.header_travaux.clear()
        self.header_maxs.clear()
        self.inputs_evals.clear()

        if not self.classe_selectionnee:
            return

        # Récupération des travaux
        travaux_existants = Evaluation.obtenir_travaux_periode(
            self.classe_selectionnee, self.cours_actuel, self.periode_actuelle
        )

        map_travaux = {}
        map_dates = {}
        map_types = {}
        map_maxs = {}

        for row in travaux_existants:
            # Traitement STRICTEMENT basé sur num_travail pour éviter tout décalage de colonne
            if len(row) >= 6:
                e_id, date_e, type_t, note_val, max_val, num_t = row[0], row[1], row[2], row[3], row[4], row[5]
                if num_t and 1 <= num_t <= self.nb_evaluations:
                    idx = num_t - 1
                else:
                    continue  # Ignore les indices invalides pour éviter les décalages fantômes
            else:
                # Rétrocompatibilité stricte si num_travail absent
                e_id, date_e, type_t, note_val, max_val = row[0], row[1], row[2], row[3], row[4]
                idx = len(map_dates)
                if idx >= self.nb_evaluations:
                    continue

            if e_id not in map_travaux:
                map_travaux[e_id] = {}
            map_travaux[e_id][idx] = note_val
            if date_e:
                map_dates[idx] = date_e
            if type_t:
                map_types[idx] = type_t
            if max_val:
                map_maxs[idx] = max_val

        # --- LIGNE 1 : EN-TÊTES T1 à T10 ---
        lbl_h_eleve = Label(
            text="Élève", bold=True, size_hint=(None, None),
            width=self.col_widths["eleve"], height=dp(30), color=(1, 1, 0.6, 1), font_size=sp(13)
        )
        self.grid_eleves.add_widget(lbl_h_eleve)

        for i in range(1, self.nb_evaluations + 1):
            lbl_t = Label(
                text=f"T{i}", bold=True, size_hint=(None, None),
                width=self.col_widths["travail"], height=dp(30), color=(1, 1, 0.6, 1), font_size=sp(13)
            )
            self.grid_data.add_widget(lbl_t)

        lbl_tot_hdr = Label(
            text=f"TOT {self.periode_actuelle}", bold=True, size_hint=(None, None),
            width=self.col_widths["total"], height=dp(30), color=(0.2, 1, 0.4, 1), font_size=sp(13)
        )
        self.grid_data.add_widget(lbl_tot_hdr)

        # --- LIGNE 2 : DATES DES TRAVAUX ---
        lbl_h_date = Label(
            text="DATE :", bold=True, size_hint=(None, None),
            width=self.col_widths["eleve"], height=dp(30), font_size=sp(12)
        )
        self.grid_eleves.add_widget(lbl_h_date)

        for i in range(self.nb_evaluations):
            date_defaut = map_dates.get(i, "")
            in_date = TextInput(
                text=date_defaut, hint_text="JJ/MM", multiline=False,
                size_hint=(None, None), width=self.col_widths["travail"], height=dp(30), halign="center",
                font_size=sp(11)
            )
            self.header_dates.append(in_date)
            self.grid_data.add_widget(in_date)

        lbl_max_p = Label(
            text=f"/{int(self.max_periode)}", bold=True, size_hint=(None, None),
            width=self.col_widths["total"], height=dp(30), font_size=sp(12)
        )
        self.grid_data.add_widget(lbl_max_p)

        # --- LIGNE 3 : NATURES DES TRAVAUX ---
        lbl_h_travail = Label(
            text="TRAVAIL :", bold=True, size_hint=(None, None),
            width=self.col_widths["eleve"], height=dp(30), font_size=sp(12)
        )
        self.grid_eleves.add_widget(lbl_h_travail)

        for i in range(self.nb_evaluations):
            travail_defaut = map_types.get(i, "")
            in_travail = TextInput(
                text=travail_defaut, hint_text="Devoir...", multiline=False,
                size_hint=(None, None), width=self.col_widths["travail"], height=dp(30), halign="center",
                font_size=sp(11)
            )
            self.header_travaux.append(in_travail)
            self.grid_data.add_widget(in_travail)

        self.grid_data.add_widget(Label(text="", size_hint=(None, None), width=self.col_widths["total"], height=dp(30)))

        # --- LIGNE 4 : MAXIMA DES TRAVAUX ---
        lbl_h_max = Label(
            text="MAX :", bold=True, size_hint=(None, None),
            width=self.col_widths["eleve"], height=dp(30), font_size=sp(12)
        )
        self.grid_eleves.add_widget(lbl_h_max)

        for i in range(self.nb_evaluations):
            max_defaut = self._formater_entier(map_maxs[i]) if i in map_maxs else "10"
            in_max = TextInput(
                text=max_defaut, multiline=False, size_hint=(None, None),
                width=self.col_widths["travail"], height=dp(30), halign="center", font_size=sp(11)
            )
            in_max.bind(text=self.reelement_recalculer_tous)
            self.header_maxs.append(in_max)
            self.grid_data.add_widget(in_max)

        self.grid_data.add_widget(Label(text="", size_hint=(None, None), width=self.col_widths["total"], height=dp(30)))

        # --- RANGÉES ÉLÈVES ET NOTES ---
        eleves = Eleve.obtenir_par_classe(self.classe_selectionnee)

        for e in eleves:
            lbl_nom = Label(
                text=e.nom_complet,
                size_hint=(None, None),
                width=self.col_widths["eleve"],
                height=dp(34),
                halign="left",
                valign="middle",
                font_size=sp(12),
            )
            lbl_nom.bind(size=lbl_nom.setter("text_size"))
            self.grid_eleves.add_widget(lbl_nom)

            liste_inputs_eleve = []

            for i in range(self.nb_evaluations):
                note_existant = ""
                if e.id in map_travaux and i in map_travaux[e.id]:
                    note_existant = self._formater_entier(map_travaux[e.id][i])

                in_note = TextInput(
                    text=note_existant,
                    multiline=False,
                    size_hint=(None, None),
                    width=self.col_widths["travail"],
                    height=dp(34),
                    halign="center",
                    font_size=sp(12),
                )

                # Coloration initiale selon la note existante
                if note_existant:
                    try:
                        val_n = float(note_existant)
                        max_n = float(self.header_maxs[i].text.strip() or 10)
                        if val_n < (max_n / 2.0):
                            in_note.foreground_color = (1, 0.2, 0.2, 1)
                        else:
                            in_note.foreground_color = (0, 0, 0, 1)
                    except ValueError:
                        pass

                in_note.bind(
                    text=lambda inst, val, eleve_id=e.id: self.calculer_total_eleve(
                        eleve_id
                    )
                )
                liste_inputs_eleve.append(in_note)
                self.grid_data.add_widget(in_note)

            lbl_tot = Label(
                text="0",
                bold=True,
                size_hint=(None, None),
                width=self.col_widths["total"],
                height=dp(34),
                color=(1, 1, 1, 1),
                halign="center",
                valign="middle",
                font_size=sp(12),
            )
            lbl_tot.bind(size=lbl_tot.setter("text_size"))
            self.grid_data.add_widget(lbl_tot)

            self.inputs_evals[e.id] = {
                "inputs": liste_inputs_eleve,
                "lbl_total": lbl_tot,
            }

            self.calculer_total_eleve(e.id)

    def _pousser_evaluations_arriere_plan(self):
        """Déclenche une poussée non bloquante des travaux P1-P4 vers Supabase si disponible."""
        def _worker():
            try:
                from utils.sync_manager import DB_NOUVELLE, SyncManager
                if hasattr(SyncManager, "_synchroniser_evaluations_supabase"):
                    SyncManager._synchroniser_evaluations_supabase(DB_NOUVELLE)
            except Exception:
                pass

        threading.Thread(target=_worker, daemon=True).start()

    def sauvegarder_travaux(self, instance=None):
        """Enregistre ou supprime les cotes des travaux dans la BD sans clôturer."""
        if not self.classe_selectionnee:
            return

        Evaluation.sauvegarder_max_periode(self.cours_actuel, self.max_periode)

        for eleve_id, data in self.inputs_evals.items():
            for idx, in_note in enumerate(data["inputs"]):
                note_str = in_note.text.strip()
                num_col = idx + 1
                if note_str:
                    try:
                        note_val = float(note_str)
                        date_val = self.header_dates[idx].text.strip()
                        type_val = self.header_travaux[idx].text.strip() or f"Travail {num_col}"
                        max_val = float(self.header_maxs[idx].text.strip() or 10)

                        eval_obj = Evaluation(
                            eleve_id=eleve_id,
                            cours=self.cours_actuel,
                            periode=self.periode_actuelle,
                            date_eval=date_val,
                            type_travail=type_val,
                            note=note_val,
                            max_note=max_val,
                            num_travail=num_col  # Association stricte à la colonne exacte
                        )
                        eval_obj.enregistrer()
                    except ValueError:
                        pass
                else:
                    # Si le champ est vidé par l'utilisateur, on supprime l'enregistrement spécifique pour cette colonne
                    try:
                        Evaluation.supprimer_par_colonne(eleve_id, self.cours_actuel, self.periode_actuelle, num_col)
                    except Exception as e:
                        print(f"Erreur lors de la suppression de la note vide : {e}")

        self._pousser_evaluations_arriere_plan()

        if instance:
            popup = Popup(
                title="Enregistrement Réussi",
                content=Label(text="Les travaux ont été sauvegardés avec succès !", font_size=sp(13)),
                size_hint=(None, None),
                size=(dp(320), dp(160)),
            )
            popup.open()

    def cloturer_et_sauvegarder(self, instance):
        """Enregistre les travaux et effectue la clôture vers A6 SANS vider les champs."""
        if not self.classe_selectionnee:
            return

        self.sauvegarder_travaux()

        Evaluation.cloturer_periode(
            classe=self.classe_selectionnee,
            cours=self.cours_actuel,
            periode=self.periode_actuelle,
            max_periode=self.max_periode,
        )

        self._pousser_evaluations_arriere_plan()

        popup = Popup(
            title="Clôture Réussie",
            content=Label(
                text=(
                    f"Les cotes de {self.periode_actuelle} pour le cours\n"
                    f"{self.cours_actuel} ont été calculées\n"
                    "et envoyées vers le Cahier de Cotes (A6) !"
                ),
                font_size=sp(12),
                halign="center",
            ),
            size_hint=(None, None),
            size=(dp(340), dp(180)),
        )
        popup.open()

    def retour_main(self, instance):
        self.manager.current = "main"