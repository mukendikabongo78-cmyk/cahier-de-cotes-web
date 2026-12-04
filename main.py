import os
import sys
from kivy.utils import platform

# Active l'adaptation automatique aux hautes densités de pixels (High DPI)
from kivy.config import Config
Config.set('graphics', 'multisamples', '0')

# Function pour gérer les chemins d'accès aux ressources en mode Fichier Unique (--onefile)
def resource_path(relative_path):
    """Obtient le chemin absolu vers la ressource, fonctionne pour dev et pour PyInstaller"""
    try:
        base_path = sys._MEIPASS
    except Exception:
        base_path = os.path.abspath(".")
    return os.path.join(base_path, relative_path)

# Configuration de l'icône de la fenêtre et de la barre des tâches dès le démarrage
Config.set('kivy', 'window_icon', resource_path(os.path.join("assets", "icon.ico")))

# Ne fixer la taille de la fenêtre que sur Ordinateur (Desktop)
# Sur Android / iOS, l'application prendra 100% de l'écran automatiquement
if platform not in ('android', 'ios'):
    from kivy.core.window import Window
    Window.size = (400, 700)

from kivy.app import App
from kivy.clock import Clock
from kivy.uix.screenmanager import ScreenManager
from datetime import datetime

# Importations des modules d'origine
from database.db_manager import init_db, DatabaseManager
from models.ecole import Ecole
from models.evaluation import Evaluation
from views.cotes_screen import CotesScreen
from views.journal_screen import JournalScreen
from views.main_screen import MainScreen
from views.settings_screen import SettingsScreen
from views.splash_screen import SplashScreen

# Nouvelles importations pour la licence et l'abonnement
from views.subscription_screen import SubscriptionScreen
from utils.security import SecurityManager

# Importation du générateur PDF pour vérifier son intégration au démarrage
try:
    import utils.pdf_generator as pdf_gen
except ImportError:
    pdf_gen = None


class CahierDeCotesApp(App):

    def build(self):
        # Configuration de l'icône de l'application
        self.icon = resource_path(os.path.join("assets", "icon.ico"))

        # S'assurer que les tables et colonnes existent avant d'instancier les vues
        init_db()
        Evaluation.init_db()

        self.sm = ScreenManager()

        # Instanciation de l'écran d'abonnement
        self.subscription_screen = SubscriptionScreen(name="subscription")

        self.splash = SplashScreen(name="splash")
        self.main_screen = MainScreen(name="main")
        self.cotes_screen = CotesScreen(name="cotes")
        self.journal_screen = JournalScreen(name="journal")
        self.settings_screen = SettingsScreen(name="settings")

        self.sm.add_widget(self.splash)
        self.sm.add_widget(self.subscription_screen)
        self.sm.add_widget(self.main_screen)
        self.sm.add_widget(self.cotes_screen)
        self.sm.add_widget(self.journal_screen)
        self.sm.add_widget(self.settings_screen)

        self.progress_value = 0
        Clock.schedule_interval(self.update_progress, 0.14)

        return self.sm

    def update_progress(self, dt):
        self.progress_value += 2

        self.splash.percent_label.text = f"{self.progress_value}%"

        if self.progress_value == 30:
            self.splash.status_label.text = "Vérification de la licence..."
        elif self.progress_value == 70:
            self.splash.status_label.text = "Initialisation de la base de données..."
            # Initialisation de SQLite
            init_db()
            Evaluation.init_db()

        if self.progress_value >= 100:
            Clock.unschedule(self.update_progress)

            # Vérification de la licence active au démarrage
            hwid_actuel = SecurityManager.get_hwid()
            db = DatabaseManager()

            # Récupérer la licence sauvegardée en BDD si elle existe
            licence = db.get_active_license() if hasattr(db, 'get_active_license') else None

            if licence and isinstance(licence, dict):
                key_val = licence.get("key", "")
                # Récupère 'period' ou 'periode' de manière sécurisée
                period_val = licence.get("period", licence.get("periode", ""))

                # On vérifie la clé par rapport à la période enregistrée dans la licence
                if key_val and SecurityManager.verify_key(hwid_actuel, key_val, period_val):
                    self.sm.current = "main"
                else:
                    self.sm.current = "subscription"
            else:
                self.sm.current = "subscription"


if __name__ == "__main__":
    CahierDeCotesApp().run()