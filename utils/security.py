import hashlib
import os
import platform
import uuid
from datetime import datetime


class SecurityManager:

  SECRET_SALT = "GRAND_FRANCOIS_CAHIER_COTES_2026_SECRET_KEY"

  @staticmethod
  def get_hwid():
    """Génère un identifiant court et unique (8 caractères alphanumériques)."""
    try:
      if platform.system() == "Windows":
        import subprocess

        cmd = "wmic csproduct get uuid"
        uuid_str = (
            subprocess.check_output(cmd).decode().split("\n")[1].strip()
        )
      else:
        node = uuid.getnode()
        uuid_str = f"{node}-{platform.node()}"

      # Hash MD5 pour condensé propre puis extraction des 8 premiers caractères
      short_hash = hashlib.md5(uuid_str.encode()).hexdigest().upper()
      return f"{short_hash[0:4]}-{short_hash[4:8]}"  # Ex: A8F3-9K2P (8 caractères)
    except Exception:
      return "GF26-8888"

  @classmethod
  def generate_activation_key(cls, hwid, month_year_str):
    """Génère la clé d'activation à 10 caractères (ex: G8F2-9K3P-L4)."""
    clean_hwid = hwid.replace("-", "").strip().upper()
    raw_data = f"{clean_hwid}:{month_year_str}:{cls.SECRET_SALT}"
    full_hash = hashlib.sha256(raw_data.encode()).hexdigest().upper()
    return f"{full_hash[0:4]}-{full_hash[4:8]}-{full_hash[8:10]}"

  @classmethod
  def verify_key(cls, hwid, input_key, month_year_str=None, target_periode=None):
    """
    Vérifie la clé saisie.
    Prend en compte la clé illimitée (99-9999) et les échéances futures (1 mois, 3 mois, 1 an, 3 ans).
    """
    if not input_key or not isinstance(input_key, str):
      return False

    input_key_clean = input_key.strip().upper()

    # Détermination de la période cible principale
    periode_a_tester = target_periode or month_year_str

    if periode_a_tester:
      expected = cls.generate_activation_key(hwid, periode_a_tester)
      if input_key_clean == expected:
        if periode_a_tester == "99-9999":
          return True
        try:
          exp_m, exp_y = map(int, periode_a_tester.split("-"))
          now = datetime.now()
          if (now.year < exp_y) or (now.year == exp_y and now.month <= exp_m):
            return True
        except Exception:
          # Si la conversion de date échoue mais que le hash correspond
          return True

    # Mode dynamique : vérification de la clé du mois actuel
    current_p = datetime.now().strftime("%m-%Y")
    if input_key_clean == cls.generate_activation_key(hwid, current_p):
      return True

    # Vérification de la clé permanente / à vie
    if input_key_clean == cls.generate_activation_key(hwid, "99-9999"):
      return True

    return False