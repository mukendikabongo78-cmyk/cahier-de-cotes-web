import os
import sys
from kivy.uix.floatlayout import FloatLayout
from kivy.uix.image import Image
from kivy.uix.label import Label
from kivy.uix.screenmanager import Screen


def resource_path(relative_path):
    """Obtient le chemin absolu vers la ressource, fonctionne pour dev, exe PyInstaller et mobile"""
    try:
        base_path = sys._MEIPASS
    except Exception:
        base_path = os.path.abspath(".")
    return os.path.join(base_path, relative_path)


class SplashScreen(Screen):

    def __init__(self, **kwargs):
        super().__init__(**kwargs)

        layout = FloatLayout()

        # Resolution du chemin absolu de l'image de profil
        photo_path = resource_path(os.path.join("assets", "photo_prof.jpg"))

        if os.path.exists(photo_path):
            self.photo = Image(
                source=photo_path,
                size_hint=(None, None),
                size=("130dp", "130dp"),
                pos_hint={"center_x": 0.5, "center_y": 0.65},
            )
            layout.add_widget(self.photo)

        # Titre principal
        title = Label(
            text="Cahier de Cotes",
            font_size="26sp",
            bold=True,
            color=(1, 1, 1, 1),
            pos_hint={"center_x": 0.5, "center_y": 0.48},
        )

        # Sous-titre
        subtitle = Label(
            text="Développé par Grand François",
            font_size="16sp",
            color=(0.7, 0.8, 0.9, 1),
            pos_hint={"center_x": 0.5, "center_y": 0.42},
        )

        # Pourcentage
        self.percent_label = Label(
            text="0%",
            font_size="22sp",
            bold=True,
            color=(0.2, 0.6, 1, 1),
            pos_hint={"center_x": 0.5, "center_y": 0.28},
        )

        # Statut
        self.status_label = Label(
            text="Chargement des modules...",
            font_size="13sp",
            color=(0.6, 0.6, 0.6, 1),
            pos_hint={"center_x": 0.5, "center_y": 0.22},
        )

        layout.add_widget(title)
        layout.add_widget(subtitle)
        layout.add_widget(self.percent_label)
        layout.add_widget(self.status_label)

        self.add_widget(layout)