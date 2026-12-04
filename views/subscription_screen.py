import os
import sys
from datetime import datetime
from kivy.clock import Clock
from kivy.core.clipboard import Clipboard
from kivy.uix.boxlayout import BoxLayout
from kivy.uix.button import Button
from kivy.uix.image import Image
from kivy.uix.label import Label
from kivy.uix.popup import Popup
from kivy.uix.screenmanager import Screen
from kivy.uix.scrollview import ScrollView
from kivy.uix.textinput import TextInput
from utils.security import SecurityManager


class SubscriptionScreen(Screen):

  def __init__(self, **kwargs):
    super().__init__(**kwargs)
    self.hwid = SecurityManager.get_hwid()
    self.build_ui()

  def build_ui(self):
    scroll = ScrollView()
    layout = BoxLayout(
        orientation="vertical",
        spacing=15,
        padding=20,
        size_hint_y=None,
    )
    layout.bind(minimum_height=layout.setter("height"))

    # Photo de profil et Message de bienvenue
    photo_path = os.path.join("assets", "photo_prof.jpg")
    if os.path.exists(photo_path):
      img_prof = Image(
          source=photo_path,
          size_hint=(None, None),
          size=(90, 90),
          pos_hint={"center_x": 0.5},
      )
      layout.add_widget(img_prof)

    lbl_welcome = Label(
        text=(
            "[b][size=19sp][color=FFFFFF]Bienvenue dans le Cahier de"
            " Cotes[/color][/size][/b]\n[size=14sp][color=CCCCCC]Développé par"
            " Grand François[/color][/size]"
        ),
        markup=True,
        halign="center",
        size_hint_y=None,
        height=45,
    )
    layout.add_widget(lbl_welcome)

    # Titre Général
    lbl_pay_title = Label(
        text=(
            "[b][size=21sp][color=FFD700]MODALITÉS & TARIFS"
            " D'ABONNEMENT[/color][/size][/b]"
        ),
        markup=True,
        halign="center",
        size_hint_y=None,
        height=35,
    )
    layout.add_widget(lbl_pay_title)

    # Disposition en 2 Colonnes (Gauche: Tarifs complets | Droite: Paiement)
    columns_layout = BoxLayout(
        orientation="horizontal", spacing=15, size_hint_y=None, height=150
    )

    # Colonne Gauche : Tarifs (avec l'option École)
    text_tarifs = (
        "[b][size=15sp][color=00FFCC]TARIFS D'ABONNEMENT[/color][/size][/b]\n\n"
        "[size=13sp][color=FFFFFF]"
        "• 1 mois : [b]20 $[/b]\n"
        "• 3 mois : [b]50 $[/b]\n"
        "• 1 année : [b]150 $[/b]\n"
        "• Enseignant à vie : [b]800 $[/b]\n"
        "• [color=FFD700]Toute l'école : [b]1 500 $[/b][/color]"
        "[/color][/size]"
    )
    lbl_tarifs = Label(
        text=text_tarifs, markup=True, halign="left", valign="top"
    )
    lbl_tarifs.bind(size=lbl_tarifs.setter("text_size"))
    columns_layout.add_widget(lbl_tarifs)

    # Colonne Droite : Coordonnées de Paiement
    text_payment = (
        "[b][size=15sp][color=00FFCC]COMPTES DE PAIEMENT[/color][/size][/b]\n\n"
        "[size=13sp][color=FFFFFF]"
        "[b]M-Pesa :[/b] 081 08 00 925\n(BIENVENU MWAMBA MPALI)\n\n"
        "[b]Airtel Money :[/b] 097 19 24 547\n(MUKENDI FRANCOIS)"
        "[/color][/size]"
    )
    lbl_payment = Label(
        text=text_payment, markup=True, halign="left", valign="top"
    )
    lbl_payment.bind(size=lbl_payment.setter("text_size"))
    columns_layout.add_widget(lbl_payment)

    layout.add_widget(columns_layout)

    # Consigne
    lbl_consigne = Label(
        text=(
            "[size=12sp][color=DDDDDD][i]Envoyez la preuve de paiement + votre"
            " ID Appareil par WhatsApp au 0810800925 pour recevoir votre clé"
            " d'activation.[/i][/color][/size]"
        ),
        markup=True,
        halign="center",
        size_hint_y=None,
        height=25,
    )
    layout.add_widget(lbl_consigne)

    # Affichage du HWID court à 8 caractères
    lbl_hwid = Label(
        text=(
            f"[size=16sp][color=FFFFFF][b]Votre ID Appareil (HWID) :"
            f" [/b][/color][color=00FFCC][b]{self.hwid}[/b][/color][/size]"
        ),
        markup=True,
        halign="center",
        size_hint_y=None,
        height=35,
    )
    layout.add_widget(lbl_hwid)

    # Bouton Copier ID
    btn_copy = Button(
        text="Copier mon ID (HWID)",
        size_hint_y=None,
        height=45,
        font_size="15sp",
        background_color=(0.1, 0.7, 0.3, 1),
    )
    btn_copy.bind(on_release=self.copier_hwid)
    layout.add_widget(btn_copy)

    # Champ de saisie de la clé
    self.input_key = TextInput(
        hint_text="Entrez la clé d'activation (ex: A1B2-C3D4-E5)",
        multiline=False,
        size_hint_y=None,
        height=45,
        font_size="15sp",
        halign="center",
    )
    layout.add_widget(self.input_key)

    # Bouton Valider
    btn_valider = Button(
        text="Valider l'Abonnement",
        size_hint_y=None,
        height=48,
        font_size="16sp",
        background_color=(0.0, 0.5, 0.9, 1),
    )
    btn_valider.bind(on_release=self.valider_cle)
    layout.add_widget(btn_valider)

    scroll.add_widget(layout)
    self.add_widget(scroll)

  def copier_hwid(self, instance):
    Clipboard.copy(self.hwid)
    popup = Popup(
        title="Copié !",
        content=Label(
            text=f"ID ({self.hwid}) copié dans le presse-papier.",
            font_size="14sp",
        ),
        size_hint=(None, None),
        size=(350, 150),
    )
    popup.open()

  def valider_cle(self, instance):
    cle_saisie = self.input_key.text.strip().upper()
    if not cle_saisie:
      return

    now = datetime.now()
    mois_actuel = now.month
    annee_actuelle = now.year

    # Construction dynamique des périodes possibles (1 mois, 3 mois, 1 an, 3 ans, à vie, et mois futurs)
    periodes_possibles = [
        "99-9999",  # À vie
        f"{str(mois_actuel).zfill(2)}-{annee_actuelle}",  # 1 mois
        f"{str((mois_actuel + 3) if (mois_actuel + 3) <= 12 else (mois_actuel + 3 - 12)).zfill(2)}-{annee_actuelle if (mois_actuel + 3) <= 12 else (annee_actuelle + 1)}",  # 3 mois
        f"{str(mois_actuel).zfill(2)}-{annee_actuelle + 1}",  # 1 an
        f"{str(mois_actuel).zfill(2)}-{annee_actuelle + 3}",  # 3 ans (Formule École)
    ]

    # Ajout des mois de l'année en cours pour couvrir toute émission de clé
    for m in range(1, 13):
      periodes_possibles.append(f"{str(m).zfill(2)}-{annee_actuelle}")
      periodes_possibles.append(f"{str(m).zfill(2)}-{annee_actuelle + 1}")

    cle_valide = False
    periode_valide = f"{str(mois_actuel).zfill(2)}-{annee_actuelle}"

    for p in periodes_possibles:
      if SecurityManager.verify_key(self.hwid, cle_saisie, target_periode=p):
        cle_valide = True
        periode_valide = p
        break

    if cle_valide:
      from database.db_manager import DatabaseManager

      db = DatabaseManager()
      db.save_license(self.hwid, cle_saisie, periode_valide)

      popup = Popup(
          title="Activation Réussie",
          content=Label(
              text="Votre abonnement a été activé avec succès !\nBienvenue !",
              font_size="14sp",
              halign="center",
          ),
          size_hint=(None, None),
          size=(380, 180),
      )
      popup.bind(
          on_dismiss=lambda x: setattr(self.manager, "current", "main")
      )
      popup.open()
    else:
      popup = Popup(
          title="Erreur d'Activation",
          content=Label(
              text=(
                  "Clé invalide ou expirée.\nVeuillez vérifier la clé ou"
                  " contacter Grand François."
              ),
              font_size="14sp",
              halign="center",
          ),
          size_hint=(None, None),
          size=(380, 180),
      )
      popup.open()